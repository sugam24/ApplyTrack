/* Saved links: a quick "save for later" for job and program adverts, with an
   optional note and apply-by date, that can become a record later. */
import { useState } from "react";
import { Bookmark, Plus } from "lucide-react";
import { LinkOut, Tag, useApp, useSpot, webAddress } from "../app/context";
import { Chips, DateField, Field, Menu, Modal, Segmented, niceDate, todayIso } from "../ui/controls";
import { Due } from "./Academics";
import { academicTag, jobTag } from "./status";
import type { SavedLink } from "./mail";

const blank = (kind: SavedLink["kind"]): SavedLink => ({ id: "", kind, url: "", note: "", apply_by: "", added: "", record: "" });

export default function SavedLinksPage({ record }: { record?: string }) {
  const app = useApp();
  useSpot(record);
  const { outreach, busy, hidden, pair } = app;
  const kind: SavedLink["kind"] = pair === "academic" ? "program" : "job";
  const [show, setShow] = useState<"open" | "done">(() => (outreach.links.some((l) => l.id === record && l.record) ? "done" : "open"));
  const [editing, edit] = useState<SavedLink | null>(null);
  const [asking, ask] = useState<SavedLink | null>(null);
  const mine = outreach.links.filter((l) => l.kind === kind && !hidden.has(l.id));
  const open = mine.filter((l) => !l.record);
  const done = mine.filter((l) => l.record);
  const list = (show === "open" ? open : done).sort(
    (a, b) => (a.apply_by || "9999").localeCompare(b.apply_by || "9999") || b.added.localeCompare(a.added),
  );
  const recordName = (id: string) => {
    const j = app.jobs.find((x) => x.id === id);
    if (j) return { tag: jobTag(j), name: j.company + " · " + j.title, track: "professional" as const };
    const a = app.academics.find((x) => x.id === id);
    if (a) return { tag: academicTag(a), name: a.name, track: "academic" as const };
    return null;
  };
  return (
    <>
      <div className="toolbar">
        <Chips
          label="Show saved links"
          value={show}
          onChange={(v) => setShow(v as "open" | "done")}
          options={[
            { value: "open", label: "To look at", count: open.length },
            { value: "done", label: "Turned into records", count: done.length },
          ]}
        />
        <span className="grow" />
        <button id="add-record" className="primary" disabled={busy} onClick={() => edit(blank(kind))}>
          <Plus /> Save a link
        </button>
      </div>
      {list.length ? (
        <ul className="savedlinks">
          {list.map((l) => {
            const made = l.record ? recordName(l.record) : null;
            return (
              <li key={l.id} className="savedlink" data-record={l.id}>
                <div className="main">
                  <LinkOut url={l.url}>{prettyLink(l.url)}</LinkOut>
                  {l.note && <p>{l.note}</p>}
                  <small className="muted">Saved {niceDate(l.added)}</small>
                </div>
                <div className="when">{l.apply_by ? <>Apply by <Due date={l.apply_by} /></> : <span className="muted">No apply-by date</span>}</div>
                <div className="acts">
                  {made ? (
                    <button onClick={() => app.openRecord(l.record)}>
                      <Tag value={made.tag} track={made.track} /> Open
                    </button>
                  ) : (
                    <button className="primary" disabled={busy} onClick={() => app.addFromLink(l.kind, l)}>
                      {l.kind === "job" ? "Make a job" : "Make a program"}
                    </button>
                  )}
                  <Menu
                    label={"Actions for " + l.url}
                    disabled={busy}
                    items={[
                      { label: "Edit", onClick: () => edit(l) },
                      { label: "Mark as still to look at", hidden: !l.record, onClick: () => void app.run({ kind: "Keep", link: { ...l, record: "" } }) },
                      { label: "Delete", danger: true, onClick: () => ask(l) },
                    ]}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="empty">
          <Bookmark />
          <h2>{show === "open" ? "Nothing saved for later" : "No saved links turned into records yet"}</h2>
          <p>
            {kind === "job"
              ? "Found a job you may apply to? Save its link here with a note and an apply-by date."
              : "Found a program to look at later? Save its link with a note and the application deadline."}
          </p>
        </div>
      )}
      <LinkForm link={editing} onClose={() => edit(null)} />
      <Modal open={!!asking} onClose={() => ask(null)} title="Delete saved link?" label="Delete saved link">
        {asking && (
          <>
            <p>“{prettyLink(asking.url)}” leaves this list. You get a few seconds to undo. A record made from it stays.</p>
            <footer className="formfoot">
              <button onClick={() => ask(null)}>Keep it</button>
              <button
                className="primary danger-fill"
                onClick={() => {
                  app.deleteLater(asking.id, prettyLink(asking.url), { kind: "Unkeep", id: asking.id });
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

export function prettyLink(url: string) {
  try {
    const u = new URL(url);
    const path = u.pathname.replace(/\/+$/, "");
    return u.host.replace(/^www\./, "") + (path.length > 48 ? path.slice(0, 46) + "…" : path);
  } catch {
    return url;
  }
}

export function LinkForm({ link, onClose }: { link: SavedLink | null; onClose: () => void }) {
  const app = useApp();
  const [kind, setKind] = useState<SavedLink["kind"]>("job");
  const [applyBy, setApplyBy] = useState("");
  const [problem, report] = useState("");
  const [seen, setSeen] = useState<SavedLink | null>(null);
  if (link !== seen) {
    setSeen(link);
    setKind(link?.kind ?? "job");
    setApplyBy(link?.apply_by ?? "");
    report("");
  }
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!link) return;
    const data = new FormData(e.currentTarget);
    const url = webAddress(String(data.get("url") ?? "").trim());
    if (!/^https?:\/\/[^\s/]+\.[^\s]+/i.test(url)) return report("Paste the full link, starting with https://");
    const twin = app.outreach.links.find((l) => l.id !== link.id && l.url === url);
    if (twin && !problem.startsWith("Already")) return report("Already saved on " + niceDate(twin.added) + ". Save again to keep both.");
    const ok = await app.run({
      kind: "Keep",
      link: { ...link, kind, url, note: String(data.get("note") ?? "").trim(), apply_by: applyBy, added: link.added || todayIso() },
    });
    if (ok) onClose();
  }
  return (
    <Modal open={!!link} onClose={onClose} busy={app.busy} title={link?.id ? "Edit saved link" : "Save a link for later"} label="Saved link">
      {link && (
        <form className="recordform" onSubmit={submit} onChange={(e) => {
            // "Already saved" is about one address: another address is checked again.
            if ((e.target as unknown as HTMLInputElement).name === "url" || !problem.startsWith("Already")) report("");
          }}>
          <div className="grid">
            <Field label="Link" wide>
              <input name="url" defaultValue={link.url} placeholder="https://…" autoFocus required />
            </Field>
            <Field label="It is a" group>
              <Segmented
                label="Kind of link"
                value={kind}
                onChange={setKind}
                options={[
                  { value: "job", label: "Job" },
                  { value: "program", label: "Program" },
                ]}
              />
            </Field>
            <Field label="Apply by" hint="Shows on your calendar">
              <DateField label="Apply by" value={applyBy} onChange={setApplyBy} placeholder="No date" />
            </Field>
            <Field label="Note" wide>
              <textarea name="note" rows={3} defaultValue={link.note} placeholder="Why it looks good, who referred you…" maxLength={5000} />
            </Field>
          </div>
          {problem && <p role="alert" className="callout warn">{problem}</p>}
          <footer className="formfoot">
            <button type="button" onClick={onClose}>
              Cancel
            </button>
            <button className="primary" disabled={app.busy}>
              {problem.startsWith("Already") ? "Save anyway" : link.id ? "Save changes" : "Save link"}
            </button>
          </footer>
        </form>
      )}
    </Modal>
  );
}
