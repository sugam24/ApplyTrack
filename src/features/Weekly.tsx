/* Weekly summary: the last 7 days and the next 7, with who to follow up. */
import { useMemo, useState } from "react";
import { Bell, CalendarPlus, ChevronLeft, ChevronRight, FileDown, Printer } from "lucide-react";
import { Tag, useApp } from "../app/context";
import { Field, Modal, Select, TimeField, niceDate, todayIso } from "../ui/controls";
import { fileName } from "./Export";
import { asText, defaultWeekly, headline, shiftDay, summary, type Item, type Summary, type Weekly } from "./weekly";

const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function useSummary(at: string) {
  const app = useApp();
  const quiet = app.plan.weekly?.quiet ?? defaultWeekly.quiet;
  return useMemo(
    () =>
      summary(at, { jobs: app.jobs, academics: app.academics, drops: app.drops, emails: app.outreach.emails, letters: app.letters.filter((l) => !app.hidden.has(l.id)), events: app.events }, quiet),
    [at, app.jobs, app.academics, app.drops, app.outreach.emails, app.letters, app.hidden, app.events, quiet],
  );
}

function List({ items, none }: { items: Item[]; none: string }) {
  const app = useApp();
  if (!items.length) return <p className="muted">{none}</p>;
  return (
    <ul className="weeklist">
      {items.map((x, i) => (
        <li key={x.target + x.date + i}>
          <time>{niceDate(x.date)}</time>
          <span>
            {x.tag ? (
              <button className="link" onClick={() => app.openRecord(x.target)}>
                <Tag value={x.tag} track={x.track} /> {x.label}
              </button>
            ) : (
              <b>{x.label}</b>
            )}
            {x.tag && <span className="muted"> · {x.what}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

export default function WeeklyPage() {
  const app = useApp();
  const today = todayIso();
  const [at, setAt] = useState(today);
  const [setting, settings] = useState(false);
  const s = useSummary(at);
  const w = app.plan.weekly ?? defaultWeekly;
  const last = s.at;
  const end = s.to;
  const report = {
    title: "Weekly summary",
    subtitle: niceDate(s.from) + " to " + niceDate(end),
    file: fileName("applytrack-week", s.at),
    sections: [
      { heading: "Sent, " + niceDate(s.from) + " – " + niceDate(last), list: lines(s.sent, "Nothing sent.") },
      { heading: "Replies and changes", list: lines(s.replies, "No replies or changes.") },
      { heading: "Coming up, " + niceDate(s.at) + " – " + niceDate(end), list: lines(s.due, "Nothing due.") },
      { heading: "Follow up", list: lines(s.follow, "No one to follow up with.") },
    ],
  };
  // Follow-ups found from silence, without a follow-up date yet.
  const unplanned = s.follow.filter((f) => f.what.startsWith("No reply"));
  async function plan() {
    for (const f of unplanned) {
      const ok = await app.run({
        kind: "Task",
        task: { id: crypto.randomUUID(), kind: "Task", title: "Follow up · " + f.label, due: s.at < today ? today : s.at, zone: "", target: f.target, notes: f.what },
      });
      if (!ok) return;
    }
    app.notify(`Added ${unplanned.length} follow-up${unplanned.length === 1 ? "" : "s"} to the calendar.`);
  }
  return (
    <>
      <div className="toolbar">
        <div className="weeknav" role="group" aria-label="Choose the week">
          <button aria-label="Earlier week" onClick={() => setAt(shiftDay(at, -7))}>
            <ChevronLeft />
          </button>
          <b>
            {niceDate(s.from)} – {niceDate(end)}
          </b>
          <button aria-label="Later week" onClick={() => setAt(shiftDay(at, 7))}>
            <ChevronRight />
          </button>
          {at !== today && <button onClick={() => setAt(today)}>This week</button>}
        </div>
        <span className="grow" />
        <button onClick={() => app.exportReport(report, "text", asText(s, niceDate))}>
          <FileDown /> Text file
        </button>
        <button onClick={() => app.exportReport(report, "pdf")}>
          <Printer /> Print or PDF
        </button>
        <button onClick={() => settings(true)}>
          <Bell /> {w.notify ? `Reminder: ${days[w.day]} ${w.time}` : "Weekly reminder"}
        </button>
      </div>
      <p className="muted">{headline(s)}</p>
      <div className="weekgrid">
        <section className="card" aria-label="Sent">
          <h2>
            Sent <small>{niceDate(s.from)} – {niceDate(last)}</small>
          </h2>
          <List items={s.sent} none="Nothing sent in these 7 days." />
        </section>
        <section className="card" aria-label="Replies and changes">
          <h2>Replies and changes</h2>
          <List items={s.replies} none="No replies or status changes in these 7 days." />
        </section>
        <section className="card" aria-label="Coming up">
          <h2>
            Coming up <small>{niceDate(s.at)} – {niceDate(end)}</small>
          </h2>
          <List items={s.due} none="Nothing due in the next 7 days." />
        </section>
        <section className="card" aria-label="Follow up">
          <header className="cardhead">
            <h2>Follow up</h2>
            {unplanned.length > 0 && (
              <button disabled={app.busy || !app.native} onClick={() => void plan()}>
                <CalendarPlus /> Add {unplanned.length} to calendar
              </button>
            )}
          </header>
          <List items={s.follow} none={`No follow-ups due, and nothing waiting ${w.quiet}+ days for a reply.`} />
          <p className="muted small weeknote">Sent applications and emails with no reply for {w.quiet} days or more, and follow-up dates up to {niceDate(end)}.</p>
        </section>
      </div>
      <WeeklySettings open={setting} onClose={() => settings(false)} />
    </>
  );
}

function lines(items: Item[], none: string) {
  return items.length ? items.map((x) => `${niceDate(x.date)} · ${x.tag ? x.tag + " " : ""}${x.label}${x.what && " · " + x.what}`) : [none];
}

function WeeklySettings({ open, onClose }: { open: boolean; onClose: () => void }) {
  const app = useApp();
  const w = app.plan.weekly ?? defaultWeekly;
  const [draft, setDraft] = useState<Weekly>(w);
  const [was, setWas] = useState(false);
  if (open !== was) {
    setWas(open);
    if (open) setDraft(w);
  }
  const [problem, report] = useState("");
  return (
    <Modal open={open} onClose={onClose} busy={app.busy} title="Weekly summary settings" label="Weekly summary settings">
      <form
        className="recordform"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!(draft.quiet >= 1 && draft.quiet <= 365)) return report("Write a number of days between 1 and 365.");
          if (await app.run({ kind: "Preferences", weekly: { ...draft, last: w.last ?? "" } })) onClose();
        }}
        onInput={() => report("")}
      >
        <div className="grid">
          <label className="check wide">
            <input type="checkbox" checked={draft.notify} onChange={(e) => setDraft({ ...draft, notify: e.target.checked })} />
            Desktop notification once a week, while ApplyTrack is open or in the tray
          </label>
          <Field label="Day" group>
            <Select label="Day" value={String(draft.day)} onChange={(v) => setDraft({ ...draft, day: Number(v) })} options={days.map((d, i) => ({ value: String(i), label: d }))} />
          </Field>
          <Field label="Time" group>
            <TimeField label="Time" value={draft.time} onChange={(v) => setDraft({ ...draft, time: v || "18:00" })} />
          </Field>
          <Field label="Follow up after" hint="Days with no reply before a sent application shows under Follow up">
            <input
              inputMode="numeric"
              value={String(draft.quiet || "")}
              onChange={(e) => setDraft({ ...draft, quiet: Number(e.target.value.replace(/\D/g, "")) || 0 })}
              maxLength={3}
            />
          </Field>
        </div>
        {problem && (
          <p role="alert" className="callout warn">
            {problem}
          </p>
        )}
        <footer className="formfoot">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="primary" disabled={app.busy}>
            Save
          </button>
        </footer>
      </form>
    </Modal>
  );
}

/** A small card for the Dashboard. */
export function WeekCard({ track }: { track?: string }) {
  const app = useApp();
  const all: Summary = useSummary(todayIso());
  // The Dashboard's Academics / Professional switch applies here too.
  const mine = (list: Item[]) => list.filter((x) => !track || track === "all" || x.track === track || !x.tag);
  const s = { ...all, sent: mine(all.sent), replies: mine(all.replies), due: mine(all.due), follow: mine(all.follow) };
  const tiles: [string, number][] = [
    ["Sent in the last 7 days", s.sent.length],
    ["Replies and changes", s.replies.length],
    ["Due in the next 7 days", s.due.length],
    ["To follow up", s.follow.length],
  ];
  return (
    <section className="card" aria-label="This week">
      <header className="cardhead">
        <h2>This week</h2>
        <button className="link" onClick={() => app.go("Weekly summary")}>
          Weekly summary →
        </button>
      </header>
      <ul className="weektiles">
        {tiles.map(([label, n]) => (
          <li key={label}>
            <b>{n}</b>
            <span>{label}</span>
          </li>
        ))}
      </ul>
      {s.follow.length > 0 && (
        <p className="small">
          Follow up with{" "}
          {s.follow.slice(0, 3).map((f, i) => (
            <span key={f.target + i}>
              {i > 0 && ", "}
              <button className="link" onClick={() => app.openRecord(f.target)}>
                {f.label}
              </button>
            </span>
          ))}
          {s.follow.length > 3 && ` and ${s.follow.length - 3} more`}.
        </p>
      )}
    </section>
  );
}
