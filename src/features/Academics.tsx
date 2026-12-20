import { useState, useRef } from "react";
import { Plus, Search, X, GraduationCap, Eye, Paperclip } from "lucide-react";
import config from "./academics.json";
import { accept, checkFile, size, type Doc } from "./Vault";

/** Files to attach or detach when an academic record is saved. */
export type FileChanges = { upload: File[]; attach: string[]; detach: string[] };

type Kind = keyof typeof config;
const names: Record<Kind, string> = {
  University: "Universities",
  Professor: "Professors",
  PhD: "PhD applications",
  Scholarship: "Scholarships",
};
const singular: Record<Kind, string> = {
  University: "university",
  Professor: "professor",
  PhD: "PhD application",
  Scholarship: "scholarship",
};
const choices: Record<string, string[]> = {
  "Award type": ["Scholarship", "RA", "TA", "GA", "Fellowship", "Waiver"],
  Priority: ["Normal", "High", "Low"],
  "Match rating": ["Unrated", "1", "2", "3", "4", "5"],
  ...Object.fromEntries(
    [
      "Funding",
      "Accepting students",
      "International applicants",
      "Fee waiver",
    ].map((k) => [k, ["Unknown", "Yes", "No"]]),
  ),
};
type Body = {
  fields: Record<string, string>;
  checklist: { text: string; done: boolean }[];
  contacts: { date: string; direction: string; notes: string }[];
  recommenders: {
    name: string;
    invited: string;
    submitted: string;
    received: string;
    reminder: string;
  }[];
};
export type Academic = {
  id: string;
  name: string;
  kind: Kind;
  status: string;
  archived: boolean;
  links: string[];
  body: Body;
};
function create(kind: Kind): Academic {
  return {
    kind,
    name: "",
    id: crypto.randomUUID(),
    status: config[kind].stages[0],
    links: [],
    archived: false,
    body: {
      fields: Object.fromEntries(
        config[kind].fields
          .filter((f) => choices[f])
          .map((f) => [f, choices[f][0]]),
      ),
      checklist: [],
      contacts: [],
      recommenders: [],
    },
  };
}
type Props = {
  entries: Academic[];
  busy: boolean;
  save: (entry: Academic, files?: FileChanges) => Promise<boolean>;
  notice: string;
  docs?: Doc[];
  view?: (doc: Doc) => void;
};

/** Real file attachments for a professor, application or scholarship. */
function Files({
  id,
  docs,
  view,
  changes,
  setChanges,
}: {
  id: string;
  docs: Doc[];
  view?: (doc: Doc) => void;
  changes: FileChanges;
  setChanges: (c: FileChanges) => void;
}) {
  const [problem, report] = useState("");
  const linked = docs.filter(
    (d) =>
      (d.links.includes(id) && !changes.detach.includes(d.digest)) ||
      changes.attach.includes(d.digest),
  );
  const others = docs.filter((d) => !linked.includes(d));
  return (
    <>
      <h3>Files</h3>
      {linked.map((d) => (
        <div className="inline" key={d.digest}>
          {view ? (
            <button type="button" className="link" onClick={() => view(d)}>
              <Eye /> {d.filename}
            </button>
          ) : (
            d.filename
          )}
          <small>{d.category}</small>
          <button
            type="button"
            aria-label={"Detach " + d.filename}
            onClick={() =>
              setChanges({
                ...changes,
                attach: changes.attach.filter((x) => x !== d.digest),
                detach: d.links.includes(id)
                  ? [...changes.detach, d.digest]
                  : changes.detach,
              })
            }
          >
            <X />
          </button>
        </div>
      ))}
      {changes.upload.map((f, i) => (
        <div className="inline" key={f.name + i}>
          <span>
            New: <b>{f.name}</b> ({size(f.size)})
          </span>
          <button
            type="button"
            aria-label={"Remove " + f.name}
            onClick={() =>
              setChanges({
                ...changes,
                upload: changes.upload.filter((_, n) => n !== i),
              })
            }
          >
            <X />
          </button>
        </div>
      ))}
      <div className="inline">
        {others.length > 0 && (
          <select
            aria-label="Attach a saved document"
            value=""
            onChange={(e) =>
              e.target.value &&
              setChanges({
                ...changes,
                attach: [...changes.attach, e.target.value],
                detach: changes.detach.filter((x) => x !== e.target.value),
              })
            }
          >
            <option value="">Attach a saved document…</option>
            {others.map((d) => (
              <option key={d.digest} value={d.digest}>
                {d.filename} · {d.category}
              </option>
            ))}
          </select>
        )}
        <label className="button">
          <Paperclip /> Upload a file
          <input
            type="file"
            accept={accept}
            aria-label="Upload a file for this record"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              const error = checkFile(file);
              report(error);
              if (!error)
                setChanges({ ...changes, upload: [...changes.upload, file] });
            }}
          />
        </label>
      </div>
      {problem && <p role="alert">{problem}</p>}
    </>
  );
}

const fieldType = (key: string) =>
  /deadline$|^Next follow-up$|^Opening date$|^Submitted on$|^Expected result$/i.test(
    key,
  )
    ? "date"
    : /URL$|Website/.test(key)
      ? "url"
      : "text";
const caption = (entry: Academic) =>
  [
    entry.name,
    entry.body.fields.Intake || entry.body.fields.Cycle,
    entry.archived ? "Archived" : "",
  ]
    .filter(Boolean)
    .join(" · ");
function Editor(props: { initial: Academic } & Props) {
  const { initial, entries, save, notice, busy } = props;
  const [draft, set] = useState(initial);
  const [changes, setChanges] = useState<FileChanges>({
    upload: [],
    attach: [],
    detach: [],
  });
  const { kind, body, links } = draft;
  const spec = config[kind];
  function patch(values: Partial<Body>) {
    set({ ...draft, body: { ...body, ...values } });
  }
  const universityIds = entries
    .filter((a) => a.kind === "University")
    .map((a) => a.id);
  const university = links.find((id) => universityIds.includes(id));
  function selectTarget(id: string, checked: boolean) {
    set({
      ...draft,
      links: checked ? [...links, id] : links.filter((x) => x !== id),
    });
  }
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!busy) await save({ ...draft, name: draft.name.trim() }, changes);
      }}
    >
      <fieldset disabled={busy}>
        <div className="grid">
          <label>
            {spec.label}
            <input
              autoFocus
              required
              pattern=".*\S.*"
              maxLength={250}
              value={draft.name}
              onChange={(e) => set({ ...draft, name: e.target.value })}
            />
          </label>
          <label>
            Stage
            <select
              value={draft.status}
              onChange={(e) => set({ ...draft, status: e.target.value })}
            >
              {spec.stages.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          {kind !== "University" && (
            <label>
              University{kind !== "PhD" ? " (optional)" : ""}
              <select
                required={kind === "PhD"}
                value={university || ""}
                onChange={(e) =>
                  set({
                    ...draft,
                    links: [
                      ...links.filter((id) => !universityIds.includes(id)),
                      e.target.value,
                    ].filter(Boolean),
                  })
                }
              >
                <option value="">
                  {kind === "PhD" ? "Select a university" : "None"}
                </option>
                {entries
                  .filter(
                    (a) =>
                      a.kind === "University" &&
                      (!a.archived || a.id === university),
                  )
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {caption(a)}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {spec.fields.map((key) => {
            const value = body.fields[key] || "";
            // Files are real attachments below. An older typed note stays readable.
            if (key === "Documents")
              return value ? (
                <p key={key} className="legacy">
                  Earlier note about documents: {value}
                </p>
              ) : null;
            const onChange = (
              e: React.ChangeEvent<
                HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
              >,
            ) => patch({ fields: { ...body.fields, [key]: e.target.value } });
            return (
              <label key={key}>
                {key}
                {choices[key] ? (
                  <select value={value} onChange={onChange}>
                    {choices[key].map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                ) : [
                    "Notes",
                    "Documents",
                    "Research areas",
                    "Eligibility",
                  ].includes(key) ? (
                  <textarea value={value} onChange={onChange} rows={2} />
                ) : (
                  <input
                    type={fieldType(key)}
                    pattern={
                      fieldType(key) === "url" ? "https?://.+" : undefined
                    }
                    value={value}
                    onChange={onChange}
                  />
                )}
              </label>
            );
          })}
        </div>
        {(spec.links as Kind[])
          .filter((k) => k !== "University")
          .map((k) => {
            const options = entries.filter(
              (a) => a.kind === k && (!a.archived || links.includes(a.id)),
            );
            return (
              <div key={k}>
                <h3>
                  Linked {names[k].replace("Professors", "professors")}{" "}
                  (optional)
                </h3>
                {options.length === 0 ? (
                  <p>
                    No {names[k].toLowerCase()} yet. You can link them later.
                  </p>
                ) : (
                  <div className="options">
                    {options.map((a) => (
                      <label className="inline" key={a.id}>
                        <input
                          type="checkbox"
                          checked={links.includes(a.id)}
                          onChange={(e) => selectTarget(a.id, e.target.checked)}
                        />
                        {caption(a)}{" "}
                        {
                          entries.find(
                            (u) =>
                              u.kind === "University" && a.links.includes(u.id),
                          )?.name
                        }
                      </label>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        {kind === "Professor" && (
          <>
            <h3>Communication log</h3>
            {body.contacts.map((c, i) => {
              const update = (v: Partial<typeof c>) =>
                patch({
                  contacts: body.contacts.map((x, n) =>
                    n === i ? { ...x, ...v } : x,
                  ),
                });
              return (
                <div key={i} className="entry">
                  <div className="grid">
                    <label>
                      Contact date
                      <input
                        required
                        type="date"
                        value={c.date}
                        onChange={(e) => update({ date: e.target.value })}
                      />
                    </label>
                    <label>
                      Contact type
                      <select
                        value={c.direction}
                        onChange={(e) => update({ direction: e.target.value })}
                      >
                        {[
                          "Sent",
                          "Reply",
                          "Meeting",
                          "Bounce",
                          "Vacation reply",
                        ].map((v) => (
                          <option key={v}>{v}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <label>
                    Summary
                    <input
                      value={c.notes}
                      onChange={(e) => update({ notes: e.target.value })}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      patch({
                        contacts: body.contacts.filter((_, n) => i !== n),
                      })
                    }
                  >
                    Remove contact entry
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              onClick={() =>
                patch({
                  contacts: [
                    ...body.contacts,
                    { date: "", direction: "Sent", notes: "" },
                  ],
                })
              }
            >
              + Log communication
            </button>
          </>
        )}
        {kind === "PhD" && (
          <>
            <h3>Recommendations</h3>
            {body.recommenders.map((r, i) => (
              <div className="entry" key={i}>
                <div className="grid">
                  {(
                    [
                      "name",
                      "invited",
                      "submitted",
                      "received",
                      "reminder",
                    ] as const
                  ).map((k) => (
                    <label key={k}>
                      {k === "name"
                        ? "Recommender"
                        : k[0].toUpperCase() + k.slice(1)}
                      <input
                        required={k === "name"}
                        pattern={k === "name" ? ".*\\S.*" : undefined}
                        type={k === "name" ? "text" : "date"}
                        value={r[k]}
                        onChange={(e) =>
                          patch({
                            recommenders: body.recommenders.map((x, n) =>
                              n === i ? { ...x, [k]: e.target.value } : x,
                            ),
                          })
                        }
                      />
                    </label>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    patch({
                      recommenders: body.recommenders.filter((_, n) => i !== n),
                    })
                  }
                >
                  Remove recommender
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() =>
                patch({
                  recommenders: [
                    ...body.recommenders,
                    {
                      name: "",
                      invited: "",
                      submitted: "",
                      received: "",
                      reminder: "",
                    },
                  ],
                })
              }
            >
              + Add recommender
            </button>
          </>
        )}
        {props.docs && (
          <Files
            id={draft.id}
            docs={props.docs}
            view={props.view}
            changes={changes}
            setChanges={setChanges}
          />
        )}
        <h3>Checklist</h3>
        {body.checklist.map((item, i) => {
          const change = (v: Partial<typeof item>) =>
            patch({
              checklist: body.checklist.map((x, n) =>
                i === n ? { ...x, ...v } : x,
              ),
            });
          return (
            <div className="inline" key={i}>
              <input
                aria-label={"Complete item " + (i + 1)}
                type="checkbox"
                checked={item.done}
                onChange={(e) => change({ done: e.target.checked })}
              />
              <input
                required
                pattern=".*\S.*"
                aria-label={"Item " + (i + 1)}
                value={item.text}
                onChange={(e) => change({ text: e.target.value })}
              />
              <button
                type="button"
                aria-label={"Remove item " + (i + 1)}
                onClick={() =>
                  patch({ checklist: body.checklist.filter((_, n) => i !== n) })
                }
              >
                <X />
              </button>
            </div>
          );
        })}
        <button
          type="button"
          onClick={() =>
            patch({ checklist: [...body.checklist, { text: "", done: false }] })
          }
        >
          + Add checklist item
        </button>
      </fieldset>
      {notice && <p role="alert">{notice}</p>}
      <footer>
        <button disabled={busy} className="primary">
          Save {singular[kind]}
        </button>
      </footer>
    </form>
  );
}

export default function Academics(props: Props & { focusRecord?: Academic }) {
  const { entries, busy, save } = props;
  const [kind, select] = useState<Kind>(
    props.focusRecord?.kind ?? "University",
  );
  const [draft, edit] = useState<Academic>();
  const [query, search] = useState(props.focusRecord?.name ?? "");
  const [archive, archived] = useState(false);
  const [status, filter] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  function open(entry: Academic) {
    edit(entry);
    dialog.current?.showModal();
    dialog.current?.scrollTo?.(0, 0);
  }
  const links = new Map(entries.map((a) => [a.id, a]));
  const byKind = entries.filter(
    (a) => a.kind === kind && a.archived === archive,
  );
  const shown = byKind.filter(
    (a) =>
      (!status || a.status === status) &&
      [
        a.name,
        ...a.links.map((id) => links.get(id)?.name),
        ...Object.values(a.body.fields),
      ]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase().trim()),
  );
  function tab(k: Kind) {
    select(k);
    filter("");
    search("");
    archived(false);
  }
  return (
    <div className="academic">
      <nav>
        {(Object.keys(names) as Kind[]).map((k) => (
          <button
            key={k}
            aria-current={kind === k ? "page" : undefined}
            onClick={() => tab(k)}
          >
            {names[k]} ·{" "}
            {entries.filter((a) => a.kind === k && !a.archived).length}
          </button>
        ))}
      </nav>
      <header>
        <h2>{names[kind]}</h2>
        <button
          id="add-academic"
          disabled={busy}
          className="primary"
          onClick={() => open(create(kind))}
        >
          <Plus />
          Add {singular[kind]}
        </button>
      </header>
      <section>
        <div className="tools">
          <Search />
          <input
            id="search-academic"
            type="search"
            aria-label="Search academic records"
            placeholder="Search records or linked names"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <select
            aria-label="Filter stage"
            value={status}
            onChange={(e) => filter(e.target.value)}
          >
            <option value="">All stages</option>
            {config[kind].stages.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <label className="inline">
            <input
              type="checkbox"
              checked={archive}
              onChange={(e) => archived(e.target.checked)}
            />
            Archived
          </label>
        </div>
        {!shown.length && (
          <div className="empty">
            <GraduationCap />
            <h2>
              {byKind.length
                ? "No matching records"
                : archive
                  ? "Archive is empty"
                  : "No " + names[kind].toLowerCase() + " yet"}
            </h2>
            {!archive && !byKind.length && (
              <p>
                {kind === "Scholarship"
                  ? "Track an award independently or link it to a program."
                  : kind === "PhD"
                    ? "Add a university first, then link professors and track requirements."
                    : kind === "University"
                      ? "Start with a university to connect programs and faculty."
                      : "Keep outreach, responses and funding separate."}
              </p>
            )}
          </div>
        )}
        {shown.map((a) => {
          const { fields, contacts, checklist } = a.body;
          const related = entries.filter(
            (b) => a.links.includes(b.id) || b.links.includes(a.id),
          );
          const last = contacts
            .filter((c) => c.direction === "Reply")
            .map((c) => c.date)
            .sort()
            .at(-1);
          return (
            <article key={a.id}>
              <header>
                <div>
                  <b>{a.name}</b>
                  <small>
                    {[
                      fields.Department,
                      fields.Intake,
                      fields.Sponsor,
                      fields.Cycle,
                      fields.Country,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </div>
                <span>{a.status}</span>
              </header>
              {a.kind === "Professor" && (
                <p>
                  {contacts.filter((c) => c.direction === "Sent").length}{" "}
                  attempts · Last reply {last || "—"} · Follow-up{" "}
                  {fields["Next follow-up"] || "—"} · Funding{" "}
                  {fields.Funding || "Unknown"}
                </p>
              )}
              {(fields.Deadline || fields["Submission deadline"]) && (
                <p>
                  Deadline {fields.Deadline || fields["Submission deadline"]}
                </p>
              )}
              {related.length > 0 && (
                <div className="relations">
                  {related.map((b) => (
                    <button key={b.id} onClick={() => open(b)}>
                      {caption(b)}
                    </button>
                  ))}
                </div>
              )}
              {checklist.length > 0 && (
                <details>
                  <summary>
                    Checklist · {checklist.filter((i) => i.done).length}/
                    {checklist.length} complete
                  </summary>
                  {checklist.map((item, i) => (
                    <label key={i} className="inline">
                      <input
                        disabled={busy}
                        type="checkbox"
                        checked={item.done}
                        onChange={() =>
                          save({
                            ...a,
                            body: {
                              ...a.body,
                              checklist: checklist.map((v, n) =>
                                i === n ? { ...v, done: !v.done } : v,
                              ),
                            },
                          })
                        }
                      />
                      {item.text}
                    </label>
                  ))}
                </details>
              )}
              <footer>
                <button disabled={busy} onClick={() => open(a)}>
                  View and edit
                </button>
                <button
                  disabled={busy}
                  onClick={() => save({ ...a, archived: !archive })}
                >
                  {archive ? "Restore" : "Archive"}
                </button>
              </footer>
            </article>
          );
        })}
      </section>
      <dialog
        aria-label="Academic record"
        ref={dialog}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
        onClose={() => edit(undefined)}
        onKeyDown={(e) => {
          if (e.ctrlKey && e.key === "Enter") {
            e.preventDefault();
            e.currentTarget.querySelector("form")?.requestSubmit();
          }
        }}
      >
        {draft && (
          <>
            <header>
              <h2>
                {entries.some((a) => a.id === draft.id) ? "Edit " : "Add "}
                {singular[draft.kind]}
              </h2>
              <button
                aria-label="Close academic record"
                disabled={busy}
                onClick={() => dialog.current?.close()}
              >
                <X />
              </button>
            </header>
            <Editor
              {...props}
              initial={draft}
              save={async (entry, files) => {
                const ok = await save(entry, files);
                if (ok) {
                  dialog.current?.close();
                  edit(undefined);
                  if (kind === entry.kind) {
                    filter("");
                    search("");
                    archived(entry.archived);
                  }
                }
                return ok;
              }}
            />
          </>
        )}
      </dialog>
    </div>
  );
}
