import { Temporal } from "@js-temporal/polyfill";
import { WeekCard } from "./Weekly";
import { Briefcase, GraduationCap, Hourglass, Sparkles } from "lucide-react";
import {
  academicQuiet,
  academicTag,
  groupOf,
  groups,
  historyDate,
  jobTag,
  quietDays,
  type Group,
  type Track,
} from "./status";
import { Tag, groupColor, trackColor, useApp } from "../app/context";
import { Columns, Pipeline } from "../ui/charts";
import { niceDate, todayIso } from "../ui/controls";
import { TodayList, subset } from "./Planner";
import { daysUntil } from "./schedule";
import { Due } from "./Academics";

const APPS = ["PhD", "Scholarship"];
function weekStart(d: Temporal.PlainDate) {
  return d.subtract({ days: d.dayOfWeek - 1 });
}

export default function Dashboard({
  status,
  intro,
  hideIntro,
}: {
  status: string;
  intro: boolean;
  hideIntro: () => void;
}) {
  const app = useApp();
  const { jobs, academics, track, now, events } = app;
  const live = jobs.filter((j) => !j.deleted);
  const acad = academics.filter((a) => !a.archived);
  const showP = track !== "academic";
  const showA = track !== "professional";
  const pGroups = (g: Group) => live.filter((j) => groupOf("Job", j.status) === g).length;
  const aApps = acad.filter((a) => APPS.includes(a.kind));
  const aGroups = (g: Group) => aApps.filter((a) => groupOf(a.kind, a.status) === g).length;
  const profs = acad.filter((a) => a.kind === "Professor");
  const count = (g: Group) => (showP ? pGroups(g) : 0) + (showA ? aGroups(g) : 0);
  const quiet =
    (showP ? live.filter((j) => quietDays(j, now)).length : 0) +
    (showA ? acad.filter((a) => academicQuiet(a, now)).length : 0);
  const interviewsAhead = subset(events, "Interview").filter(
    (e) => e.state !== "Overdue" && (track === "all" || (!!e.target && app.trackOf(e.target) === track)),
  ).length;
  const go = (g: string) => app.go("Applications", { group: g });

  // Sent per week, last 12 weeks.
  const thisWeek = weekStart(Temporal.PlainDate.from(todayIso()));
  const weeks = Array.from({ length: 12 }, (_, i) => thisWeek.subtract({ weeks: 11 - i }));
  const bucket = (date: string) => {
    if (!date) return -1;
    const w = weekStart(Temporal.PlainDate.from(date));
    return weeks.findIndex((x) => x.equals(w));
  };
  const rows = weeks.map((w) => ({ label: w.day + " " + w.toLocaleString("en", { month: "short" }), values: [0, 0] }));
  if (showP) for (const j of live) { const i = bucket(j.date); if (i >= 0) rows[i].values[0]++; }
  if (showA)
    for (const a of acad) {
      const dates = a.kind === "Professor" ? a.body.contacts.filter((c) => c.direction === "Sent").map((c) => c.date) : [a.body.fields["Submitted on"] || ""];
      for (const d of dates) { const i = bucket(d); if (i >= 0) rows[i].values[1]++; }
    }
  const series = [
    { name: "Professional", color: trackColor.professional },
    { name: "Academics", color: trackColor.academic },
  ];
  const which = track === "all" ? [0, 1] : track === "professional" ? [0] : [1];

  // Deadlines in the next 30 days.
  const deadlines = subset(events, "Deadline")
    .filter((e) => track === "all" || !e.target || app.trackOf(e.target) === track)
    .filter((e) => daysUntil(e) <= 30)
    .slice(0, 6);

  // Recent changes, newest first.
  const activity = (showP ? live : [])
    .flatMap((j) =>
      j.history.slice(0, 3).map((h) => ({ j, date: historyDate(h), text: h.replace(/^.* UTC · /, "") })),
    )
    .filter((x) => x.date)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 6);

  const hour = now.getHours();
  const hello = hour < 5 ? "Working late" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const empty = !live.length && !acad.length;
  const tiles: [string, number, string, string][] = [
    ["In progress", count("In progress"), "Sent and still moving", "In progress"],
    ["Interviews ahead", interviewsAhead, "Scheduled in the calendar", ""],
    ["Offers & admits", count("Successful"), "Offers, admissions, awards", "Successful"],
    ["Rejected", count("Rejected"), "Closed with a no", "Rejected"],
    ["No reply", count("No reply"), "Marked as no response", "No reply"],
    ["Waiting 30+ days", quiet, "Nothing new for a month", "quiet"],
  ];
  return (
    <div className="dashboard">
      <p className="hello">
        {hello}. {niceDate(todayIso(), true)} · {status}
      </p>
      {(empty || intro) && (
        <section className="card welcome">
          <Sparkles />
          <div>
            <h2>Start with what you are applying to</h2>
            <p>
              Each job gets a tag like J1 and each academic record a tag like A1, automatically. Switch between Academics
              and Professional at the top of any page.
            </p>
            <div className="inline">
              <button className="primary" onClick={() => app.editJob()}>
                <Briefcase /> Add a job
              </button>
              <button onClick={() => app.newAcademic("PhD")}>
                <GraduationCap /> Add a PhD or Master's program
              </button>
              <button onClick={() => app.newAcademic("Professor")}>Add a professor</button>
              <button onClick={() => app.go("Documents")}>Add your CV</button>
              {!empty && (
                <button className="link" onClick={hideIntro}>
                  Hide
                </button>
              )}
            </div>
          </div>
        </section>
      )}
      <div className="tiles">
        {tiles.map(([label, n, hint, g]) => (
          <button
            key={label}
            className={"tile" + (label === "Waiting 30+ days" && n ? " attention" : "")}
            onClick={() => (g ? go(g) : app.go("Calendar", { calendar: "Interview" }))}
          >
            <small>{label}</small>
            <b>{n}</b>
            <span>{hint}</span>
          </button>
        ))}
      </div>
      <div className="dashgrid">
        <div className="col">
          <TodayList openCalendar={(f) => app.go("Calendar", { calendar: f })} />
          {!empty && <WeekCard track={track} />}
          <section className="card">
            <header className="cardhead">
              <h2>Deadlines in the next 30 days</h2>
              <button className="link" onClick={() => app.go("Calendar", { calendar: "Deadline" })}>
                All deadlines →
              </button>
            </header>
            {deadlines.length ? (
              <ul className="deadlines">
                {deadlines.map((e) => (
                  <li key={e.id}>
                    <button className="link" onClick={() => e.target && app.openRecord(e.target)}>
                      {e.title}
                    </button>
                    <Due date={e.date} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">No deadlines in the next 30 days.</p>
            )}
          </section>
          {activity.length > 0 && (
            <section className="card">
              <h2>Recent changes</h2>
              <ul className="timeline">
                {activity.map((x, i) => (
                  <li key={i}>
                    <time>{niceDate(x.date)}</time>
                    <span>
                      <button className="link" onClick={() => app.openRecord(x.j.id)}>
                        <Tag value={jobTag(x.j)} track="professional" /> {x.j.company}
                      </button>{" "}
                      · {x.text}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
        <div className="col">
          {showP && (
            <section className="card">
              <header className="cardhead">
                <h2>
                  <Briefcase /> Professional pipeline
                </h2>
                <small>{live.length} jobs</small>
              </header>
              <Pipeline
                label="Jobs by status group"
                parts={groups.map((g) => ({ label: g, value: pGroups(g), color: groupColor[g] }))}
                onPick={(g) => {
                  app.setTrack("professional");
                  go(g);
                }}
              />
            </section>
          )}
          {showA && (
            <section className="card">
              <header className="cardhead">
                <h2>
                  <GraduationCap /> Academic pipeline
                </h2>
                <small>
                  {aApps.filter((a) => a.kind === "PhD").length} programs · {aApps.filter((a) => a.kind === "Scholarship").length} scholarships · {profs.length} professors
                </small>
              </header>
              <Pipeline
                label="Programs and scholarships by status group"
                parts={groups.map((g) => ({ label: g, value: aGroups(g), color: groupColor[g] }))}
                onPick={(g) => {
                  app.setTrack("academic");
                  go(g);
                }}
              />
              {profs.length > 0 && (
                <p className="muted small">
                  Professors: {profs.filter((p) => groupOf("Professor", p.status) === "In progress").length} waiting for a reply ·{" "}
                  {profs.filter((p) => groupOf("Professor", p.status) === "Successful").length} positive ·{" "}
                  {profs.filter((p) => p.status === "No response").length} no reply
                </p>
              )}
            </section>
          )}
          <section className="card">
            <header className="cardhead">
              <h2>Sent per week</h2>
              <button className="link" onClick={() => app.go("Insights")}>
                More insights →
              </button>
            </header>
            <Columns label="Applications and professor emails sent per week, last 12 weeks" rows={rows.map((r) => ({ ...r, values: which.map((i) => r.values[i]) }))} series={which.map((i) => series[i])} height={170} />
          </section>
          {quiet > 0 && (
            <section className="card">
              <h2>
                <Hourglass /> Waiting for a reply
              </h2>
              <ul className="quietlist">
                {(showP ? live : [])
                  .filter((j) => quietDays(j, now))
                  .map((j) => ({ id: j.id, tag: jobTag(j), track: "professional" as Track, name: j.company + " · " + j.title, days: quietDays(j, now) }))
                  .concat(
                    (showA ? acad : [])
                      .filter((a) => academicQuiet(a, now))
                      .map((a) => ({ id: a.id, tag: academicTag(a), track: "academic" as Track, name: a.name, days: academicQuiet(a, now) })),
                  )
                  .sort((a, b) => b.days - a.days)
                  .slice(0, 6)
                  .map((x) => (
                    <li key={x.id}>
                      <button className="link" onClick={() => app.openRecord(x.id)}>
                        <Tag value={x.tag} track={x.track} /> {x.name}
                      </button>
                      <small>{x.days} days</small>
                    </li>
                  ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
