/* What every page can read and do. App fills this in once. */
import { createContext, useContext, useEffect, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ExternalLink } from "lucide-react";
import type { Job } from "../features/jobs";
import type { Academic, FileChanges } from "../features/Academics";
import type { Plan, Event, Task } from "../features/schedule";
import type { Doc } from "../features/Vault";
import type { Op } from "../features/Planner";
import type { CvDrop } from "../features/Drops";
import type { Outreach, SavedLink } from "../features/mail";
import type { Library } from "../features/cvs";
import type { Rates } from "../features/money";
import {
  groupOf,
  stagesByGroup,
  trackNames,
  type Group,
  type Track,
  type TrackView,
} from "../features/status";
import { Segmented, Select, type Option } from "../ui/controls";
import type { Role, Watching } from "../features/watch";
import type { Paper } from "../features/papers";
import type { Letter } from "../features/letters";
import type { Report } from "../features/Export";

export type Page =
  | "Dashboard"
  | "Weekly summary"
  | "Applications"
  | "Saved links"
  | "Company watch"
  | "Templates"
  | "Calendar"
  | "Documents"
  | "Insights"
  | "Organizations"
  | "Import & export"
  | "Trash"
  | "Gmail"
  | "Privacy"
  | "Settings";

/** Filters a page opens with, for example from a dashboard click. */
export type Preset = {
  group?: string;
  query?: string;
  sub?: string;
  country?: string;
  calendar?: string;
  date?: string;
  /** A record to bring into view, such as one CV drop. */
  record?: string;
};

export type Action = { kind: string; [key: string]: unknown };

export type Ctx = {
  native: boolean;
  busy: boolean;
  jobs: Job[];
  academics: Academic[];
  drops: CvDrop[];
  plan: Plan;
  docs: Doc[];
  events: Event[];
  folder: string;
  now: Date;
  /** id → "J3 · Company · Role" */
  targets: Map<string, string>;
  trackOf: (id: string) => Track | "";
  run: (action: Action) => Promise<boolean>;
  act: (op: Op) => Promise<boolean>;
  view: (doc: Doc) => void;
  openRecord: (id: string) => void;
  go: (page: Page, preset?: Preset) => void;
  track: TrackView;
  setTrack: (t: TrackView) => void;
  /** Academics or Professional, for pages that show one at a time. */
  pair: Track;
  /** Shows a short message; `bad` when something went wrong. */
  notify: (text: string, bad?: boolean) => void;
  editJob: (job?: Job, company?: string) => void;
  setJobStatus: (job: Job, status: string) => void;
  trashJob: (job: Job, deleted: boolean) => void;
  /** The same for several jobs, one after another, with one Undo for all of them. */
  trashJobs: (jobs: Job[], deleted: boolean) => Promise<void>;
  /** Opens the CV drop form: a new drop, an edit, or dropping again from an earlier one. */
  editDrop: (what: { drop?: CvDrop; from?: CvDrop }) => void;
  setDropStatus: (drop: CvDrop, status: string) => void;
  trashDrop: (drop: CvDrop, deleted: boolean) => void;
  /** Jobs or CV drops, on the Professional applications page. */
  proView: "jobs" | "drops";
  setProView: (v: "jobs" | "drops") => void;
  /** The person's own country list, used by every country picker. */
  countries: string[];
  /** Saves one record as a text file, or opens the print window to save it as a PDF. */
  exportRecord: (id: string, format: "text" | "pdf") => void;
  /** Saves any report as a text file (its own text when given) or prints it. */
  exportReport: (r: Report, format: "text" | "pdf", text?: string) => void;
  setCountries: (list: string[]) => Promise<boolean>;
  /** Asks, then deletes a trashed job or archived record for good, with a few seconds to undo. */
  purge: (id: string, label: string) => void;
  bulkStatus: (ids: string[], status: string) => Promise<boolean | void>;
  editAcademic: (record: Academic) => void;
  newAcademic: (kind: Academic["kind"], extra?: Partial<Academic>) => void;
  saveAcademic: (record: Academic, files?: FileChanges) => Promise<boolean>;
  schedule: (task: Task) => void;
  openLink: (url: string) => void;
  exportIcs: (ics: string, name: string) => Promise<boolean>;
  background?: { on: boolean; set: (on: boolean) => Promise<void> };
  /** Email templates, the emails logged as sent, and saved links. */
  outreach: Outreach;
  /** The person's general CVs and their versions. */
  cvs: Library;
  /** Opens "Write email" for one record, or for several one after another. */
  writeEmail: (ids: string[]) => void;
  /** Opens the job or program form with a link to read, optionally from a saved link. */
  addFromLink: (kind: "job" | "program", link?: SavedLink) => void;
  /** Saved exchange rates, or null before the first download. */
  rates: Rates | null;
  /** The person's home currency for converted fees. */
  home: string;
  /** Your own placeholder values, such as my_name. */
  mine: Record<string, string>;
  /** Deletes something after a few seconds unless Undo is pressed. */
  deleteLater: (id: string, label: string, action: Action) => void;
  /** Ids waiting for their undo time to pass; pages hide them. */
  hidden: Set<string>;
  /** Companies watched for new roles or page changes. */
  watching: Watching;
  /** True while job lists are being read. */
  checking: boolean;
  /** Reads the job lists or pages of these watched companies now; none given: those not checked today. */
  checkWatches: (ids: string[]) => void;
  /** Opens the job form for a role found on a watched job list. */
  addRole: (role: Role) => void;
  /** Paper reviews, linked to professors. */
  papers: Paper[];
  /** Letters (SOPs, motivation letters…) per academic record, with versions. */
  letters: Letter[];
};
export const AppContext = createContext<Ctx>(null as unknown as Ctx);
export const useApp = () => useContext(AppContext);

export const groupColor: Record<Group, string> = {
  Planned: "var(--g-planned)",
  "In progress": "var(--g-progress)",
  Successful: "var(--g-success)",
  Rejected: "var(--g-rejected)",
  "No reply": "var(--g-noreply)",
  Closed: "var(--g-closed)",
};
export const trackColor: Record<Track, string> = {
  academic: "var(--t-academic)",
  professional: "var(--t-professional)",
};

export function statusOptions(kind: string): Option[] {
  return stagesByGroup(kind).flatMap(([g, list]) =>
    list.map((s) => ({ value: s, label: s, group: g, dot: groupColor[g] })),
  );
}

/** A status you can change in place, coloured by its group. */
export function StatusSelect({
  kind,
  value,
  onChange,
  label,
  disabled,
}: {
  kind: string;
  value: string;
  onChange: (v: string) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <Select
      compact
      className={"status g-" + slug(groupOf(kind, value))}
      label={label}
      value={value}
      options={statusOptions(kind)}
      onChange={onChange}
      disabled={disabled}
      searchable={false}
    />
  );
}
export function GroupBadge({ kind, status }: { kind: string; status: string }) {
  const g = groupOf(kind, status);
  return (
    <span className={"badge g-" + slug(g)}>
      <i className="dot" style={{ background: groupColor[g] }} />
      {status}
    </span>
  );
}
export const slug = (s: string) => s.toLowerCase().replace(/[^a-z]+/g, "-");

export function Tag({ value, track }: { value: string; track: Track }) {
  return <span className={"tagchip " + track}>{value}</span>;
}

/** The Academics / Professional switch in a page header. */
export function TrackSwitch({ both = true }: { both?: boolean }) {
  const { track, setTrack, pair } = useApp();
  const options = (both
    ? (["all", "academic", "professional"] as TrackView[])
    : (["academic", "professional"] as TrackView[])
  ).map((v) => ({ value: v, label: trackNames[v] }));
  return (
    <Segmented
      label="Show"
      value={both ? track : pair}
      options={options}
      onChange={setTrack}
    />
  );
}

export function PageHeader({
  title,
  sub,
  children,
  switcher,
}: {
  title: string;
  sub?: ReactNode;
  children?: ReactNode;
  switcher?: "both" | "pair";
}) {
  return (
    <header className="pagehead">
      <div>
        <h1 id="page-heading" tabIndex={-1}>
          {title}
        </h1>
        {sub && <p className="sub">{sub}</p>}
      </div>
      <div className="headtools">
        {switcher && <TrackSwitch both={switcher === "both"} />}
        {children}
      </div>
    </header>
  );
}

export function LinkOut({ url, children }: { url: string; children?: ReactNode }) {
  const { openLink } = useApp();
  if (!url) return null;
  let host = url;
  try {
    host = new URL(url).host.replace(/^www\./, "");
  } catch {
    /* shown as typed */
  }
  return (
    <a
      className="linkout"
      href={url}
      title={url}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        openLink(url);
      }}
    >
      {children ?? host}
      <ExternalLink />
    </a>
  );
}

/** Adds https:// to "example.com" so a typed address becomes a link. */
/** Brings one record into view on the page that lists it, and marks it for a moment. */
export function useSpot(record?: string) {
  useEffect(() => {
    if (!record) return;
    const el = document.querySelector<HTMLElement>(`[data-record~="${CSS.escape(record)}"]`);
    if (!el) return;
    el.scrollIntoView?.({ block: "center" });
    el.classList.add("spot");
    const t = window.setTimeout(() => el.classList.remove("spot"), 2500);
    return () => window.clearTimeout(t);
  }, [record]);
}

export function webAddress(value: string) {
  const v = value.trim();
  if (!v) return "";
  if (/^https?:\/\//i.test(v)) return v;
  if (/^[\w.-]+\.[a-z]{2,}([/?#].*)?$/i.test(v)) return "https://" + v;
  return v;
}

export async function openExternal(url: string, native: boolean) {
  if (native) await invoke("open_link", { url });
  else window.open(url, "_blank", "noopener");
}
