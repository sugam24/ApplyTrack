import { useRef, useState } from "react";
import { Eye, Paperclip, X } from "lucide-react";
import { accept, checkFile, size, type Doc } from "./Vault";
import { Select, niceDate } from "../ui/controls";
import { localDay, versionLabel, versionOf, type Library } from "./cvs";

/** What a CV or cover letter field holds while the job form is open. */
export type Choice =
  | { mode: "none" }
  | { mode: "doc"; digest: string }
  | { mode: "file"; file: File }
  | { mode: "text"; text: string };

/** Reads a saved detail: "doc:<checksum>" points at a stored file. */
export function parseChoice(value?: string): Choice {
  if (!value) return { mode: "none" };
  if (value.startsWith("doc:")) return { mode: "doc", digest: value.slice(4) };
  return { mode: "text", text: value };
}

/** The value saved in the job's details. New files are sent separately. */
export function choiceValue(choice: Choice) {
  return choice.mode === "doc"
    ? choice.digest
      ? "doc:" + choice.digest
      : ""
    : choice.mode === "text"
      ? choice.text.trim()
      : "";
}

/** How a CV or cover letter detail reads in lists and exports. */
export function describe(value: string, docs: Doc[]) {
  if (!value.startsWith("doc:")) return value;
  return (
    docs.find((d) => d.digest === value.slice(4))?.filename ?? "Attached file"
  );
}

export default function Attach({
  field,
  label,
  category,
  docs,
  initial,
  allowText,
  native,
  onChange,
  view,
  library,
}: {
  field: string;
  label: string;
  category: string;
  docs: Doc[];
  initial?: string;
  allowText: boolean;
  native: boolean;
  onChange: (choice: Choice) => void;
  view: (doc: Doc) => void;
  /** Your CVs: their current files come first, labelled with the CV's name. */
  library?: Library;
}) {
  const [choice, set] = useState<Choice>(() => parseChoice(initial));
  const [problem, report] = useState("");
  // What was typed or chosen before switching to another kind comes back when you switch back.
  const kept = useRef<{ text: string; file?: Choice }>({ text: choice.mode === "text" ? choice.text : "" });
  const update = (next: Choice) => {
    if (next.mode === "text") kept.current.text = next.text;
    if (next.mode === "file" || (next.mode === "doc" && next.digest)) kept.current.file = next;
    set(next);
    onChange(next);
  };
  // Same type first, then everything else, newest first.
  const rank = (d: Doc) => {
    const v = library && versionOf(library, d.digest);
    return v ? (v.current ? 0 : 1) : d.category === category ? 2 : 3;
  };
  const options = [...docs].sort((a, b) => rank(a) - rank(b));
  const current =
    choice.mode === "doc"
      ? docs.find((d) => d.digest === choice.digest)
      : undefined;
  const picker = (
    <label className="button">
      <Paperclip /> {choice.mode === "file" ? "Choose another file" : "Upload a file"}
      <input
        type="file"
        accept={accept}
        aria-label={`Upload ${label}`}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          const error = checkFile(file);
          report(error);
          if (!error) update({ mode: "file", file });
        }}
      />
    </label>
  );
  return (
    <fieldset className="attach" aria-label={label}>
      <legend>{label}</legend>
      {allowText && (
        <div className="segmented" role="radiogroup" aria-label={label + " kind"}>
          {(
            [
              ["none", "None"],
              ["doc", "File"],
              ["text", "Write it here"],
            ] as const
          ).map(([mode, name]) => (
            <label key={mode}>
              <input
                type="radio"
                name={field + "-mode"}
                checked={
                  mode === "doc"
                    ? choice.mode === "doc" || choice.mode === "file"
                    : choice.mode === mode
                }
                onChange={() =>
                  update(
                    mode === "text"
                      ? { mode: "text", text: kept.current.text }
                      : mode === "none"
                        ? { mode: "none" }
                        : kept.current.file ?? { mode: "doc", digest: options.find((d) => d.category === category)?.digest ?? "" },
                  )
                }
              />
              {name}
            </label>
          ))}
        </div>
      )}
      {choice.mode === "text" && allowText ? (
        <textarea
          rows={6}
          aria-label={label + " text"}
          placeholder="Paste or write the letter you sent"
          value={choice.text}
          onChange={(e) => update({ mode: "text", text: e.target.value })}
        />
      ) : choice.mode === "text" ? (
        <p className="legacy">
          Saved note: “{choice.text}”{" "}
          <button type="button" onClick={() => update({ mode: "none" })}>
            Clear
          </button>
        </p>
      ) : null}
      {(!allowText || choice.mode === "doc" || choice.mode === "file") &&
        choice.mode !== "text" && (
          <div className="inline">
            {native && options.length > 0 && (
              <Select
                label={`Choose saved ${label}`}
                value={choice.mode === "doc" ? choice.digest : ""}
                onChange={(v) =>
                  update(v ? { mode: "doc", digest: v } : { mode: "none" })
                }
                options={[
                  {
                    value: "",
                    label: choice.mode === "file" ? "New file below" : "No file chosen",
                  },
                  ...options.map((d) => {
                    const mine = library ? versionLabel(library, d.digest) : "";
                    return {
                      value: d.digest,
                      label: mine || d.filename,
                      hint: mine ? d.filename : d.category + " · added " + niceDate(localDay(d.created)),
                    };
                  }),
                ]}
              />
            )}
            {current && (
              <button type="button" onClick={() => view(current)}>
                <Eye /> View
              </button>
            )}
            {picker}
          </div>
        )}
      {choice.mode === "file" && (
        <p className="chosen">
          <span>
            New file: <b>{choice.file.name}</b> ({size(choice.file.size)}) ·
            added to your documents when you save
          </span>
          <button
            type="button"
            aria-label="Remove chosen file"
            onClick={() => {
              kept.current.file = undefined;
              update({ mode: "none" });
            }}
          >
            <X />
          </button>
        </p>
      )}
      {problem && <p role="alert">{problem}</p>}
    </fieldset>
  );
}
