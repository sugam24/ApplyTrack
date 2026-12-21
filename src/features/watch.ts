/* Watched companies: career pages read once a day for new roles, or
   compared with the day before when they have no job list. */

export type Watch = {
  id: string;
  name: string;
  url: string;
  method: string;
  board: string;
  keywords: string;
  match_all: boolean;
  places: string;
  notify: boolean;
  added: string;
  checked: string;
  status: string;
  position?: number;
};
export type Role = {
  watch: string;
  key: string;
  title: string;
  location: string;
  url: string;
  posted: string;
  first_seen: string;
  last_seen: string;
  state: "new" | "saved" | "added" | "dismissed";
};
export type Change = { id: string; watch: string; found: string; added: string; state: "new" | "seen" | "dismissed" };
export type Watching = { watches: Watch[]; roles: Role[]; changes: Change[] };
export const noWatching: Watching = { watches: [], roles: [], changes: [] };
export type Detected = { method: string; board: string; name: string; count: number; note: string };

export const methodNames: Record<string, string> = {
  greenhouse: "Greenhouse job list",
  lever: "Lever job list",
  ashby: "Ashby job list",
  workable: "Workable job list",
  smartrecruiters: "SmartRecruiters job list (newest 100)",
  personio: "Personio job list",
  recruitee: "Recruitee job list",
  page: "Page changes",
};

/** What a check does, in one sentence for the person. */
export function methodHelp(method: string) {
  return method === "page"
    ? "This page has no public job list, so ApplyTrack keeps its text and shows the lines that are new each day."
    : "ApplyTrack reads this public job list once a day and shows new roles that fit your keywords.";
}

const stamp = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};
/** A watch is due when it has not been checked today (local time), or when
    its last check failed more than three hours ago. */
export function due(watches: Watch[], now: Date) {
  const today = stamp(now).slice(0, 10);
  const retry = stamp(new Date(now.getTime() - 3 * 3600 * 1000));
  return watches
    .filter((w) => !w.checked || w.checked.slice(0, 10) < today || (w.status.startsWith("Last check failed") && w.checked <= retry))
    .map((w) => w.id);
}

/** A role still on the list at the last check of its company. */
export function stillListed(role: Role, watch?: Watch) {
  return !watch?.checked || watch.status.startsWith("Last check failed") || role.last_seen >= watch.checked;
}
