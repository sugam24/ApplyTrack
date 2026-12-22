/* "Write email": pick a template, check the filled-in email, open it in Gmail
   or the mail app, then say whether it was sent. Several people are written
   to one at a time, never in one mass email. */
import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Copy, FolderOpen, Mail, Send } from "lucide-react";
import { choices as cvChoices, localDay, versionLabel } from "./cvs";
import { useApp } from "../app/context";
import { DateField, Field, Modal, Select, niceDate, todayIso } from "../ui/controls";
import { shift } from "./schedule";
import { statusOptions } from "../app/context";
import { Marked } from "./Templates";
import { LocalTime } from "../ui/localtime";
import { placeOfJob, placeOfRecord } from "./places";
import { blank } from "./Planner";
import { fill, linkFor, nextStatus, recipientOf, unfilled, valuesFor, type Template } from "./mail";
import type { Job } from "./jobs";
import type { Academic } from "./Academics";

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  }
}

type Step = "write" | "ask";

export default function Compose({ ids, onClose }: { ids: string[]; onClose: () => void }) {
  const app = useApp();
  const [at, setAt] = useState(0);
  const [done, setDone] = useState<string[]>([]);
  useEffect(() => {
    setAt(0);
    setDone([]);
  }, [ids]);
  const id = ids[at];
  const record: Job | Academic | undefined = app.jobs.find((j) => j.id === id) ?? app.academics.find((a) => a.id === id);
  const next = () => {
    if (at + 1 < ids.length) setAt(at + 1);
    else onClose();
  };
  const title = !record
    ? "Write email"
    : "Write email · " + ("company" in record ? record.company : record.name) + (ids.length > 1 ? ` (${at + 1} of ${ids.length})` : "");
  return (
    <Modal open={ids.length > 0} onClose={onClose} busy={app.busy} wide title={title} label="Write email" formKey={at}>
      {record && (
        <Writer
          key={record.id + ":" + at}
          record={record}
          many={ids.length > 1}
          last={at + 1 >= ids.length}
          onSent={() => {
            setDone([...done, record.id]);
            next();
          }}
          onSkip={next}
          onClose={onClose}
        />
      )}
      {ids.length > 1 && done.length > 0 && <p className="muted small">Logged so far: {done.length}</p>}
    </Modal>
  );
}

function Writer({
  record,
  many,
  last,
  onSent,
  onSkip,
  onClose,
}: {
  record: Job | Academic;
  many: boolean;
  last: boolean;
  onSent: () => void;
  onSkip: () => void;
  onClose: () => void;
}) {
  const app = useApp();
  const isJob = "company" in record;
  const track = isJob ? "professional" : "academic";
  const categories = app.outreach.categories.filter((c) => c.track === track && !app.hidden.has(c.id));
  const remembered = localStorage.getItem("compose:" + track) ?? "";
  const [category, setCategory] = useState(categories.some((c) => c.id === remembered) ? remembered : categories[0]?.id ?? "");
  const templates = app.outreach.templates.filter((t) => t.category === category && !app.hidden.has(t.id));
  const [templateId, setTemplateId] = useState("");
  const template: Template | undefined = templates.find((t) => t.id === templateId);
  // {paper_title} can be picked from the papers reviewed for this professor:
  // then it stays open to choose, instead of taking a value saved in Your details.
  const papers = app.papers.filter((p) => p.records.includes(record.id) && p.status !== "to_read");
  const values = useMemo(() => {
    const v = valuesFor(record, { academics: app.academics, mine: app.mine });
    if (papers.length) delete v.paper_title;
    return v;
  }, [record, app.academics, app.mine, papers.length]);
  const [to, setTo] = useState(recipientOf(record));
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [fills, setFills] = useState<Record<string, string>>({});
  const [step, setStep] = useState<Step>("write");
  const [note, setNote] = useState("");
  const [status, setStatus] = useState(nextStatus(record));
  const [follow, setFollow] = useState("");
  // Your CVs (current versions) first, then any other CV file.
  const mineCvs = cvChoices(app.cvs, app.docs, track);
  const cvs = [
    ...mineCvs.map((c) => ({ value: c.digest, label: c.label, hint: c.hint })),
    ...app.docs
      .filter((d) => d.category === "CV" && !mineCvs.some((c) => c.digest === d.digest))
      .sort((a, b) => (b.created ?? "").localeCompare(a.created ?? ""))
      .map((d) => ({ value: d.digest, label: versionLabel(app.cvs, d.digest) || d.filename, hint: versionLabel(app.cvs, d.digest) ? d.filename : "added " + niceDate(localDay(d.created)) })),
  ];
  const usual = (cat: string) => {
    const lib = app.cvs.cvs.find((c) => c.id === app.cvs.defaults[cat]);
    return lib?.versions[0]?.digest ?? mineCvs[0]?.digest ?? "";
  };
  const [cv, setCv] = useState(() => usual(category));
  useEffect(() => {
    setCv(usual(category));
  }, [category]);
  useEffect(() => {
    if (!templates.some((t) => t.id === templateId)) setTemplateId(templates[0]?.id ?? "");
  }, [category]);
  // Choosing another template replaces the email. If it was edited, that text is kept to bring back.
  const filled = useRef({ subject: "", body: "", template: "", category: "" });
  const bringing = useRef(false);
  const [kept, keep] = useState<typeof filled.current | null>(null);
  useEffect(() => {
    if (bringing.current) {
      bringing.current = false;
      return;
    }
    if (!template) return;
    if ((subject.trim() || body.trim()) && (subject !== filled.current.subject || body !== filled.current.body))
      keep({ ...filled.current, subject, body });
    const now = { subject: fill(template.subject, values), body: fill(template.body, values), template: template.id, category };
    filled.current = now;
    setSubject(now.subject);
    setBody(now.body);
    setFills({});
    setFollow(template.follow_up ? shift(todayIso(), template.follow_up) : "");
  }, [templateId]);
  const holes = unfilled(subject, body);
  const kind = isJob ? "Job" : record.kind;
  function put(key: string, value: string) {
    const token = "{" + key + "}";
    setSubject((s) => s.split(token).join(value));
    setBody((b) => b.split(token).join(value));
    setFills((f) => {
      const { [key]: _, ...rest } = f;
      return rest;
    });
  }
  async function open(where: "gmail" | "mail") {
    if (holes.length) {
      setNote("Fill or remove " + holes.map((h) => "{" + h + "}").join(", ") + " first.");
      return;
    }
    if (!subject.trim() && !body.trim()) {
      setNote("Write a subject or a message first.");
      return;
    }
    const { url, copied } = linkFor(where, to.trim(), subject, body);
    if (copied) await copyText(body);
    try {
      if (app.native) await invoke(where === "gmail" ? "open_link" : "open_mail", { url });
      else window.open(url, "_blank", "noopener");
      setNote(
        copied
          ? "The message is too long for a link, so it was copied. Paste it into the new email with Ctrl+V."
          : where === "gmail"
            ? "Gmail opened in your browser with this email. Attach your CV there if needed."
            : "Your mail app opened with this email. Attach your CV there if needed.",
      );
      setStep("ask");
    } catch (e) {
      setNote(String(e));
    }
  }
  async function log() {
    const category = app.outreach.categories.find((c) => c.id === template?.category);
    const ok = await app.run({
      kind: "Sent",
      sent: {
        email: {
          target: record.id,
          sent: todayIso(),
          recipient: to.trim(),
          template: template ? (category ? category.name + " › " : "") + template.name : "Written by hand",
          subject,
          body,
          cv,
        },
        status,
        follow_up: follow,
      },
    });
    if (ok) {
      app.notify("Email logged" + (status ? " · status " + status : "") + (follow ? " · follow-up on the calendar" : "") + ".");
      onSent();
    }
  }
  const name = isJob ? record.company : record.name;
  const place = isJob ? placeOfJob(record) : placeOfRecord(record, new Map(app.academics.map((a) => [a.id, a])));
  if (step === "ask")
    return (
      <form
        className="recordform"
        onSubmit={(e) => {
          e.preventDefault();
          void log();
        }}
      >
        {note && <p className="callout">{note}</p>}
        <h3>Did you send it?</h3>
        <p className="muted">ApplyTrack cannot see your mail. Say yes once the email has gone, and it is logged with this record.</p>
        <div className="grid">
          <Field label="Change status to">
            <Select
              value={status}
              options={[{ value: "", label: "Keep " + record.status }, ...statusOptions(kind)]}
              onChange={setStatus}
              searchable={false}
            />
          </Field>
          {cvs.length > 0 && (
            <Field label="CV you attached" hint="Kept with the record, so you can open the exact file later">
              <Select value={cv} options={[{ value: "", label: "No CV" }, ...cvs]} onChange={setCv} />
            </Field>
          )}
          <Field label="Follow up on" hint="Shows in your calendar">
            <DateField value={follow} onChange={setFollow} placeholder="No follow-up" />
          </Field>
        </div>
        <footer className="formfoot">
          <button type="button" onClick={() => setStep("write")}>
            Back to the email
          </button>
          <button type="button" onClick={many ? onSkip : onClose}>
            {many && !last ? "Not sent, next person" : "Not sent"}
          </button>
          <button className="primary" disabled={app.busy}>
            <Send /> Yes, I sent it
          </button>
        </footer>
      </form>
    );
  return (
    <form
      className="recordform"
      onSubmit={(e) => {
        e.preventDefault();
        void open("gmail");
      }}
    >
      <LocalTime
        place={place}
        remind={(date, time) => app.schedule(blank(date, time, { target: record.id, title: "Email " + name }))}
      />
      {!categories.length ? (
        <p className="callout">
          No {track} templates yet. Add some on the Templates page, or write this email by hand below.{" "}
          <button type="button" className="link" onClick={() => { onClose(); app.go("Templates"); }}>
            Open Templates
          </button>
        </p>
      ) : (
        <div className="grid">
          <Field label="Category">
            <Select
              value={category}
              options={categories.map((c) => ({ value: c.id, label: c.name }))}
              onChange={(v) => {
                setCategory(v);
                localStorage.setItem("compose:" + track, v);
              }}
            />
          </Field>
          <Field label="Template">
            <Select
              value={templateId}
              placeholder={templates.length ? "Choose a template" : "No templates in this category"}
              options={templates.map((t) => ({ value: t.id, label: t.name }))}
              onChange={setTemplateId}
            />
          </Field>
        </div>
      )}
      {kept && (
        <p className="callout">
          <span>Your edited message was replaced by this template. </span>
          <button
            type="button"
            className="link"
            onClick={() => {
              if (kept.template !== templateId) bringing.current = true;
              filled.current = { ...kept, subject: "", body: "" };
              setCategory(kept.category || category);
              setTemplateId(kept.template);
              setSubject(kept.subject);
              setBody(kept.body);
              keep(null);
            }}
          >
            Bring it back
          </button>
        </p>
      )}
      <div className="grid">
        <Field label="To" wide hint={to ? undefined : "No email address on this record yet. Type one, or leave it empty and add it in the email window."}>
          <input value={to} onChange={(e) => setTo(e.target.value)} placeholder="name@example.edu" />
        </Field>
        <Field label="Subject" wide>
          <input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={1000} />
        </Field>
        <Field label="Message" wide>
          <textarea rows={12} value={body} onChange={(e) => setBody(e.target.value)} />
        </Field>
      </div>
      {holes.length > 0 && (
        <section className="holes" aria-label="Placeholders to fill">
          <p>
            <b>Fill these before opening the email.</b> They are marked in the preview.
          </p>
          {holes.map((h) => (
            <div key={h} className="holerow">
              <label>
                <span className="hole">{"{" + h + "}"}</span>
                <input
                  value={fills[h] ?? ""}
                  onChange={(e) => setFills({ ...fills, [h]: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      if (fills[h]?.trim()) put(h, fills[h].trim());
                    }
                  }}
                  placeholder={"Value for " + h.replace(/_/g, " ")}
                  list={h === "paper_title" && papers.length ? "compose-papers" : undefined}
                />
              </label>
              <button type="button" disabled={!fills[h]?.trim()} onClick={() => put(h, fills[h].trim())}>
                Fill
              </button>
              <button type="button" className="ghosted" onClick={() => put(h, "")}>
                Remove
              </button>
            </div>
          ))}
          {holes.includes("paper_title") && papers.length > 0 && (
            <datalist id="compose-papers">
              {papers.map((p) => (
                <option key={p.id} value={p.title} />
              ))}
            </datalist>
          )}
          <div className="mailpreview">
            <p>
              <b>Subject:</b> <Marked text={subject} />
            </p>
            <p className="tplbody">
              <Marked text={body} />
            </p>
          </div>
        </section>
      )}
      <div className="inline attachrow">
        <span className="muted">Links cannot carry attachments.</span>
        {cvs.length > 0 && app.native && (
          <>
            <Select
              label="CV to attach"
              value={cv}
              placeholder="No CV"
              options={[{ value: "", label: "No CV" }, ...cvs]}
              onChange={setCv}
            />
            {cv && (
              <button
                type="button"
                onClick={() => invoke("document_file", { digest: cv, action: "reveal" }).catch((e) => setNote(String(e)))}
              >
                <FolderOpen /> Show CV in folder
              </button>
            )}
          </>
        )}
        <button type="button" onClick={() => void copyText(body).then((ok) => setNote(ok ? "Message copied." : "Copy failed."))}>
          <Copy /> Copy message
        </button>
      </div>
      {note && <p role="status" className="callout">{note}</p>}
      <footer className="formfoot">
        <button type="button" onClick={onClose}>
          Cancel
        </button>
        {many && (
          <button type="button" onClick={onSkip}>
            Skip this one
          </button>
        )}
        <button type="button" disabled={app.busy} onClick={() => void open("mail")}>
          <Mail /> Open in mail app
        </button>
        <button className="primary" disabled={app.busy}>
          Open in Gmail
        </button>
      </footer>
    </form>
  );
}
