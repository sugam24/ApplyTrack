import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Eye, FolderOpen, Upload, Trash2, Link2 } from "lucide-react";
import type { Targets } from "./Planner";
export type Doc = {
  digest: string;
  filename: string;
  category: string;
  created: string;
  size: number;
  links: string[];
  path?: string | null;
};
export const kinds = [
  "CV",
  "Cover letter",
  "Statement of purpose",
  "Proposal",
  "Transcript",
  "Letter",
  "Offer",
  "Other",
];
export const accept = ".pdf,.docx,.doc,.odt,.txt,.md,.rtf,.png,.jpg,.jpeg";
/** Checks a chosen file before it is read. Returns a message, or "" if fine. */
export function checkFile(file: File) {
  if (!/[.](pdf|docx|doc|odt|txt|md|rtf|png|jpe?g)$/i.test(file.name))
    return "Choose a PDF, Word, ODT, text or image file.";
  if (!file.size) return "This file is empty.";
  if (file.size > 20971520) return "Files can be up to 20 MB.";
  return "";
}
/** Guesses the document type from its name, such as "Jane_CV.pdf". */
export function guessKind(name: string) {
  const n = name.toLowerCase();
  if (/cover/.test(n)) return "Cover letter";
  if (/\b(cv|resume|résumé)\b|_cv|cv_|-cv|cv-/.test(n)) return "CV";
  if (/transcript|marksheet/.test(n)) return "Transcript";
  if (/sop|statement/.test(n)) return "Statement of purpose";
  if (/proposal/.test(n)) return "Proposal";
  if (/offer/.test(n)) return "Offer";
  if (/recommend|reference|letter/.test(n)) return "Letter";
  return "";
}
export function encode(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}
export const size = (n: number) =>
  n < 1024 * 1024
    ? Math.max(1, Math.round(n / 1024)) + " KB"
    : (n / 1024 / 1024).toFixed(1) + " MB";
type Props = {
  docs: Doc[];
  targets: Targets;
  busy: boolean;
  folder?: string;
  run: (action: { kind: string; [key: string]: unknown }) => Promise<boolean>;
  view: (doc: Doc) => void;
};
function Links({
  targets,
  ids = [],
  label,
}: {
  targets: Targets;
  ids?: string[];
  label: string;
}) {
  const [filter, setFilter] = useState("");
  const shown = [...targets].filter(([, name]) =>
    name.toLowerCase().includes(filter.toLowerCase()),
  );
  return (
    <fieldset className="links">
      <legend>{label}</legend>
      {targets.size > 8 && (
        <input
          type="search"
          placeholder="Find a job or application"
          aria-label="Find a record to link"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      )}
      <div className="options">
        {shown.map(([id, name]) => (
          <label key={id} className="inline">
            <input
              type="checkbox"
              name="targets"
              value={id}
              defaultChecked={ids.includes(id)}
            />
            {name}
          </label>
        ))}
        {!targets.size && (
          <p>Add a job or academic application first, then link it here.</p>
        )}
      </div>
    </fieldset>
  );
}
export default function Vault({ docs, targets, busy, run, folder, view }: Props) {
  const [file, setFile] = useState<File>();
  const [category, setCategory] = useState("CV");
  const [note, message] = useState("");
  const [query, search] = useState("");
  const [type, only] = useState("");
  const [reading, read] = useState(false);
  const [linking, editLinks] = useState("");
  const [removing, confirmRemove] = useState("");
  function choose(next?: File) {
    setFile(next);
    message(next ? checkFile(next) : "");
    const guess = next && guessKind(next.name);
    if (guess) setCategory(guess);
  }
  const selected = docs.filter(
    (d) =>
      (!type || d.category === type) &&
      [d.category, d.filename, ...d.links.map((id) => targets.get(id))]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  return (
    <div className="vault">
      {folder && (
        <p className="folder">
          Each file is a normal file in{" "}
          <code>{folder}/Documents</code>, sorted into folders by type.
          <button
            onClick={() =>
              invoke("document_file", { digest: null, action: "folder" }).catch(
                (e) => message(String(e)),
              )
            }
          >
            <FolderOpen /> Open folder
          </button>
        </p>
      )}
      <section className="pad">
        <h2>Add a document</h2>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!file || reading) return;
            const problem = checkFile(file);
            if (problem) {
              message(problem);
              return;
            }
            const form = e.currentTarget,
              data = new FormData(form);
            read(true);
            try {
              if (
                await run({
                  kind: "Document",
                  filename: file.name,
                  category,
                  encoded: await encode(file),
                  targets: data.getAll("targets"),
                })
              ) {
                message(`Saved “${file.name}”.`);
                form.reset();
                setFile(undefined);
              }
            } catch {
              message("Unable to read this file.");
            } finally {
              read(false);
            }
          }}
        >
          <label
            className={"drop" + (file ? " chosen" : "")}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              choose(e.dataTransfer.files[0]);
            }}
          >
            <Upload />
            <b>{file ? file.name : "Drop a file here or click to choose"}</b>
            <small>
              {file
                ? size(file.size)
                : "PDF, Word, ODT, text or image · up to 20 MB"}
            </small>
            <input
              type="file"
              aria-label="Choose document"
              accept={accept}
              onChange={(e) => {
                choose(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
          <label>
            Document type
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {kinds.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          <Links targets={targets} label="Used for (optional)" />
          <button
            className="primary"
            disabled={!file || busy || reading || !!checkFile(file)}
          >
            {reading ? "Saving…" : "Save document"}
          </button>
          {note && <p role="status">{note}</p>}
        </form>
      </section>
      <h2>Your documents ({docs.length})</h2>
      <section>
        <div className="tools">
          <input
            type="search"
            placeholder="Search by file name or linked job"
            aria-label="Search documents"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <select
            aria-label="Filter by type"
            value={type}
            onChange={(e) => only(e.target.value)}
          >
            <option value="">All types</option>
            {kinds.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </div>
        {!selected.length && (
          <div className="empty">
            {docs.length
              ? "No documents match."
              : "No documents yet. Add your CV above."}
          </div>
        )}
        {selected.map((d) => (
          <article key={d.digest} className="doc">
            <header>
              <button
                className="link"
                title="View"
                onClick={() => view(d)}
              >
                <b>{d.filename}</b>
              </button>
              <div className="inline">
                <button onClick={() => view(d)}>
                  <Eye /> View
                </button>
                <button
                  disabled={busy}
                  onClick={() =>
                    editLinks(linking === d.digest ? "" : d.digest)
                  }
                  aria-expanded={linking === d.digest}
                >
                  <Link2 /> Linked to
                </button>
                <button
                  disabled={busy}
                  aria-label={"Remove " + d.filename}
                  title="Remove"
                  onClick={() => confirmRemove(d.digest)}
                >
                  <Trash2 />
                </button>
              </div>
            </header>
            <small>
              {d.category} · added {d.created.slice(0, 10)} · {size(d.size)}
            </small>
            <p>
              {d.links.map((id) => targets.get(id) ?? "Removed record").join(" · ") ||
                "Not linked to any job or application"}
            </p>
            {removing === d.digest && (
              <p role="alert" className="confirm">
                Remove “{d.filename}” from ApplyTrack? The file moves to your
                desktop Trash, so you can still get it back.{" "}
                <button
                  className="danger"
                  disabled={busy}
                  onClick={async () => {
                    if (await run({ kind: "Unfile", digest: d.digest }))
                      confirmRemove("");
                  }}
                >
                  Remove
                </button>
                <button onClick={() => confirmRemove("")}>Keep</button>
              </p>
            )}
            {linking === d.digest && (
              <form
                key={d.links.join()}
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (
                    await run({
                      kind: "Link",
                      digest: d.digest,
                      targets: new FormData(e.currentTarget).getAll("targets"),
                    })
                  )
                    editLinks("");
                }}
              >
                <Links ids={d.links} targets={targets} label="Linked to" />
                <div className="inline">
                  <button className="primary" disabled={busy}>
                    Save links
                  </button>
                  <button type="button" onClick={() => editLinks("")}>
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </article>
        ))}
      </section>
    </div>
  );
}
