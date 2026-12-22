/* "Your CVs": the general CVs the person keeps up to date (Data engineering,
   AI/ML, Research…). Replace adds a new version; every earlier one stays, and
   records keep pointing at the exact file that was sent. */
import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Eye, FileText, FolderOpen, History, Plus, Upload } from "lucide-react";
import { useApp } from "../app/context";
import { Field, Menu, Modal, Segmented, niceDate } from "../ui/controls";
import { accept, checkFile, encode, size, type Doc } from "./Vault";
import { ago, currentOf, daysSince, localDay, trackNames, type Cv } from "./cvs";

const blank = (): Cv => ({ id: "", name: "", track: "professional", versions: [] });

export default function CvLibrary() {
  const app = useApp();
  const { busy, docs, hidden } = app;
  const cvs = app.cvs.cvs.filter((c) => !hidden.has(c.id));
  const [editing, edit] = useState<Cv | null>(null);
  const [history, showHistory] = useState<string>("");
  const [asking, ask] = useState<Cv | null>(null);
  const [note, setNote] = useState("");
  const docOf = (digest?: string) => docs.find((d) => d.digest === digest);
  async function replace(cv: Cv, file?: File) {
    if (!file) return;
    const problem = checkFile(file);
    if (problem) return setNote(problem);
    setNote("");
    if (await app.run({ kind: "CvFile", id: cv.id, filename: file.name, encoded: await encode(file) }))
      app.notify(`${cv.name}: new version saved. Earlier versions are kept.`);
  }
  const viewing = app.cvs.cvs.find((c) => c.id === history);
  return (
    <section className="cvlib" aria-label="Your CVs">
      <header className="cvhead">
        <div>
          <h2>Your CVs</h2>
          <p className="muted">
            General CVs you keep up to date, such as Data engineering or Research. Replace one when you update it: every
            earlier version stays, and each application keeps the exact file you sent.
          </p>
        </div>
        <button disabled={busy} onClick={() => edit(blank())}>
          <Plus /> Add a CV
        </button>
      </header>
      {note && <p role="alert" className="callout warn">{note}</p>}
      {cvs.length ? (
        <div className="cvcards">
          {cvs.map((cv) => {
            const now = currentOf(cv);
            const doc = docOf(now?.digest);
            const used = new Set(cv.versions.flatMap((v) => docOf(v.digest)?.links ?? [])).size;
            const old = now && daysSince(now.added, app.now) > 45;
            return (
              <article key={cv.id} className="cvcard">
                <header>
                  <span className="docicon c-cv">
                    <FileText />
                  </span>
                  <div className="grow">
                    <h3>{cv.name}</h3>
                    <small className="muted">{trackNames[cv.track]}</small>
                  </div>
                  <Menu
                    label={"Actions for " + cv.name}
                    disabled={busy}
                    items={[
                      { label: "Rename or change use", onClick: () => edit(cv) },
                      { label: "Remove from Your CVs", danger: true, onClick: () => ask(cv) },
                    ]}
                  />
                </header>
                {now && doc ? (
                  <>
                    <button className="link name" title={"View " + doc.filename} onClick={() => app.view(doc)}>
                      {doc.filename}
                    </button>
                    <p className={"small " + (old ? "warnText" : "muted")}>
                      Updated {ago(now.added, app.now)} · {size(doc.size)} · {cv.versions.length} version{cv.versions.length === 1 ? "" : "s"}
                      {used ? ` · sent with ${used} application${used === 1 ? "" : "s"}` : ""}
                    </p>
                  </>
                ) : (
                  <p className="muted small">No file yet.</p>
                )}
                <footer>
                  <label className={"button primary" + (busy ? " disabled" : "")}>
                    <Upload /> {now ? "Replace" : "Add the file"}
                    <input
                      type="file"
                      accept={accept}
                      disabled={busy}
                      aria-label={"Replace " + cv.name}
                      onChange={(e) => {
                        const f = e.currentTarget.files?.[0];
                        e.currentTarget.value = "";
                        void replace(cv, f);
                      }}
                    />
                  </label>
                  {doc && (
                    <button onClick={() => app.view(doc)}>
                      <Eye /> View
                    </button>
                  )}
                  {cv.versions.length > 0 && (
                    <button onClick={() => showHistory(cv.id)}>
                      <History /> Versions
                    </button>
                  )}
                  {doc && (
                    <button
                      className="icon"
                      aria-label={"Show " + cv.name + " in folder"}
                      title="Show in folder"
                      onClick={() => invoke("document_file", { digest: doc.digest, action: "reveal" }).catch((e) => setNote(String(e)))}
                    >
                      <FolderOpen />
                    </button>
                  )}
                </footer>
              </article>
            );
          })}
        </div>
      ) : (
        <p className="muted cvempty">
          No CVs yet. Add one for each kind of role you apply for, such as “Data engineering”, “AI/ML” or “Research”.
        </p>
      )}
      <CvForm cv={editing} onClose={() => edit(null)} />
      <Modal open={!!viewing} onClose={() => showHistory("")} wide title={viewing ? viewing.name + ": versions" : ""} label="CV versions">
        {viewing && <Versions cv={viewing} docs={docs} />}
      </Modal>
      <Modal open={!!asking} onClose={() => ask(null)} title="Remove this CV?" label="Remove CV">
        {asking && (
          <>
            <p>
              “{asking.name}” leaves Your CVs. Its {asking.versions.length} file{asking.versions.length === 1 ? "" : "s"} stay in
              Documents and with the applications they were sent with. You get a few seconds to undo.
            </p>
            <footer className="formfoot">
              <button onClick={() => ask(null)}>Keep it</button>
              <button
                className="primary danger-fill"
                onClick={() => {
                  app.deleteLater(asking.id, asking.name, { kind: "Uncv", id: asking.id });
                  ask(null);
                }}
              >
                Remove
              </button>
            </footer>
          </>
        )}
      </Modal>
    </section>
  );
}

function Versions({ cv, docs }: { cv: Cv; docs: Doc[] }) {
  const app = useApp();
  return (
    <ol className="cvversions">
      {cv.versions.map((v, i) => {
        const doc = docs.find((d) => d.digest === v.digest);
        return (
          <li key={v.digest} className={i === 0 ? "current" : ""}>
            <div className="grow">
              <b>{doc?.filename ?? "File removed"}</b> {i === 0 && <span className="pill">current</span>}
              <small className="muted">
                Added {niceDate(localDay(v.added))} ({ago(v.added, app.now)})
                {doc?.links.length ? ` · sent with ${doc.links.map((id) => app.targets.get(id) ?? "a removed record").join(", ")}` : ""}
              </small>
            </div>
            {doc && (
              <button onClick={() => app.view(doc)}>
                <Eye /> View
              </button>
            )}
            {i > 0 && (
              <button disabled={app.busy} onClick={() => void app.run({ kind: "CvCurrent", id: cv.id, digest: v.digest })}>
                Make current
              </button>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function CvForm({ cv, onClose }: { cv: Cv | null; onClose: () => void }) {
  const app = useApp();
  const [track, setTrack] = useState<Cv["track"]>("professional");
  const [problem, report] = useState("");
  const [seen, setSeen] = useState<Cv | null>(null);
  const [picked, setPicked] = useState("");
  if (cv !== seen) {
    setSeen(cv);
    setPicked("");
    setTrack(cv?.track ?? "professional");
    report("");
  }
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!cv) return;
    const data = new FormData(e.currentTarget);
    const name = String(data.get("name") ?? "").trim();
    if (!name) return report("Give the CV a name, such as “Data engineering”.");
    const file = data.get("file");
    const chosen = file instanceof File && file.size ? file : null;
    if (chosen) {
      const bad = checkFile(chosen);
      if (bad) return report(bad);
    }
    const ok = await app.run({
      kind: "Cv",
      cv: { ...cv, name, track, versions: [] },
      filename: chosen?.name ?? null,
      encoded: chosen ? await encode(chosen) : null,
    });
    if (ok) onClose();
  }
  return (
    <Modal open={!!cv} onClose={onClose} busy={app.busy} title={cv?.id ? "Rename CV" : "Add a CV"} label="CV">
      {cv && (
        <form className="recordform" onSubmit={submit} onChange={() => report("")}>
          <div className="grid">
            <Field label="Name" wide>
              <input name="name" defaultValue={cv.name} maxLength={120} placeholder="Data engineering" autoFocus />
            </Field>
            <Field label="Used for" group>
              <Segmented
                label="Used for"
                value={track}
                onChange={setTrack}
                options={[
                  { value: "professional", label: "Jobs" },
                  { value: "academic", label: "Academic" },
                  { value: "both", label: "Both" },
                ]}
              />
            </Field>
            {!cv.id && (
              <Field label="File" group hint="PDF, Word or ODT. You can also add it later with Replace." wide>
                <div className="inline">
                  <label className="button">
                    <Upload /> {picked ? "Choose another file" : "Choose a file"}
                    <input name="file" type="file" aria-label="CV file" accept={accept} onChange={(e) => setPicked(e.currentTarget.files?.[0]?.name ?? "")} />
                  </label>
                  {picked && <span className="muted">{picked}</span>}
                </div>
              </Field>
            )}
          </div>
          {problem && <p role="alert" className="callout danger">{problem}</p>}
          <footer className="formfoot">
            <button type="button" onClick={onClose}>
              Cancel
            </button>
            <button className="primary" disabled={app.busy}>
              {cv.id ? "Save" : "Add CV"}
            </button>
          </footer>
        </form>
      )}
    </Modal>
  );
}
