import { useEffect, useRef, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import {
  BriefcaseBusiness,
  LayoutDashboard,
  Settings,
  PanelLeft,
  Plus,
  Search,
  Check,
  Inbox,
  Trash2,
  X,
} from "lucide-react";

const stages = [
  "Saved",
  "Preparing",
  "Applied",
  "Under review",
  "Screening",
  "Assessment",
  "Interview",
  "Final interview",
  "Offer",
  "Accepted",
  "Declined",
  "Rejected",
  "Withdrawn",
  "No response",
  "Expired",
];
const pages = {
  Overview: LayoutDashboard,
  Jobs: BriefcaseBusiness,
  Trash: Trash2,
  Settings,
};
type Page = keyof typeof pages;
type Job = {
  id: string;
  deleted: boolean;
  history: string[];
  company: string;
  title: string;
  status: string;
  date: string;
};
type AppInfo = { version: string; platform: string; smoke_test: boolean };

function today() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
}

export default function App() {
  const [page, setPage] = useState<Page>("Overview");
  const [small, collapse] = useState(false);
  const [theme, setTheme] = useState(localStorage.getItem("theme") || "System");
  const [runtime, setRuntime] = useState("Browser preview");
  const native = isTauri();
  const [records, setRecords] = useState<Job[]>([]);
  const [ready, setReady] = useState(!native);
  const [busy, setBusy] = useState(false);
  const [notice, message] = useState("");
  const jobs = records.filter((j) => j.deleted === (page === "Trash"));
  const pending = useRef(false);
  async function run(action: { kind: string; [key: string]: unknown }) {
    if (pending.current) return false;
    pending.current = true;
    setBusy(true);
    message("");
    try {
      const data = await invoke<Job[]>("records", { action });
      setRecords(data);
      setReady(true);
      if (action.kind === "Export")
        message("Encrypted backup verified and saved.");
      if (["Import", "LocalRestore"].includes(action.kind))
        message(
          "Backup restored. Your previous records are in local snapshots.",
        );
      return true;
    } catch (error) {
      message(String(error));
      return false;
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  function update(job: Job, patch: Partial<Job>, event: string) {
    if (native) {
      void run(
        patch.status
          ? { kind: "Status", id: job.id, status: patch.status, date: today() }
          : { kind: "Trash", id: job.id, deleted: patch.deleted },
      );
    } else {
      setRecords(
        records.map((j) =>
          j === job ? { ...j, ...patch, history: [event, ...j.history] } : j,
        ),
      );
    }
  }
  const [query, search] = useState("");
  const [stage, filter] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isTauri())
      invoke<AppInfo>("app_info")
        .then((info) => {
          setRuntime(info.platform + " · v" + info.version);
          if (info.smoke_test) {
            return invoke("frontend_ready", { version: info.version });
          }
          void run({ kind: "Load" });
        })
        .catch(() => message("Desktop info unavailable. Please restart."));
    function shortcut(e: KeyboardEvent) {
      if (!e.ctrlKey) return;
      if (dialog.current?.open) {
        if (e.key === "Enter")
          dialog.current.querySelector("form")?.requestSubmit();
        return;
      }
      if (e.key === "k") {
        e.preventDefault();
        setPage("Jobs");
        filter("");
        requestAnimationFrame(() => {
          input.current?.focus();
          input.current?.select();
        });
      }
      if (e.key === "n") {
        e.preventDefault();
        document.getElementById("add-job")?.click();
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);

  useEffect(() => {
    if (!ready || !native || !records.length) return;
    const timer = window.setInterval(
      () => {
        void run({ kind: "Load" });
      },
      60 * 60 * 1000,
    );
    return () => window.clearInterval(timer);
  }, [ready, native, records.length]);

  function navigate(next: Page, status = "") {
    setPage(next);
    search("");
    filter(status);
  }
  const matches = jobs.filter(
    (job) =>
      (!stage || job.status === stage) &&
      (job.company + " " + job.title)
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <div className="shell" data-theme={theme}>
      <aside className={small ? "compact" : ""}>
        <strong>
          <Check className="logo" />
          {!small && "ApplyTrack"}
        </strong>
        {(Object.keys(pages) as Page[]).map((name) => {
          const Icon = pages[name];
          return (
            <button
              key={name}
              title={name}
              aria-label={name}
              aria-current={page === name ? "page" : undefined}
              onClick={() => navigate(name)}
            >
              <Icon />
              {!small && name}
            </button>
          );
        })}
        <button
          title="Toggle sidebar"
          aria-label="Toggle sidebar"
          onClick={() => collapse(!small)}
        >
          <PanelLeft />
          {!small && "Collapse"}
        </button>
      </aside>
      <main>
        <header>
          <h1>{page}</h1>
          <button
            id="add-job"
            disabled={!ready || busy}
            className="primary"
            onClick={() => dialog.current?.showModal()}
          >
            <Plus /> Add job
          </button>
        </header>
        <p>
          {native
            ? ready
              ? "Encrypted on this device"
              : "Opening encrypted storage"
            : "Practice mode · Jobs disappear when you reload or close the browser."}
        </p>
        {busy && <p role="status">Working… Check for a desktop prompt.</p>}
        {notice && <p role="status">{notice}</p>}
        {!ready && !busy && (
          <button onClick={() => run({ kind: "Load" })}>Retry unlock</button>
        )}
        {!ready ? null : page === "Settings" ? (
          <section>
            <label>
              Appearance
              <select
                value={theme}
                onChange={(e) => {
                  localStorage.setItem("theme", e.target.value);
                  setTheme(e.target.value);
                }}
              >
                {["System", "Light", "Dark"].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <p>{runtime} · Gmail disconnected</p>
            {native && (
              <>
                <h2>Backups and recovery</h2>
                <p>
                  Export jobs, trash and history to a new file on another drive.
                  Choose a unique recovery passphrase of at least 12 characters
                  and store it separately. Losing it makes that export
                  unreadable.
                </p>
                <button
                  disabled={busy}
                  className="primary"
                  onClick={() => run({ kind: "Export" })}
                >
                  Export encrypted backup
                </button>
                <p>
                  Restoring replaces all records after confirmation. Local
                  snapshots need this profile’s original key.
                </p>
                <button disabled={busy} onClick={() => run({ kind: "Import" })}>
                  Restore portable backup
                </button>
                <button
                  disabled={busy}
                  onClick={() => run({ kind: "LocalRestore" })}
                >
                  Restore local snapshot
                </button>
              </>
            )}
          </section>
        ) : (
          <>
            {page === "Overview" && (
              <div className="stats">
                {["", "Applied", "Interview", "Offer"].map((s) => (
                  <button key={s} onClick={() => navigate("Jobs", s)}>
                    {s || "All jobs"}{" "}
                    <b>{jobs.filter((j) => !s || j.status === s).length}</b>
                  </button>
                ))}
              </div>
            )}
            <h2>
              {page === "Overview"
                ? "Job activity"
                : page === "Trash"
                  ? "Deleted jobs"
                  : "Applications"}
            </h2>
            <section>
              <div className="tools">
                <Search />
                <input
                  aria-label="Search jobs"
                  ref={input}
                  placeholder="Search company or role   Ctrl K"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
                <select
                  aria-label="Filter status"
                  value={stage}
                  onChange={(e) => filter(e.target.value)}
                >
                  <option value="">All statuses</option>
                  {stages.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </div>
              {matches.length ? (
                <table>
                  <thead>
                    <tr>
                      <th>Company</th>
                      <th>Role</th>
                      <th>Status</th>
                      <th>Applied</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {matches.map((job) => (
                      <tr key={job.id}>
                        <td>{job.company}</td>
                        <td>
                          {job.title}
                          <details>
                            <summary>History</summary>
                            {job.history.map((item, i) => (
                              <p key={i}>{item}</p>
                            ))}
                          </details>
                        </td>
                        <td>
                          <select
                            aria-label={"Status for " + job.title}
                            disabled={busy || job.deleted}
                            value={job.status}
                            onChange={(e) => {
                              const status = e.target.value;
                              update(
                                job,
                                {
                                  status,
                                  date:
                                    job.date ||
                                    (status === "Applied" ? today() : ""),
                                },
                                status,
                              );
                            }}
                          >
                            {stages.map((s) => (
                              <option key={s}>{s}</option>
                            ))}
                          </select>
                        </td>
                        <td>{job.date || "—"}</td>
                        <td>
                          <button
                            disabled={busy}
                            onClick={() =>
                              update(
                                job,
                                { deleted: !job.deleted },
                                job.deleted ? "Restored" : "Moved to trash",
                              )
                            }
                          >
                            {job.deleted ? "Restore" : "Move to trash"}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="empty">
                  <Inbox />
                  <h2>
                    {jobs.length
                      ? "No matching jobs"
                      : page === "Trash"
                        ? "Trash is empty"
                        : "No jobs yet"}
                  </h2>
                  {jobs.length ? (
                    <button onClick={() => navigate(page)}>
                      Clear filters
                    </button>
                  ) : (
                    page !== "Trash" && (
                      <p>Press Ctrl + N to add your first job.</p>
                    )
                  )}
                </div>
              )}
            </section>
          </>
        )}
      </main>
      <dialog ref={dialog} aria-label="Add job">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const data = new FormData(form);
            const field = (key: string) => String(data.get(key)).trim();
            const status = field("status");
            const job = {
              company: field("company"),
              title: field("title"),
              status,
              date: ["Saved", "Preparing"].includes(status)
                ? ""
                : field("date"),
            };
            if (!job.company || !job.title) return;
            if (native) {
              if (!(await run({ kind: "Add", ...job }))) return;
            } else
              setRecords([
                {
                  ...job,
                  id: crypto.randomUUID(),
                  deleted: false,
                  history: ["Added · " + status],
                },
                ...records,
              ]);
            navigate("Jobs");
            form.reset();
            if ((e.nativeEvent as SubmitEvent).submitter?.id === "another")
              form.querySelector("input")?.focus();
            else dialog.current?.close();
          }}
        >
          <header>
            <h2>Add job</h2>
            <button
              type="button"
              aria-label="Close"
              onClick={() => dialog.current?.close()}
            >
              <X />
            </button>
          </header>
          <label>
            Company
            <input
              name="company"
              maxLength={250}
              required
              pattern=".*\S.*"
              autoFocus
            />
          </label>
          <label>
            Role
            <input name="title" maxLength={250} required pattern=".*\S.*" />
          </label>
          <label>
            Status
            <select name="status" defaultValue="Applied">
              {stages.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label>
            Applied on (ignored for Saved and Preparing)
            <input name="date" type="date" defaultValue={today()} />
          </label>
          {native ? (
            notice && <p role="alert">{notice}</p>
          ) : (
            <p>Sample jobs last for this session only.</p>
          )}
          <header>
            <button disabled={busy} className="primary">
              Save job
            </button>
            <button disabled={busy} id="another">
              Save and add another
            </button>
          </header>
        </form>
      </dialog>
    </div>
  );
}
