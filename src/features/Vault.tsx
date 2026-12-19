import { useState } from "react";
import type { Targets } from "./Planner";
export type Doc = {
  digest: string;
  filename: string;
  category: string;
  created: string;
  size: number;
  links: string[];
};
type Props = {
  docs: Doc[];
  targets: Targets;
  busy: boolean;
  run: (action: { kind: string; [key: string]: unknown }) => Promise<boolean>;
};
function Links({ targets, ids = [] }: { targets: Targets; ids?: string[] }) {
  return (
    <details>
      <summary>Link records ({ids.length} saved)</summary>
      <div className="options">
        {[...targets].map(([id, name]) => (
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
          <p>Add jobs or academic records to link a document.</p>
        )}
      </div>
    </details>
  );
}
function encode(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}
export default function Vault({ docs, targets, busy, run }: Props) {
  const [file, set] = useState<File>();
  const [note, message] = useState("");
  const [query, search] = useState("");
  const [reading, read] = useState(false);
  const selected = docs.filter((d) =>
    [d.category, d.filename, ...d.links.map((id) => targets.get(id))]
      .join(" ")
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  return (
    <div className="vault">
      <section className="pad">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!file || reading) return;
            if (
              !file.size ||
              file.size > 20971520 ||
              !/[.](pdf|png|jpe?g|txt|docx|odt)$/i.test(file.name)
            ) {
              message("Choose a supported, nonempty file up to 20 MB.");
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
                  category: data.get("category"),
                  encoded: await encode(file),
                  targets: data.getAll("targets"),
                })
              ) {
                message(
                  "Document saved. Identical files share one copy and keep existing links.",
                );
                form.reset();
                set(undefined);
              }
            } catch {
              message("Unable to read this file.");
            } finally {
              read(false);
            }
          }}
        >
          <div
            className="drop"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              set(e.dataTransfer.files[0]);
              message("");
            }}
          >
            <b>{file?.name || "Drop a document here"}</b>
            <input
              type="file"
              aria-label="Select document"
              accept=".pdf,.txt,.docx,.odt,.png,.jpg,.jpeg"
              onChange={(e) => {
                set(e.target.files?.[0]);
                e.target.value = "";
                message("");
              }}
            />
            <small>PDF, Word (.docx), ODT, text or image · 20 MB maximum</small>
          </div>
          <label>
            Document type
            <select name="category">
              {[
                "CV",
                "Cover letter",
                "Statement of purpose",
                "Proposal",
                "Transcript",
                "Letter",
                "Offer",
                "Other",
              ].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          <Links targets={targets} />
          <button className="primary" disabled={!file || busy || reading}>
            Import encrypted copy
          </button>
          {note && <p role="status">{note}</p>}
        </form>
      </section>
      <h2>Saved versions</h2>
      <p>
        Open trusted files only. The system viewer receives a temporary
        unencrypted copy for five minutes or until ApplyTrack closes. The viewer
        may retain its own history.
      </p>
      <section>
        <div className="tools">
          <input
            type="search"
            placeholder="Search by file, type or linked record"
            aria-label="Search documents"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </div>
        {!selected.length && (
          <div className="empty">No documents in this view.</div>
        )}
        {selected.map((d) => (
          <article key={d.digest}>
            <header>
              <b>{d.filename}</b>
              <button
                disabled={busy}
                onClick={() => run({ kind: "View", digest: d.digest })}
              >
                Open
              </button>
            </header>
            <small>
              {d.category} · {d.created} UTC · {Math.ceil(d.size / 1024)} KB ·{" "}
              {d.digest.slice(0, 12)}
            </small>
            <p>
              {d.links.map((id) => targets.get(id)).join(" · ") || "Unlinked"}
            </p>
            <form
              key={d.links.join()}
              onSubmit={(e) => {
                e.preventDefault();
                void run({
                  kind: "Link",
                  digest: d.digest,
                  targets: new FormData(e.currentTarget).getAll("targets"),
                });
              }}
            >
              <Links ids={d.links} targets={targets} />
              <button disabled={busy}>Save links</button>
            </form>
          </article>
        ))}
      </section>
    </div>
  );
}
