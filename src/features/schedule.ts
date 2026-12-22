import { Temporal } from "@js-temporal/polyfill";
import type { Job } from "./jobs";
import type { Academic } from "./Academics";
import type { SavedLink } from "./mail";
import { localDay, moment } from "./deadline";

/** uni-assist: a VPD takes 4–6 weeks, so request it at least 8 weeks before the deadline. */
export const VPD_WEEKS = 8;

export type Task = {
  id: string;
  kind: string;
  title: string;
  due: string;
  zone: string;
  target: string;
  notes?: string;
  place?: string;
  minutes?: number;
};
export type Plan = {
  tasks: Task[];
  marks: Record<string, string>;
  rules: Record<string, number[]>;
  enabled: boolean;
  notified: string[];
  /** The person's countries for pickers; missing until first edited. */
  countries?: string[];
  currency?: string;
  checklist?: string[];
  placeholders?: Record<string, string>;
  weekly?: { notify: boolean; day: number; time: string; quiet: number; last?: string };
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
/* Browsers report some zones by their old ICU names. Ubuntu's tzdata only
   ships the current names, and the desktop app checks zones against it. */
const renamed: Record<string, string> = {
  "Asia/Katmandu": "Asia/Kathmandu",
  "Asia/Calcutta": "Asia/Kolkata",
  "Asia/Saigon": "Asia/Ho_Chi_Minh",
  "Asia/Rangoon": "Asia/Yangon",
  "Asia/Dacca": "Asia/Dhaka",
  "Asia/Thimbu": "Asia/Thimphu",
  "Asia/Ulan_Bator": "Asia/Ulaanbaatar",
  "Europe/Kiev": "Europe/Kyiv",
  "Europe/Uzhgorod": "Europe/Kyiv",
  "Europe/Zaporozhye": "Europe/Kyiv",
  "Atlantic/Faeroe": "Atlantic/Faroe",
  "America/Buenos_Aires": "America/Argentina/Buenos_Aires",
  "America/Catamarca": "America/Argentina/Catamarca",
  "America/Cordoba": "America/Argentina/Cordoba",
  "America/Jujuy": "America/Argentina/Jujuy",
  "America/Mendoza": "America/Argentina/Mendoza",
  "America/Indianapolis": "America/Indiana/Indianapolis",
  "America/Louisville": "America/Kentucky/Louisville",
  "America/Godthab": "America/Nuuk",
  "Pacific/Truk": "Pacific/Chuuk",
  "Pacific/Ponape": "Pacific/Pohnpei",
  "Pacific/Enderbury": "Pacific/Kanton",
  "Africa/Asmera": "Africa/Asmara",
};
export const canonical = (tz: string) => renamed[tz] || tz;
export const zone = () =>
  canonical(Intl.DateTimeFormat().resolvedOptions().timeZone);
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
  links: SavedLink[] = [],
) {
  type Item = Task & { parent?: string };
  const events: Item[] = [...plan.tasks];
  const rules = { ...defaults, ...plan.rules };
  function add(
    target: string,
    title: string,
    due: string,
    kind: string,
    key: string,
    tz = "",
    parent?: string,
  ) {
    if (!due) return "";
    const id = [target, key, due].join(":");
    events.push({ id, target, title, due, kind, zone: tz, parent });
    return id;
  }
  /** A deadline that may carry a time and zone: timed ones fall at their exact moment. */
  function deadline(target: string, title: string, value: string, key: string, parent?: string) {
    if (!value) return "";
    const at = moment(value);
    return at ? add(target, title, at, "Deadline", key, value.split(" ")[2], parent) : add(target, title, value.slice(0, 10), "Deadline", key, "", parent);
  }
  function reminders(
    rule: string,
    base: string,
    target: string,
    title: string,
    key: string,
    after = false,
    parent?: string,
  ) {
    if (parent && plan.marks[parent] === "done") return;
    for (const n of rules[rule] || [])
      add(
        target,
        title,
        shift(base, after ? n : -n),
        after ? "Follow-up" : "Reminder",
        key + "-" + n,
        "",
        parent,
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
      deadline(j.id, name, j.details.deadline ?? "", "deadline");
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
      if (fields["Contact by"] && !sent.length && ["Shortlisted", "Researching", "Ready"].includes(a.status))
        deadline(a.id, "Contact by · " + a.name, fields["Contact by"], "contact-by");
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
          for (const n of rules[key] || [])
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
    if (a.kind === "University" && fields["Apply by"]) {
      const parent = deadline(a.id, a.name + " · Apply by", fields["Apply by"], "apply-by");
      reminders("PhD deadlines · days before", localDay(fields["Apply by"], tz), a.id, a.name + " · Apply by · due " + localDay(fields["Apply by"], tz), "apply-by", false, parent);
      continue;
    }
    if (["PhD", "Scholarship"].includes(a.kind)) {
      const closed =
        /^(Admitted|Rejected|Accepted|Declined|Withdrawn|Awarded|Expired)$/.test(
          a.status,
        );
      if (!closed && fields["Expected result"])
        add(
          a.id,
          "Expected decision · " + a.name,
          fields["Expected result"],
          "Decision",
          "result",
        );
      if (!closed)
        a.body.recommenders?.forEach((r, i) => {
          if (r.reminder && !r.received && !r.submitted)
            add(
              a.id,
              "Remind " + r.name + " · letter for " + a.name,
              r.reminder,
              "Follow-up",
              "letter-" + i,
            );
        });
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
      const parent = deadline(a.id, title, value, key);
      const on = localDay(value, tz);
      reminders(
        a.kind === "PhD"
          ? "PhD deadlines · days before"
          : "Scholarship · days before",
        on,
        a.id,
        title + " · due " + on,
        key,
        false,
        parent,
      );
    }
    const due = fields["Submission deadline"];
    if (a.kind === "PhD" && fields["uni-assist"] === "Yes" && due)
      add(a.id, "Request your VPD from uni-assist · " + a.name, shift(localDay(due, tz), -7 * VPD_WEEKS), "Deadline", "vpd");
  }
  for (const l of links)
    if (!l.record && l.apply_by) {
      let host = l.url;
      try {
        host = new URL(l.url).host.replace(/^www\./, "");
      } catch {
        /* shown as saved */
      }
      add(l.id, "Apply by · saved " + (l.kind === "job" ? "job" : "program") + " · " + host, l.apply_by, "Deadline", "saved");
    }
  for (const t of plan.tasks) {
    if (
      t.kind !== "Interview" ||
      !t.zone ||
      plan.marks[t.id] === "done" ||
      Date.parse(t.due) < now.getTime()
    )
      continue;
    for (const hours of rules["Interview · hours before"] || [])
      add(
        t.target,
        t.title + " · interview in " + hours + "h",
        Temporal.Instant.from(t.due).subtract({ hours }).toString(),
        "Reminder",
        t.id,
        t.zone,
        t.id,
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

/** Kinds shown in the calendar. Reminders only drive notifications. */
export const visible = (e: Event) => e.kind !== "Reminder";

/* Plan changes. The desktop app applies the same changes in Rust, one item at
   a time, so an edit here never overwrites another change made meanwhile. */
export function putTask(plan: Plan, task: Task): Plan {
  const marks = { ...plan.marks };
  delete marks[task.id];
  const exists = plan.tasks.some((t) => t.id === task.id);
  return {
    ...plan,
    marks,
    tasks: exists
      ? plan.tasks.map((t) => (t.id === task.id ? task : t))
      : [...plan.tasks, task],
  };
}
export function removeTask(plan: Plan, id: string): Plan {
  const marks = { ...plan.marks };
  delete marks[id];
  return { ...plan, marks, tasks: plan.tasks.filter((t) => t.id !== id) };
}
export function setMark(plan: Plan, id: string, value: string): Plan {
  const marks = { ...plan.marks };
  if (value) marks[id] = value;
  else delete marks[id];
  return { ...plan, marks };
}

/** Whole days from today to the event's local date. */
export function daysUntil(e: Event, now = new Date(), tz = zone()) {
  return Temporal.PlainDate.from(day(now.toISOString(), tz)).until(
    Temporal.PlainDate.from(e.date),
    { largestUnit: "days" },
  ).days;
}
export function countdown(n: number) {
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  if (n === -1) return "yesterday";
  return n > 0 ? "in " + n + " days" : Math.abs(n) + " days ago";
}

/** Agenda sections, in order. Completed items only appear when asked for. */
export function group(events: Event[], now = new Date(), tz = zone()) {
  const out: [string, Event[]][] = [
    ["Overdue", []],
    ["Today", []],
    ["Tomorrow", []],
    ["Next 7 days", []],
    ["Later", []],
    ["Snoozed", []],
    ["Completed", []],
  ];
  const at = (name: string) => out.find(([n]) => n === name)![1];
  for (const e of events) {
    if (
      e.state === "Overdue" ||
      e.state === "Completed" ||
      e.state === "Snoozed"
    )
      at(e.state).push(e);
    else {
      const n = daysUntil(e, now, tz);
      at(
        n <= 0
          ? "Today"
          : n === 1
            ? "Tomorrow"
            : n <= 7
              ? "Next 7 days"
              : "Later",
      ).push(e);
    }
  }
  at("Completed").reverse();
  return out.filter(([, list]) => list.length);
}

/* iCalendar export (RFC 5545). Date-only items become all-day events. */
function escape(text: string) {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}
const octets = new TextEncoder();
function fold(line: string) {
  // At most 75 octets a line, the leading space of a folded one included, never inside a character.
  const parts: string[] = [];
  let part = "";
  let size = 0;
  for (const ch of line) {
    const n = octets.encode(ch).length;
    if (size + n > (parts.length ? 74 : 75)) {
      parts.push(part);
      part = "";
      size = 0;
    }
    part += ch;
    size += n;
  }
  parts.push(part);
  return parts.join("\r\n ");
}
const stamp = (iso: string) =>
  iso.replace(/[-:]/g, "").replace(/\.\d+/, "").replace(/Z?$/, "Z");
export function calendar(
  events: Event[],
  targets: Map<string, string>,
  now = new Date(),
) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ApplyTrack//Calendar export//EN",
    "CALSCALE:GREGORIAN",
    "X-WR-CALNAME:ApplyTrack",
  ];
  for (const e of events) {
    if (!visible(e) || e.state === "Completed") continue;
    const task = e as Event & Task;
    const notes = [targets.get(e.target), task.place, task.notes].filter(
      Boolean,
    );
    lines.push(
      "BEGIN:VEVENT",
      "UID:" + escape(e.id) + "@applytrack.local",
      "DTSTAMP:" + stamp(now.toISOString()),
    );
    if (e.due.length === 10) {
      const d = e.due.replace(/-/g, "");
      const next = shift(e.due, 1).replace(/-/g, "");
      lines.push("DTSTART;VALUE=DATE:" + d, "DTEND;VALUE=DATE:" + next);
    } else {
      const end = Temporal.Instant.from(e.due).add({
        minutes: task.minutes || (e.kind === "Interview" ? 60 : 30),
      });
      lines.push("DTSTART:" + stamp(e.due), "DTEND:" + stamp(end.toString()));
    }
    lines.push("SUMMARY:" + escape(e.title), "CATEGORIES:" + escape(e.kind));
    if (task.place) lines.push("LOCATION:" + escape(task.place));
    if (notes.length) lines.push("DESCRIPTION:" + escape(notes.join("\n")));
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
