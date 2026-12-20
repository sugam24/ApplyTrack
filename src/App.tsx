import { useEffect, useRef, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import {
  ChartColumn,
  Mail,
  ShieldCheck,
  CalendarDays,
  Files,
  GraduationCap,
  BriefcaseBusiness,
  LayoutDashboard,
  Settings,
  PanelLeft,
  Plus,
  Search,
  Check,
  Inbox,
  Trash2,
  Building2,
  FileSpreadsheet,
  X,
} from "lucide-react";

import {
  stages,
  fields,
  validate,
  norm,
  indexJobs,
  type Draft,
  type Job,
} from "./features/jobs";
import Academics, { type Academic } from "./features/Academics";
import Planner, {
  TodayList,
  TaskForm,
  blank,
  type Op,
} from "./features/Planner";
import Vault, { type Doc } from "./features/Vault";
import {
  initial,
  schedule,
  dueIds,
  putTask,
  removeTask,
  setMark,
  type Plan,
  type Task,
} from "./features/schedule";
import Privacy, { checkPrivacyBridge } from "./features/Privacy";
import Gmail, { useGmail } from "./features/Gmail";
import Analytics from "./features/Analytics";
import Csv from "./features/Csv";
const pages = {
  Overview: LayoutDashboard,
  Calendar: CalendarDays,
  Jobs: BriefcaseBusiness,
  Academics: GraduationCap,
  Documents: Files,
  Companies: Building2,
  Analytics: ChartColumn,
  CSV: FileSpreadsheet,
  Trash: Trash2,
  Gmail: Mail,
  Privacy: ShieldCheck,
  Settings,
};
/** Sidebar sections: daily work first, setup last. */
const sections: [string, string[]][] = [
  ["Daily", ["Overview", "Calendar", "Jobs", "Academics", "Documents"]],
  ["Records", ["Companies", "Analytics", "CSV", "Trash"]],
  ["Setup", ["Gmail", "Privacy", "Settings"]],
];
const interviewStages = ["Interview", "Final interview", "Meeting"];
type Page = keyof typeof pages;
type AppInfo = { version: string; platform: string; smoke_test: boolean };

function today() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
}

export default function App() {
  const [page, setPage] = useState<Page>("Overview");
  const [small, collapse] = useState(
    localStorage.getItem("sidebar") === "compact",
  );
  const [intro, welcome] = useState(localStorage.getItem("intro") !== "hidden");
  const [large, enlarge] = useState(localStorage.getItem("large") === "yes");
  const [focusRecord, focusAcademic] = useState<Academic>();
  const [order, sort] = useState(localStorage.getItem("order") || "Newest");
  const [column, extra] = useState(localStorage.getItem("column") || "");
  const [preset, remember] = useState(localStorage.getItem("stage") || "");
  const [selected, pick] = useState<string[]>([]);
  const [bulk, changeBulk] = useState("Applied");
  function showIntro(on: boolean) {
    welcome(on);
    localStorage.setItem("intro", on ? "show" : "hidden");
  }
  async function applyBulk() {
    const ids = matches.filter((j) => selected.includes(j.id)).map((j) => j.id);
    if (!ids.length) return;
    if (native) {
      if (!(await run({ kind: "Bulk", ids, status: bulk, date: today() })))
        return false;
    } else {
      const set = new Set(ids);
      setRecords(
        records.map((j) =>
          set.has(j.id)
            ? {
                ...j,
                status: bulk,
                date: j.date || (bulk === "Applied" ? today() : ""),
                history: [bulk, ...j.history],
              }
            : j,
        ),
      );
    }
    pick([]);
  }
  const [theme, setTheme] = useState(localStorage.getItem("theme") || "System");
  const [runtime, setRuntime] = useState("Browser preview");
  const native = isTauri();
  const [academics, setAcademics] = useState<Academic[]>([]);
  async function saveAcademic(record: Academic) {
    const before = academics.find((a) => a.id === record.id);
    if (before?.status !== record.status)
      offerInterview(record.id, record.status, record.name);
    if (native) return run({ kind: "Academic", record });
    setAcademics((prev) =>
      prev.some((a) => a.id === record.id)
        ? prev.map((a) => (a.id === record.id ? record : a))
        : [record, ...prev],
    );
    return true;
  }
  const [records, setRecords] = useState<Job[]>([]);
  const [verified, lastBackup] = useState<string | null>(null);
  const [plan, setPlan] = useState<Plan>(initial);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [agenda, setAgenda] = useState("");
  const [now, tick] = useState(() => new Date());
  const targets = new Map<string, string>();
  for (const j of records)
    targets.set(
      j.id,
      j.company + " · " + j.title + (j.deleted ? " (trash)" : ""),
    );
  for (const a of academics)
    targets.set(
      a.id,
      a.kind +
        " · " +
        a.name +
        (a.body.fields.Intake ? " · " + a.body.fields.Intake : "") +
        (a.archived ? " (archived)" : ""),
    );
  const professors = academics.filter(
    (a) => a.kind === "Professor" && !a.archived,
  );
  const recent = professors
    .flatMap((a) =>
      a.body.contacts
        .filter((c) => c.direction === "Reply")
        .map((c) => ({ name: a.name, ...c })),
    )
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 5);
  const events = schedule(plan, records, academics, now);
  /** One calendar change at a time, so nothing else is overwritten. */
  async function act(op: Op) {
    if (native) return run(op);
    setPlan((p) =>
      op.kind === "Task"
        ? putTask(p, op.task)
        : op.kind === "Untask"
          ? removeTask(p, op.id)
          : op.kind === "Mark"
            ? setMark(p, op.id, op.value)
            : { ...p, rules: op.rules, enabled: op.enabled },
    );
    return true;
  }
  const [interview, askInterview] = useState<Task | null>(null);
  /** Offer to schedule the interview when a record reaches an interview stage. */
  function offerInterview(target: string, status: string, label: string) {
    if (!interviewStages.includes(status)) return;
    const upcoming = plan.tasks.some(
      (t) =>
        t.target === target &&
        t.kind === "Interview" &&
        plan.marks[t.id] !== "done" &&
        Date.parse(t.due) > Date.now(),
    );
    if (upcoming) return;
    askInterview(
      blank(today(), "", {
        kind: "Interview",
        target,
        title: (status === "Meeting" ? "Meeting · " : "Interview · ") + label,
      }),
    );
  }
  const [background, setBackground] = useState(false);
  async function toggleBackground(on: boolean) {
    try {
      setBackground(await invoke<boolean>("background_mode", { enable: on }));
      message(
        on
          ? "ApplyTrack will open at login and stay in the tray when you close the window."
          : "Background mode is off. Closing the window quits ApplyTrack.",
      );
    } catch (error) {
      message(String(error));
    }
  }
  async function exportIcs(ics: string, name: string) {
    try {
      if (native) await invoke("export_calendar", { ics, name });
      else {
        const url = URL.createObjectURL(
          new Blob([ics], { type: "text/calendar" }),
        );
        const a = document.createElement("a");
        a.href = url;
        a.download = name + ".ics";
        a.click();
        URL.revokeObjectURL(url);
      }
      message(
        "Calendar file saved. Open it with GNOME Calendar, or import it in Google Calendar under Settings › Import. It is not encrypted.",
      );
      return true;
    } catch (error) {
      if (String(error) !== "Cancelled") message(String(error));
      return false;
    }
  }
  function openRecord(id: string) {
    const job = records.find((j) => j.id === id);
    const record = academics.find((a) => a.id === id);
    if (job) {
      navigate(job.deleted ? "Trash" : "Jobs");
      choose(norm(job.company));
    } else if (record) {
      navigate("Academics");
      focusAcademic(record);
    }
  }
  const [ready, setReady] = useState(!native);
  const mail = useGmail(native && ready);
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
      const data = await invoke<{
        jobs: Job[];
        academics: Academic[];
        plan: Plan;
        documents: Doc[];
        verified: string | null;
      }>("records", { action });
      setRecords(data.jobs);
      setPlan(data.plan);
      lastBackup(data.verified);
      setDocs(data.documents);
      setAcademics(data.academics);
      setReady(true);
      if (["Import", "LocalRestore"].includes(action.kind))
        void mail.run("Status");
      if (action.kind === "Export")
        message("Encrypted backup verified and saved.");
      if (["Import", "LocalRestore"].includes(action.kind))
        message(
          "Backup restored. Your previous records are in local snapshots.",
        );
      return true;
    } catch (error) {
      message(
        action.kind === "Notify"
          ? "Desktop notification failed. Check notification settings and libnotify-bin."
          : String(error),
      );
      return false;
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    const timer = setInterval(() => tick(new Date()), 30000);
    const refresh = () => tick(new Date());
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  useEffect(() => {
    if (native && ready)
      invoke<boolean>("background_mode", { enable: null })
        .then(setBackground)
        .catch(() => setBackground(false));
  }, [native, ready]);
  useEffect(() => {
    if (!native || !ready || !plan.enabled || pending.current) return;
    const ids = dueIds(events, plan, now.getTime());
    if (ids.length) void run({ kind: "Notify", ids });
  }, [native, ready, now, plan, records, academics]);
  function update(job: Job, patch: Partial<Job>, event: string) {
    if (patch.status)
      offerInterview(job.id, patch.status, job.company + " · " + job.title);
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
  const [editing, edit] = useState<Job>();
  const [suggestion, suggest] = useState("");
  const [warning, warn] = useState("");
  const [formError, report] = useState("");
  const [company, choose] = useState("");
  const [formKey, reset] = useState(0);
  function openJob(job?: Job) {
    edit(job);
    suggest("");
    warn("");
    report("");
    reset((n) => n + 1);
    dialog.current?.showModal();
  }
  async function save(drafts: Draft[], id?: string, batch = false) {
    if (native) {
      if (
        !(await run(
          batch
            ? { kind: "Batch", drafts }
            : { kind: "Save", draft: drafts[0], id: id ?? null },
        ))
      )
        return false;
    } else if (id) {
      setRecords(
        records.map((j) =>
          j.id === id
            ? {
                ...j,
                ...drafts[0],
                history: ["Edited · " + drafts[0].status, ...j.history],
              }
            : j,
        ),
      );
    } else {
      setRecords([
        ...drafts
          .map((d) => ({
            ...d,
            id: crypto.randomUUID(),
            deleted: false,
            history: ["Added · " + d.status],
          }))
          .reverse(),
        ...records,
      ]);
    }
    navigate("Jobs");
    return true;
  }
  const companies = new Map<string, Job[]>();
  for (const job of jobs) {
    const key = norm(job.company);
    if (!companies.has(key)) companies.set(key, []);
    companies.get(key)!.push(job);
  }
  const [query, search] = useState("");
  const [stage, filter] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isTauri())
      invoke<AppInfo>("app_info")
        .then(async (info) => {
          setRuntime(info.platform + " · v" + info.version);
          if (info.smoke_test) {
            await checkPrivacyBridge();
            return invoke("frontend_ready", { version: info.version });
          }
          void run({ kind: "Load" });
        })
        .catch(() => message("Desktop info unavailable. Please restart."));
    function shortcut(e: KeyboardEvent) {
      if (!e.ctrlKey) return;
      if (document.querySelector(".academic dialog[open]")) return;
      const taskForm = document.querySelector<HTMLFormElement>("form.taskform");
      if (taskForm && e.key === "Enter") {
        e.preventDefault();
        taskForm.requestSubmit();
        return;
      }
      const academicSearch = document.getElementById(
        "search-academic",
      ) as HTMLInputElement | null;
      if (academicSearch && ["n", "k"].includes(e.key)) {
        e.preventDefault();
        if (e.key === "n") document.getElementById("add-academic")?.click();
        else {
          academicSearch.focus();
          academicSearch.select();
        }
        return;
      }
      if (dialog.current?.open) {
        if (e.key === "Enter")
          dialog.current.querySelector("form")?.requestSubmit();
        return;
      }
      if (e.key === "k") {
        e.preventDefault();
        setPage("Jobs");
        choose("");
        filter("");
        requestAnimationFrame(() => {
          input.current?.focus();
          input.current?.select();
        });
      }
      if (e.key === "n") {
        e.preventDefault();
        (
          document.getElementById("add-task") ||
          document.getElementById("add-job")
        )?.click();
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);

  useEffect(() => {
    if (
      !ready ||
      !native ||
      (!records.length &&
        !academics.length &&
        !plan.tasks.length &&
        !docs.length)
    )
      return;
    const timer = window.setInterval(
      () => {
        void run({ kind: "Load" });
      },
      60 * 60 * 1000,
    );
    return () => window.clearInterval(timer);
  }, [
    ready,
    native,
    records.length,
    academics.length,
    plan.tasks.length,
    docs.length,
  ]);

  function navigate(next: Page, status = "") {
    focusAcademic(undefined);
    setPage(next);
    setAgenda("");
    choose("");
    search("");
    filter(status);
  }
  const [limit, show] = useState(50);
  useEffect(() => {
    show(50);
    pick([]);
  }, [page, company, query, stage, order]);
  useEffect(() => {
    document.getElementById("page-heading")?.focus();
  }, [page]);
  const matches = jobs.filter(
    (job) =>
      (!company || norm(job.company) === company) &&
      (!stage || job.status === stage) &&
      [job.company, job.title, ...Object.values(job.details)]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  if (order === "Company")
    matches.sort((a, b) => a.company.localeCompare(b.company));
  if (order === "Applied") matches.sort((a, b) => b.date.localeCompare(a.date));
  if (order === "Role") matches.sort((a, b) => a.title.localeCompare(b.title));
  if (order === "Status")
    matches.sort((a, b) => stages.indexOf(a.status) - stages.indexOf(b.status));
  const needle = norm(query);
  return (
    <div className="shell" data-theme={theme} data-large={large}>
      <a className="skip" href="#page-heading">
        Skip to content
      </a>
      <aside className={small ? "compact" : ""}>
        <strong>
          <Check className="logo" />
          {!small && "ApplyTrack"}
        </strong>
        {sections.map(([section, names]) => (
          <div
            key={section}
            className="section"
            role="group"
            aria-label={section}
          >
            {!small && <small>{section}</small>}
            {(names as Page[]).map((name) => {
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
          </div>
        ))}
        <button
          title="Toggle sidebar"
          aria-label="Toggle sidebar"
          onClick={() => {
            localStorage.setItem("sidebar", small ? "wide" : "compact");
            collapse(!small);
          }}
        >
          <PanelLeft />
          {!small && "Collapse"}
        </button>
      </aside>
      <main>
        <header>
          <h1 id="page-heading" tabIndex={-1}>
            {page}
          </h1>
          {!["Academics", "Calendar", "Documents", "Privacy", "Gmail"].includes(
            page,
          ) && (
            <button
              id="add-job"
              disabled={!ready || busy}
              className="primary"
              onClick={() => openJob()}
            >
              <Plus /> Add job
            </button>
          )}
        </header>
        <p>
          {native
            ? ready
              ? "Encrypted on this device"
              : "Opening encrypted storage"
            : "Practice mode · Records disappear when you reload or close the browser."}
        </p>
        {busy && <p role="status">Working… Check for a desktop prompt.</p>}
        {notice && <p role="status">{notice}</p>}
        {!ready && !busy && (
          <button onClick={() => run({ kind: "Load" })}>Retry unlock</button>
        )}
        {!ready ? null : page === "Analytics" ? (
          <Analytics
            jobs={jobs}
            academics={academics}
            facts={mail.state?.imported ?? []}
          />
        ) : page === "Gmail" ? (
          native ? (
            <Gmail
              targets={targets}
              commit={(decision) => run({ kind: "Mail", decision })}
              reload={() => run({ kind: "Load" })}
              add={() => openJob()}
              mail={mail}
              privacy={() => navigate("Privacy")}
            />
          ) : (
            <section className="pad">
              Gmail is available only in the desktop app.
            </section>
          )
        ) : page === "Privacy" ? (
          native ? (
            <Privacy onSaved={() => void mail.run("Status")} />
          ) : (
            <section className="pad">
              Open the desktop app to configure privacy rules and run the
              offline Rust simulator.
            </section>
          )
        ) : page === "Calendar" ? (
          <Planner
            key={agenda}
            events={events}
            plan={plan}
            targets={targets}
            act={act}
            openRecord={openRecord}
            exportIcs={exportIcs}
            background={
              native ? { on: background, set: toggleBackground } : undefined
            }
            busy={busy}
            native={native}
            initialFilter={agenda}
          />
        ) : page === "Documents" ? (
          native ? (
            <Vault docs={docs} busy={busy} run={run} targets={targets} />
          ) : (
            <section className="pad">
              Open the desktop app to store encrypted documents.
            </section>
          )
        ) : page === "Academics" ? (
          <Academics
            focusRecord={focusRecord}
            entries={academics}
            save={saveAcademic}
            busy={busy}
            notice={notice}
          />
        ) : page === "CSV" ? (
          <Csv
            jobs={jobs}
            busy={busy}
            save={(rows) => save(rows, undefined, true)}
          />
        ) : page === "Companies" ? (
          <section>
            <div className="tools">
              <Search />
              <input
                aria-label="Search companies"
                placeholder="Find a company"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
            </div>
            {!jobs.length && (
              <div className="empty">
                Add a job to start your company directory.
              </div>
            )}
            {jobs.length > 0 &&
              ![...companies.keys()].some((key) =>
                key.includes(norm(query)),
              ) && <div className="empty">No matching companies</div>}
            {[...companies]
              .filter(([key]) => key.includes(norm(query)))
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([key, roles]) => (
                <button
                  key={key}
                  className="company"
                  onClick={() => {
                    navigate("Jobs");
                    choose(key);
                  }}
                >
                  <Building2 />
                  <span>
                    {roles[0].company}
                    <small>{roles.map((j) => j.title).join(" · ")}</small>
                  </span>
                  <b>
                    {roles.length} {roles.length === 1 ? "role" : "roles"}
                  </b>
                </button>
              ))}
          </section>
        ) : page === "Settings" ? (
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
            <p>
              {runtime} · {mail.label}
            </p>
            <label className="inline">
              <input
                type="checkbox"
                checked={large}
                onChange={(e) => {
                  enlarge(e.target.checked);
                  localStorage.setItem(
                    "large",
                    e.target.checked ? "yes" : "no",
                  );
                }}
              />
              Larger text
            </label>
            <button
              onClick={() => {
                showIntro(true);
                navigate("Overview");
              }}
            >
              Show getting started
            </button>
            <p>
              Ctrl+K searches records. Ctrl+N adds a record. Ctrl+Enter saves a
              form. Escape closes a dialog.
            </p>
            {native && (
              <>
                <h2>Backups and recovery</h2>
                <p>
                  Export privacy rules, documents, tasks, academic records,
                  jobs, trash and history to a new file on another drive. Choose
                  a unique recovery passphrase of at least 12 characters and
                  store it separately. Losing it makes that export unreadable.
                </p>
                <button
                  disabled={busy}
                  className="primary"
                  onClick={() => run({ kind: "Export" })}
                >
                  Export encrypted backup
                </button>
                <p>
                  Restoring replaces all records and disconnects Gmail locally
                  after confirmation. Local snapshots need this profile’s
                  original key.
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
            {page === "Overview" && intro && (
              <section className="pad guide">
                <header>
                  <h2>Getting started</h2>
                  <button onClick={() => showIntro(false)}>Dismiss</button>
                </header>
                <p>
                  {native
                    ? "Start with a fictional record. Set up recovery before entering real information. Gmail is optional."
                    : "This preview is temporary. Use sample records and launch the desktop app for encrypted storage."}
                </p>
                <div className="inline">
                  <button onClick={() => openJob()}>1 · Track a role</button>
                  <button onClick={() => navigate("Calendar")}>
                    2 · Set a follow-up
                  </button>
                  <button onClick={() => navigate("Settings")}>
                    3 · Review recovery
                  </button>
                  {native && (
                    <button onClick={() => navigate("Privacy")}>
                      4 · Check exclusions
                    </button>
                  )}
                </div>
              </section>
            )}
            {page === "Overview" && (
              <TodayList
                events={events}
                props={{ plan, targets, busy, native, act, openRecord }}
                openCalendar={(f) => {
                  navigate("Calendar");
                  setAgenda(f);
                }}
              />
            )}
            {page === "Overview" && (
              <>
                <p>
                  {mail.label} ·{" "}
                  {native
                    ? verified
                      ? "Last verified backup · " + verified + " UTC"
                      : "No verified backup recorded"
                    : "Desktop backups unavailable in preview"}
                </p>
                {recent.length > 0 && (
                  <details>
                    <summary>
                      Recent professor replies ({recent.length})
                    </summary>
                    {recent.map((reply, i) => (
                      <p key={i}>
                        {reply.date} · {reply.name} · {reply.notes}
                      </p>
                    ))}
                  </details>
                )}
                <div className="stats">
                  {["", "Applied", "Interview", "Offer"].map((s) => (
                    <button key={s} onClick={() => navigate("Jobs", s)}>
                      {s || "All jobs"}{" "}
                      <b>{jobs.filter((j) => !s || j.status === s).length}</b>
                    </button>
                  ))}
                </div>
              </>
            )}
            {company && (
              <>
                <button onClick={() => navigate("Companies")}>
                  ← All companies
                </button>
                {companies.has(company) && (
                  <details key={company}>
                    <summary>Rename company</summary>
                    <form
                      className="tools"
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const name = String(
                          new FormData(e.currentTarget).get("name"),
                        ).trim();
                        if (!name) return;
                        if (
                          norm(name) !== company &&
                          companies.has(norm(name))
                        ) {
                          message("A company with this name already exists.");
                          return;
                        }
                        const ids = companies.get(company)!.map((j) => j.id);
                        if (native) {
                          if (!(await run({ kind: "Rename", ids, name })))
                            return;
                        } else
                          setRecords(
                            records.map((j) =>
                              ids.includes(j.id)
                                ? {
                                    ...j,
                                    company: name,
                                    history: [
                                      "Renamed from " + j.company,
                                      ...j.history,
                                    ],
                                  }
                                : j,
                            ),
                          );
                        choose(norm(name));
                        message("");
                      }}
                    >
                      <input
                        aria-label="New company name"
                        name="name"
                        maxLength={250}
                        required
                        defaultValue={companies.get(company)?.[0].company}
                      />
                      <button disabled={busy}>
                        Rename for {companies.get(company)!.length} jobs
                      </button>
                    </form>
                  </details>
                )}
              </>
            )}
            <h2>
              {company
                ? companies.get(company)?.[0].company || company
                : page === "Overview"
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
              {page === "Jobs" && (
                <>
                  {needle && (
                    <div className="related">
                      {academics
                        .filter(
                          (a) =>
                            !a.archived &&
                            norm(
                              [a.name, ...Object.values(a.body.fields)].join(
                                " ",
                              ),
                            ).includes(needle),
                        )
                        .slice(0, 10)
                        .map((a) => (
                          <button
                            key={a.id}
                            onClick={() => {
                              navigate("Academics");
                              focusAcademic(a);
                            }}
                          >
                            {a.kind} · {a.name}
                          </button>
                        ))}
                      {plan.tasks
                        .filter((t) => norm(t.title).includes(needle))
                        .slice(0, 10)
                        .map((t) => (
                          <button
                            key={t.id}
                            onClick={() => navigate("Calendar")}
                          >
                            Calendar · {t.title} · {t.due.slice(0, 10)}
                          </button>
                        ))}
                      {docs
                        .filter((d) => norm(d.filename).includes(needle))
                        .slice(0, 10)
                        .map((d) => (
                          <button
                            key={d.digest}
                            onClick={() => navigate("Documents")}
                          >
                            Document · {d.filename}
                          </button>
                        ))}
                    </div>
                  )}
                  <details className="tableOptions">
                    <summary>
                      Table options & bulk changes{" "}
                      {selected.length > 0 && `· ${selected.length} selected`}
                    </summary>
                    <div className="inline">
                      <label>
                        Sort by
                        <select
                          value={order}
                          onChange={(e) => {
                            sort(e.target.value);
                            localStorage.setItem("order", e.target.value);
                          }}
                        >
                          {[
                            "Newest",
                            "Company",
                            "Role",
                            "Applied",
                            "Status",
                          ].map((x) => (
                            <option key={x}>{x}</option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Extra column
                        <select
                          value={column}
                          onChange={(e) => {
                            extra(e.target.value);
                            localStorage.setItem("column", e.target.value);
                          }}
                        >
                          <option value="">None</option>
                          {Object.entries(fields).map(([key, label]) => (
                            <option value={key} key={key}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button
                        onClick={() => {
                          remember(stage);
                          localStorage.setItem("stage", stage);
                        }}
                      >
                        {stage ? "Save status filter" : "Clear saved filter"}
                      </button>
                      {preset && (
                        <button onClick={() => filter(preset)}>
                          Show saved · {preset}
                        </button>
                      )}
                    </div>
                    <div className="inline">
                      <button
                        onClick={() =>
                          pick(matches.slice(0, limit).map((j) => j.id))
                        }
                      >
                        Select visible jobs
                      </button>
                      <button onClick={() => pick([])}>Clear selection</button>
                      <label>
                        New status
                        <select
                          value={bulk}
                          onChange={(e) => changeBulk(e.target.value)}
                        >
                          {stages.map((s) => (
                            <option key={s}>{s}</option>
                          ))}
                        </select>
                      </label>
                      <button
                        className="primary"
                        disabled={busy || !selected.length}
                        onClick={applyBulk}
                      >
                        Update {selected.length} jobs
                      </button>
                    </div>
                  </details>
                </>
              )}
              {matches.length ? (
                <>
                  <table>
                    <thead>
                      <tr>
                        {page === "Jobs" && <th>Select</th>}
                        <th>Company</th>
                        <th>Role</th>
                        <th>Status</th>
                        <th>Applied</th>
                        {page === "Jobs" && column && <th>{fields[column]}</th>}
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {matches.slice(0, limit).map((job) => (
                        <tr key={job.id}>
                          {page === "Jobs" && (
                            <td>
                              <input
                                type="checkbox"
                                aria-label={`Select ${job.company} · ${job.title}`}
                                checked={selected.includes(job.id)}
                                onChange={(e) =>
                                  pick(
                                    e.target.checked
                                      ? [...selected, job.id]
                                      : selected.filter((id) => id !== job.id),
                                  )
                                }
                              />
                            </td>
                          )}
                          <td>
                            {job.deleted ? (
                              job.company
                            ) : (
                              <button
                                className="link"
                                onClick={() => {
                                  navigate("Jobs");
                                  choose(norm(job.company));
                                }}
                              >
                                {job.company}
                              </button>
                            )}
                            <small>{job.details.location}</small>
                          </td>
                          <td>
                            {job.title}
                            {Object.keys(job.details).length > 0 && (
                              <details>
                                <summary>Details</summary>
                                {Object.entries(job.details).map(
                                  ([key, value]) => (
                                    <p key={key}>
                                      <b>{fields[key]}</b>
                                      <br />
                                      {value}
                                    </p>
                                  ),
                                )}
                              </details>
                            )}
                            <details>
                              <summary>History</summary>
                              {plan.tasks
                                .filter((t) => t.target === job.id)
                                .map((t) => (
                                  <p key={t.id}>
                                    Task · {t.title} · {t.due.slice(0, 10)}
                                  </p>
                                ))}
                              {docs
                                .filter((d) => d.links.includes(job.id))
                                .map((d) => (
                                  <p key={d.digest}>Document · {d.filename}</p>
                                ))}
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
                          {page === "Jobs" && column && (
                            <td>{job.details[column] || "—"}</td>
                          )}
                          <td>
                            {!job.deleted && (
                              <button
                                disabled={busy}
                                onClick={() => openJob(job)}
                              >
                                Edit
                              </button>
                            )}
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
                  {matches.length > limit && (
                    <button onClick={() => show(limit + 50)}>
                      Show more · {limit} of {matches.length}
                    </button>
                  )}
                </>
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
      {interview && (
        <div className="overlay" role="dialog" aria-label="Schedule interview">
          <section className="pad panel">
            <p>
              Moved to an interview stage. Add the date and time now so you get
              reminders, or skip and add it later in the calendar.
            </p>
            <TaskForm
              task={interview}
              targets={targets}
              busy={busy}
              heading="Schedule the interview"
              cancelLabel="Skip for now"
              onCancel={() => askInterview(null)}
              onSave={async (task) => {
                const ok = await act({ kind: "Task", task });
                if (ok) askInterview(null);
                return ok;
              }}
            />
          </section>
        </div>
      )}
      <dialog
        ref={dialog}
        aria-label={editing ? "Edit job" : "Add job"}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <form
          key={formKey}
          onChange={(e) => {
            const form = new FormData(e.currentTarget);
            const role = String(form.get("title") || "");
            const employer = String(form.get("company") || "");
            const similar = records.find(
              (j) =>
                !j.deleted &&
                j.id !== editing?.id &&
                norm(j.company) === norm(employer) &&
                norm(role).length >= 3 &&
                (norm(j.title).includes(norm(role)) ||
                  norm(role).includes(norm(j.title))),
            );
            suggest(
              similar
                ? "Similar role · " +
                    similar.title +
                    " (" +
                    similar.status +
                    ")"
                : "",
            );
            warn("");
            report("");
          }}
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const data = new FormData(form);
            const field = (key: string) => String(data.get(key)).trim();
            const status = field("status");
            const job: Draft = {
              company: field("company"),
              title: field("title"),
              status,
              date: ["Saved", "Preparing"].includes(status)
                ? ""
                : field("date"),
              details: Object.fromEntries(
                Object.keys(fields)
                  .filter((k) => field(k))
                  .map((k) => [k, field(k)]),
              ),
            };
            const error = validate(job);
            if (error) {
              report(error);
              return;
            }
            const match = indexJobs(
              records.filter((j) => !j.deleted && j.id !== editing?.id),
            )(job);
            if (match.duplicate && warning !== match.text) {
              warn(match.text);
              return;
            }
            const another =
              (e.nativeEvent as SubmitEvent).submitter?.id === "another";
            if (!(await save([job], editing?.id))) return;
            if (editing && editing.status !== job.status)
              offerInterview(
                editing.id,
                job.status,
                job.company + " · " + job.title,
              );
            if (another) {
              reset((n) => n + 1);
              suggest("");
              warn("");
              report("");
              dialog.current?.scrollTo?.(0, 0);
            } else dialog.current?.close();
          }}
        >
          <header>
            <h2>{editing ? "Edit job" : "Add job"}</h2>
            <button
              type="button"
              disabled={busy}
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
              list="known-companies"
              defaultValue={
                editing?.company ?? companies.get(company)?.[0].company ?? ""
              }
              maxLength={250}
              required
              pattern=".*\S.*"
              autoFocus
            />
          </label>
          <label>
            Role
            <input
              defaultValue={editing?.title}
              name="title"
              maxLength={250}
              required
              pattern=".*\S.*"
            />
          </label>
          <label>
            Status
            <select name="status" defaultValue={editing?.status ?? "Applied"}>
              {stages.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label>
            Applied on (ignored for Saved and Preparing)
            <input
              name="date"
              type="date"
              defaultValue={editing?.date ?? today()}
            />
          </label>
          <datalist id="known-companies">
            {[...companies.values()].map((roles) => (
              <option key={roles[0].id} value={roles[0].company} />
            ))}
          </datalist>
          <div className="grid">
            {["jobId", "url"].map((k) => (
              <label key={k}>
                {fields[k]}
                <input name={k} defaultValue={editing?.details[k]} />
              </label>
            ))}
          </div>
          <details open={!!editing}>
            <summary>More job details</summary>
            <div className="grid">
              {Object.keys(fields)
                .slice(2)
                .map((k) => (
                  <label key={k}>
                    {fields[k]}
                    {["description", "notes"].includes(k) ? (
                      <textarea
                        rows={4}
                        name={k}
                        defaultValue={editing?.details[k]}
                      />
                    ) : (
                      <input
                        name={k}
                        type={
                          ["deadline", "followUp"].includes(k) ? "date" : "text"
                        }
                        defaultValue={editing?.details[k]}
                      />
                    )}
                  </label>
                ))}
            </div>
          </details>
          {suggestion && !warning && <p>{suggestion}</p>}
          {warning && (
            <p role="alert">{warning}. Save again to keep both applications.</p>
          )}
          {formError && <p role="alert">{formError}</p>}
          {native ? (
            notice && <p role="alert">{notice}</p>
          ) : (
            <p>Sample jobs last for this session only.</p>
          )}
          <header>
            <button disabled={busy} className="primary">
              {warning ? "Save anyway" : editing ? "Save changes" : "Save job"}
            </button>
            {!editing && (
              <button disabled={busy} id="another">
                Save and add another
              </button>
            )}
          </header>
        </form>
      </dialog>
    </div>
  );
}
