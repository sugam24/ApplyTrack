import { expect, it } from "vitest";
import {
  calendar,
  canonical,
  countdown,
  day,
  daysUntil,
  dueIds,
  group,
  initial,
  instant,
  putTask,
  removeTask,
  schedule,
  setMark,
  type Task,
} from "./schedule";
import { subset } from "./Planner";
import type { Academic } from "./Academics";
const now = new Date("2027-01-12T08:00:00Z");
function professor(id: string, events: string[]): Academic {
  return {
    id,
    kind: "Professor",
    name: id,
    status: "Contacted",
    archived: false,
    links: [],
    body: {
      fields: {},
      checklist: [],
      recommenders: [],
      contacts: events.map((direction, i) => ({
        direction,
        date: "2027-01-0" + (i + 1),
        notes: "",
      })),
    },
  };
}
it("keeps dates fixed while timed events cross local midnight", () => {
  const utc = instant("2027-01-12", "00:15", "Asia/Kathmandu");
  expect(utc).toBe("2027-01-11T18:30:00Z");
  expect(day(utc, "America/New_York")).toBe("2027-01-11");
  expect(day("2027-01-12", "America/New_York")).toBe("2027-01-12");
  expect(() => instant("2027-03-14", "02:30", "America/New_York")).toThrow();
  expect(() => instant("2027-11-07", "01:30", "America/New_York")).toThrow();
});
it("cancels only the answered contact, retaining bounces, vacation replies and later outreach", () => {
  const records = [
    professor("a", ["Sent", "Reply"]),
    professor("b", ["Sent", "Bounce"]),
    professor("c", ["Sent", "Vacation reply"]),
    professor("d", ["Sent", "Reply", "Sent"]),
  ];
  const rows = schedule(initial, [], records, now, "UTC");
  expect(rows.map((r) => r.target)).toEqual(["b", "c", "d"]);
  expect(rows[2].date).toBe("2027-01-17");
  const custom = schedule(
    { ...initial, rules: { "Outreach · days after": [] } },
    [],
    records,
    now,
    "UTC",
  );
  expect(custom.map((r) => r.target)).toEqual(["d"]);
});
it("delivers catch-up once, respects snoozes, and suppresses completed interview alerts", () => {
  const t: Task = {
    id: "one",
    title: "Meeting",
    kind: "Interview",
    due: "2027-01-12T10:00:00Z",
    zone: "UTC",
    target: "",
  };
  const plan = { ...initial, tasks: [t] };
  const rows = schedule(plan, [], [], now, "UTC");
  expect(rows.map((r) => r.due)).toEqual([
    "2027-01-11T10:00:00Z",
    "2027-01-12T09:00:00Z",
    t.due,
  ]);
  const ids = dueIds(rows, plan, +now);
  expect(ids).toHaveLength(1);
  expect(dueIds(rows, { ...plan, notified: ids }, +now)).toEqual([]);
  expect(
    dueIds(
      schedule(
        { ...plan, marks: { [rows[0].id]: "2027-01-12T09:15:00Z" } },
        [],
        [],
        now,
        "UTC",
      ),
      plan,
      +now,
    ),
  ).toEqual([]);
  expect(
    schedule({ ...plan, marks: { one: "done" } }, [], [], now, "UTC").map(
      (e) => e.state,
    ),
  ).toEqual(["Completed"]);
});
it("shows one row per deadline, hides reminder rows and stops reminders once done", () => {
  const phd: Academic = {
    ...professor("p", []),
    kind: "PhD",
    status: "Preparing",
    name: "Physics",
    body: {
      fields: {
        "Submission deadline": "2027-02-01",
        "Expected result": "2027-04-01",
      },
      checklist: [],
      contacts: [],
      recommenders: [
        {
          name: "Dr A",
          invited: "",
          submitted: "",
          received: "",
          reminder: "2027-01-20",
        },
        {
          name: "Dr B",
          invited: "",
          submitted: "",
          received: "2027-01-05",
          reminder: "2027-01-20",
        },
      ],
    },
  };
  const rows = schedule(initial, [], [phd], now, "UTC");
  const shown = subset(rows, "");
  expect(shown.map((r) => r.kind).sort()).toEqual([
    "Deadline",
    "Decision",
    "Follow-up",
  ]);
  expect(shown.find((r) => r.kind === "Follow-up")!.title).toContain("Dr A");
  expect(rows.filter((r) => r.kind === "Reminder")).toHaveLength(4);
  const deadline = rows.find((r) => r.kind === "Deadline")!;
  expect(countdown(daysUntil(deadline, now, "UTC"))).toBe("in 20 days");
  const done = schedule(
    { ...initial, marks: { [deadline.id]: "done" } },
    [],
    [phd],
    now,
    "UTC",
  );
  expect(done.filter((r) => r.kind === "Reminder")).toHaveLength(0);
  expect(subset(done, "Deadline").map((r) => r.kind)).toEqual(["Decision"]);
  expect(group(subset(rows, ""), now, "UTC").map(([n]) => n)).toEqual([
    "Later",
  ]);
});
it("exports a valid calendar with all-day deadlines and timed interviews", () => {
  const t: Task = {
    id: "i1",
    title: "Interview, round 2; panel",
    kind: "Interview",
    due: "2027-01-20T04:15:00Z",
    zone: "Asia/Kathmandu",
    target: "job",
    minutes: 45,
    place: "Video call",
    notes: "Bring\nportfolio",
  };
  const rows = schedule(
    {
      ...initial,
      tasks: [
        t,
        {
          ...t,
          id: "d1",
          kind: "Deadline",
          due: "2027-01-25",
          zone: "",
          title: "Fee",
        },
      ],
    },
    [],
    [],
    now,
    "UTC",
  );
  const ics = calendar(rows, new Map([["job", "Example · Analyst"]]), now);
  expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
  expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
  expect(ics).toContain("SUMMARY:Interview\\, round 2\\; panel");
  expect(ics).toContain("DTSTART:20270120T041500Z");
  expect(ics).toContain("DTEND:20270120T050000Z");
  expect(ics).toContain("DTSTART;VALUE=DATE:20270125");
  expect(ics).toContain("DTEND;VALUE=DATE:20270126");
  expect(ics).toContain("Example · Analyst\\nVideo call\\nBring\\nportfolio");
  // Reminder rows are not exported, and each line stays within 75 octets.
  expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
  for (const line of ics.split("\r\n"))
    expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75 * 4);
});
it("changes one calendar item at a time in the browser preview", () => {
  const a: Task = {
    id: "a",
    title: "A",
    kind: "Task",
    due: "2027-01-12",
    zone: "",
    target: "",
  };
  let plan = putTask(initial, a);
  plan = setMark(plan, "a", "done");
  plan = putTask(plan, { ...a, title: "A2" });
  expect(plan.marks).toEqual({});
  expect(plan.tasks).toEqual([{ ...a, title: "A2" }]);
  plan = setMark(plan, "generated", "done");
  plan = removeTask(plan, "a");
  expect(plan.tasks).toEqual([]);
  expect(plan.marks).toEqual({ generated: "done" });
});
it("saves current zone names that Ubuntu's tzdata ships", () => {
  expect(canonical("Asia/Katmandu")).toBe("Asia/Kathmandu");
  expect(canonical("Asia/Kathmandu")).toBe("Asia/Kathmandu");
  expect(instant("2027-01-12", "10:00", canonical("Asia/Calcutta"))).toBe(
    "2027-01-12T04:30:00Z",
  );
});

it("folds calendar lines at 75 bytes without breaking a character", () => {
  const title = "नमस्ते 😀 ".repeat(30).trim();
  const plan = putTask(initial, { id: "t1", kind: "Task", title, due: "2027-01-12", zone: "Asia/Kathmandu", target: "" });
  const out = calendar(schedule(plan, [], [], now), new Map(), now);
  for (const line of out.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  expect(out).not.toContain("\ufffd");
  expect(out.replace(/\r\n /g, "")).toContain(title);
});
