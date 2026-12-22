/* The weekly summary: what went out in the last 7 days, what came back,
   what is due in the next 7 days and who to follow up with. */
import type { Job } from "./jobs";
import type { Academic } from "./Academics";
import type { CvDrop } from "./Drops";
import type { Email } from "./mail";
import type { Letter } from "./letters";
import type { Event } from "./schedule";
import { groupOf, historyDate, jobTag, academicTag, tag } from "./status";

export type Weekly = { notify: boolean; day: number; time: string; quiet: number; last?: string };
export const defaultWeekly: Weekly = { notify: false, day: 0, time: "18:00", quiet: 14 };

export type Item = { target: string; date: string; label: string; what: string; tag: string; track: "professional" | "academic" };
export type Summary = {
  /** First of the last 7 days (today included), today, and the last of the next 7 days. */
  from: string;
  at: string;
  to: string;
  sent: Item[];
  replies: Item[];
  due: Item[];
  follow: Item[];
};

const plus = (d: string, n: number) => {
  const t = new Date(d + "T12:00:00");
  t.setDate(t.getDate() + n);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
};
export const shiftDay = plus;

/** Days between two YYYY-MM-DD dates. */
const between = (a: string, b: string) => Math.round((Date.parse(b + "T12:00:00") - Date.parse(a + "T12:00:00")) / 86400000);

export function summary(
  at: string,
  data: { jobs: Job[]; academics: Academic[]; drops: CvDrop[]; emails: Email[]; letters: Letter[]; events: Event[] },
  quiet = 14,
): Summary {
  const from = plus(at, -6);
  const to = plus(at, 7);
  const past = (d: string) => !!d && d >= from && d <= at;
  const ahead = (d: string) => !!d && d >= at && d <= to;
  const jobs = data.jobs.filter((j) => !j.deleted);
  const acad = data.academics.filter((a) => !a.archived);
  const byId = new Map<string, { label: string; tag: string; track: "professional" | "academic" }>();
  for (const j of jobs) byId.set(j.id, { label: j.company + " · " + j.title, tag: jobTag(j), track: "professional" });
  for (const a of acad) byId.set(a.id, { label: a.name, tag: academicTag(a), track: "academic" });
  for (const d of data.drops.filter((d) => !d.deleted)) byId.set(d.id, { label: d.company, tag: tag("D", d.serial), track: "professional" });
  const item = (target: string, date: string, what: string): Item[] => {
    const r = byId.get(target);
    return r ? [{ target, date, what, ...r }] : [];
  };
  /** A calendar title without the record's name, which the line already shows: "Review", "Contact by". */
  const short = (title: string, target: string) => {
    const label = byId.get(target)?.label;
    const left = label ? title.replace(label, "").replace(/^[\s·]+|[\s·]+$/g, "") : title;
    return left || title;
  };
  const byDate = (a: Item, b: Item) => a.date.localeCompare(b.date) || a.label.localeCompare(b.label);

  const sent: Item[] = [
    ...data.emails.filter((e) => past(e.sent.slice(0, 10))).flatMap((e) => item(e.target, e.sent.slice(0, 10), "Email: " + (e.subject || "(no subject)"))),
    ...jobs.filter((j) => past(j.date) && groupOf("Job", j.status) !== "Planned").flatMap((j) => item(j.id, j.date, "Applied")),
    ...acad.filter((a) => a.kind !== "Professor" && past(a.body.fields["Submitted on"] ?? "")).flatMap((a) => item(a.id, a.body.fields["Submitted on"], "Application submitted")),
    ...data.drops.filter((d) => !d.deleted && past(d.dropped)).flatMap((d) => item(d.id, d.dropped, "CV dropped")),
    ...data.letters.flatMap((l) => l.versions.filter((v) => past(v.submitted)).flatMap((v) => item(l.record, v.submitted, l.kind + " submitted"))),
  ];
  // Emails also logged as contacts would count twice: keep one line per record, day and kind of thing.
  const seen = new Set<string>();
  const uniqueSent = sent.filter((x) => {
    const k = x.target + x.date + x.what.split(":")[0];
    return !seen.has(k) && seen.add(k);
  });

  const replies: Item[] = [
    ...jobs.flatMap((j) =>
      j.history
        .filter((h) => past(historyDate(h)) && !/ · (Added|Edited)\b/.test(h))
        .flatMap((h) => item(j.id, historyDate(h), "Now " + h.replace(/^.* UTC · /, ""))),
    ),
    ...acad.flatMap((a) => a.body.contacts.filter((c) => c.direction === "Reply" && past(c.date)).flatMap((c) => item(a.id, c.date, "Replied" + (c.notes ? ": " + c.notes : "")))),
  ];

  const open = data.events.filter((e) => e.state !== "Completed" && e.kind !== "Reminder");
  // Follow-up reminders, and tasks added from this page ("Follow up · …").
  const isFollow = (e: Event) => e.kind === "Follow-up" || (e.kind === "Task" && !!e.target && e.title.startsWith("Follow up · "));
  const due: Item[] = open
    .filter((e) => !isFollow(e) && ahead(e.date))
    .flatMap((e) => (e.target && byId.has(e.target) ? item(e.target, e.date, short(e.title, e.target)) : [{ target: e.target, date: e.date, what: "", label: e.title, tag: "", track: "professional" as const }]));

  const follow: Item[] = open.filter((e) => isFollow(e) && e.date <= to).flatMap((e) =>
    item(e.target, e.date, e.title.startsWith("Follow up") ? (e.date < at ? "Follow-up overdue" : "Follow-up planned") : short(e.title, e.target) + (e.date < at ? " · overdue" : "")),
  );
  const planned = new Set(follow.map((f) => f.target));
  // Sent, still in progress, and nothing heard for `quiet` days.
  for (const j of jobs) {
    if (planned.has(j.id) || groupOf("Job", j.status) !== "In progress") continue;
    const last = [j.date, ...j.history.map(historyDate)].filter(Boolean).sort().at(-1) ?? "";
    if (last && between(last, at) >= quiet) follow.push(...item(j.id, last, `No reply for ${between(last, at)} days`));
  }
  for (const a of acad) {
    if (planned.has(a.id) || groupOf(a.kind, a.status) !== "In progress") continue;
    const sentOn =
      a.kind === "Professor"
        ? a.body.contacts.filter((c) => c.direction === "Sent").map((c) => c.date).sort().at(-1) ?? ""
        : a.body.fields["Submitted on"] ?? "";
    const replied = a.body.contacts.some((c) => c.direction === "Reply" && c.date >= sentOn);
    if (sentOn && !replied && between(sentOn, at) >= quiet) follow.push(...item(a.id, sentOn, `No reply for ${between(sentOn, at)} days`));
  }
  return { from, at, to, sent: uniqueSent.sort(byDate), replies: replies.sort(byDate), due: due.sort(byDate), follow: follow.sort(byDate) };
}

/** One line for the notification. */
export function headline(s: Summary) {
  const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  return `Last 7 days: ${n(s.sent.length, "thing sent", "things sent")}, ${n(s.replies.length, "reply or change", "replies and changes")}. Next 7 days: ${n(s.due.length, "item due", "items due")}, ${n(s.follow.length, "follow-up", "follow-ups")}.`;
}

/** The summary as plain text, for a file. */
export function asText(s: Summary, nice: (d: string) => string) {
  const part = (title: string, list: Item[], none: string) =>
    [title, ...(list.length ? list.map((x) => `- ${nice(x.date)}  ${x.tag ? x.tag + " " : ""}${x.label}${x.what && " · " + x.what}`) : ["- " + none])].join("\n");
  return [
    `ApplyTrack weekly summary, ${nice(s.from)} to ${nice(s.to)}`,
    "",
    part(`Sent (${nice(s.from)} – ${nice(s.at)})`, s.sent, "Nothing sent."),
    "",
    part("Replies and changes", s.replies, "No replies or changes."),
    "",
    part(`Coming up (${nice(s.at)} – ${nice(s.to)})`, s.due, "Nothing due."),
    "",
    part("Follow up", s.follow, "No one to follow up with."),
    "",
  ].join("\n");
}

/** The day the weekly notification belongs to, or "" when it is not time yet. */
export function weekKey(w: Weekly, now: Date) {
  const day = new Date(now);
  day.setDate(now.getDate() - ((now.getDay() - w.day + 7) % 7));
  const key = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
  const [h, m] = w.time.split(":").map(Number);
  const due = new Date(day);
  due.setHours(h, m, 0, 0);
  // Shown from the chosen time until three days later (ApplyTrack may be closed at that time).
  return now >= due && now.getTime() - due.getTime() < 3 * 86400000 ? key : "";
}
