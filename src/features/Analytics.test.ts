import { expect, it } from "vitest";
import { report } from "./Analytics";
import type { Academic } from "./Academics";
const job = {
  id: "j",
  date: "2026-01-02",
  deleted: false,
  status: "Interview",
  details: { source: "Fair" },
  title: "Developer",
  company: "Sample",
  history: [],
};
it("counts distinct submissions and first substantive events within a cohort", () => {
  const facts = ["Confirmation", "Reply", "Interview", "Offer"].map(
    (event, i) => ({ target: "j", event, date: "2026-01-0" + (i + 2) }),
  );
  const r = report(
    [
      job,
      job,
      { ...job, id: "b", deleted: true },
      { ...job, id: "c", date: "" },
    ],
    [],
    facts,
    "2026-01-01",
    "2026-01-31",
    true,
  );
  expect(r).toMatchObject({
    total: 1,
    interviews: 1,
    responses: 1,
    offers: 1,
    days: "1.0",
    source: [["Fair", 1]],
    time: [["2025-12-29", 1]],
  });
  expect(report([job], [], facts, "2026-02-01", "", false)).toMatchObject({
    total: 0,
    days: "—",
    responses: 0,
  });
});
it("separates academic submissions, professor outreach and vacation messages", () => {
  const a: Academic = {
    id: "p",
    kind: "Professor",
    name: "Example",
    status: "Contacted",
    links: [],
    archived: false,
    body: {
      fields: { Funding: "Yes" },
      contacts: [
        { date: "2026-02-01", direction: "Sent", notes: "" },
        { date: "2026-02-02", direction: "Vacation reply", notes: "" },
      ],
      checklist: [],
      recommenders: [],
    },
  };
  const r = report(
    [],
    [
      a,
      {
        ...a,
        id: "s",
        kind: "Scholarship",
        body: { ...a.body, fields: { "Submitted on": "2026-02-03" } },
      },
    ],
    [],
    "",
    "",
    false,
  );
  expect(r).toMatchObject({
    professors: 1,
    replies: 0,
    funding: [["Yes", 1]],
    total: 1,
  });
});
