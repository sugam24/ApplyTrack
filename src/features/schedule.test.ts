import { expect, it } from "vitest";
import { day, dueIds, initial, instant, schedule, type Task } from "./schedule";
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
