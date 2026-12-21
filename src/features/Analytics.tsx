import { useState } from "react";
import type { Job } from "./jobs";
import type { Academic } from "./Academics";
import {
  countryOf,
  degreeOf,
  groupOf,
  groups,
  type Group,
  type TrackView,
} from "./status";
import { groupColor, trackColor, useApp } from "../app/context";
import { Bars, Columns, Donut, Funnel } from "../ui/charts";
import { DateField, Segmented, monthNames, todayIso } from "../ui/controls";
import { Temporal } from "@js-temporal/polyfill";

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
/** Stages that mean the other side answered. */
const answeredStages = new Set([
  "Screening",
  "Assessment",
  "Interview",
  "Final interview",
  "Offer",
  "Accepted",
  "Rejected",
  "Admitted",
  "Waitlisted",
  "Awarded",
  "Shortlisted",
]);
const interviewStages = new Set(["Interview", "Final interview"]);
const offerStages = new Set(["Offer", "Accepted", "Admitted", "Awarded"]);

/** Applications sent in a period and what came of them. */
export function report(
  jobs: Job[],
  academics: Academic[],
  facts: Fact[],
  start: string,
  end: string,
  weekly: boolean,
  track: TrackView = "all",
) {
  const within = (date: string) => date && (!start || date >= start) && (!end || date <= end);
  type App = {
    date: string;
    status: string;
    kind: string;
    track: "professional" | "academic";
    source: string;
    country: string;
    degree: string;
    history: string[];
  };
  const byId = new Map(academics.map((a) => [a.id, a]));
  const applications = new Map<string, App>();
  if (track !== "academic")
    for (const j of jobs)
      if (!j.deleted && within(j.date))
        applications.set(j.id, {
          date: j.date,
          status: j.status,
          kind: "Job",
          track: "professional",
          history: j.history,
          source: j.details.source?.trim() || "Unspecified",
          country: "",
          degree: "",
        });
  if (track !== "professional")
    for (const a of academics) {
      const date = a.body.fields["Submitted on"];
      if (!a.archived && ["PhD", "Scholarship"].includes(a.kind) && within(date))
        applications.set(a.id, {
          date,
          status: a.status,
          kind: a.kind,
          track: "academic",
          source: a.kind,
          history: [],
          country: countryOf(a, byId) || "Not set",
          degree: a.kind === "PhD" ? degreeOf(a) : "Scholarship",
        });
    }
  const responses = new Map<string, number>(),
    interviews = new Set<string>(),
    offers = new Set<string>(),
    answered = new Set<string>();
  for (const [id, a] of applications) {
    const stages = [
      a.status,
      ...a.history.filter((h) => !h.includes("Gmail ·")).map((h) => h.split(" · ").at(-1) ?? ""),
    ];
    if (stages.some((s) => interviewStages.has(s))) interviews.add(id);
    if (stages.some((s) => offerStages.has(s))) offers.add(id);
    if (stages.some((s) => answeredStages.has(s) && !(a.kind === "PhD" && s === "Shortlisted"))) answered.add(id);
  }
  for (const f of facts) {
    const a = applications.get(f.target);
    if (!a || f.date < a.date) continue;
    if (f.event === "Interview") interviews.add(f.target);
    if (["Offer", "Admission"].includes(f.event)) offers.add(f.target);
    if (["Reply", "Rejected", "Interview", "Offer", "Admission", "Documents", "Funding", "Assessment"].includes(f.event)) {
      const days = (Date.parse(f.date) - Date.parse(a.date)) / DAY;
      responses.set(f.target, Math.min(days, responses.get(f.target) ?? Infinity));
      answered.add(f.target);
    }
  }
  const professors =
    track === "professional"
      ? []
      : academics.filter(
          (a) =>
            a.kind === "Professor" &&
            !a.archived &&
            a.body.contacts.some((c) => c.direction === "Sent" && within(c.date)),
        );
  const replies = professors.filter((a) =>
    a.body.contacts.some(
      (r) =>
        r.direction === "Reply" &&
        a.body.contacts.some((s) => s.direction === "Sent" && within(s.date) && s.date <= r.date),
    ),
  );
  const cohort = [...applications.values()];
  const period = (d: string) => (weekly ? monday(d) : d.slice(0, 7));
  const periods = [...new Set(cohort.map((a) => period(a.date)))].sort();
  const groupCounts = Object.fromEntries(groups.map((g) => [g, 0])) as Record<Group, number>;
  for (const a of cohort) groupCounts[groupOf(a.kind, a.status)]++;
  return {
    total: cohort.length,
    interviews: interviews.size,
    offers: offers.size,
    responses: responses.size,
    answered: answered.size,
    rejected: groupCounts.Rejected,
    noReply: groupCounts["No reply"],
    groups: groupCounts,
    days: responses.size
      ? ([...responses.values()].reduce((a, b) => a + b, 0) / responses.size).toFixed(1)
      : "—",
    professors: professors.length,
    replies: replies.length,
    positive: professors.filter((a) => groupOf("Professor", a.status) === "Successful").length,
    funding: counts(professors.map((a) => a.body.fields.Funding || "Unknown")),
    time: counts(cohort.map((a) => period(a.date))),
    timeByTrack: periods.map((p) => ({
      label: p,
      values: [
        cohort.filter((a) => period(a.date) === p && a.track === "professional").length,
        cohort.filter((a) => period(a.date) === p && a.track === "academic").length,
      ],
    })),
    status: counts(cohort.map((a) => a.status)),
    source: counts(cohort.filter((a) => a.track === "professional").map((a) => a.source)),
    countries: counts(cohort.filter((a) => a.track === "academic").map((a) => a.country)),
    degrees: counts(cohort.filter((a) => a.track === "academic").map((a) => a.degree)),
  };
}

const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) + "%" : "—");
type Range = "all" | "30" | "90" | "year" | "custom";

function fill(rows: { label: string; values: number[] }[], weekly: boolean) {
  // Show empty periods too, so gaps are visible.
  if (rows.length < 2) return rows;
  const out: { label: string; values: number[] }[] = [];
  const have = new Map(rows.map((r) => [r.label, r.values]));
  let cur = rows[0].label;
  const last = rows[rows.length - 1].label;
  for (let i = 0; i < 400 && cur <= last; i++) {
    out.push({ label: cur, values: have.get(cur) ?? rows[0].values.map(() => 0) });
    cur = weekly
      ? Temporal.PlainDate.from(cur).add({ days: 7 }).toString()
      : Temporal.PlainYearMonth.from(cur).add({ months: 1 }).toString();
  }
  return out;
}
export const shortPeriod = (p: string) =>
  p.length === 7
    ? monthNames[Number(p.slice(5, 7)) - 1] + " ’" + p.slice(2, 4)
    : Number(p.slice(8)) + " " + monthNames[Number(p.slice(5, 7)) - 1];

export default function Analytics({ facts, mail = true }: { facts: Fact[]; mail?: boolean }) {
  const app = useApp();
  const { jobs, academics, track } = app;
  const [range, setRange] = useState<Range>("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [weekly, setWeekly] = useState(false);
  const today = todayIso();
  const start =
    range === "30"
      ? Temporal.PlainDate.from(today).subtract({ days: 30 }).toString()
      : range === "90"
        ? Temporal.PlainDate.from(today).subtract({ days: 90 }).toString()
        : range === "year"
          ? today.slice(0, 4) + "-01-01"
          : range === "custom"
            ? from
            : "";
  const end = range === "custom" ? to : "";
  const r = report(jobs, academics, facts, start, end, weekly, track);
  const series = [
    { name: "Professional", color: trackColor.professional },
    { name: "Academics", color: trackColor.academic },
  ];
  const which = track === "all" ? [0, 1] : track === "professional" ? [0] : [1];
  const rows = fill(r.timeByTrack, weekly).map((x) => ({
    label: shortPeriod(x.label),
    values: which.map((i) => x.values[i]),
  }));
  const openGroup = (g: string) =>
    app.go("Applications", { group: g });
  return (
    <div className="insights">
      <section className="card filters">
        <Segmented<Range>
          label="Period"
          value={range}
          onChange={setRange}
          options={[
            { value: "all", label: "All time" },
            { value: "30", label: "Last 30 days" },
            { value: "90", label: "Last 90 days" },
            { value: "year", label: "This year" },
            { value: "custom", label: "Custom" },
          ]}
        />
        {range === "custom" && (
          <div className="inline">
            <DateField label="From" value={from} onChange={setFrom} placeholder="From" />
            <span className="muted">to</span>
            <DateField label="To" value={to} onChange={setTo} placeholder="To" />
          </div>
        )}
        <Segmented
          small
          label="Group by"
          value={weekly ? "w" : "m"}
          onChange={(v) => setWeekly(v === "w")}
          options={[
            { value: "m", label: "Monthly" },
            { value: "w", label: "Weekly" },
          ]}
        />
      </section>
      {range === "custom" && to && from > to && (
        <p role="alert" className="callout warn">
          Choose an end date on or after the start date.
        </p>
      )}
      <div className="kpis">
        {(
          [
            ["Sent", String(r.total), "Applications with a submission date in this period"],
            ["Got an answer", pct(r.answered, r.total), `${r.answered} of ${r.total} heard back`],
            ["Interviews", pct(r.interviews, r.total), `${r.interviews} reached an interview`],
            ["Offers & admits", pct(r.offers, r.total), `${r.offers} offers, admissions or awards`],
            ["Rejected", String(r.rejected), pct(r.rejected, r.total) + " of sent"],
            ["No reply", String(r.noReply), "Marked as no response"],
            ["Days to first email reply", r.days, r.responses ? `Average over ${r.responses} from Gmail` : "Needs Gmail imports"],
          ] as const
        ).filter(([label]) => mail || label !== "Days to first email reply").map(([label, value, hint]) => (
          <section className="kpi" key={label}>
            <small>{label}</small>
            <b>{value}</b>
            <span>{hint}</span>
          </section>
        ))}
      </div>
      <div className="chartgrid">
        <section className="card span2">
          <h2>Applications sent</h2>
          {rows.length ? (
            <Columns label="Applications sent per period" rows={rows} series={which.map((i) => series[i])} />
          ) : (
            <p className="muted">Nothing sent in this period. Applications count once they have an applied or submitted date.</p>
          )}
        </section>
        <section className="card">
          <h2>Where things stand</h2>
          <Donut
            label="Applications by status group"
            center="sent"
            parts={groups.map((g) => ({ label: g, value: r.groups[g], color: groupColor[g] }))}
            onPick={openGroup}
          />
        </section>
        <section className="card">
          <h2>From sent to offer</h2>
          <Funnel
            label="Funnel"
            steps={[
              { label: "Sent", value: r.total },
              { label: "Answered", value: r.answered, hint: "Any reply, rejection, interview or decision" },
              { label: "Interview", value: r.interviews },
              { label: "Offer or admit", value: r.offers },
            ]}
          />
        </section>
        {track !== "academic" && (
          <section className="card">
            <h2>Jobs by source</h2>
            <Bars label="Jobs by source" rows={r.source.map(([label, value]) => ({ label, value }))} color={trackColor.professional} empty="Add a source to jobs to see where they come from." />
          </section>
        )}
        {track !== "professional" && (
          <section className="card">
            <h2>Academic applications by country</h2>
            <Bars
              label="Academic applications by country"
              rows={r.countries.map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value)}
              color={trackColor.academic}
              empty="Submitted programs and scholarships appear here by country."
              onPick={(c) => app.go("Applications", { country: c === "Not set" ? "" : c, sub: "PhD" })}
            />
          </section>
        )}
        {track !== "professional" && (
          <section className="card">
            <h2>PhD, Master's and scholarships</h2>
            <Bars label="By degree" rows={r.degrees.map(([label, value]) => ({ label, value }))} color={trackColor.academic} empty="Nothing submitted yet." />
          </section>
        )}
        {track !== "professional" && (
          <section className="card">
            <h2>Professor outreach</h2>
            <Funnel
              label="Professor outreach"
              steps={[
                { label: "Emailed", value: r.professors },
                { label: "Replied", value: r.replies },
                { label: "Positive", value: r.positive, hint: "Responded, meeting, interested or encouraged to apply" },
              ]}
            />
            {r.funding.length > 0 && (
              <>
                <h3>Funding among them</h3>
                <Bars label="Professor funding" rows={r.funding.map(([label, value]) => ({ label, value }))} color={trackColor.academic} />
              </>
            )}
          </section>
        )}
      </div>
      <p className="footnote">
        Counts include applications with an applied or submitted date in the period. “Got an answer” counts any reply,
        interview, rejection or decision{mail ? ", from your status changes or from Gmail. Email reply time uses imported Gmail events only." : ", from your status changes."}
      </p>
    </div>
  );
}
