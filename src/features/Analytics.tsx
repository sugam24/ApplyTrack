import { useState } from "react";
import type { Job } from "./jobs";
import type { Academic } from "./Academics";

type Fact = { event: string; target: string; date: string };
const DAY = 86400000;
function monday(date: string) {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
function counts(values: string[]) {
  const buckets = new Map<string, number>();
  for (const value of values) buckets.set(value, (buckets.get(value) ?? 0) + 1);
  return Array.from(buckets).sort(([a], [b]) => a.localeCompare(b));
}
export function report(
  jobs: Job[],
  academics: Academic[],
  facts: Fact[],
  start: string,
  end: string,
  weekly: boolean,
) {
  const within = (date: string) =>
    date && (!start || date >= start) && (!end || date <= end);
  const applications = new Map<
    string,
    { date: string; status: string; source: string; history: string[] }
  >();
  for (const j of jobs)
    if (!j.deleted && within(j.date))
      applications.set(j.id, {
        ...j,
        source: j.details.source?.trim() || "Unspecified",
      });
  for (const a of academics) {
    const date = a.body.fields["Submitted on"];
    if (!a.archived && ["PhD", "Scholarship"].includes(a.kind) && within(date))
      applications.set(a.id, {
        date,
        status: a.status,
        source: a.kind,
        history: [],
      });
  }
  const responses = new Map<string, number>(),
    interviews = new Set<string>(),
    offers = new Set<string>();
  for (const [id, a] of applications) {
    const stages = [
      a.status,
      ...a.history
        .filter((h) => !h.includes("Gmail ·"))
        .map((h) => h.split(" · ").at(-1)),
    ];
    if (stages.some((s) => s === "Interview" || s === "Final interview"))
      interviews.add(id);
    if (
      stages.some(
        (s) =>
          s === "Offer" ||
          s === "Accepted" ||
          s === "Admitted" ||
          s === "Awarded",
      )
    )
      offers.add(id);
  }
  for (const f of facts) {
    const a = applications.get(f.target);
    if (!a || f.date < a.date) continue;
    if (f.event === "Interview") interviews.add(f.target);
    if (["Offer", "Admission"].includes(f.event)) offers.add(f.target);
    if (
      [
        "Reply",
        "Rejected",
        "Interview",
        "Offer",
        "Admission",
        "Documents",
        "Funding",
        "Assessment",
      ].includes(f.event)
    ) {
      const days = (Date.parse(f.date) - Date.parse(a.date)) / DAY;
      responses.set(
        f.target,
        Math.min(days, responses.get(f.target) ?? Infinity),
      );
    }
  }
  const professors = academics.filter(
    (a) =>
      a.kind === "Professor" &&
      !a.archived &&
      a.body.contacts.some((c) => c.direction === "Sent" && within(c.date)),
  );
  const replies = professors.filter((a) =>
    a.body.contacts.some(
      (r) =>
        r.direction === "Reply" &&
        a.body.contacts.some(
          (s) => s.direction === "Sent" && within(s.date) && s.date <= r.date,
        ),
    ),
  );
  const cohort = [...applications.values()];
  return {
    total: cohort.length,
    interviews: interviews.size,
    offers: offers.size,
    responses: responses.size,
    days: responses.size
      ? (
          [...responses.values()].reduce((a, b) => a + b, 0) / responses.size
        ).toFixed(1)
      : "—",
    professors: professors.length,
    replies: replies.length,
    funding: counts(professors.map((a) => a.body.fields.Funding || "Unknown")),
    time: counts(
      cohort.map((a) => (weekly ? monday(a.date) : a.date.slice(0, 7))),
    ),
    status: counts(cohort.map((a) => a.status)),
    source: counts(cohort.map((a) => a.source)),
  };
}
function Breakdown({
  title,
  rows,
  total,
}: {
  title: string;
  rows: [string, number][];
  total: number;
}) {
  return (
    <section className="pad">
      <h2>{title}</h2>
      {!rows.length && <p>No records in this cohort.</p>}
      {rows.map(([label, n]) => (
        <div className="bar" key={label}>
          <span>{label}</span>
          <progress aria-label={label} max={total} value={n} />
          <span>
            {n} / {total}
          </span>
        </div>
      ))}
    </section>
  );
}
export default function Analytics({
  jobs,
  academics,
  facts,
}: {
  jobs: Job[];
  academics: Academic[];
  facts: Fact[];
}) {
  const [start, from] = useState(""),
    [end, to] = useState(""),
    [weekly, group] = useState(false);
  const r = report(jobs, academics, facts, start, end, weekly);
  return (
    <div className="insights">
      <section className="pad">
        <div className="inline">
          <label>
            Submitted from
            <input
              type="date"
              value={start}
              onChange={(e) => from(e.target.value)}
            />
          </label>
          <label>
            Through
            <input
              type="date"
              value={end}
              onChange={(e) => to(e.target.value)}
            />
          </label>
          <label>
            Group activity
            <select
              value={weekly ? "Week" : "Month"}
              onChange={(e) => group(e.target.value === "Week")}
            >
              <option>Month</option>
              <option>Week</option>
            </select>
          </label>
          <button
            onClick={() => {
              from("");
              to("");
            }}
          >
            All dates
          </button>
        </div>
        {end && start > end ? (
          <p role="alert">Choose an end date on or after the start date.</p>
        ) : (
          <p>
            Counts distinct active jobs, PhD applications and scholarships with
            a submission date. Professor metrics use outreach sent in the same
            period.
          </p>
        )}
      </section>
      <div className="metrics">
        {[
          ["Applications", r.total],
          ["Interviews", r.interviews + " / " + r.total],
          ["Offers & admissions", r.offers + " / " + r.total],
          ["Mail responses", r.responses + " / " + r.total],
          ["Mean days to reply", r.days],
          ["Professor replies", r.replies + " / " + r.professors],
        ].map(([label, value]) => (
          <section className="pad" key={label}>
            <small>{label}</small>
            <b>{value}</b>
          </section>
        ))}
      </div>
      <p>
        Response time uses the first imported substantive event after
        submission, including same-day responses. Confirmations, vacation
        replies and undated status changes are excluded. Interviews and offers
        include recorded stages.
      </p>
      <div className="breakdowns">
        <Breakdown
          title={weekly ? "Week starting Monday" : "Monthly submissions"}
          rows={r.time}
          total={r.total}
        />
        <Breakdown title="Current stage" rows={r.status} total={r.total} />
        <Breakdown title="Application source" rows={r.source} total={r.total} />
        <Breakdown
          title="Professor funding"
          rows={r.funding}
          total={r.professors}
        />
      </div>
    </div>
  );
}
