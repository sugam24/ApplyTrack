/* "Fill from a link" inside the job and program forms. The page is read once
   by ApplyTrack's Rust side; everything found is listed with where it came
   from, doubtful values are marked, and nothing already typed is replaced. */
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Globe, Loader } from "lucide-react";
import { useApp, webAddress } from "../app/context";
import { parseDate } from "../ui/controls";

export type Found = { value: string; source: string; sure: boolean };
export type Fetched = { kind: "job" | "program"; url: string; via: string; fields: Record<string, Found>; text: string };

/** Labels of what the reader can find, in the order the review shows them. */
export const jobLabels: Record<string, string> = {
  title: "Role",
  company: "Company",
  location: "Location",
  country: "Country",
  arrangement: "Work style",
  employment: "Employment type",
  salary: "Salary range",
  currency: "Currency",
  deadline: "Deadline",
  jobId: "Job ID",
  website: "Company website",
};
export const programLabels: Record<string, string> = {
  name: "Program name",
  university: "University",
  degree: "Degree",
  country: "Country",
  city: "City",
  intake: "Intake",
  deadline: "Submission deadline",
  deadlineText: "Deadline as written",
  fee: "Tuition fee",
  semesterFee: "Semester fee",
  appFee: "Application fee",
  language: "Language requirements",
  tests: "Tests",
  uniAssist: "Applies via uni-assist",
  duration: "Duration",
  apply: "Where to apply",
};

/** What a field currently holds in the form, so it is never replaced. */
export type Current = Record<string, string>;

export default function LinkFill({
  kind,
  url: startUrl,
  auto,
  current,
  onFill,
}: {
  kind: "job" | "program";
  url?: string;
  /** Read the link as soon as the form opens (from a saved link). */
  auto?: boolean;
  current: () => Current;
  onFill: (values: Record<string, string>, found: Fetched) => void;
}) {
  const app = useApp();
  const [url, setUrl] = useState(startUrl ?? "");
  const [busy, setBusy] = useState(false);
  const [problem, report] = useState("");
  const [found, setFound] = useState<Fetched | null>(null);
  const [use, setUse] = useState<Record<string, boolean>>({});
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [have, setHave] = useState<Current>({});
  const labels = kind === "job" ? jobLabels : programLabels;
  useEffect(() => {
    if (auto && startUrl) void read();
  }, []);
  async function read() {
    // Pages are only read over https; "example.com/job" and http:// links are tried that way.
    const link = webAddress(url).replace(/^http:\/\//i, "https://");
    if (!/^https:\/\/[^\s/]+\.[^\s]+$/i.test(link)) {
      report("Paste the full link of the page, such as https://example.com/jobs/123");
      return;
    }
    setUrl(link);
    if (!app.native) {
      report("Reading links works in the desktop app. Here, paste the advert text into the form.");
      return;
    }
    setBusy(true);
    report("");
    setFound(null);
    try {
      const result = await invoke<Fetched>("fetch_link", { url: link, kind });
      const now = current();
      setHave(now);
      setFound(result);
      setEdits(Object.fromEntries(Object.entries(result.fields).map(([k, f]) => [k, f.value])));
      setUse(Object.fromEntries(Object.keys(result.fields).map((k) => [k, !now[k]?.trim()])));
    } catch (e) {
      report(String(e));
    } finally {
      setBusy(false);
    }
  }
  const rows = found ? Object.keys(labels).filter((k) => found.fields[k]) : [];
  return (
    <section className="formsec linkfill" aria-label="Fill from a link">
      <h3>
        <Globe /> Fill from a link
      </h3>
      <div className="inline">
        <input
          aria-label={kind === "job" ? "Link to the job advert" : "Link to the program page"}
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void read();
            }
          }}
          placeholder={kind === "job" ? "https://jobs.lever.co/…, boards.greenhouse.io/…, a careers page" : "https://www2.daad.de/…/detail/…, a university program page"}
        />
        <button type="button" disabled={busy || !url.trim()} onClick={() => void read()}>
          {busy ? <Loader className="spin" /> : <Globe />} {busy ? "Reading…" : "Fetch details"}
        </button>
      </div>
      <p className="muted small">
        ApplyTrack downloads this one public page, without cookies or logins, and sends nothing about you. LinkedIn and
        Indeed need a login, so paste their text into the description instead.
      </p>
      {problem && <p role="alert" className="callout warn">{problem}</p>}
      {found && (
        <div className="review">
          <p>
            Read from <b>{found.via}</b>. Check each value; ticked ones go into the form. Fields marked “check” were
            guessed from loose text.
          </p>
          {rows.length ? (
            <table className="reviewtable">
              <thead>
                <tr>
                  <th>Use</th>
                  <th>Field</th>
                  <th>Found</th>
                  <th>From</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((k) => {
                  const f = found.fields[k];
                  const typed = have[k]?.trim();
                  return (
                    <tr key={k} className={f.sure ? "" : "unsure"}>
                      <td>
                        <input
                          type="checkbox"
                          aria-label={"Use " + labels[k]}
                          checked={!!use[k]}
                          onChange={(e) => setUse({ ...use, [k]: e.target.checked })}
                        />
                      </td>
                      <td>
                        {labels[k]}
                        {!f.sure && <span className="pill warn">check</span>}
                      </td>
                      <td>
                        <input
                          aria-label={"Found " + labels[k]}
                          value={edits[k] ?? ""}
                          onChange={(e) => setEdits({ ...edits, [k]: e.target.value })}
                        />
                        {typed && <small className="muted">You typed “{typed.slice(0, 60)}”: kept unless you tick this.</small>}
                      </td>
                      <td className="muted small">{f.source}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <p className="muted">No separate details were found, only the advert text.</p>
          )}
          {found.text && (
            <details>
              <summary>Advert text ({found.text.length.toLocaleString()} characters) · saved with the record as an offline copy</summary>
              <p className="prose clip">{found.text.slice(0, 4000)}{found.text.length > 4000 ? "…" : ""}</p>
            </details>
          )}
          <div className="inline">
            <button
              type="button"
              className="primary"
              onClick={() => {
                // Something typed into the form after the page was read is kept, too.
                const now = current();
                const values = Object.fromEntries(
                  rows.filter((k) => use[k] && edits[k]?.trim() && (have[k]?.trim() || !now[k]?.trim())).map((k) => [k, edits[k].trim()]),
                );
                if (values.deadline && !/^\d{4}-\d\d-\d\d( \d\d:\d\d \S+)?$/.test(values.deadline)) {
                  const date = parseDate(values.deadline);
                  if (!date) {
                    report("Write the deadline as a full date, like 15 Dec 2026, or untick it.");
                    return;
                  }
                  values.deadline = date;
                }
                report("");
                onFill(values, found);
                setFound(null);
                const n = Object.keys(values).length;
                app.notify(n ? `Filled ${n} field${n === 1 ? "" : "s"}. Check ${n === 1 ? "it" : "them"}, then save.` : "The advert text was kept. No other field was changed.");
              }}
            >
              Fill the form
            </button>
            <button type="button" onClick={() => setFound(null)}>
              Discard
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

