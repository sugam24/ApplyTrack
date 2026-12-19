import { Temporal } from "@js-temporal/polyfill";
import type { Job } from "./jobs";
import type { Academic } from "./Academics";

export type Task = {
  id: string;
  kind: string;
  title: string;
  due: string;
  zone: string;
  target: string;
};
export type Plan = {
  tasks: Task[];
  marks: Record<string, string>;
  rules: Record<string, number[]>;
  enabled: boolean;
  notified: string[];
};
export const initial: Plan = {
  tasks: [],
  marks: {},
  rules: {},
  enabled: false,
  notified: [],
};
export const defaults: Record<string, number[]> = {
  "Outreach · days after": [10],
  "First follow-up · days after": [14],
  "Job review · days after": [21],
  "PhD deadlines · days before": [30, 14, 7, 1],
  "Scholarship · days before": [14, 7, 1],
  "Interview · hours before": [24, 1],
};
export const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
export function instant(date: string, time: string, tz: string) {
  return Temporal.PlainDateTime.from(date + "T" + time)
    .toZonedDateTime(tz, { disambiguation: "reject" })
    .toInstant()
    .toString();
}
export function day(value: string, tz = zone()) {
  return value.length === 10
    ? value
    : Temporal.Instant.from(value)
        .toZonedDateTimeISO(tz)
        .toPlainDate()
        .toString();
}
export const shift = (date: string, days: number) =>
  Temporal.PlainDate.from(date).add({ days }).toString();
export const labels = ["Overdue", "Today", "Upcoming", "Snoozed", "Completed"];
export function schedule(
  plan: Plan,
  jobs: Job[],
  records: Academic[],
  now = new Date(),
  tz = zone(),
) {
  const events: Task[] = [...plan.tasks];
  const rules = { ...defaults, ...plan.rules };
  function add(
    target: string,
    title: string,
    due: string,
    kind: string,
    key: string,
    tz = "",
  ) {
    if (!due) return;
    events.push({
      id: [target, key, due].join(":"),
      target,
      title,
      due,
      kind,
      zone: tz,
    });
  }
  function reminders(
    rule: string,
    base: string,
    target: string,
    title: string,
    key: string,
    after = false,
  ) {
    for (const n of rules[rule])
      add(
        target,
        title,
        shift(base, after ? n : -n),
        "Reminder",
        key + "-" + n,
      );
  }
  for (const j of jobs) {
    if (
      j.deleted ||
      [
        "Accepted",
        "Declined",
        "Rejected",
        "Withdrawn",
        "No response",
        "Expired",
      ].includes(j.status)
    )
      continue;
    const name = j.company + " · " + j.title;
    if (j.date && ["Applied", "Under review"].includes(j.status))
      reminders(
        "Job review · days after",
        j.date,
        j.id,
        "Review " + name,
        "review",
        true,
      );
    if (["Saved", "Preparing"].includes(j.status))
      add(j.id, name, j.details.deadline, "Deadline", "deadline");
    add(j.id, "Follow up · " + name, j.details.followUp, "Follow-up", "follow");
  }
  for (const a of records) {
    if (a.archived) continue;
    const fields = a.body.fields;
    if (a.kind === "Professor") {
      const contacts = [...a.body.contacts].sort((x, y) =>
        x.date.localeCompare(y.date),
      );
      const sent = contacts.filter((c) => c.direction === "Sent");
      const last = sent.at(-1);
      const answered =
        last &&
        contacts
          .slice(contacts.indexOf(last) + 1)
          .some((c) => c.direction === "Reply");
      if (["Not interested", "No response"].includes(a.status)) continue;
      if (!answered) {
        if (fields["Next follow-up"])
          add(
            a.id,
            "Follow up · " + a.name,
            fields["Next follow-up"],
            "Follow-up",
            "manual",
          );
        else if (last && sent.length <= 2) {
          const key =
            sent.length === 1
              ? "Outreach · days after"
              : "First follow-up · days after";
          for (const n of rules[key])
            add(
              a.id,
              "Follow up · " + a.name,
              shift(last.date, n),
              "Follow-up",
              key + last.date,
            );
        }
      }
      continue;
    }
    if (
      !["PhD", "Scholarship"].includes(a.kind) ||
      ![
        "Shortlisted",
        "Preparing",
        "Discovered",
        "Checking eligibility",
        "Eligible",
      ].includes(a.status) ||
      fields["Submitted on"]
    )
      continue;
    for (const [key, value] of Object.entries(fields)) {
      if (!value || !key.toLowerCase().endsWith("deadline")) continue;
      const title = a.name + " · " + key;
      add(a.id, title, value, "Deadline", key);
      reminders(
        a.kind === "PhD"
          ? "PhD deadlines · days before"
          : "Scholarship · days before",
        value,
        a.id,
        title + " · due " + value,
        key,
      );
    }
  }
  for (const t of plan.tasks) {
    if (
      t.kind !== "Interview" ||
      !t.zone ||
      plan.marks[t.id] === "done" ||
      Date.parse(t.due) < now.getTime()
    )
      continue;
    for (const hours of rules["Interview · hours before"])
      add(
        t.target,
        t.title + " · interview in " + hours + "h",
        Temporal.Instant.from(t.due).subtract({ hours }).toString(),
        "Reminder",
        t.id,
        t.zone,
      );
  }
  const today = day(now.toISOString(), tz);
  return events
    .map((t) => {
      const mark = plan.marks[t.id];
      const due = mark && mark !== "done" ? mark : t.due;
      const date = day(due, tz);
      const timestamp =
        due.length === 10
          ? Temporal.PlainDate.from(date).toZonedDateTime(tz).epochMilliseconds
          : Date.parse(due);
      const state =
        mark === "done"
          ? "Completed"
          : mark && timestamp > now.getTime()
            ? "Snoozed"
            : date < today || (due.length > 10 && timestamp < now.getTime())
              ? "Overdue"
              : date === today
                ? "Today"
                : "Upcoming";
      return {
        ...t,
        date,
        effective: due,
        timestamp,
        state,
        receipt: t.id + "@" + due,
      };
    })
    .sort((a, b) => a.timestamp - b.timestamp);
}
export type Event = ReturnType<typeof schedule>[number];
export function dueIds(events: Event[], plan: Plan, now: number) {
  const seen = new Set(plan.notified);
  return events
    .filter(
      (e) =>
        e.state !== "Completed" && e.timestamp <= now && !seen.has(e.receipt),
    )
    .map((e) => e.receipt);
}
