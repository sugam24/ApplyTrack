/* Paper reviews under professors: what you read, how far you got and what
   you thought, by hand. Nothing is looked up online. */
import { useState, type ReactNode } from "react";
import { BookOpen, FileText, Plus, Star, Upload } from "lucide-react";
import { LinkOut, Tag, useApp } from "../app/context";
import { Chips, Field, Menu, Modal, Segmented, niceDate } from "../ui/controls";
import { KeywordSearch, matchKeywords, noKeywords, type Keywords } from "../ui/filters";
import { accept, checkFile, encode } from "./Vault";
import { LinkPicker } from "./Academics";
import { academicTag } from "./status";
import { blankPaper, citeLine, paperText, reviewFields, statusNames, type Paper, paperLink } from "./papers";
import { utcDay } from "./status";

/** Opens the paper form from anywhere on the page. */
export function usePaperForm() {
  const [paper, open] = useState<Paper | null>(null);
  return { open, form: <PaperForm paper={paper} onClose={() => open(null)} /> };
}

export function Stars({ value, onChange }: { value: number; onChange?: (n: number) => void }) {
  if (!onChange)
    return value ? (
      <span className="stars" aria-label={`Rated ${value} of 5`}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Star key={n} className={n <= value ? "on" : ""} />
        ))}
      </span>
    ) : null;
  return (
    <span className="stars edit" role="radiogroup" aria-label="Rating">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} of 5`}
          className={n <= value ? "on" : ""}
          onClick={() => onChange(value === n ? 0 : n)}
        >
          <Star />
        </button>
      ))}
    </span>
  );
}

function PaperRow({ p, onOpen, extra }: { p: Paper; onOpen: () => void; extra?: ReactNode }) {
  const app = useApp();
  const doc = p.file ? app.docs.find((d) => d.digest === p.file) : undefined;
  return (
    <li className="paperrow">
      <div className="main">
        <button className="link title" onClick={onOpen}>
          {p.title}
        </button>
        {citeLine(p) && <small className="muted">{citeLine(p)}</small>}
        {p.summary && <p className="clamp">{p.summary}</p>}
        {extra}
      </div>
      <div className="side">
        <span className={"pill paper-" + p.status}>{statusNames[p.status]}</span>
        <Stars value={p.rating} />
        <span className="acts">
          {doc && (
            <button onClick={() => app.view(doc)} title={doc.filename}>
              <FileText /> PDF
            </button>
          )}
          {p.link && <LinkOut url={p.link}>Link</LinkOut>}
        </span>
      </div>
    </li>
  );
}

/** The papers of one professor, inside their details panel. */
export function ProfessorPapers({ record }: { record: string }) {
  const app = useApp();
  const { open, form } = usePaperForm();
  const mine = app.papers.filter((p) => p.records.includes(record) && !app.hidden.has(p.id));
  if (!app.native) return null;
  return (
    <section className="profpapers" aria-label="Papers">
      <div className="sechead">
        <h4>Papers</h4>
        <button disabled={app.busy} onClick={() => open(blankPaper([record]))}>
          <Plus /> Add paper
        </button>
      </div>
      {mine.length ? (
        <ul className="paperlist">
          {mine.map((p) => (
            <PaperRow key={p.id} p={p} onOpen={() => open(p)} />
          ))}
        </ul>
      ) : (
        <p className="muted">No papers yet. Add one you read, with your notes and questions for this professor.</p>
      )}
      {form}
    </section>
  );
}

/** All papers, on the Academics page. */
export function PapersPage({ switcher }: { switcher: ReactNode }) {
  const app = useApp();
  const { open, form } = usePaperForm();
  const [kw, setKw] = useState<Keywords>(noKeywords);
  const [status, setStatus] = useState("");
  const names = (id: string) => app.academics.find((a) => a.id === id)?.name ?? "";
  const live = app.papers.filter((p) => !app.hidden.has(p.id));
  const found = live.filter((p) => matchKeywords(kw, paperText(p, names)));
  const shown = found.filter((p) => !status || p.status === status);
  return (
    <>
      <div className="toolbar">
        {switcher}
        <KeywordSearch label="Search papers" placeholder="Search titles, authors, professors or your notes · Enter adds another keyword" value={kw} onChange={setKw} />
        <button id="add-record" className="primary" disabled={app.busy || !app.native} onClick={() => open(blankPaper())}>
          <Plus /> Add paper
        </button>
      </div>
      <div className="filterrow">
        <Chips
          label="Filter by reading status"
          value={status}
          onChange={setStatus}
          options={[
            { value: "", label: "All", count: found.length },
            ...(["to_read", "reading", "done"] as const).map((s) => ({ value: s, label: statusNames[s], count: found.filter((p) => p.status === s).length })),
          ]}
        />
      </div>
      {!app.native ? (
        <div className="empty">
          <BookOpen />
          <h2>Paper reviews work in the desktop app</h2>
        </div>
      ) : shown.length ? (
        <ul className="paperlist">
          {shown.map((p) => (
            <PaperRow
              key={p.id}
              p={p}
              onOpen={() => open(p)}
              extra={
                p.records.length > 0 && (
                  <span className="linkchips">
                    {p.records.map((id) => {
                      const a = app.academics.find((x) => x.id === id);
                      return a ? (
                        <button key={id} onClick={() => app.openRecord(id)}>
                          <Tag value={academicTag(a)} track="academic" /> {a.name}
                        </button>
                      ) : null;
                    })}
                  </span>
                )
              }
            />
          ))}
        </ul>
      ) : (
        <div className="empty">
          <BookOpen />
          <h2>{live.length ? "No papers match" : "No papers yet"}</h2>
          <p>Keep the papers you read for each professor here: a summary, key ideas, strengths, weaknesses and questions to ask.</p>
        </div>
      )}
      {form}
    </>
  );
}

export function PaperForm({ paper, onClose }: { paper: Paper | null; onClose: () => void }) {
  const app = useApp();
  const [seen, setSeen] = useState<Paper | null>(null);
  const [status, setStatus] = useState<Paper["status"]>("to_read");
  const [rating, setRating] = useState(0);
  const [records, setRecords] = useState<string[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [problem, report] = useState("");
  const [asking, ask] = useState(false);
  if (paper !== seen) {
    setSeen(paper);
    setStatus(paper?.status ?? "to_read");
    setRating(paper?.rating ?? 0);
    setRecords(paper?.records ?? []);
    setFile(null);
    report("");
    ask(false);
  }
  const doc = paper?.file ? app.docs.find((d) => d.digest === paper.file) : undefined;
  const profs = app.academics.filter((a) => !a.archived && (a.kind === "Professor" || records.includes(a.id)));
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!paper) return;
    const data = new FormData(e.currentTarget);
    const text = (k: string) => String(data.get(k) ?? "");
    const year = text("year").trim();
    if (year && !/^\d{4}$/.test(year)) return report("Write the year with four digits, like 2025.");
    const next: Paper = {
      ...paper,
      title: text("title").trim(),
      authors: text("authors").trim(),
      year,
      venue: text("venue").trim(),
      link: paperLink(text("link")),
      status,
      rating,
      records,
      ...Object.fromEntries(reviewFields.map((f) => [f.key, text(f.key)])),
    };
    let upload: { filename: string; encoded: string } | null = null;
    if (file) {
      const bad = checkFile(file);
      if (bad) return report(bad);
      upload = { filename: file.name, encoded: await encode(file) };
    }
    const ok = await app.run({ kind: "Paper", paper: next, ...(upload ?? {}) });
    if (ok) onClose();
  }
  return (
    <>
    <Modal open={!!paper} onClose={onClose} busy={app.busy} wide title={paper?.id ? "Paper review" : "Add a paper"} label="Paper">
      {paper && (
        <form className="recordform" onSubmit={submit} onInput={() => report("")}>
          <div className="grid">
            <Field label="Title" wide>
              <input name="title" defaultValue={paper.title} required maxLength={500} autoFocus={!paper.id} placeholder="Title of the paper" />
            </Field>
            <Field label="Authors" wide>
              <input name="authors" defaultValue={paper.authors} placeholder="A. Example, B. Sample" />
            </Field>
            <Field label="Year">
              <input name="year" defaultValue={paper.year} inputMode="numeric" maxLength={4} placeholder="2025" />
            </Field>
            <Field label="Venue">
              <input name="venue" defaultValue={paper.venue} placeholder="Conference or journal" />
            </Field>
            <Field label="Link or DOI" wide>
              <input name="link" defaultValue={paper.link} placeholder="https://doi.org/…" />
            </Field>
            <Field label="PDF" wide group hint={doc ? "Choosing another file replaces it here; the old one stays in Documents." : "Optional. Kept in Documents, opens inside ApplyTrack."}>
              <div className="inline">
                {doc && (
                  <button type="button" onClick={() => app.view(doc)}>
                    <FileText /> {doc.filename}
                  </button>
                )}
                <label className="button">
                  <Upload /> {doc || file ? "Choose another file" : "Choose a file"}
                  <input type="file" aria-label="Paper file" accept={accept} onChange={(e) => {
                    const chosen = e.currentTarget.files?.[0];
                    e.currentTarget.value = "";
                    if (!chosen) return;
                    const bad = checkFile(chosen);
                    report(bad);
                    if (!bad) setFile(chosen);
                  }} />
                </label>
              </div>
              {file && <small className="muted">Saves {file.name} with this review</small>}
            </Field>
            <Field label="Professors" wide group>
              <LinkPicker label="Link a professor" options={profs} value={records} onChange={setRecords} />
            </Field>
            <Field label="Reading" group>
              <Segmented
                label="Reading status"
                value={status}
                onChange={setStatus}
                options={(["to_read", "reading", "done"] as const).map((s) => ({ value: s, label: statusNames[s] }))}
              />
            </Field>
            <Field label="Your rating" group>
              <Stars value={rating} onChange={setRating} />
            </Field>
          </div>
          <h3 className="formsec-title">Your review</h3>
          <div className="grid">
            {reviewFields.map((f) => (
              <Field key={f.key} label={f.label} hint={f.hint || undefined} wide>
                <textarea name={f.key} rows={f.key === "summary" || f.key === "notes" ? 4 : 3} defaultValue={String(paper[f.key])} maxLength={50000} />
              </Field>
            ))}
          </div>
          {paper.updated && <p className="muted small">Last changed {niceDate(utcDay(paper.updated))}</p>}
          {problem && <p role="alert" className="callout warn">{problem}</p>}
          <footer className="formfoot">
            {paper.id && (
              <Menu label="More actions for this paper" items={[{ label: "Delete review", danger: true, onClick: () => ask(true) }]} />
            )}
            <span className="grow" />
            <button type="button" onClick={onClose}>
              Cancel
            </button>
            <button className="primary" disabled={app.busy}>
              {paper.id ? "Save review" : "Add paper"}
            </button>
          </footer>
        </form>
      )}
    </Modal>
      <Modal open={asking} onClose={() => ask(false)} title="Delete this review?" label="Delete review">
        {paper && (
          <>
            <p>“{paper.title}” and your notes leave ApplyTrack. Its PDF stays in Documents. You get a few seconds to undo.</p>
            <footer className="formfoot">
              <button onClick={() => ask(false)}>Keep it</button>
              <button
                className="primary danger-fill"
                onClick={() => {
                  app.deleteLater(paper.id, paper.title, { kind: "Unpaper", id: paper.id });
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
