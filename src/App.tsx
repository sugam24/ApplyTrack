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
const pages = { Overview: LayoutDashboard, Jobs: BriefcaseBusiness, Settings };
type Page = keyof typeof pages;
type Job = { company: string; title: string; status: string; date: string };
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
  const [jobs, setJobs] = useState<Job[]>([]);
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
        })
        .catch(() => setRuntime("Desktop info unavailable"));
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
        dialog.current?.showModal();
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);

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
            className="primary"
            onClick={() => dialog.current?.showModal()}
          >
            <Plus /> Add job
          </button>
        </header>
        <p>
          Practice mode · Use sample data. Jobs disappear when you reload or
          close the app.
        </p>
        {page === "Settings" ? (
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
            <h2>{page === "Overview" ? "Job activity" : "Applications"}</h2>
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
                    </tr>
                  </thead>
                  <tbody>
                    {matches.map((job) => (
                      <tr key={jobs.indexOf(job)}>
                        <td>{job.company}</td>
                        <td>{job.title}</td>
                        <td>
                          <select
                            aria-label={"Status for " + job.title}
                            value={job.status}
                            onChange={(e) => {
                              const status = e.target.value;
                              setJobs(
                                jobs.map((j) =>
                                  j === job
                                    ? {
                                        ...j,
                                        status,
                                        date:
                                          j.date ||
                                          (status === "Applied" ? today() : ""),
                                      }
                                    : j,
                                ),
                              );
                            }}
                          >
                            {stages.map((s) => (
                              <option key={s}>{s}</option>
                            ))}
                          </select>
                        </td>
                        <td>{job.date || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="empty">
                  <Inbox />
                  <h2>{jobs.length ? "No matching jobs" : "No jobs yet"}</h2>
                  {jobs.length ? (
                    <button onClick={() => navigate(page)}>
                      Clear filters
                    </button>
                  ) : (
                    <p>Press Ctrl + N to add your first sample job.</p>
                  )}
                </div>
              )}
            </section>
          </>
        )}
      </main>
      <dialog ref={dialog} aria-label="Add job">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const data = new FormData(form);
            const field = (key: string) => String(data.get(key)).trim();
            const status = field("status");
            setJobs([
              {
                company: field("company"),
                title: field("title"),
                status,
                date: ["Saved", "Preparing"].includes(status)
                  ? ""
                  : field("date"),
              },
              ...jobs,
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
            <input name="company" required pattern=".*\S.*" autoFocus />
          </label>
          <label>
            Role
            <input name="title" required pattern=".*\S.*" />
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
          <p>Sample jobs last for this session only.</p>
          <header>
            <button className="primary">Save job</button>
            <button id="another">Save and add another</button>
          </header>
        </form>
      </dialog>
    </div>
  );
}
