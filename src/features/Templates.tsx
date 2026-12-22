/* Email templates: categories per track (roles, professor groups), templates
   with placeholders, a preview with a real record, and your own details. */
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Braces, FolderInput, Mail, Pencil, Plus, Trash2, X } from "lucide-react";
import { useApp } from "../app/context";
import { Field, Menu, Modal, Select } from "../ui/controls";
import { academicTag, jobTag } from "./status";
import { fill, keyOk, personal, personalLabels, personalLinks, placeholders, unfilled, valuesFor, type Category, type Template } from "./mail";

export type Track = "professional" | "academic";

/** Text with {placeholders} that are still empty marked in yellow. */
export function Marked({ text }: { text: string }) {
  const parts = text.split(/(\{[a-z][a-z0-9_]{0,39}\})/g);
  return (
    <>
      {parts.map((p, i) =>
        /^\{[a-z][a-z0-9_]*\}$/.test(p) ? (
          <mark key={i} className="hole">
            {p}
          </mark>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        ),
      )}
    </>
  );
}

/** Records of a track that a template can be previewed or sent with. */
export function useRecipients(track: Track) {
  const { jobs, academics } = useApp();
  return useMemo(
    () =>
      track === "professional"
        ? jobs.filter((j) => !j.deleted).map((j) => ({ id: j.id, label: j.company + " · " + j.title, hint: jobTag(j), record: j }))
        : academics
            .filter((a) => !a.archived && a.kind !== "Scholarship")
            .map((a) => ({ id: a.id, label: a.name, hint: academicTag(a) + " · " + (a.kind === "PhD" ? "Program" : a.kind), record: a })),
    [track, jobs, academics],
  );
}

export default function TemplatesPage() {
  const app = useApp();
  const { outreach, busy, pair, hidden } = app;
  const track = pair as Track;
  const categories = outreach.categories.filter((c) => c.track === track && !hidden.has(c.id));
  const [chosen, choose] = useState("");
  const current = categories.find((c) => c.id === chosen) ?? categories[0];
  const templates = outreach.templates.filter((t) => t.category === current?.id && !hidden.has(t.id));
  const [editing, edit] = useState<Template | null>(null);
  const [naming, name] = useState<Category | null>(null);
  const [asking, ask] = useState<{ id: string; label: string; what: string } | null>(null);
  const [details, showDetails] = useState(false);
  const [want, setWant] = useState("");
  useEffect(() => {
    const c = want && categories.find((x) => x.name.toLowerCase() === want.toLowerCase());
    if (c) {
      choose(c.id);
      setWant("");
    }
  }, [want, categories]);
  async function file(action: "export" | "import") {
    try {
      const added = await invoke<string>("templates_file", { action });
      if (action === "import") {
        await app.run({ kind: "Load" });
        app.notify(added === "0" ? "No new templates in that file: every one is already here." : `Added ${added} template${added === "1" ? "" : "s"}.`);
      } else app.notify("Templates saved as a text file.");
    } catch (e) {
      if (String(e) !== "Cancelled") app.notify(String(e), true);
    }
  }
  const blankTemplate = (): Template => ({ id: "", category: current?.id ?? "", name: "", subject: "", body: "", follow_up: null });
  return (
    <>
      <div className="toolbar">
        <p className="muted grow">
          {track === "academic"
            ? "Groups such as “PhD professors · ML” or “Master's programs”, each with its own emails."
            : "One category per role you apply for, such as “Data engineer”, each with its own emails."}
        </p>
        <button disabled={busy} onClick={() => showDetails(true)}>
          <Braces /> Your details
        </button>
        {app.native && (
          <Menu
            label="Template files"
            text="Files"
            icon={<FolderInput />}
            items={[
              { label: "Save all templates as a text file…", onClick: () => void file("export") },
              { label: "Add templates from a text file…", onClick: () => void file("import") },
            ]}
          />
        )}
        <button disabled={busy} onClick={() => name({ id: "", track, name: "" })}>
          <Plus /> Add category
        </button>
        <button id="add-record" className="primary" disabled={busy || !current} onClick={() => edit(blankTemplate())}>
          <Plus /> Add template
        </button>
      </div>
      {!categories.length ? (
        <div className="empty">
          <Mail />
          <h2>No {track === "academic" ? "academic" : "professional"} categories yet</h2>
          <p>
            {track === "academic"
              ? "Add a category such as “PhD professors”, then write the emails you send most."
              : "Add a category for a role, such as “Data engineer”, then write the emails you send for it."}
          </p>
          <button className="primary" disabled={busy} onClick={() => name({ id: "", track, name: "" })}>
            <Plus /> Add category
          </button>
        </div>
      ) : (
        <div className="tplgrid">
          <nav className="catlist" aria-label="Template categories">
            {categories.map((c) => {
              const n = outreach.templates.filter((t) => t.category === c.id && !hidden.has(t.id)).length;
              return (
                <div key={c.id} className="catrow">
                  <button aria-current={c.id === current?.id ? "true" : undefined} onClick={() => choose(c.id)}>
                    <span>{c.name}</span>
                    <b>{n}</b>
                  </button>
                  <Menu
                    label={"Actions for " + c.name}
                    disabled={busy}
                    items={[
                      { label: "Rename", onClick: () => name(c) },
                      {
                        label: "Delete category",
                        danger: true,
                        onClick: () => ask({ id: c.id, label: c.name, what: n ? `the category and its ${n} template${n === 1 ? "" : "s"}` : "the category" }),
                      },
                    ]}
                  />
                </div>
              );
            })}
          </nav>
          <section className="tpllist" aria-label={current ? current.name + " templates" : "Templates"}>
            {current && app.native && (
              <div className="usualcv">
                <span className="muted">CV usually sent with {current.name}:</span>
                <Select
                  label={"Usual CV for " + current.name}
                  value={app.cvs.defaults[current.id] ?? ""}
                  disabled={busy}
                  options={[
                    { value: "", label: app.cvs.cvs.length ? "None chosen" : "Add CVs on the Documents page" },
                    ...app.cvs.cvs.filter((c) => c.track === "both" || c.track === track).map((c) => ({ value: c.id, label: c.name })),
                  ]}
                  onChange={(cv) => void app.run({ kind: "CvDefault", category: current.id, cv })}
                />
              </div>
            )}
            {templates.length ? (
              templates.map((t) => (
                <article key={t.id} className="tplcard">
                  <header>
                    <h3>{t.name}</h3>
                    <span className="muted">{t.follow_up ? `Follow up after ${t.follow_up} days` : "No follow-up"}</span>
                  </header>
                  <p className="tplsubject">
                    <Marked text={t.subject || "(no subject)"} />
                  </p>
                  <p className="tplbody">
                    <Marked text={t.body.slice(0, 260) + (t.body.length > 260 ? "…" : "")} />
                  </p>
                  <footer>
                    <button disabled={busy} onClick={() => edit(t)}>
                      <Pencil /> Edit
                    </button>
                    <button disabled={busy} onClick={() => edit({ ...t, id: "", name: t.name + " (copy)" })}>
                      Duplicate
                    </button>
                    <button className="danger ghosted" disabled={busy} onClick={() => ask({ id: t.id, label: t.name, what: "the template" })}>
                      <Trash2 /> Delete
                    </button>
                  </footer>
                </article>
              ))
            ) : (
              <div className="empty small">
                <p>No templates in {current?.name} yet.</p>
                <button className="primary" disabled={busy} onClick={() => edit(blankTemplate())}>
                  <Plus /> Add template
                </button>
              </div>
            )}
          </section>
        </div>
      )}
      <TemplateEditor template={editing} track={track} categories={categories} onClose={() => edit(null)} />
      <CategoryEditor category={naming} onClose={() => name(null)} onSaved={setWant} />
      <PersonalDetails open={details} onClose={() => showDetails(false)} />
      <Modal open={!!asking} onClose={() => ask(null)} title="Delete?" label="Delete template">
        {asking && (
          <>
            <p>
              “{asking.label}”: this deletes {asking.what}. You get a few seconds to undo. Emails you already logged keep
              their text.
            </p>
            <footer className="formfoot">
              <button onClick={() => ask(null)}>Keep it</button>
              <button
                className="primary danger-fill"
                onClick={() => {
                  app.deleteLater(asking.id, asking.label, { kind: "Unshelve", id: asking.id });
                  ask(null);
                }}
              >
                Delete
              </button>
            </footer>
          </>
        )}
      </Modal>
    </>
  );
}

function CategoryEditor({ category, onClose, onSaved }: { category: Category | null; onClose: () => void; onSaved: (name: string) => void }) {
  const app = useApp();
  const [problem, report] = useState("");
  useEffect(() => report(""), [category]);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!category) return;
    const value = String(new FormData(e.currentTarget).get("name") ?? "").trim();
    if (!value) return report("Give the category a name.");
    const clash = app.outreach.categories.some(
      (c) => c.track === category.track && c.id !== category.id && c.name.toLowerCase() === value.toLowerCase(),
    );
    if (clash) return report("You already have a category with that name.");
    if (await app.run({ kind: "Category", category: { ...category, name: value } })) {
      onClose();
      onSaved(value);
    }
  }
  return (
    <Modal open={!!category} onClose={onClose} busy={app.busy} title={category?.id ? "Rename category" : "Add category"} label="Category">
      {category && (
        <form className="recordform" onSubmit={submit} key={category.id || "new"}>
          <div className="grid">
            <Field label="Name" wide hint={category.track === "academic" ? "For example: PhD professors · ML, Master's programs Germany" : "For example: Data engineer, AI/ML engineer"}>
              <input name="name" defaultValue={category.name} maxLength={120} autoFocus required />
            </Field>
          </div>
          {problem && <p role="alert" className="callout danger">{problem}</p>}
          <footer className="formfoot">
            <button type="button" onClick={onClose}>
              Cancel
            </button>
            <button className="primary" disabled={app.busy}>
              {category.id ? "Save name" : "Add category"}
            </button>
          </footer>
        </form>
      )}
    </Modal>
  );
}

/** Inserts "{key}" at the caret of the field last used. */
function insertAt(el: HTMLInputElement | HTMLTextAreaElement | null, text: string, set: (v: string) => void) {
  if (!el) return;
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? start;
  const next = el.value.slice(0, start) + text + el.value.slice(end);
  set(next);
  requestAnimationFrame(() => {
    el.focus();
    el.setSelectionRange(start + text.length, start + text.length);
  });
}

function TemplateEditor({
  template,
  track,
  categories,
  onClose,
}: {
  template: Template | null;
  track: Track;
  categories: Category[];
  onClose: () => void;
}) {
  const app = useApp();
  const [draft, set] = useState<Template | null>(template);
  const [days, setDays] = useState("");
  const [problem, report] = useState("");
  const [sample, setSample] = useState("");
  const [custom, setCustom] = useState("");
  const last = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const subject = useRef<HTMLInputElement>(null);
  const body = useRef<HTMLTextAreaElement>(null);
  const recipients = useRecipients(track);
  useEffect(() => {
    set(template);
    setDays(template?.follow_up ? String(template.follow_up) : "");
    report("");
    setCustom("");
    last.current = null;
  }, [template]);
  if (!draft) return <Modal open={false} onClose={onClose} title="">{null}</Modal>;
  const record = recipients.find((r) => r.id === sample)?.record;
  const values = valuesFor(record, { academics: app.academics, mine: app.mine });
  const preview = { subject: fill(draft.subject, values), body: fill(draft.body, values) };
  const left = unfilled(preview.subject, preview.body);
  const put = (key: string) => {
    const target = last.current ?? body.current;
    insertAt(target, "{" + key + "}", (v) =>
      target === subject.current ? set({ ...draft, subject: v }) : set({ ...draft, body: v }),
    );
  };
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!draft) return;
    if (!draft.name.trim()) return report("Give the template a name.");
    if (!draft.category) return report("Choose a category.");
    const n = days.trim() ? Number(days) : null;
    if (n !== null && (!Number.isInteger(n) || n < 1 || n > 365)) return report("Follow-up days must be a whole number from 1 to 365.");
    if (await app.run({ kind: "Template", template: { ...draft, name: draft.name.trim(), follow_up: n } })) onClose();
  }
  return (
    <Modal open={!!template} onClose={onClose} busy={app.busy} wide title={draft.id ? "Edit template" : "Add template"} label="Template">
      <form className="recordform" onSubmit={submit}>
        <section className="formsec">
          <div className="grid">
            <Field label="Name">
              <input value={draft.name} onChange={(e) => set({ ...draft, name: e.target.value })} maxLength={200} placeholder="First contact" autoFocus />
            </Field>
            <Field label="Category">
              <Select
                value={draft.category}
                options={categories.map((c) => ({ value: c.id, label: c.name }))}
                onChange={(v) => set({ ...draft, category: v })}
              />
            </Field>
            <Field label="Follow up after (days)" hint="Leave empty for no follow-up">
              <input value={days} inputMode="numeric" onChange={(e) => setDays(e.target.value.replace(/[^\d]/g, ""))} placeholder="7" />
            </Field>
          </div>
        </section>
        <section className="formsec">
          <div className="sechead">
            <h3>Email</h3>
            <Menu
              label="Insert placeholder"
              text="Insert placeholder"
              icon={<Braces />}
              items={[
                ...placeholders.map((p) => ({ label: `{${p.key}} · ${p.label}`, onClick: () => put(p.key) })),
                ...Object.keys(app.mine)
                  .filter((k) => !placeholders.some((p) => p.key === k))
                  .map((k) => ({ label: `{${k}} · your own`, onClick: () => put(k) })),
              ]}
            />
          </div>
          <div className="grid">
            <Field label="Subject" wide>
              <input
                ref={subject}
                value={draft.subject}
                onFocus={(e) => (last.current = e.currentTarget)}
                onChange={(e) => set({ ...draft, subject: e.target.value })}
                maxLength={1000}
                placeholder="Prospective PhD student interested in {research_area}"
              />
            </Field>
            <Field label="Body" wide>
              <textarea
                ref={body}
                rows={12}
                value={draft.body}
                onFocus={(e) => (last.current = e.currentTarget)}
                onChange={(e) => set({ ...draft, body: e.target.value })}
                placeholder={"Dear Prof. {last_name},\n\nI read your work on {research_area}…\n\nBest regards,\n{my_name}"}
              />
            </Field>
          </div>
          <div className="inline">
            <input
              aria-label="Your own placeholder name"
              value={custom}
              onChange={(e) => setCustom(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_"))}
              placeholder="your own, e.g. paper_title"
              maxLength={40}
            />
            <button type="button" disabled={!keyOk(custom)} onClick={() => { put(custom); setCustom(""); }}>
              <Plus /> Insert your own placeholder
            </button>
          </div>
        </section>
        <section className="formsec">
          <div className="sechead">
            <h3>Preview</h3>
            <Select
              label="Preview with"
              value={sample}
              placeholder="Preview with a record…"
              searchable
              options={recipients.map((r) => ({ value: r.id, label: r.label, hint: r.hint }))}
              onChange={setSample}
            />
          </div>
          <div className="mailpreview" aria-label="Preview">
            <p>
              <b>Subject:</b> <Marked text={preview.subject || "(no subject)"} />
            </p>
            <p className="tplbody">
              <Marked text={preview.body || "Nothing written yet."} />
            </p>
          </div>
          {left.length > 0 && (
            <p className="muted small">
              {record ? "Still empty for this record: " : "Filled when you write to someone: "}
              {left.map((k) => "{" + k + "}").join(", ")}. You fill or remove these before the email opens.
            </p>
          )}
        </section>
        {problem && <p role="alert" className="callout danger">{problem}</p>}
        <footer className="formfoot">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="primary" disabled={app.busy}>
            {draft.id ? "Save template" : "Add template"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}

/** Your own values for {my_name} and friends, plus any placeholders you invent. */
function PersonalDetails({ open, onClose }: { open: boolean; onClose: () => void }) {
  const app = useApp();
  const [rows, setRows] = useState<[string, string][]>([]);
  const [problem, report] = useState("");
  useEffect(() => {
    if (!open) return;
    const mine = app.mine;
    setRows([...personal.map((k) => [k, mine[k] ?? ""] as [string, string]), ...Object.entries(mine).filter(([k]) => !personal.includes(k))]);
    report("");
  }, [open]);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const keys = rows.filter(([, v]) => v.trim()).map(([k]) => k.trim());
    if (keys.some((k) => !keyOk(k))) return report("Placeholder names use small letters, digits and _ only, like paper_title.");
    if (new Set(keys).size !== keys.length) return report("Each placeholder name can be used once.");
    const placeholders = Object.fromEntries(rows.filter(([k, v]) => k.trim() && v.trim()).map(([k, v]) => [k.trim(), v.trim()]));
    if (await app.run({ kind: "Preferences", placeholders })) onClose();
  }
  const row = (k: string, v: string, i: number) => (
    <Field key={k} label={personalLabels[k] + " · {" + k + "}"} wide={k === "my_links"}>
      <input
        value={v}
        inputMode={personalLinks.includes(k) ? "url" : undefined}
        placeholder={
          k === "my_linkedin"
            ? "https://linkedin.com/in/…"
            : k === "my_github"
              ? "https://github.com/…"
              : k === "my_orcid"
                ? "https://orcid.org/0000-…"
                : k === "my_links"
                  ? "Empty: your website, LinkedIn and GitHub in one line"
                  : personalLinks.includes(k)
                    ? "https://…"
                    : undefined
        }
        onChange={(e) => setRows(rows.map((r, n) => (n === i ? [k, e.target.value] : r)))}
      />
    </Field>
  );
  return (
    <Modal open={open} onClose={onClose} busy={app.busy} wide title="Your details for templates" label="Your details">
      <form className="recordform" onSubmit={submit}>
        <p className="muted">Filled into every email that uses these placeholders. They stay on this computer.</p>
        <section className="formsec">
          <h3>About you</h3>
          <div className="grid">{rows.map(([k, v], i) => (personal.includes(k) && !personalLinks.includes(k) && k !== "my_links" ? row(k, v, i) : null))}</div>
        </section>
        <section className="formsec">
          <h3>Links</h3>
          <div className="grid">{rows.map(([k, v], i) => (personalLinks.includes(k) || k === "my_links" ? row(k, v, i) : null))}</div>
        </section>
        <section className="formsec">
          <h3>Your own</h3>
          <p className="muted small">Any other link or detail, such as a paper or a second portfolio. Each becomes a placeholder.</p>
          <div className="grid">
            {rows.map(([k, v], i) =>
              personal.includes(k) ? null : (
                <div key={i} className="field wide pair">
                  <input
                    aria-label="Placeholder name"
                    value={k}
                    placeholder="name, e.g. my_kaggle"
                    onChange={(e) => setRows(rows.map((r, n) => (n === i ? [e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_"), v] : r)))}
                  />
                  <input aria-label={"Value for " + k} value={v} placeholder="value" onChange={(e) => setRows(rows.map((r, n) => (n === i ? [k, e.target.value] : r)))} />
                  <button type="button" className="icon ghost" aria-label={"Remove " + (k || "this row")} onClick={() => setRows(rows.filter((_, n) => n !== i))}>
                    <X />
                  </button>
                </div>
              ),
            )}
          </div>
          <button type="button" onClick={() => setRows([...rows, ["my_", ""]])}>
            <Plus /> Add a link or detail
          </button>
        </section>
        {problem && <p role="alert" className="callout danger">{problem}</p>}
        <footer className="formfoot">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="primary" disabled={app.busy}>
            Save details
          </button>
        </footer>
      </form>
    </Modal>
  );
}
