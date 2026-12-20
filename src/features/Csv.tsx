import { FileUp } from "lucide-react";
import { useMemo, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import {
  columns,
  indexJobs,
  mapped,
  readCsv,
  validate,
  writeCsv,
  type Job,
  type Draft,
} from "./jobs";
import { Select } from "../ui/controls";

export default function Csv({
  jobs,
  save,
  busy,
  fileName = (v) => v,
}: {
  fileName?: (value: string) => string;
  jobs: Job[];
  save: (rows: Draft[]) => Promise<boolean>;
  busy: boolean;
}) {
  const [file, setFile] = useState<ReturnType<typeof readCsv>>();
  const [include, allow] = useState(false);
  const [note, message] = useState("");
  const preview = useMemo(() => {
    if (!file) return [];
    const scan = indexJobs(jobs);
    return file.rows.map((row, i) => {
      const draft = mapped(row, file.mapping);
      // A file reference only means something inside this ApplyTrack folder.
      for (const k of ["cv", "cover"])
        if (draft.details[k]?.startsWith("doc:")) delete draft.details[k];
      const error = validate(draft);
      const match = error ? { text: "", duplicate: false } : scan(draft);
      return { draft, error, ...match, line: i + 2 };
    });
  }, [jobs, file]);
  const selected = preview.filter((r) => !r.error && (include || !r.duplicate));
  const indices = Object.values(file?.mapping || {}).filter((i) => i >= 0);
  const repeated = indices.length !== new Set(indices).size;
  async function download() {
    try {
      const csv = writeCsv(jobs, fileName);
      if (isTauri()) await invoke("export_csv", { csv });
      else {
        const link = document.createElement("a");
        link.href = URL.createObjectURL(
          new Blob([csv], { type: "text/csv;charset=utf-8" }),
        );
        link.download = "ApplyTrack.csv";
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      }
      message("CSV export requested.");
    } catch (error) {
      message(String(error));
    }
  }
  return (
    <section className="csv">
      <h2>Export jobs</h2>
      <p>
        Saves all active jobs and their details as a spreadsheet file (not
        history or trash). Attached CVs and letters are listed by file name.
      </p>
      <button className="primary" disabled={!jobs.length || busy} onClick={download}>
        Export {jobs.length} {jobs.length === 1 ? "job" : "jobs"} as CSV
      </button>
      <h2 className="gap">Import jobs</h2>
      <p>
        Choose a UTF-8 CSV up to 5 MB. Blank statuses default to Saved. Dates
        use YYYY-MM-DD.
      </p>
      <label className="button">
        <FileUp /> Choose a CSV file
      <input
        type="file"
        aria-label="Choose CSV"
        accept=".csv,text/csv"
        disabled={busy}
        onChange={async (e) => {
          const input = e.currentTarget;
          const f = input.files?.[0];
          if (!f) return;
          input.value = "";
          message("");
          setFile(undefined);
          allow(false);
          try {
            if (f.size > 5000000) throw Error("File exceeds 5 MB.");
            setFile(readCsv(await f.text()));
          } catch (error) {
            message(String(error));
          }
        }}
      />
      </label>
      {note && <p role="status">{note}</p>}
      {file && (
        <>
          <h2>Map columns</h2>
          <div className="grid">
            {Object.entries(columns).map(([k, label]) => (
              <label key={k}>
                {label}
                <Select
                  value={String(file.mapping[k])}
                  onChange={(v) => {
                    allow(false);
                    setFile({
                      ...file,
                      mapping: { ...file.mapping, [k]: Number(v) },
                    });
                  }}
                  options={[
                    { value: "-1", label: "Ignore" },
                    ...file.headers.map((h, i) => ({ value: String(i), label: i + 1 + ". " + h })),
                  ]}
                />
              </label>
            ))}
          </div>
          {repeated && <p role="alert">Map each source column only once.</p>}
          <h2>Preview</h2>
          <p>
            {preview.length} records · {preview.filter((r) => r.error).length}{" "}
            invalid · {preview.filter((r) => r.duplicate).length} possible
            duplicates. Invalid rows are skipped.
          </p>
          <div className="preview">
            <table>
              <thead>
                <tr>
                  <th>Row</th>
                  <th>Company</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Review</th>
                </tr>
              </thead>
              <tbody>
                {preview.map((r) => (
                  <tr key={r.line}>
                    <td>{r.line}</td>
                    <td>{r.draft.company}</td>
                    <td>{r.draft.title}</td>
                    <td>{r.draft.status}</td>
                    <td>{r.error || r.text || "Ready"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <label className="inline">
            <input
              type="checkbox"
              checked={include}
              onChange={(e) => allow(e.target.checked)}
            />
            Include matching job IDs and posting URLs as reapplications
          </label>
          <button
            className="primary"
            disabled={busy || !selected.length || repeated}
            onClick={async () => {
              if (await save(selected.map((r) => r.draft))) setFile(undefined);
            }}
          >
            Import {selected.length} {selected.length === 1 ? "job" : "jobs"}
          </button>
        </>
      )}
    </section>
  );
}
