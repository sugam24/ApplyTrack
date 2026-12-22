/* Shared meaning for every record: which track it belongs to, its permanent
   tag (J1, A1…), its status group and how long it has been quiet. */
import type { Job } from "./jobs";
import type { Academic } from "./Academics";

export type Track = "academic" | "professional";
export type TrackView = Track | "all";
export const trackNames: Record<TrackView, string> = {
  all: "Both",
  academic: "Academics",
  professional: "Professional",
};

export type Group =
  | "Planned"
  | "In progress"
  | "Successful"
  | "Rejected"
  | "No reply"
  | "Closed";
export const groups: Group[] = [
  "Planned",
  "In progress",
  "Successful",
  "Rejected",
  "No reply",
  "Closed",
];
/** One sentence per group, shown as a hint on filters. */
export const groupHints: Record<Group, string> = {
  Planned: "Saved or being prepared, not sent yet",
  "In progress": "Sent and still moving",
  Successful: "Offers, admissions, awards and positive replies",
  Rejected: "Turned down",
  "No reply": "No answer came back",
  Closed: "Declined, withdrawn or expired",
};

const table: Record<string, Record<string, Group>> = {
  Job: {
    Saved: "Planned",
    Preparing: "Planned",
    Applied: "In progress",
    "Under review": "In progress",
    Screening: "In progress",
    Assessment: "In progress",
    Interview: "In progress",
    "Final interview": "In progress",
    Offer: "Successful",
    Accepted: "Successful",
    Rejected: "Rejected",
    "No response": "No reply",
    Declined: "Closed",
    Withdrawn: "Closed",
    Expired: "Closed",
  },
  PhD: {
    Shortlisted: "Planned",
    Preparing: "Planned",
    Submitted: "In progress",
    "Under review": "In progress",
    Interview: "In progress",
    Waitlisted: "In progress",
    Admitted: "Successful",
    Accepted: "Successful",
    Rejected: "Rejected",
    "No response": "No reply",
    Declined: "Closed",
    Withdrawn: "Closed",
  },
  Scholarship: {
    Discovered: "Planned",
    "Checking eligibility": "Planned",
    Eligible: "Planned",
    Preparing: "Planned",
    Submitted: "In progress",
    "Under review": "In progress",
    Shortlisted: "In progress",
    Awarded: "Successful",
    Accepted: "Successful",
    Rejected: "Rejected",
    "No response": "No reply",
    Declined: "Closed",
    Expired: "Closed",
  },
  Professor: {
    Shortlisted: "Planned",
    Researching: "Planned",
    Ready: "Planned",
    Contacted: "In progress",
    "Awaiting response": "In progress",
    "Follow-up sent": "In progress",
    Responded: "Successful",
    Meeting: "Successful",
    Interested: "Successful",
    "Encouraged to apply": "Successful",
    "Not interested": "Rejected",
    "No response": "No reply",
  },
  /* A CV left with a company that had no opening. */
  Drop: {
    Dropped: "In progress",
    Acknowledged: "In progress",
    "In touch": "In progress",
    Interview: "In progress",
    Offer: "Successful",
    "Not now": "Rejected",
    "No response": "No reply",
  },
  University: {
    Researching: "Planned",
    Shortlisted: "Planned",
    Applying: "In progress",
  },
};

export function groupOf(kind: string, status: string): Group {
  return table[kind]?.[status] ?? "Planned";
}
/** Stages of one record type in display order, with their group. */
export function stagesByGroup(kind: string) {
  const entries = Object.entries(table[kind] ?? {});
  return groups
    .map((g) => [g, entries.filter(([, x]) => x === g).map(([s]) => s)] as const)
    .filter(([, list]) => list.length);
}
/** The stage a record moves to when it is marked as having had no reply. */
export const noReplyStage = (kind: string) =>
  kind === "Job" || kind in table ? "No response" : "";

export const tag = (kind: "J" | "A" | "D", serial: number | undefined) =>
  serial ? kind + serial : kind + "–";
export const jobTag = (j: Job) => tag("J", j.serial);
export const academicTag = (a: Academic) => tag("A", a.serial);

/** The local calendar day of a UTC time such as "2026-12-20 20:25:37". */
export function utcDay(time: string) {
  const at = new Date(time.trim().replace(" ", "T").replace(/Z?$/, "Z"));
  if (!/\d\d:\d\d/.test(time) || !Number.isFinite(at.getTime())) return time.slice(0, 10);
  return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}-${String(at.getDate()).padStart(2, "0")}`;
}
/** Timestamps in history look like "2026-12-20 08:25:37 UTC · Applied"; the day is the person's own. */
export function historyDate(entry: string) {
  const m = /^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d(?::\d\d)?)/.exec(entry);
  return m ? utcDay(m[1] + " " + m[2]) : "";
}
export function lastUpdate(job: Job) {
  for (const h of job.history) {
    const d = historyDate(h);
    if (d) return d;
  }
  return job.date;
}
export const DAY = 86400000;
export function daysSince(date: string, now = new Date()) {
  if (!date) return 0;
  return Math.floor((now.getTime() - Date.parse(date + "T00:00:00")) / DAY);
}
/** Sent applications without any change for this many days count as quiet. */
export const QUIET_DAYS = 30;
export function quietDays(job: Job, now = new Date()) {
  if (job.deleted || groupOf("Job", job.status) !== "In progress") return 0;
  const days = Math.min(daysSince(lastUpdate(job), now), daysSince(job.date, now));
  return days >= QUIET_DAYS ? days : 0;
}
export function academicQuiet(a: Academic, now = new Date()) {
  if (a.archived || groupOf(a.kind, a.status) !== "In progress") return 0;
  const f = a.body.fields;
  const sent =
    a.kind === "Professor"
      ? a.body.contacts
          .map((c) => c.date)
          .sort()
          .at(-1) || ""
      : f["Submitted on"] || "";
  const replied = a.body.contacts.some(
    (c) => c.direction === "Reply" && c.date >= sent,
  );
  if (!sent || replied) return 0;
  const days = daysSince(sent, now);
  return days >= QUIET_DAYS ? days : 0;
}

/** The date an application was sent, or "" if not yet. */
export function sentOn(a: Academic) {
  if (a.kind === "Professor")
    return (
      a.body.contacts
        .filter((c) => c.direction === "Sent")
        .map((c) => c.date)
        .sort()[0] || ""
    );
  return a.body.fields["Submitted on"] || "";
}
export function deadlineOf(a: Academic) {
  const f = a.body.fields;
  return (
    f["Submission deadline"] ||
    f.Deadline ||
    f["Priority deadline"] ||
    f["Funding deadline"] ||
    ""
  );
}
export const degreeOf = (a: Academic) =>
  a.kind === "PhD" ? a.body.fields.Degree || "PhD" : "";

/** Country of a record: its own field, or the linked university's. */
export function countryOf(a: Academic, byId: Map<string, Academic>) {
  if (a.body.fields.Country) return a.body.fields.Country;
  for (const id of a.links) {
    const u = byId.get(id);
    if (u?.kind === "University" && u.body.fields.Country)
      return u.body.fields.Country;
  }
  return "";
}
export function universityOf(a: Academic, byId: Map<string, Academic>) {
  for (const id of a.links) {
    const u = byId.get(id);
    if (u?.kind === "University") return u;
  }
  return undefined;
}

/** Offered in country pickers until the person edits their list in Settings. */
export const defaultCountries = ["United States", "Germany"];
/** The person's list first, plus a value a record already holds. */
export const countryChoices = (mine: string[], current?: string) =>
  current && !mine.includes(current) ? [...mine, current] : mine;

/** Every country, for adding one to the list in Settings. */
export const countries = [
  "United States",
  "Germany",
  "Canada",
  "United Kingdom",
  "Australia",
  "Netherlands",
  "Switzerland",
  "Sweden",
  "France",
  "Japan",
  "South Korea",
  "Singapore",
  "Nepal",
  "India",
  "Afghanistan", "Albania", "Algeria", "Andorra", "Angola", "Argentina", "Armenia",
  "Austria", "Azerbaijan", "Bahrain", "Bangladesh", "Belarus", "Belgium", "Bhutan",
  "Bolivia", "Bosnia and Herzegovina", "Botswana", "Brazil", "Brunei", "Bulgaria",
  "Cambodia", "Cameroon", "Chile", "China", "Colombia", "Costa Rica", "Croatia",
  "Cyprus", "Czechia", "Denmark", "Dominican Republic", "Ecuador", "Egypt",
  "Estonia", "Ethiopia", "Finland", "Georgia", "Ghana", "Greece", "Guatemala",
  "Hong Kong", "Hungary", "Iceland", "Indonesia", "Iran", "Iraq", "Ireland",
  "Israel", "Italy", "Jamaica", "Jordan", "Kazakhstan", "Kenya", "Kuwait",
  "Kyrgyzstan", "Laos", "Latvia", "Lebanon", "Lithuania", "Luxembourg", "Macau",
  "Malaysia", "Maldives", "Malta", "Mexico", "Moldova", "Monaco", "Mongolia",
  "Montenegro", "Morocco", "Myanmar", "Namibia", "New Zealand", "Nigeria",
  "North Macedonia", "Norway", "Oman", "Pakistan", "Panama", "Peru",
  "Philippines", "Poland", "Portugal", "Qatar", "Romania", "Rwanda",
  "Saudi Arabia", "Serbia", "Slovakia", "Slovenia", "South Africa", "Spain",
  "Sri Lanka", "Taiwan", "Tanzania", "Thailand", "Tunisia", "Turkey", "Uganda",
  "Ukraine", "United Arab Emirates", "Uruguay", "Uzbekistan", "Vietnam", "Zambia",
  "Zimbabwe",
];
