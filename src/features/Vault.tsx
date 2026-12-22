import { useState } from "react";
import { KeywordSearch, matchKeywords, noKeywords, useRemembered, type Keywords } from "../ui/filters";
import { invoke } from "@tauri-apps/api/core";
import {
  Eye,
  FileText,
  FolderOpen,
  Link2,
  Plus,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import { utcDay, type Track, type TrackView } from "./status";
import { Modal, Select, niceDate, opts } from "../ui/controls";

export type Targets = Map<string, string>;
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
  "Paper",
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
  /** Which track a linked record belongs to. */
  trackOf?: (id: string) => Track | "";
  track?: TrackView;
  openRecord?: (id: string) => void;
};

/** Checkboxes for every job and application, grouped by track. */
function Links({
  targets,
  ids = [],
  trackOf,
  label,
}: {
  targets: Targets;
  ids?: string[];
  trackOf: (id: string) => Track | "";
  label: string;
}) {
  const [filter, setFilter] = useState("");
  const shown = [...targets].filter(([, name]) => name.toLowerCase().includes(filter.toLowerCase()));
  const sections: [string, [string, string][]][] = [
    ["Professional", shown.filter(([id]) => trackOf(id) === "professional")],
    ["Academics", shown.filter(([id]) => trackOf(id) === "academic")],
    ["Other", shown.filter(([id]) => !trackOf(id))],
  ];
  return (
    <fieldset className="links">
      <legend>{label}</legend>
      {targets.size > 6 && (
        <div className="searchbox small">
          <Search />
          <input
            type="search"
            placeholder="Find a job or application"
            aria-label="Find a record to link"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </div>
      )}
      <div className="linkgroups">
        {sections
          .filter(([, list]) => list.length)
          .map(([name, list]) => (
            <div key={name}>
              <small className="optgroup">{name}</small>
              {list.map(([id, text]) => (
                <label key={id} className="check">
                  <input type="checkbox" name="targets" value={id} defaultChecked={ids.includes(id)} />
                  {text}
                </label>
              ))}
            </div>
          ))}
        {!targets.size && <p className="muted">Add a job or academic application first, then link it here.</p>}
      </div>
    </fieldset>
  );
}

function AddDocument({ targets, busy, run, trackOf, onDone }: Props & { trackOf: (id: string) => Track | ""; onDone?: () => void }) {
  const [file, setFile] = useState<File>();
  const [category, setCategory] = useState("CV");
  const [note, message] = useState("");
  const [reading, read] = useState(false);
  function choose(next?: File) {
    setFile(next);
    message(next ? checkFile(next) : "");
    const guess = next && guessKind(next.name);
    if (guess) setCategory(guess);
  }
  return (
    <form
      className="adddoc"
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
            onDone?.();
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
        <small>{file ? size(file.size) : "PDF, Word, ODT, text or image · up to 20 MB"}</small>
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
      <label className="field">
        <span className="flabel">Document type</span>
        <Select value={category} onChange={setCategory} options={opts(kinds)} />
      </label>
      <Links targets={targets} trackOf={trackOf} label="Used for (optional)" />
      {note && <p role="status">{note}</p>}
      <footer className="formfoot">
        <button className="primary" disabled={!file || busy || reading || !!checkFile(file)}>
          {reading ? "Saving…" : "Save document"}
        </button>
      </footer>
    </form>
  );
}

const trackLabel: Record<string, string> = {
  professional: "Professional",
  academic: "Academics",
  none: "Not used yet",
};

export default function Vault(props: Props) {
  const { docs, targets, busy, run, folder, view } = props;
  const trackOf = props.trackOf ?? (() => "" as const);
  const track = props.track ?? "all";
  const [filters, setFilter] = useRemembered("documents", { kw: noKeywords as Keywords, type: "" });
  const { kw, type } = filters;
  const only = (v: string) => setFilter("type", v);
  const [adding, setAdding] = useState(false);
  const [linking, editLinks] = useState<Doc>();
  const [removing, confirmRemove] = useState("");
  const [note, message] = useState("");
  const tracksOf = (d: Doc) => {
    const set = new Set(d.links.map(trackOf).filter(Boolean));
    return set.size ? [...set] : ["none"];
  };
  const selected = docs.filter(
    (d) =>
      (!type || d.category === type) &&
      matchKeywords(kw, [d.category, d.filename, ...d.links.map((id) => targets.get(id))].join(" ")),
  );
  const order = track === "all" ? ["professional", "academic", "none"] : [track, "none"];
  const sections = order
    .map((t) => [t, selected.filter((d) => tracksOf(d).includes(t))] as const)
    .filter(([t, list]) => list.length || (t !== "none" && track !== "all"));
  return (
    <div className="vault">
      <div className="toolbar">
        <KeywordSearch
          label="Search documents"
          placeholder="Search by file name or where it was used · Enter adds another keyword"
          value={kw}
          onChange={(k) => setFilter("kw", k)}
        />
        <Select
          compact
          label="Filter by type"
          value={type}
          onChange={only}
          options={[{ value: "", label: "All types" }, ...opts(kinds)]}
        />
        <button id="add-record" className="primary" disabled={busy} onClick={() => setAdding(true)}>
          <Plus /> Add document
        </button>
      </div>
      {folder && (
        <p className="folder">
          Files live as normal files in <code>{folder}/Documents</code>.
          <button
            className="link"
            onClick={() =>
              invoke("document_file", { digest: null, action: "folder" }).catch((e) => message(String(e)))
            }
          >
            <FolderOpen /> Open folder
          </button>
        </p>
      )}
      {note && <p role="status">{note}</p>}
      {!docs.length && (
        <div className="empty">
          <FileText />
          <h2>No documents yet</h2>
          <p>Add your CV, cover letters, statements of purpose and transcripts. Then link each one to where you used it.</p>
          <AddDocument {...props} trackOf={trackOf} />
        </div>
      )}
      {docs.length > 0 && !selected.length && <div className="empty">No documents match.</div>}
      {docs.length > 0 &&
        sections.map(([t, list]) => (
          <section key={t} className="docsection">
            <h2>
              {trackLabel[t]} <small>{list.length}</small>
            </h2>
            {!list.length && <p className="muted">No documents used for {trackLabel[t].toLowerCase()} yet.</p>}
            <div className="doccards">
              {list.map((d) => {
                const used = d.links.filter((id) => t === "none" || trackOf(id) === t || !trackOf(id));
                return (
                  <article key={d.digest} className="doc">
                    <header>
                      <span className={"docicon c-" + d.category.toLowerCase().replace(/\W+/g, "-")}>
                        <FileText />
                      </span>
                      <div>
                        <button className="link name" title={"View " + d.filename} onClick={() => view(d)}>
                          {d.filename}
                        </button>
                        <small>
                          {d.category} · {size(d.size)} · added {niceDate(utcDay(d.created))}
                        </small>
                      </div>
                    </header>
                    <div className="usedfor">
                      <span className="k">Used for</span>
                      {used.length ? (
                        used.map((id) => (
                          <button
                            key={id}
                            className={"usechip " + (trackOf(id) || "")}
                            disabled={!props.openRecord}
                            onClick={() => props.openRecord?.(id)}
                          >
                            {targets.get(id) ?? "Removed record"}
                          </button>
                        ))
                      ) : (
                        <span className="muted">Not linked to any job or application</span>
                      )}
                    </div>
                    <footer>
                      <button onClick={() => view(d)}>
                        <Eye /> View
                      </button>
                      <button disabled={busy} onClick={() => editLinks(d)}>
                        <Link2 /> Used for…
                      </button>
                      <button
                        className="icon"
                        disabled={busy}
                        aria-label={"Remove " + d.filename}
                        title="Remove"
                        onClick={() => confirmRemove(t + d.digest)}
                      >
                        <Trash2 />
                      </button>
                    </footer>
                    {removing === t + d.digest && (
                      <p role="alert" className="callout warn">
                        Remove “{d.filename}” from ApplyTrack? The file moves to your desktop Trash, so you can still get it back.
                        <span className="inline">
                          <button
                            className="danger"
                            disabled={busy}
                            onClick={async () => {
                              if (await run({ kind: "Unfile", digest: d.digest })) confirmRemove("");
                            }}
                          >
                            Remove
                          </button>
                          <button onClick={() => confirmRemove("")}>Keep</button>
                        </span>
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          </section>
        ))}
      <Modal open={adding} onClose={() => setAdding(false)} busy={busy} title="Add a document">
        {adding && <AddDocument {...props} trackOf={trackOf} onDone={() => setAdding(false)} />}
      </Modal>
      <Modal open={!!linking} onClose={() => editLinks(undefined)} busy={busy} title={linking ? "Where “" + linking.filename + "” was used" : ""} label="Used for">
        {linking && (
          <form
            key={linking.digest}
            onSubmit={async (e) => {
              e.preventDefault();
              if (
                await run({
                  kind: "Link",
                  digest: linking.digest,
                  targets: new FormData(e.currentTarget).getAll("targets"),
                })
              )
                editLinks(undefined);
            }}
          >
            <Links ids={linking.links} targets={targets} trackOf={trackOf} label="Tick every job or application it was sent with" />
            <footer className="formfoot">
              <button type="button" onClick={() => editLinks(undefined)}>
                Cancel
              </button>
              <button className="primary" disabled={busy}>
                Save
              </button>
            </footer>
          </form>
        )}
      </Modal>
    </div>
  );
}
