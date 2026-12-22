import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { invoke, isTauri } from "@tauri-apps/api/core";
import {
  Bookmark,
  Radar,
  CalendarRange,
  Building2,
  CalendarDays,
  Check,
  ChartColumn,
  ClipboardList,
  FileSpreadsheet,
  Files,
  LayoutDashboard,
  Mail,
  MailPlus,
  PanelLeft,
  Settings as SettingsIcon,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { type Draft, type Job } from "./features/jobs";
import AcademicsPage, {
  AcademicEditor,
  AcademicPanel,
  create as newRecord,
  type Academic,
  type FileChanges,
} from "./features/Academics";
import Planner, { ReminderSettings, TaskForm, blank, type Op } from "./features/Planner";
import { initial, schedule, dueIds, putTask, removeTask, setMark, type Plan, type Task } from "./features/schedule";
import Vault, { encode, guessKind, type Doc } from "./features/Vault";
import Viewer from "./features/Viewer";
import CvLibrary from "./features/CvLibrary";
import { noLibrary, type Library } from "./features/cvs";
import WatchPage from "./features/Watch";
import WeeklyPage from "./features/Weekly";
import { headline, summary, weekKey } from "./features/weekly";
import { due, noWatching, type Role, type Watching } from "./features/watch";
import type { Paper } from "./features/papers";
import type { Letter } from "./features/letters";
import { setLettersRef } from "./features/Letters";
import { describe } from "./features/Attach";
import Privacy, { checkPrivacyBridge } from "./features/Privacy";
import Gmail, { useGmail } from "./features/Gmail";
import Analytics from "./features/Analytics";
import Csv from "./features/Csv";
import Dashboard from "./features/Dashboard";
import JobsPage, { JobForm, JobPanel } from "./features/Jobs";
import { Organizations, SettingsPage, TrashPage } from "./features/Pages";
import { asText, report, type Report } from "./features/Export";
import DropsPage, { DropForm, dropTag, type CvDrop, type DropUpload } from "./features/Drops";
import { academicTag, defaultCountries, groupOf, jobTag, utcDay, type Track, type TrackView } from "./features/status";
import {
  AppContext,
  PageHeader,
  openExternal,
  type Action,
  type Ctx,
  type Page,
  type Preset,
} from "./app/context";
import { Modal, niceDate, todayIso, topWindow, useTopWindow } from "./ui/controls";
import TemplatesPage from "./features/Templates";
import SavedLinksPage from "./features/SavedLinks";
import Compose from "./features/Compose";
import { noOutreach, type Outreach, type SavedLink } from "./features/mail";
import { DEFAULT_HOME, type Rates } from "./features/money";

const icons: Record<Page, typeof LayoutDashboard> = {
  Dashboard: LayoutDashboard,
  Applications: ClipboardList,
  "Saved links": Bookmark,
  "Company watch": Radar,
  "Weekly summary": CalendarRange,
  Templates: MailPlus,
  Calendar: CalendarDays,
  Documents: Files,
  Insights: ChartColumn,
  Organizations: Building2,
  "Import & export": FileSpreadsheet,
  Trash: Trash2,
  Gmail: Mail,
  Privacy: ShieldCheck,
  Settings: SettingsIcon,
};
/** Gmail import is turned off: its pages are hidden and nothing contacts Google. The code stays for later. */
export const GMAIL = false;
const labels: Partial<Record<Page, string>> = { Trash: "Trash & archive" };
/** Sidebar: daily work first, then understanding, then housekeeping. */
const sections: [string, Page[]][] = [
  ["Track", ["Dashboard", "Weekly summary", "Applications", "Saved links", "Company watch", "Templates", "Calendar", "Documents"]],
  ["Understand", ["Insights", "Organizations"]],
  ["Manage", ["Import & export", "Trash"]],
  ["Setup", GMAIL ? ["Gmail", "Privacy", "Settings"] : ["Settings"]],
];
const interviewStages = ["Interview", "Final interview", "Meeting"];
type AppInfo = { version: string; platform: string; smoke_test: boolean };
type Workspace = {
  jobs: Job[];
  academics: Academic[];
  drops?: CvDrop[];
  outreach?: Outreach;
  cvs?: Library;
  watching?: Watching;
  papers?: Paper[];
  letters?: Letter[];
  plan: Plan;
  documents: Doc[];
  folder: string;
  verified: string | null;
};

export default function App() {
  const native = isTauri();
  const shell = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState<Page>("Dashboard");
  const [preset, setPreset] = useState<Preset>({});
  const [visit, bump] = useState(0);
  const [small, collapse] = useState(localStorage.getItem("sidebar") === "compact");
  const [narrow, setNarrow] = useState(() => window.matchMedia?.("(max-width: 1000px)").matches ?? false);
  useEffect(() => {
    const query = window.matchMedia?.("(max-width: 1000px)");
    if (!query) return;
    const change = () => setNarrow(query.matches);
    query.addEventListener("change", change);
    return () => query.removeEventListener("change", change);
  }, []);
  const compact = small || narrow;
  const [intro, welcome] = useState(localStorage.getItem("intro") === "show");
  const [large, enlarge] = useState(localStorage.getItem("large") === "yes");
  const [theme, setTheme] = useState(localStorage.getItem("theme") || "System");
  const [track, setTrackState] = useState<TrackView>(() => (localStorage.getItem("track") as TrackView) || "all");
  const [pair, setPair] = useState<Track>(() => (localStorage.getItem("pair") as Track) || "academic");
  function setTrack(t: TrackView) {
    setTrackState(t);
    localStorage.setItem("track", t);
    if (t !== "all") {
      setPair(t);
      localStorage.setItem("pair", t);
    }
  }
  /** Shows one side on pages that have two, without changing "Both" elsewhere. */
  function showPair(t: Track) {
    if (track !== "all") setTrack(t);
    else {
      setPair(t);
      localStorage.setItem("pair", t);
    }
  }
  const [version, setVersion] = useState("preview");
  const [records, setRecords] = useState<Job[]>([]);
  const [academics, setAcademics] = useState<Academic[]>([]);
  const [drops, setDrops] = useState<CvDrop[]>([]);
  const [outreach, setOutreach] = useState<Outreach>(noOutreach);
  const [cvs, setCvs] = useState<Library>(noLibrary);
  const [watching, setWatching] = useState<Watching>(noWatching);
  const [papers, setPapers] = useState<Paper[]>([]);
  const [letters, setLetters] = useState<Letter[]>([]);
  const lettersNow = useRef<Letter[]>([]);
  setLettersRef(() => lettersNow.current);
  const [checking, setChecking] = useState(false);
  const [rates, setRates] = useState<Rates | null>(null);
  const [writing, setWriting] = useState<string[]>([]);
  const [plan, setPlan] = useState<Plan>(initial);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [folder, setFolder] = useState("");
  const [verified, lastBackup] = useState<string | null>(null);
  const [viewing, view] = useState<Doc>();
  // A file open in the viewer closes when you go to another page.
  useEffect(() => view(undefined), [page]);
  const [now, tick] = useState(() => new Date());
  const [ready, setReady] = useState(!native);
  const readyNow = useRef(!native);
  const mail = useGmail(GMAIL && native && ready);
  const [busy, setBusy] = useState(false);
  const [prompting, setPrompting] = useState(false);
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null);
  const message = (text: string, bad = false) => setNote(text ? { text, bad } : null);
  const failed = (error: unknown) => message(String(error), true);
  const latest = useRef<Job[]>([]);

  /* ---------- talking to Rust ---------- */
  /** Practice mode (a plain browser) keeps templates, saved links and settings in memory. */
  function practice(action: Action) {
    const a = action as Action & Record<string, any>;
    const id = () => crypto.randomUUID();
    switch (a.kind) {
      case "Category":
        setOutreach((o) => ({
          ...o,
          categories: a.category.id
            ? o.categories.map((c) => (c.id === a.category.id ? a.category : c))
            : [...o.categories, { ...a.category, id: id() }],
        }));
        return true;
      case "Template":
        setOutreach((o) => ({
          ...o,
          templates: a.template.id
            ? o.templates.map((t) => (t.id === a.template.id ? a.template : t))
            : [...o.templates, { ...a.template, id: id() }],
        }));
        return true;
      case "Keep":
        setOutreach((o) => ({
          ...o,
          links: a.link.id ? o.links.map((l) => (l.id === a.link.id ? a.link : l)) : [{ ...a.link, id: id() }, ...o.links],
        }));
        return true;
      case "Sent":
        setOutreach((o) => ({ ...o, emails: [{ ...a.sent.email, id: id() }, ...o.emails] }));
        return true;
      case "Preferences":
        setPlan((p) => ({
          ...p,
          ...(a.currency ? { currency: a.currency } : {}),
          ...(a.checklist ? { checklist: a.checklist } : {}),
          ...(a.placeholders ? { placeholders: a.placeholders } : {}),
          ...(a.weekly ? { weekly: a.weekly } : {}),
        }));
        return true;
      case "Load":
        return true;
    }
    message("Open the desktop app to do this.");
    return false;
  }
  /* Changes go to Rust one at a time, in the order they were made. One that arrives while
     another is running waits for it, so nothing the person did is dropped. */
  const line = useRef<Promise<unknown>>(Promise.resolve());
  const waiting = useRef<{ key: string; quiet: boolean }[]>([]);
  /** Changes when a backup replaces the records: what was still waiting belonged to the old ones. */
  const era = useRef(0);
  const [stuck, setStuck] = useState("");
  async function run(action: Action): Promise<boolean> {
    if (!native) return practice(action);
    // ApplyTrack's own upkeep never locks a form or clears a message.
    const quiet = ["Load", "Notify", "Weekly"].includes(action.kind);
    // A double click must not save twice, and a record still being saved is not
    // saved again from the copy it is replacing.
    const a = action as Action & { record?: { id?: string }; id?: string | null };
    const key =
      a.kind === "Academic" && a.record?.id
        ? "Academic:" + a.record.id
        : a.kind === "Save" && a.id
          ? "Save:" + a.id
          : JSON.stringify(action);
    if (waiting.current.some((w) => w.key === key)) return false;
    const entry = { key, quiet };
    waiting.current.push(entry);
    const born = era.current;
    const before = line.current;
    let release = () => {};
    line.current = new Promise<void>((done) => (release = done));
    if (!quiet || !readyNow.current) {
      setBusy(true);
      message("");
    }
    const files = ["Export", "Import", "LocalRestore"].includes(action.kind);
    try {
      await before;
      if (born !== era.current) return false;
      if (files) setPrompting(true);
      take(await invoke<Workspace>("records", { action }));
      setStuck("");
      if (["Import", "LocalRestore"].includes(action.kind)) {
        era.current++;
        void mail.run("Status");
        message("Backup restored. Your previous records are in Backups.");
      }
      if (action.kind === "Export") message("Backup copy checked and saved.");
      return true;
    } catch (error) {
      if (action.kind === "Notify") message("Desktop notification failed. Check notification settings and libnotify-bin.", true);
      else failed(error);
      if (!readyNow.current) setStuck(String(error));
      return false;
    } finally {
      waiting.current = waiting.current.filter((w) => w !== entry);
      if (files) setPrompting(false);
      if (!waiting.current.some((w) => !w.quiet)) setBusy(false);
      release();
    }
  }
  /** Shows what the desktop side sent back after any change. */
  function take(data: Workspace) {
      setFolder(data.folder);
      setRecords(data.jobs);
      latest.current = data.jobs;
      setPlan(data.plan);
      lastBackup(data.verified);
      setDocs(data.documents);
      setAcademics(data.academics);
      setDrops(data.drops ?? []);
      setOutreach(data.outreach ?? noOutreach);
      setCvs(data.cvs ?? noLibrary);
      setWatching(data.watching ?? noWatching);
      setPapers(data.papers ?? []);
      setLetters(data.letters ?? []);
      lettersNow.current = data.letters ?? [];
      readyNow.current = true;
      setReady(true);
  }
  // Messages show in the window on top: everything behind an open window cannot be read or clicked.
  const top = useTopWindow();
  useEffect(() => {
    if (!note || busy) return;
    const t = setTimeout(() => setNote(null), note.bad ? 20000 : 9000);
    return () => clearTimeout(t);
  }, [note, busy]);

  /* ---------- derived ---------- */
  const targets = useMemo(() => {
    const m = new Map<string, string>();
    for (const j of records)
      m.set(j.id, jobTag(j) + " · " + j.company + " · " + j.title + (j.deleted ? " (trash)" : ""));
    for (const d of drops) m.set(d.id, dropTag(d) + " · CV drop · " + d.company + (d.deleted ? " (trash)" : ""));
    for (const l of outreach.links) m.set(l.id, "Saved link · " + l.url);
    for (const a of academics)
      m.set(
        a.id,
        academicTag(a) + " · " + a.name + (a.body.fields.Intake ? " · " + a.body.fields.Intake : "") + (a.archived ? " (archived)" : ""),
      );
    return m;
  }, [records, academics, drops, outreach.links]);
  /* Records an email can be linked to: Gmail imports update only active jobs and academic records. */
  const linkable = useMemo(() => {
    const m = new Map<string, string>();
    for (const j of records) if (!j.deleted) m.set(j.id, targets.get(j.id)!);
    for (const a of academics) if (!a.archived) m.set(a.id, targets.get(a.id)!);
    return m;
  }, [records, academics, targets]);
  const tracks = useMemo(() => {
    const m = new Map<string, Track>();
    for (const j of records) m.set(j.id, "professional");
    for (const a of academics) m.set(a.id, "academic");
    for (const d of drops) m.set(d.id, "professional");
    for (const l of outreach.links) m.set(l.id, l.kind === "job" ? "professional" : "academic");
    return m;
  }, [records, academics, drops, outreach.links]);
  const events = useMemo(
    () => schedule(plan, records, academics, now, undefined, outreach.links),
    [plan, records, academics, now, outreach.links],
  );

  /* ---------- calendar ---------- */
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
  const [taskDraft, setTaskDraft] = useState<{ task: Task; interview: boolean } | null>(null);
  function offerInterview(target: string, status: string, label: string) {
    if (!interviewStages.includes(status)) return;
    const upcoming = plan.tasks.some(
      (t) => t.target === target && t.kind === "Interview" && plan.marks[t.id] !== "done" && Date.parse(t.due) > Date.now(),
    );
    if (upcoming) return;
    setTaskDraft({
      interview: true,
      task: blank(todayIso(), "", {
        kind: "Interview",
        target,
        title: (status === "Meeting" ? "Meeting · " : "Interview · ") + label,
      }),
    });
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
      failed(error);
    }
  }
  async function exportIcs(ics: string, name: string) {
    try {
      if (native) await invoke("export_calendar", { ics, name });
      else {
        const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
        const a = document.createElement("a");
        a.href = url;
        a.download = name + ".ics";
        a.click();
        URL.revokeObjectURL(url);
      }
      message("Calendar file saved. Open it with GNOME Calendar, or import it in Google Calendar under Settings › Import.");
      return true;
    } catch (error) {
      if (String(error) !== "Cancelled") failed(error);
      return false;
    }
  }

  /* ---------- jobs ---------- */
  const nextSerial = (list: { serial?: number }[]) => Math.max(0, ...list.map((x) => x.serial ?? 0)) + 1;
  async function setJobStatus(job: Job, status: string) {
    if (status === job.status) return;
    if (native) {
      if (!(await run({ kind: "Status", id: job.id, status, date: todayIso() }))) return;
    } else
      setRecords((rs) =>
        rs.map((j) =>
          j.id === job.id
            ? { ...j, status, date: j.date || (status === "Applied" ? todayIso() : ""), history: [stamp() + status, ...j.history] }
            : j,
        ),
      );
    offerInterview(job.id, status, job.company + " · " + job.title);
  }
  /* A short "Undo" after moving something to the trash or the archive. */
  const [undoable, setUndoable] = useState<{ text: string; revert: () => void } | null>(null);
  useEffect(() => {
    if (!undoable) return;
    const t = window.setTimeout(() => setUndoable(null), 8000);
    return () => window.clearTimeout(t);
  }, [undoable]);
  async function trashJobs(list: Job[], deleted: boolean) {
    const moved: Job[] = [];
    for (const job of list) {
      if (native) {
        if (!(await run({ kind: "Trash", id: job.id, deleted }))) break;
      } else
        setRecords((rs) =>
          rs.map((j) =>
            j.id === job.id ? { ...j, deleted, history: [stamp() + (deleted ? "Moved to trash" : "Restored"), ...j.history] } : j,
          ),
        );
      moved.push(job);
    }
    if (!deleted) setUndoable(null);
    else if (moved.length)
      setUndoable({
        text: moved.length === 1 ? `Moved “${moved[0].company} · ${moved[0].title}” to the trash.` : `Moved ${moved.length} jobs to the trash.`,
        revert: () => void trashJobs(moved, false),
      });
  }
  /* Permanent delete: confirm first, hide the record, and only delete it
     once the undo window has passed. Nothing is ever deleted automatically. */
  const UNDO_SECONDS = 8;
  const [confirming, confirmPurge] = useState<{ id: string; label: string } | null>(null);
  const [undo, setUndo] = useState<{ id: string; label: string; left: number; action?: Action } | null>(null);
  const undoTimer = useRef<number | undefined>(undefined);
  /** Deleted for good, but not yet gone from what Rust last sent. */
  const [leaving, setLeaving] = useState<string[]>([]);
  async function commitPurge(id: string, action?: Action) {
    window.clearInterval(undoTimer.current);
    setUndo(null);
    setLeaving((l) => [...l, id]);
    try {
      await finishPurge(id, action);
    } finally {
      setLeaving((l) => l.filter((x) => x !== id));
    }
  }
  async function finishPurge(id: string, action?: Action) {
    if (action) {
      if (native) await run(action);
      else if (action.kind === "Unshelve")
        setOutreach((o) => ({
          ...o,
          categories: o.categories.filter((c) => c.id !== id),
          templates: o.templates.filter((t) => t.id !== id && t.category !== id),
        }));
      else if (action.kind === "Untask") setPlan((p) => removeTask(p, id));
      else if (action.kind === "Unkeep") setOutreach((o) => ({ ...o, links: o.links.filter((l) => l.id !== id) }));
      return;
    }
    if (native) await run({ kind: "Purge", id });
    else {
      setRecords((rs) => rs.filter((j) => j.id !== id));
      setAcademics((as) => as.filter((a) => a.id !== id));
      setDrops((ds) => ds.filter((d) => d.id !== id));
    }
  }
  function startPurge(id: string, label: string, action?: Action) {
    if (undo) void commitPurge(undo.id, undo.action);
    confirmPurge(null);
    if (!action) openPanel("");
    setUndo({ id, label, left: UNDO_SECONDS, action });
    window.clearInterval(undoTimer.current);
    undoTimer.current = window.setInterval(() => {
      setUndo((u) => (u ? { ...u, left: u.left - 1 } : u));
    }, 1000);
  }
  useEffect(() => {
    if (undo && undo.left <= 0) void commitPurge(undo.id, undo.action);
  }, [undo]);
  function cancelPurge() {
    window.clearInterval(undoTimer.current);
    setUndo(null);
  }
  async function bulkStatus(ids: string[], status: string) {
    if (native) return run({ kind: "Bulk", ids, status, date: todayIso() });
    const set = new Set(ids);
    setRecords((rs) =>
      rs.map((j) =>
        set.has(j.id)
          ? { ...j, status, date: j.date || (status === "Applied" ? todayIso() : ""), history: [stamp() + status, ...j.history] }
          : j,
      ),
    );
    return true;
  }
  const [jobForm, setJobForm] = useState<{ job?: Job; company?: string; link?: SavedLink; role?: Role } | null>(null);
  const [fromLink, setFromLink] = useState<SavedLink | null>(null);
  /** After a record is made from a saved link, the link points at it. */
  async function linkMade(link: SavedLink | null | undefined, record: string) {
    if (link?.id && record) await run({ kind: "Keep", link: { ...link, record } });
  }
  async function saveJob(
    draft: Draft,
    id: string | undefined,
    all: { field: string; filename: string; encoded: string }[],
  ) {
    const before = new Set(latest.current.map((j) => j.id));
    const old = latest.current.find((j) => j.id === id)?.status;
    const advert = all.find((u) => u.field === "advert");
    const uploads = all.filter((u) => u.field !== "advert");
    if (native) {
      if (!(await run({ kind: "Save", draft, id: id ?? null, uploads }))) return false;
      const saved = id ?? latest.current.find((j) => !before.has(j.id))?.id;
      if (advert && saved)
        await run({ kind: "Document", filename: advert.filename, category: "Other", encoded: advert.encoded, targets: [saved] });
      if (!id && saved) await linkMade(jobForm?.link, saved);
      const role = jobForm?.role;
      if (!id && saved && role) await run({ kind: "RoleState", watch: role.watch, key: role.key, state: "added" });
      // "Save and add another" starts a job of its own, not a second one from the same link.
      if (!id) setJobForm((f) => (f ? { ...f, link: undefined, role: undefined } : f));
    } else if (id) {
      setRecords((rs) =>
        rs.map((j) => (j.id === id ? { ...j, ...draft, history: [stamp() + "Edited · " + draft.status, ...j.history] } : j)),
      );
    } else {
      const added: Job = {
        ...draft,
        id: crypto.randomUUID(),
        deleted: false,
        serial: nextSerial(latest.current),
        history: [stamp() + "Added · " + draft.status],
      };
      latest.current = [added, ...latest.current];
      setRecords(latest.current);
    }
    const label = draft.company + " · " + draft.title;
    if (!id) {
      const added = latest.current.find((j) => !before.has(j.id));
      if (added) offerInterview(added.id, draft.status, label);
    } else if (old !== draft.status) offerInterview(id, draft.status, label);
    // A new job shows in the list it went to. Editing one leaves you where you were.
    if (!id) {
      if (page !== "Organizations" && page !== "Dashboard") {
        showPair("professional");
        setProView("jobs");
      }
      if (page !== "Applications" && page !== "Organizations" && page !== "Dashboard") go("Applications");
    }
    return true;
  }
  useEffect(() => {
    latest.current = records;
  }, [records]);

  /* ---------- CV drops ---------- */
  const [proView, setProViewState] = useState<"jobs" | "drops">(() =>
    localStorage.getItem("proView") === "drops" ? "drops" : "jobs",
  );
  function setProView(v: "jobs" | "drops") {
    setProViewState(v);
    localStorage.setItem("proView", v);
  }
  async function setCountries(list: string[]) {
    if (native) return run({ kind: "Countries", list });
    setPlan((p) => ({ ...p, countries: list }));
    return true;
  }
  /* ---------- export one record ---------- */
  const [printing, setPrinting] = useState<Report | null>(null);
  async function exportRecord(id: string, format: "text" | "pdf") {
    const r = report(id, { jobs: records, academics, drops, docs, plan, targets });
    if (r) await exportReport(r, format);
  }
  async function exportReport(r: Report, format: "text" | "pdf", plain?: string) {
    if (format === "pdf") {
      setPrinting({ ...r });
      return;
    }
    const text = plain ?? asText(r);
    try {
      if (native) await invoke("export_text", { text, name: r.file });
      else {
        const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
        const a = document.createElement("a");
        a.href = url;
        a.download = r.file + ".txt";
        a.click();
        URL.revokeObjectURL(url);
      }
      message("Saved " + r.title + " as a text file.");
    } catch (error) {
      if (String(error) !== "Cancelled") failed(error);
    }
  }
  useEffect(() => {
    if (!printing) return;
    // Print once the report is on the page; the system window offers "Print to File" for a PDF.
    const t = window.setTimeout(() => {
      if (native) invoke("print_page").catch(failed);
      else window.print();
    }, 150);
    return () => window.clearTimeout(t);
  }, [printing]);
  const [dropForm, setDropForm] = useState<{ drop?: CvDrop; from?: CvDrop } | null>(null);
  async function saveDrop(drop: CvDrop, uploads: DropUpload[]) {
    if (native) return run({ kind: "Drop", drop, uploads });
    setDrops((ds) =>
      drop.id
        ? ds.map((d) => (d.id === drop.id ? drop : d))
        : [{ ...drop, id: crypto.randomUUID(), serial: nextSerial(ds) }, ...ds],
    );
    return true;
  }
  function setDropStatus(drop: CvDrop, status: string) {
    if (status === drop.status) return;
    if (native) void run({ kind: "DropStatus", id: drop.id, status });
    else setDrops((ds) => ds.map((d) => (d.id === drop.id ? { ...d, status } : d)));
  }
  async function trashDrop(drop: CvDrop, deleted: boolean) {
    if (native) {
      if (!(await run({ kind: "DropTrash", id: drop.id, deleted }))) return;
    } else setDrops((ds) => ds.map((d) => (d.id === drop.id ? { ...d, deleted } : d)));
    setUndoable(
      deleted
        ? { text: `Moved the CV drop at “${drop.company}” to the trash.`, revert: () => void trashDrop(drop, false) }
        : null,
    );
  }

  /* ---------- academics ---------- */
  const [academicForm, setAcademicForm] = useState<Academic | null>(null);
  const academicsNow = useRef<Academic[]>([]);
  academicsNow.current = academics;
  async function saveAcademic(record: Academic, files?: FileChanges) {
    const before = academicsNow.current.find((a) => a.id === record.id);
    // Moving a program or scholarship past the planning stage records the day it
    // was sent, so Insights can count it without asking for the date.
    if (
      (record.kind === "PhD" || record.kind === "Scholarship") &&
      !record.body.fields["Submitted on"] &&
      groupOf(record.kind, record.status) !== "Planned" &&
      (!before || groupOf(before.kind, before.status) === "Planned")
    )
      record = { ...record, body: { ...record.body, fields: { ...record.body.fields, "Submitted on": todayIso() } } };
    const saved = () => {
      if (before && before.status !== record.status) offerInterview(record.id, record.status, record.name);
      if (before?.archived && !record.archived) setUndoable(null);
      if (before && !before.archived && record.archived)
        setUndoable({
          text: `Archived “${record.name}”.`,
          revert: () => void saveAcademic({ ...(academicsNow.current.find((a) => a.id === record.id) ?? record), archived: false }),
        });
    };
    if (native) {
      if (!(await run({ kind: "Academic", record }))) return false;
      saved();
      for (const file of files?.upload ?? [])
        if (
          !(await run({
            kind: "Document",
            filename: file.name,
            category: guessKind(file.name) || "Other",
            encoded: await encode(file),
            targets: [record.id],
          }))
        )
          return false;
      for (const digest of [...(files?.attach ?? []), ...(files?.detach ?? [])]) {
        const doc = docs.find((d) => d.digest === digest);
        if (!doc) continue;
        const others = doc.links.filter((id) => id !== record.id);
        const linked = files?.attach.includes(digest) ? [...others, record.id] : others;
        if (!(await run({ kind: "Link", digest, targets: linked }))) return false;
      }
      return true;
    }
    setAcademics((prev) =>
      prev.some((a) => a.id === record.id)
        ? prev.map((a) => (a.id === record.id ? record : a))
        : [{ ...record, serial: nextSerial(prev) }, ...prev],
    );
    saved();
    return true;
  }

  /* ---------- navigation ---------- */
  const [panel, openPanel] = useState("");
  const [reminders, showReminders] = useState(false);
  function go(next: Page, p: Preset = {}) {
    setPage(next);
    setPreset(p);
    bump((n) => n + 1);
    openPanel("");
  }
  function openRecord(id: string) {
    const link = outreach.links.find((l) => l.id === id);
    const drop = drops.find((d) => d.id === id);
    if (link) {
      showPair(link.kind === "job" ? "professional" : "academic");
      go("Saved links", { record: id });
    } else if (drop) {
      showPair("professional");
      if (!drop.deleted) setProView("drops");
      go(drop.deleted ? "Trash" : "Applications", { record: id });
    } else openPanel(id);
  }
  useEffect(() => {
    document.getElementById("page-heading")?.focus();
  }, [page]);

  /* ---------- start-up, timers and shortcuts ---------- */
  useEffect(() => {
    if (native)
      invoke<AppInfo>("app_info")
        .then(async (info) => {
          setVersion(info.version);
          if (info.smoke_test) {
            await checkPrivacyBridge();
            return invoke("frontend_ready", { version: info.version });
          }
          void run({ kind: "Load" });
        })
        .catch(() => message("Desktop info unavailable. Please restart.", true));
  }, []);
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
  const notifyAgain = useRef(0);
  useEffect(() => {
    if (!native || !ready || !plan.enabled || now.getTime() < notifyAgain.current) return;
    const ids = dueIds(events, plan, now.getTime());
    if (!ids.length || waiting.current.some((w) => w.key.startsWith('{"kind":"Notify"'))) return;
    // Notifications that do not work on this desktop are tried again in an hour, not every half minute.
    void run({ kind: "Notify", ids }).then((ok) => {
      if (!ok) notifyAgain.current = Date.now() + 60 * 60 * 1000;
    });
  }, [native, ready, now, plan, records, academics]);
  useEffect(() => {
    if (!ready || !native) return;
    const timer = window.setInterval(() => void run({ kind: "Load" }), 60 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [ready, native]);
  /* ---------- watched companies: once a day while ApplyTrack runs ---------- */
  async function checkWatches(list: string[]) {
    // No ids: every company not checked today, such as one just added.
    const ids = list.length ? list : due(latestWatches.current, new Date());
    if (!native || !ids.length || checkingRef.current) return;
    checkingRef.current = true;
    setChecking(true);
    try {
      const data = await invoke<Workspace>("check_watches", { ids });
      // While something is being saved, what came back may already be older than that change.
      if (!waiting.current.length) take(data);
      else void run({ kind: "Load" });
    } catch (e) {
      failed(e);
    } finally {
      checkingRef.current = false;
      setChecking(false);
    }
  }
  const checkingRef = useRef(false);
  const watchCount = watching.watches.length;
  useEffect(() => {
    if (!native || !ready || !watchCount) return;
    const daily = () => {
      const ids = due(latestWatches.current, new Date());
      if (ids.length) void checkWatches(ids);
    };
    const first = window.setTimeout(daily, 20 * 1000);
    const timer = window.setInterval(daily, 60 * 60 * 1000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, [native, ready, watchCount]);
  /* ---------- the weekly summary notification ---------- */
  const weeklyTried = useRef("");
  useEffect(() => {
    const w = plan.weekly;
    if (!native || !ready || !w?.notify) return;
    const week = weekKey(w, now);
    if (!week || week === w.last || weeklyTried.current === week) return;
    weeklyTried.current = week;
    const s = summary(todayIso(), { jobs: records, academics, drops, emails: outreach.emails, letters, events }, w.quiet);
    void run({ kind: "Weekly", week, text: "Your weekly summary is ready. " + headline(s) });
  }, [native, ready, now, plan.weekly]);
  const latestWatches = useRef(watching.watches);
  latestWatches.current = watching.watches;
  const pageRef = useRef(page);
  pageRef.current = page;
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (!e.ctrlKey || e.altKey || e.shiftKey) return;
      const pressed = e.key.toLowerCase();
      const open = topWindow();
      if (open) {
        if (pressed === "enter" && !e.defaultPrevented) {
          e.preventDefault();
          open.querySelector("form")?.requestSubmit();
        }
        return;
      }
      if (pressed === "k") {
        e.preventDefault();
        const focusSearch = () => {
          const s = document.getElementById("page-search") as HTMLInputElement | null;
          s?.focus();
          s?.select();
        };
        if (document.getElementById("page-search")) focusSearch();
        else {
          go("Applications");
          requestAnimationFrame(() => requestAnimationFrame(focusSearch));
        }
      }
      if (pressed === "n") {
        e.preventDefault();
        const add = document.getElementById("add-record");
        if (add) add.click();
        else setJobForm({});
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);

  /* Exchange rates: saved copy first, a new download at most about once a day. */
  useEffect(() => {
    if (!native || !ready) return;
    invoke<Rates>("exchange_rates", { refresh: false })
      .then(setRates)
      .catch(() => setRates(null));
  }, [native, ready]);

  const gone = new Set([...leaving, ...(undo ? [undo.id] : [])]);
  const ctx: Ctx = {
    native,
    busy,
    jobs: gone.size ? records.filter((j) => !gone.has(j.id)) : records,
    academics: gone.size ? academics.filter((x) => !gone.has(x.id)) : academics,
    drops: gone.size ? drops.filter((x) => !gone.has(x.id)) : drops,
    plan: gone.size ? { ...plan, tasks: plan.tasks.filter((t) => !gone.has(t.id)) } : plan,
    docs,
    events: gone.size ? events.filter((e) => !gone.has(e.id) && !gone.has(e.parent ?? "") && !gone.has(e.target)) : events,
    folder,
    now,
    targets,
    trackOf: (id) => tracks.get(id) ?? "",
    run,
    act,
    view,
    openRecord,
    go,
    track,
    setTrack,
    pair: track === "all" ? pair : track,
    notify: message,
    editJob: (job, company) => setJobForm({ job, company }),
    setJobStatus: (job, status) => void setJobStatus(job, status),
    trashJob: (job, deleted) => void trashJobs([job], deleted),
    trashJobs,
    editDrop: (what) => setDropForm(what),
    proView,
    setProView,
    countries: plan.countries ?? defaultCountries,
    setCountries,
    exportRecord: (id, format) => void exportRecord(id, format),
    exportReport: (r, format, text) => void exportReport(r, format, text),
    setDropStatus,
    trashDrop: (drop, deleted) => void trashDrop(drop, deleted),
    purge: (id, label) => {
      const uses = academics.filter((a) => a.kind === "PhD" && a.links.includes(id) && !gone.has(a.id));
      if (academics.find((a) => a.id === id)?.kind === "University" && uses.length)
        message(
          `“${label}” is still the university of “${uses[0].name}”${uses.length > 1 ? ` and ${uses.length - 1} more` : ""}. Give ${uses.length > 1 ? "those programs" : "that program"} another university or delete ${uses.length > 1 ? "them" : "it"} first.`,
          true,
        );
      else confirmPurge({ id, label });
    },
    bulkStatus,
    editAcademic: (r) => {
      openPanel("");
      setAcademicForm(r);
    },
    newAcademic: (kind, extra) => setAcademicForm(newRecord(kind, extra)),
    saveAcademic,
    schedule: (task) => setTaskDraft({ task, interview: false }),
    openLink: (url) => void openExternal(url, native).catch(failed),
    exportIcs,
    background: native ? { on: background, set: toggleBackground } : undefined,
    outreach,
    writeEmail: (ids) => {
      openPanel("");
      setWriting(ids);
    },
    addFromLink: (kind, link) => {
      openPanel("");
      if (kind === "job") setJobForm({ link: link ?? { id: "", kind, url: "", note: "", apply_by: "", added: "", record: "" } });
      else {
        const record = newRecord("PhD");
        if (link?.apply_by) record.body.fields["Submission deadline"] = link.apply_by;
        setFromLink(link ?? { id: "", kind, url: "", note: "", apply_by: "", added: "", record: "" });
        setAcademicForm(record);
      }
    },
    watching,
    checking,
    checkWatches,
    addRole: (role) => {
      openPanel("");
      const company = watching.watches.find((w) => w.id === role.watch)?.name;
      setJobForm({ company, role, link: { id: "", kind: "job", url: role.url, note: "", apply_by: "", added: "", record: "" } });
    },
    papers,
    letters,
    rates,
    home: plan.currency ?? DEFAULT_HOME,
    mine: plan.placeholders ?? {},
    cvs,
    deleteLater: (id, label, action) => startPurge(id, label, action),
    hidden: gone,
  };

  const overdue = events.filter((e) => e.kind !== "Reminder" && (e.state === "Overdue" || e.state === "Today")).length;
  const panelJob = records.find((j) => j.id === panel);
  const panelAcademic = academics.find((a) => a.id === panel);
  const pairName = ctx.pair === "academic" ? "Academics" : "Professional";
  const status = native
    ? [...(GMAIL ? [mail.label] : []), verified ? "Backed up " + niceDate(utcDay(verified)) : "Backup runs daily"].join(" · ")
    : "Practice mode · records disappear when you reload";
  const heads: Record<Page, { sub?: string; switcher?: "both" | "pair" }> = {
    Dashboard: { switcher: "both" },
    Applications: {
      switcher: "pair",
      sub:
        ctx.pair === "academic"
          ? "PhD and Master's programs, scholarships and professors"
          : proView === "drops"
            ? "CVs left with companies that have no opening right now, and the CV you sent each time"
            : "Jobs and internships",
    },
    Calendar: { switcher: "both", sub: "Deadlines, interviews, follow-ups and your own tasks" },
    "Saved links": {
      switcher: "pair",
      sub: ctx.pair === "academic" ? "Programs to look at later, with their deadlines" : "Jobs to look at later, with apply-by dates",
    },
    "Weekly summary": { sub: "What you sent in the last 7 days, what is due in the next 7 and who to follow up with" },
    "Company watch": {
      sub: "New roles at companies you choose, checked once a day",
    },
    Templates: {
      switcher: "pair",
      sub: ctx.pair === "academic" ? "Emails to professors and programs, ready to fill in" : "Emails for each kind of role, ready to fill in",
    },
    Documents: { switcher: "both", sub: "Every file, and where you used it" },
    Insights: { switcher: "both", sub: "How your applications are going" },
    Organizations: {
      switcher: "pair",
      sub: ctx.pair === "academic" ? "Universities, with their country and website" : "Companies you applied to, with their website",
    },
    "Import & export": { sub: "Move jobs in and out as CSV spreadsheets" },
    Trash: { switcher: "pair", sub: pairName === "Academics" ? "Archived academic records" : "Jobs and CV drops moved to the trash" },
    Gmail: { sub: "Optional. Import replies from a Gmail account, one approved message at a time." },
    Privacy: { sub: "What ApplyTrack may and may not read in your mail" },
    Settings: {},
  };

  return (
    <AppContext.Provider value={ctx}>
      <div className="shell" ref={shell} data-theme={theme} data-large={large}>
        <a className="skip" href="#page-heading">
          Skip to content
        </a>
        <aside className={"sidebar" + (compact ? " compact" : "")}>
          <div className="brand">
            <span className="logo" aria-hidden>
              <Check />
            </span>
            {!compact && <span>ApplyTrack</span>}
          </div>
          <nav aria-label="Main">
            {sections.map(([section, names]) => (
              <div key={section} className="section" role="group" aria-label={section}>
                {!compact && <small>{section}</small>}
                {names.map((name) => {
                  const Icon = icons[name];
                  const badge = name === "Calendar" && overdue ? overdue : name === "Gmail" && mail.state ? mail.state.allowed + mail.state.review : 0;
                  return (
                    <button
                      key={name}
                      title={labels[name] ?? name}
                      aria-label={labels[name] ?? name}
                      aria-current={page === name ? "page" : undefined}
                      onClick={() => go(name)}
                    >
                      <Icon />
                      {!compact && <span>{labels[name] ?? name}</span>}
                      {badge > 0 && <b className="badge-count">{badge}</b>}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>
          <button
            className="collapse"
            title="Toggle sidebar"
            aria-label="Toggle sidebar"
            onClick={() => {
              localStorage.setItem("sidebar", small ? "wide" : "compact");
              collapse(!small);
            }}
          >
            <PanelLeft />
            {!compact && "Collapse"}
          </button>
        </aside>
        <main>
          <PageHeader title={page === "Trash" ? "Trash & archive" : page} sub={heads[page].sub} switcher={heads[page].switcher} />
          {!native && <p className="practice">Practice mode · records disappear when you reload or close the browser.</p>}
          {prompting && <p role="status" className="toast">Waiting for the file window… it may be behind ApplyTrack.</p>}
          {createPortal(
            (note || (undoable && !undo) || undo) && (
              <div className="toasts">
                {note && (
                  <p role={note.bad ? "alert" : "status"} className={"toast" + (note.bad ? " bad" : "")}>
                    {note.text}
                    <button type="button" className="link" onClick={() => setNote(null)}>
                      Dismiss
                    </button>
                  </p>
                )}
                {undoable && !undo && (
                  <p role="status" className="toast">
                    {undoable.text}
                    <button
                      type="button"
                      className="link"
                      onClick={() => {
                        undoable.revert();
                        setUndoable(null);
                      }}
                    >
                      Undo
                    </button>
                  </p>
                )}
                {undo && (
                  <p role="status" className="toast">
                    {undo.action ? `Deleted “${undo.label}”.` : `Deleted “${undo.label}” forever.`}
                    <button type="button" className="link" onClick={cancelPurge}>
                      Undo ({undo.left})
                    </button>
                  </p>
                )}
              </div>
            ),
            top?.isConnected ? top : (shell.current ?? document.body),
          )}
          {!ready && !busy && (
            <div className="empty">
              <p>{stuck || "Opening your records…"}</p>
              <button onClick={() => run({ kind: "Load" })}>Try again</button>
            </div>
          )}
          {ready && (
            <div key={visit + page} className="page">
              {page === "Dashboard" && (
                <Dashboard
                  status={status}
                  intro={intro}
                  hideIntro={() => {
                    welcome(false);
                    localStorage.setItem("intro", "hidden");
                  }}
                />
              )}
              {page === "Applications" &&
                (ctx.pair === "academic" ? (
                  <AcademicsPage preset={preset} />
                ) : proView === "drops" ? (
                  <DropsPage record={preset.record} />
                ) : (
                  <JobsPage preset={preset} />
                ))}
              {page === "Templates" && <TemplatesPage />}
              {page === "Saved links" && <SavedLinksPage record={preset.record} />}
              {page === "Company watch" && <WatchPage />}
              {page === "Weekly summary" && <WeeklyPage />}
              {page === "Calendar" && (
                <Planner
                  initialFilter={preset.calendar}
                  initialDate={preset.date}
                  openSettings={() => showReminders(true)}
                />
              )}
              {page === "Documents" &&
                (native ? (
                  <>
                  <CvLibrary />
                  <Vault
                    docs={docs}
                    busy={busy}
                    run={run}
                    targets={targets}
                    folder={folder}
                    view={view}
                    trackOf={ctx.trackOf}
                    track={track}
                    openRecord={openRecord}
                  />
                  </>
                ) : (
                  <div className="empty">Open the desktop app to keep documents.</div>
                ))}
              {page === "Insights" && <Analytics facts={mail.state?.imported ?? []} mail={GMAIL} />}
              {page === "Organizations" && <Organizations />}
              {page === "Import & export" && (
                <Csv
                  fileName={(v) => describe(v, docs)}
                  jobs={records.filter((j) => !j.deleted)}
                  busy={busy}
                  save={async (rows) => {
                    if (native) return run({ kind: "Batch", drafts: rows });
                    let serial = nextSerial(latest.current);
                    const added = rows
                      .map((d) => ({ ...d, id: crypto.randomUUID(), deleted: false, serial: serial++, history: [stamp() + "Added · " + d.status] }))
                      .reverse();
                    latest.current = [...added, ...latest.current];
                    setRecords(latest.current);
                    setTrack("professional");
                    go("Applications");
                    return true;
                  }}
                />
              )}
              {page === "Trash" && <TrashPage />}
              {GMAIL && page === "Gmail" &&
                (native ? (
                  <Gmail
                    targets={targets}
                    linkable={linkable}
                    commit={(decision) => run({ kind: "Mail", decision })}
                    reload={() => run({ kind: "Load" })}
                    add={() => setJobForm({})}
                    mail={mail}
                    privacy={() => go("Privacy")}
                  />
                ) : (
                  <div className="empty">Gmail is available only in the desktop app.</div>
                ))}
              {GMAIL && page === "Privacy" &&
                (native ? (
                  <Privacy onSaved={() => void mail.run("Status")} />
                ) : (
                  <div className="empty">Open the desktop app to set privacy rules and run the offline simulator.</div>
                ))}
              {page === "Settings" && (
                <SettingsPage
                  theme={theme}
                  setTheme={(t) => {
                    localStorage.setItem("theme", t);
                    setTheme(t);
                  }}
                  large={large}
                  setLarge={(v) => {
                    enlarge(v);
                    localStorage.setItem("large", v ? "yes" : "no");
                  }}
                  version={version}
                  mail={GMAIL ? mail.label : ""}
                  verified={verified}
                  showIntro={() => {
                    welcome(true);
                    localStorage.setItem("intro", "show");
                    go("Dashboard");
                  }}
                />
              )}
            </div>
          )}
        </main>
        <Modal
          side
          open={!!(panelJob || panelAcademic)}
          onClose={() => openPanel("")}
          title={panelJob ? "Job" : panelAcademic ? (panelAcademic.kind === "PhD" ? "Program" : panelAcademic.kind) : ""}
          label="Record details"
        >
          {panelJob && <JobPanel job={panelJob} onClose={() => openPanel("")} />}
          {panelAcademic && <AcademicPanel record={panelAcademic} onClose={() => openPanel("")} />}
        </Modal>
        <JobForm
          open={!!jobForm}
          job={jobForm?.job}
          company={jobForm?.company}
          title={jobForm?.role?.title}
          link={jobForm?.link}
          onClose={() => setJobForm(null)}
          save={saveJob}
        />
        <DropForm
          open={!!dropForm}
          drop={dropForm?.drop}
          from={dropForm?.from}
          onClose={() => setDropForm(null)}
          save={saveDrop}
        />
        <AcademicEditor
          open={!!academicForm}
          initial={academicForm ?? undefined}
          link={fromLink ?? undefined}
          onSaved={(id) => void linkMade(fromLink, id)}
          onClose={() => {
            setAcademicForm(null);
            setFromLink(null);
          }}
        />
        <Compose ids={writing} onClose={() => setWriting([])} />
        {taskDraft && (
          <Modal
            open
            onClose={() => setTaskDraft(null)}
            busy={busy}
            title={taskDraft.interview ? "Schedule the interview" : "Add to calendar"}
            label={taskDraft.interview ? "Schedule interview" : "New item"}
          >
            {taskDraft.interview && (
              <p className="muted">Moved to an interview stage. Add the date and time now for reminders, or skip and add it later.</p>
            )}
            <TaskForm
              task={taskDraft.task}
              cancelLabel={taskDraft.interview ? "Skip for now" : "Cancel"}
              onCancel={() => setTaskDraft(null)}
              onSave={async (task) => {
                const ok = await act({ kind: "Task", task });
                if (ok) setTaskDraft(null);
                return ok;
              }}
            />
          </Modal>
        )}
        <Modal open={!!confirming} onClose={() => confirmPurge(null)} title="Delete forever?" label="Delete forever">
          {confirming && (
            <>
              <p>
                “{confirming.label}” and its history will be removed from ApplyTrack. This cannot be reversed once the{" "}
                {UNDO_SECONDS}-second undo has passed. Files in your Documents folder are kept.
              </p>
              <footer className="formfoot">
                <button onClick={() => confirmPurge(null)}>Keep it</button>
                <button className="primary danger-fill" onClick={() => startPurge(confirming.id, confirming.label)}>
                  Delete forever
                </button>
              </footer>
            </>
          )}
        </Modal>
        <ReminderSettings open={reminders} onClose={() => showReminders(false)} />
        {viewing && (
          <Viewer
            key={viewing.digest}
            doc={viewing}
            onClose={() => view(undefined)}
            openExternal={(digest) => void run({ kind: "View", digest })}
          />
        )}
      </div>
      {printing && (
        <article className="printout" aria-hidden="true">
          <h1>{printing.title}</h1>
          <p className="printsub">{printing.subtitle}</p>
          {printing.sections.map((sec) => (
            <section key={sec.heading}>
              <h2>{sec.heading}</h2>
              {sec.rows && (
                <dl>
                  {sec.rows.map(([k, v]) => (
                    <div key={k}>
                      <dt>{k}</dt>
                      <dd>{v}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {sec.list && (
                <ul>
                  {sec.list.map((item, n) => (
                    <li key={n}>{item}</li>
                  ))}
                </ul>
              )}
              {sec.text && <p className="printtext">{sec.text}</p>}
            </section>
          ))}
          <p className="printfoot">Exported from ApplyTrack on {new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</p>
        </article>
      )}
    </AppContext.Provider>
  );
}

/** Browser preview history uses the same "date time UTC · event" form as Rust. */
function stamp() {
  return new Date().toISOString().slice(0, 19).replace("T", " ") + " UTC · ";
}
