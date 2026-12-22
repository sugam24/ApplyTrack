/* Letters for programs, scholarships, universities and professors: each
   kind of letter keeps every version, the one sent with the application is
   remembered, and a letter can start as a copy of another one. */
import { useState, type ReactNode } from "react";
import { FileText, NotebookPen, Plus, Send, Upload } from "lucide-react";
import { Tag, useApp } from "../app/context";
import { Chips, DateField, Field, Menu, Modal, Segmented, Select, niceDate, todayIso } from "../ui/controls";
import { KeywordSearch, matchKeywords, noKeywords, type Keywords } from "../ui/filters";
import { accept, checkFile, encode } from "./Vault";
import { ago, localDay } from "./cvs";
import { copyText } from "./Compose";
import { academicTag } from "./status";
import type { Academic } from "./Academics";
import { blankLetter, letterKinds, letterStatus, limitState, submittedVersion, updated, words, type Letter, type LetterVersion } from "./letters";

const OTHER = "__other__";

/** Opens the letter form, the submit question and "Start from" from anywhere on a page. */
function useLetterDialogs() {
  const [editing, edit] = useState<Letter | null>(null);
  const [submitting, submit] = useState<Letter | null>(null);
  const [copying, copy] = useState<string | null>(null);
  return {
    edit,
    submit,
    copy,
    dialogs: (
      <>
        <LetterForm letter={editing} onClose={() => edit(null)} onSubmit={(l) => submit(l)} />
        <SubmitDialog letter={submitting} onClose={() => submit(null)} />
        <StartFrom record={copying} onClose={() => copy(null)} onMade={(l) => edit(l)} />
      </>
    ),
  };
}

function Count({ text, limit }: { text: string; limit: number }) {
  const n = words(text);
  const state = limitState(n, limit);
  return (
    <span className={"wordcount " + state} aria-live="polite">
      {n} word{n === 1 ? "" : "s"} · {text.length} characters
      {limit > 0 && (state === "over" ? ` · ${n - limit} over the ${limit}-word limit` : ` · limit ${limit}`)}
    </span>
  );
}

function LetterRow({ l, record, open, onSubmit }: { l: Letter; record?: ReactNode; open: () => void; onSubmit: () => void }) {
  const app = useApp();
  const st = letterStatus(l);
  const v = l.versions[0];
  const doc = v?.file ? app.docs.find((d) => d.digest === v.file) : undefined;
  const n = v ? words(v.text) : 0;
  const state = limitState(n, l.word_limit);
  return (
    <li className="letterrow">
      <div className="main">
        <button className="link title" onClick={open}>
          {l.kind}
        </button>
        {record}
        <small className="muted">
          {v ? "Updated " + ago(updated(l), app.now) : "No text or file yet"}
          {v && v.text.trim() && (
            <span className={"wordcount " + state}>
              {" "}
              · {n} words{l.word_limit ? " of " + l.word_limit : ""}
            </span>
          )}
          {l.versions.length > 1 && ` · ${l.versions.length} versions`}
        </small>
      </div>
      <div className="side">
        <span className={"pill letter-" + st.key}>{st.label}</span>
        <span className="acts">
          {doc && (
            <button onClick={() => app.view(doc)} title={doc.filename}>
              <FileText /> File
            </button>
          )}
          {v && !v.submitted && (
            <button disabled={app.busy} onClick={onSubmit}>
              <Send /> Mark as submitted
            </button>
          )}
        </span>
      </div>
    </li>
  );
}

/** The letters of one record, inside its details panel. */
export function RecordLetters({ record }: { record: Academic }) {
  const app = useApp();
  const { edit, submit, copy, dialogs } = useLetterDialogs();
  const mine = app.letters.filter((l) => l.record === record.id && !app.hidden.has(l.id));
  const others = app.letters.some((l) => l.record !== record.id && l.versions.length && !app.hidden.has(l.id));
  if (!app.native) return null;
  const free = letterKinds.find((k) => !mine.some((l) => l.kind.toLowerCase() === k.toLowerCase())) ?? "";
  return (
    <section className="profpapers lettersec" aria-label="Letters">
      <div className="sechead">
        <h4>Letters</h4>
        <span className="grow" />
        {others && (
          <button disabled={app.busy} onClick={() => copy(record.id)}>
            Start from another letter
          </button>
        )}
        <button disabled={app.busy} onClick={() => edit(blankLetter(record.id, free))}>
          <Plus /> Add letter
        </button>
      </div>
      {mine.length ? (
        <ul className="paperlist">
          {mine.map((l) => (
            <LetterRow key={l.id} l={l} open={() => edit(l)} onSubmit={() => submit(l)} />
          ))}
        </ul>
      ) : (
        <p className="muted">No letters yet. Add the statement of purpose or motivation letter for this application, as a file or written here.</p>
      )}
      {dialogs}
    </section>
  );
}

/** All letters, on the Academics page. */
export function LettersPage({ switcher }: { switcher: ReactNode }) {
  const app = useApp();
  const { edit, submit, dialogs } = useLetterDialogs();
  const [kw, setKw] = useState<Keywords>(noKeywords);
  const [status, setStatus] = useState("");
  const byId = new Map(app.academics.map((a) => [a.id, a]));
  const uni = (a?: Academic) => a?.links.map((id) => byId.get(id)).find((x) => x?.kind === "University")?.name ?? "";
  const live = app.letters.filter((l) => !app.hidden.has(l.id) && byId.has(l.record));
  const found = live.filter((l) => {
    const a = byId.get(l.record);
    return matchKeywords(kw, [l.kind, a?.name, uni(a), l.versions[0]?.text].join(" "));
  });
  const shown = found
    .filter((l) => !status || letterStatus(l).key === status)
    // Grouped by university, then program, then kind.
    .sort((x, y) => {
      const a = byId.get(x.record)!;
      const b = byId.get(y.record)!;
      return (uni(a) || a.name).localeCompare(uni(b) || b.name) || a.name.localeCompare(b.name) || x.kind.localeCompare(y.kind);
    });
  const count = (s: string) => found.filter((l) => letterStatus(l).key === s).length;
  return (
    <>
      <div className="toolbar">
        {switcher}
        <KeywordSearch label="Search letters" placeholder="Search programs, universities, kinds or text" value={kw} onChange={setKw} />
      </div>
      <div className="filterrow">
        <Chips
          label="Filter letters by status"
          value={status}
          onChange={setStatus}
          options={[
            { value: "", label: "All", count: found.length },
            { value: "draft", label: "Draft", count: count("draft") },
            { value: "final", label: "Final", count: count("final") },
            { value: "submitted", label: "Submitted", count: count("submitted") },
          ]}
        />
      </div>
      {!app.native ? (
        <div className="empty">
          <NotebookPen />
          <h2>Letters work in the desktop app</h2>
        </div>
      ) : shown.length ? (
        <ul className="paperlist">
          {shown.map((l) => {
            const a = byId.get(l.record)!;
            return (
              <LetterRow
                key={l.id}
                l={l}
                open={() => edit(l)}
                onSubmit={() => submit(l)}
                record={
                  <span className="linkchips">
                    <button onClick={() => app.openRecord(a.id)}>
                      <Tag value={academicTag(a)} track="academic" /> {a.name}
                      {uni(a) && <span className="muted"> · {uni(a)}</span>}
                    </button>
                  </span>
                }
              />
            );
          })}
        </ul>
      ) : (
        <div className="empty">
          <NotebookPen />
          <h2>{live.length ? "No letters match" : "No letters yet"}</h2>
          <p>Open a program, scholarship, university or professor and choose Add letter. Every version is kept, and the one you submit is remembered.</p>
        </div>
      )}
      {dialogs}
    </>
  );
}

function LetterForm({ letter, onClose, onSubmit }: { letter: Letter | null; onClose: () => void; onSubmit: (l: Letter) => void }) {
  const app = useApp();
  const [seen, setSeen] = useState<Letter | null>(null);
  const [kind, setKind] = useState("");
  const [custom, setCustom] = useState("");
  const [status, setStatus] = useState<Letter["status"]>("draft");
  const [limit, setLimit] = useState("");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [problem, report] = useState("");
  const [asking, ask] = useState(false);
  const [showing, show] = useState<LetterVersion | null>(null);
  if (letter !== seen) {
    setSeen(letter);
    // Every preset kind already used on this record: start with a named one.
    const preset = !letter || letterKinds.includes(letter.kind);
    setKind(preset ? letter?.kind || letterKinds[0] : OTHER);
    setCustom(preset ? "" : letter?.kind ?? "");
    setStatus(letter?.status ?? "draft");
    setLimit(letter?.word_limit ? String(letter.word_limit) : "");
    setText(letter?.versions[0]?.text ?? "");
    setFile(null);
    report("");
    ask(false);
    show(null);
  }
  // A letter saved here (new, or from Start from) stays open with its id.
  const live = letter?.id ? app.letters.find((l) => l.id === letter.id) ?? letter : letter;
  const record = letter ? app.academics.find((a) => a.id === letter.record) : undefined;
  const current = live?.versions[0];
  const doc = current?.file ? app.docs.find((d) => d.digest === current.file) : undefined;
  const lim = Number(limit) || 0;
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!letter || !live) return;
    const name = kind === OTHER ? custom.trim() : kind;
    if (!name) return report("Write what kind of letter it is.");
    if (limit.trim() && !/^\d{1,6}$/.test(limit.trim())) return report("Write the word limit as a number, like 1000, or leave it empty.");
    let upload: { filename: string; encoded: string } | null = null;
    if (file) {
      const bad = checkFile(file);
      if (bad) return report(bad);
      upload = { filename: file.name, encoded: await encode(file) };
    }
    const changed = text !== (current?.text ?? "");
    const ok = await app.run({
      kind: "Letter",
      letter: { ...live, kind: name, status, word_limit: lim },
      ...(changed ? { text } : {}),
      ...(upload ?? {}),
    });
    if (ok) onClose();
  }
  const title = record ? (letter?.id ? letter.kind : "Add a letter") + " · " + record.name : "Letter";
  return (
    <>
      <Modal open={!!letter} onClose={onClose} busy={app.busy} wide title={title} label="Letter">
        {letter && live && (
          <form className="recordform" onSubmit={submit} onInput={() => report("")}>
            <div className="grid">
              <Field label="Kind of letter" group>
                <Select
                  label="Kind of letter"
                  value={kind}
                  onChange={setKind}
                  options={[...letterKinds.map((k) => ({ value: k, label: k })), { value: OTHER, label: "Other…" }]}
                />
              </Field>
              {kind === OTHER && (
                <Field label="Name of the letter">
                  <input value={custom} onChange={(e) => setCustom(e.target.value)} maxLength={80} placeholder="Diversity statement" autoFocus />
                </Field>
              )}
              <Field label="Status" group>
                <Segmented
                  label="Letter status"
                  value={status}
                  onChange={setStatus}
                  options={[
                    { value: "draft", label: "Draft" },
                    { value: "final", label: "Final" },
                  ]}
                />
              </Field>
              <Field label="Word limit" hint="Optional, from the program's page">
                <input value={limit} onChange={(e) => setLimit(e.target.value)} inputMode="numeric" maxLength={6} placeholder="No limit" />
              </Field>
            </div>
            {current?.submitted && (
              <p className="callout" role="note">
                The current version was submitted on {niceDate(current.submitted)} and is kept as it is. Changing the text or file saves a new version.
              </p>
            )}
            <div className="grid">
              <Field label="Text" wide>
                <textarea name="text" rows={12} value={text} onChange={(e) => setText(e.target.value)} maxLength={200000} placeholder="Write or paste the letter here, or add it as a file below." />
              </Field>
            </div>
            <p className="countrow">
              <Count text={text} limit={lim} />
            </p>
            <div className="grid">
              <Field label="File" wide group hint={doc ? "A new file becomes a new version; earlier files stay in Documents." : "Optional: PDF, Word or ODT. Kept in Documents."}>
                <div className="inline">
                  {doc && (
                    <button type="button" onClick={() => app.view(doc)}>
                      <FileText /> {doc.filename}
                    </button>
                  )}
                  <label className="button">
                    <Upload /> {doc || file ? "Choose another file" : "Choose a file"}
                    <input type="file" aria-label="Letter file" accept={accept} onChange={(e) => {
                      const chosen = e.currentTarget.files?.[0];
                      e.currentTarget.value = "";
                      if (!chosen) return;
                      const bad = checkFile(chosen);
                      report(bad);
                      if (!bad) setFile(chosen);
                    }} />
                  </label>
                </div>
                {file && <small className="muted">Saves {file.name} as a new version</small>}
              </Field>
            </div>
            {live.versions.length > 0 && (
              <>
                <h3 className="formsec-title">Versions</h3>
                <ul className="versionlist">
                  {live.versions.map((v, i) => {
                    const d = v.file ? app.docs.find((x) => x.digest === v.file) : undefined;
                    return (
                      <li key={v.id}>
                        <div>
                          <b>{i === 0 ? "Current" : niceDate(localDay(v.added))}</b>
                          <span className="muted">
                            {" "}
                            · {i === 0 ? "updated " + ago(v.added, app.now) : ago(v.added, app.now)}
                            {v.text.trim() && ` · ${words(v.text)} words`}
                            {d && " · " + d.filename}
                          </span>
                          {v.submitted && <span className="pill letter-submitted">Submitted {niceDate(v.submitted)}</span>}
                          {v.note && <small className="muted block">{v.note}</small>}
                        </div>
                        <span className="acts">
                          {v.text.trim() && (
                            <button type="button" onClick={() => show(v)}>
                              Read
                            </button>
                          )}
                          {d && (
                            <button type="button" onClick={() => app.view(d)}>
                              <FileText /> File
                            </button>
                          )}
                          <Menu
                            label={"More for the version of " + niceDate(localDay(v.added))}
                            disabled={app.busy}
                            items={[
                              { label: "Make current", hidden: i === 0, onClick: () => void app.run({ kind: "LetterCurrent", version: v.id }) },
                              { label: "Not submitted after all", hidden: !v.submitted, onClick: () => void app.run({ kind: "LetterSubmitted", version: v.id, date: "" }) },
                            ]}
                          />
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
            {problem && (
              <p role="alert" className="callout warn">
                {problem}
              </p>
            )}
            <footer className="formfoot">
              {letter.id && (
                <Menu
                  label="More actions for this letter"
                  items={[
                    { label: "Mark as submitted", hidden: !current || !!current.submitted, onClick: () => (text !== (current?.text ?? "") || file ? report("Save your changes first, then mark the letter as submitted.") : onSubmit(live)) },
                    { label: "Delete letter", danger: true, onClick: () => ask(true) },
                  ]}
                />
              )}
              <span className="grow" />
              <button type="button" onClick={onClose}>
                Cancel
              </button>
              <button className="primary" disabled={app.busy}>
                {letter.id ? "Save letter" : "Add letter"}
              </button>
            </footer>
          </form>
        )}
      </Modal>
      <Modal open={!!showing} onClose={() => show(null)} wide title={showing ? "Version of " + niceDate(localDay(showing.added)) : ""} label="Letter version">
        {showing && (
          <>
            <p className="muted">
              <Count text={showing.text} limit={lim} />
            </p>
            <div className="lettertext">{showing.text}</div>
            <footer className="formfoot">
              <button onClick={() => void copyText(showing.text).then((ok) => app.notify(ok ? "Text copied." : "Copy failed. Select the text and press Ctrl+C.", !ok))}>Copy text</button>
              <button className="primary" onClick={() => show(null)}>
                Close
              </button>
            </footer>
          </>
        )}
      </Modal>
      <Modal open={asking} onClose={() => ask(false)} title="Delete this letter?" label="Delete letter">
        {letter && (
          <>
            <p>The {letter.kind} and all its versions leave ApplyTrack. Its files stay in Documents. You get a few seconds to undo.</p>
            <footer className="formfoot">
              <button onClick={() => ask(false)}>Keep it</button>
              <button
                className="primary danger-fill"
                onClick={() => {
                  app.deleteLater(letter.id, letter.kind, { kind: "Unletter", id: letter.id });
                  ask(false);
                  onClose();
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

function SubmitDialog({ letter, onClose }: { letter: Letter | null; onClose: () => void }) {
  const app = useApp();
  const [date, setDate] = useState(todayIso());
  const [seen, setSeen] = useState<Letter | null>(null);
  if (letter !== seen) {
    setSeen(letter);
    setDate(todayIso());
  }
  const v = letter?.versions[0];
  const record = letter ? app.academics.find((a) => a.id === letter.record) : undefined;
  return (
    <Modal open={!!letter} onClose={onClose} busy={app.busy} title="Mark as submitted" label="Mark letter as submitted">
      {letter && v && (
        <form
          className="recordform"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await app.run({ kind: "LetterSubmitted", version: v.id, date })) onClose();
          }}
        >
          <p>
            The current version of the {letter.kind} for {record?.name} (updated {ago(v.added, app.now)}
            {v.text.trim() ? `, ${words(v.text)} words` : ""}) is kept as the one you sent. Later changes make a new version.
          </p>
          <div className="grid">
            <Field label="Submitted on">
              <DateField label="Submitted on" value={date} onChange={setDate} clearable={false} />
            </Field>
          </div>
          <footer className="formfoot">
            <button type="button" onClick={onClose}>
              Cancel
            </button>
            <button className="primary" disabled={app.busy || !date}>
              Mark as submitted
            </button>
          </footer>
        </form>
      )}
    </Modal>
  );
}

function StartFrom({ record, onClose, onMade }: { record: string | null; onClose: () => void; onMade: (l: Letter) => void }) {
  const app = useApp();
  const [from, setFrom] = useState("");
  const [kind, setKind] = useState("");
  const [seen, setSeen] = useState<string | null>(null);
  if (record !== seen) {
    setSeen(record);
    setFrom("");
    setKind("");
  }
  const byId = new Map(app.academics.map((a) => [a.id, a]));
  const sources = app.letters.filter((l) => l.record !== record && l.versions.length && !app.hidden.has(l.id) && byId.has(l.record));
  const source = sources.find((l) => l.id === from);
  const name = kind || source?.kind || "";
  const twin = app.letters.some((l) => l.record === record && l.kind.toLowerCase() === name.toLowerCase());
  return (
    <Modal open={!!record} onClose={onClose} busy={app.busy} title="Start from another letter" label="Start from another letter">
      {record && (
        <form
          className="recordform"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!source) return;
            const before = new Set(app.letters.map((l) => l.id));
            if (await app.run({ kind: "LetterFrom", from: source.id, record, letter_kind: kind })) {
              onClose();
              const made = window.setTimeout(() => {
                const l = latestLetters().find((x) => !before.has(x.id) && x.record === record);
                if (l) onMade(l);
              }, 50);
              void made;
            }
          }}
        >
          <p className="muted">The current version is copied as a draft for this record. The original stays as it is.</p>
          <div className="grid">
            <Field label="Copy" wide group>
              <Select
                label="Letter to copy"
                searchable
                value={from}
                placeholder="Choose a letter"
                onChange={setFrom}
                options={sources.map((l) => ({ value: l.id, label: l.kind + " · " + byId.get(l.record)!.name, hint: letterStatus(l).label }))}
              />
            </Field>
            <Field label="As" group>
              <Select
                label="Kind of the copy"
                value={kind}
                placeholder={source ? "Same kind: " + source.kind : "Same kind"}
                onChange={setKind}
                options={[{ value: "", label: "Same kind" }, ...letterKinds.map((k) => ({ value: k, label: k }))]}
              />
            </Field>
          </div>
          {twin && <p className="callout warn">This record already has a {name}. Open it and paste the text, or choose another kind.</p>}
          <footer className="formfoot">
            <button type="button" onClick={onClose}>
              Cancel
            </button>
            <button className="primary" disabled={app.busy || !source || twin}>
              Make the draft
            </button>
          </footer>
        </form>
      )}
    </Modal>
  );
}

/** The newest letters list after a change, for opening a letter just made. */
let lettersRef: () => Letter[] = () => [];
export function setLettersRef(get: () => Letter[]) {
  lettersRef = get;
}
const latestLetters = () => lettersRef();
