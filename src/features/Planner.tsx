import { useEffect, useRef, useState } from "react";
import { Temporal } from "@js-temporal/polyfill";
import {
  Bell,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
  Plus,
} from "lucide-react";
import {
  calendar,
  canonical,
  countdown,
  day,
  daysUntil,
  defaults,
  group,
  instant,
  visible,
  zone,
  type Event,
  type Plan,
  type Task,
} from "./schedule";
import { useApp } from "../app/context";
import {
  Chips,
  DateField,
  Field,
  Modal,
  MonthPicker,
  NumberChips,
  Segmented,
  Select,
  TimeField,
  Toggle,
  niceDate,
  opts,
} from "../ui/controls";

export type Targets = Map<string, string>;
export type Op =
  | { kind: "Task"; task: Task }
  | { kind: "Untask"; id: string }
  | { kind: "Mark"; id: string; value: string }
  | { kind: "Reminders"; rules: Plan["rules"]; enabled: boolean };

export const filters: Record<string, string> = {
  "": "Everything",
  Interview: "Interviews",
  Deadline: "Deadlines",
  "Follow-up": "Follow-ups",
  Task: "Tasks",
  Completed: "Completed",
};
/** Events for a filter. Completed items only show under "Completed". */
export function subset(events: Event[], filter: string) {
  return events.filter(
    (e) =>
      visible(e) &&
      (filter === "Completed"
        ? e.state === "Completed"
        : e.state !== "Completed" &&
          (!filter ||
            e.state === filter ||
            e.kind === filter ||
            (filter === "Deadline" && e.kind === "Decision"))),
  );
}
const cls = (kind: string) => "k-" + kind.toLowerCase().replace(/\W+/g, "-");
const fmtTime = (e: Event) =>
  e.effective.length === 10
    ? "All day"
    : new Date(e.effective).toLocaleTimeString("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
      });
const fmtDay = (date: string) =>
  Temporal.PlainDate.from(date).toLocaleString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
const zones = (() => {
  try {
    return [...new Set(Intl.supportedValuesOf("timeZone").map(canonical))].sort();
  } catch {
    return [];
  }
})();

/** Snooze choices, as the instant the item should come back. */
function snoozeUntil(choice: string, e: Event, date?: string) {
  const tz = zone();
  const nowZ = Temporal.Now.zonedDateTimeISO(tz);
  const morning = (d: Temporal.PlainDate) => d.toZonedDateTime({ timeZone: tz, plainTime: "09:00" });
  const at =
    choice === "hour"
      ? nowZ.add({ hours: 1 })
      : choice === "tomorrow"
        ? morning(nowZ.toPlainDate().add({ days: 1 }))
        : choice === "week"
          ? morning(nowZ.toPlainDate().add({ days: 7 }))
          : morning(Temporal.PlainDate.from(date!));
  return Temporal.Instant.from(
    new Date(Math.max(at.epochMilliseconds, e.timestamp + 1)).toISOString(),
  ).toString();
}

function Actions({ e }: { e: Event }) {
  const { busy, act } = useApp();
  const [picking, pickDate] = useState(false);
  const done = e.state === "Completed";
  const mark = (value: string) => act({ kind: "Mark", id: e.id, value });
  return (
    <nav className="itemactions" onClick={(ev) => ev.stopPropagation()}>
      <button disabled={busy} onClick={() => mark(done ? "" : "done")}>
        {done ? "Reopen" : "Done"}
      </button>
      {!done && e.state === "Snoozed" && (
        <button disabled={busy} onClick={() => mark("")}>
          Unsnooze
        </button>
      )}
      {!done && e.state !== "Snoozed" && !picking && (
        <Select
          compact
          label={"Snooze " + e.title}
          disabled={busy}
          value=""
          placeholder="Snooze"
          searchable={false}
          options={[
            { value: "hour", label: "For 1 hour" },
            { value: "tomorrow", label: "Until tomorrow morning" },
            { value: "week", label: "For a week" },
            { value: "pick", label: "Until a date…" },
          ]}
          onChange={(v) => {
            if (v === "pick") pickDate(true);
            else if (v) void mark(snoozeUntil(v, e));
          }}
        />
      )}
      {picking && (
        <DateField
          label={"Snooze until date for " + e.title}
          value=""
          min={day(new Date().toISOString())}
          onChange={(v) => {
            if (!v) return;
            pickDate(false);
            void mark(snoozeUntil("date", e, v));
          }}
        />
      )}
    </nav>
  );
}

/** One line of the agenda or a day list. Clicking it opens details. */
function Row({ e, open, showDay }: { e: Event; open: (e: Event) => void; showDay: boolean }) {
  const { targets } = useApp();
  const n = daysUntil(e);
  return (
    <article className={"eventrow " + cls(e.kind)} onClick={() => open(e)}>
      <span className="when">
        {showDay && <b>{fmtDay(e.date)}</b>}
        {fmtTime(e)}
      </span>
      <div>
        <button className="link title" onClick={(ev) => { ev.stopPropagation(); open(e); }}>
          {e.title}
        </button>
        <small>
          <span className={"kindtag " + cls(e.kind)}>{e.kind}</span>
          {["Deadline", "Decision"].includes(e.kind) && e.state !== "Completed" && " " + countdown(n)}
          {e.state === "Snoozed" && " · snoozed"}
          {targets.has(e.target) && " · " + targets.get(e.target)}
        </small>
      </div>
      <Actions e={e} />
    </article>
  );
}

export function TaskForm({
  task,
  onSave,
  onCancel,
  cancelLabel = "Cancel",
}: {
  cancelLabel?: string;
  task: Task;
  onSave: (task: Task) => Promise<boolean>;
  onCancel: () => void;
}) {
  const { targets, busy } = useApp();
  const [kind, setKind] = useState(task.kind);
  const local = task.zone ? Temporal.Instant.from(task.due).toZonedDateTimeISO(task.zone) : null;
  const [time, setTime] = useState(local?.toPlainTime().toString().slice(0, 5) || "");
  const [minutes, setMinutes] = useState(String(task.minutes || 60));
  const [tz, setTz] = useState(task.zone || zone());
  const [target, setTarget] = useState(task.target);
  const [error, report] = useState("");
  return (
    <form
      className="taskform recordform"
      onSubmit={async (e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const get = (k: string) => String(data.get(k) || "").trim();
        const zoneName = time ? canonical(tz) || zone() : "";
        let due = get("date");
        if (!due) {
          report("Pick a date.");
          return;
        }
        if (zoneName && !zones.includes(zoneName) && zoneName !== "UTC" && zones.length) {
          report("Choose a time zone from the list, for example " + zone() + ".");
          return;
        }
        try {
          if (time) due = instant(due, time, zoneName);
        } catch {
          report(
            "That time does not exist or happens twice on this date because of a daylight-saving change. Pick another time.",
          );
          return;
        }
        const ok = await onSave({
          ...task,
          title: get("title"),
          kind,
          due,
          zone: zoneName,
          target,
          notes: get("notes"),
          place: get("place"),
          minutes: time ? Number(minutes) || 0 : 0,
        });
        if (!ok) report("Not saved. Check the message above and try again.");
      }}
    >
      <Field label="What" group>
        <Segmented
          label="Type"
          value={kind}
          onChange={setKind}
          options={["Task", "Interview", "Deadline"].map((k) => ({ value: k, label: k }))}
        />
      </Field>
      <div className="grid">
        <Field label="Title" wide>
          <input autoFocus name="title" required pattern=".*\S.*" maxLength={250} defaultValue={task.title} />
        </Field>
        <Field label="Date">
          <DateField
            name="date"
            label="Date"
            value={local?.toPlainDate().toString() || task.due.slice(0, 10)}
            clearable={false}
          />
        </Field>
        <Field label={"Time" + (kind !== "Interview" ? " (optional)" : "")}>
          <TimeField label={"Time" + (kind !== "Interview" ? " (optional)" : "")} value={time} onChange={setTime} required={kind === "Interview"} />
        </Field>
        {time && (
          <>
            <Field label="Length">
              <Select
                value={minutes}
                onChange={setMinutes}
                options={[15, 30, 45, 60, 90, 120, 180].map((m) => ({
                  value: String(m),
                  label: m < 60 ? m + " min" : m / 60 + " h",
                }))}
              />
            </Field>
            <Field label="Time zone">
              <Select searchable value={tz} onChange={setTz} options={opts(zones.includes(tz) || !zones.length ? zones.length ? zones : [tz] : [tz, ...zones])} />
            </Field>
          </>
        )}
        <Field label="For" wide>
          <Select
            searchable
            value={target}
            onChange={setTarget}
            options={[{ value: "", label: "Nothing linked" }, ...[...targets].map(([id, name]) => ({ value: id, label: name }))]}
          />
        </Field>
        <Field label="Where (link or place)" wide>
          <input name="place" maxLength={1000} defaultValue={task.place} placeholder="Video link, room or address" />
        </Field>
        <Field label="Notes" wide>
          <textarea name="notes" rows={3} maxLength={5000} defaultValue={task.notes} />
        </Field>
      </div>
      {error && <p role="alert" className="callout danger">{error}</p>}
      <footer className="formfoot">
        <button type="button" onClick={onCancel}>
          {cancelLabel}
        </button>
        <button disabled={busy} className="primary">
          Save
        </button>
      </footer>
    </form>
  );
}

export function blank(date: string, time = "", extra: Partial<Task> = {}): Task {
  const tz = zone();
  return {
    id: crypto.randomUUID(),
    kind: "Task",
    title: "",
    zone: time ? tz : "",
    due: time ? instant(date, time, tz) : date,
    target: "",
    ...extra,
  };
}

/** Details of one item, with editing for items you added yourself. */
function ItemPanel({ e, close }: { e: Event; close: () => void }) {
  const app = useApp();
  const task = app.plan.tasks.find((t) => t.id === e.id);
  const [editing, setEditing] = useState(false);
  return (
    <Modal open onClose={close} title={editing ? "Edit" : e.title} label={editing ? "Edit item" : "Item details"}>
      {editing && task ? (
        <TaskForm
          task={task}
          onCancel={() => setEditing(false)}
          onSave={async (t) => {
            const ok = await app.act({ kind: "Task", task: t });
            if (ok) close();
            return ok;
          }}
        />
      ) : (
        <div className={"itempanel " + cls(e.kind)}>
          <p>
            <span className={"kindtag " + cls(e.kind)}>{e.kind}</span>{" "}
            {["Overdue", "Snoozed", "Completed"].includes(e.state) && e.state + " · "}
            {fmtDay(e.date)} · {fmtTime(e)}
            {e.zone && e.zone !== zone() && (
              <> ({new Date(e.due).toLocaleString("en-GB", { timeZone: e.zone })} {e.zone})</>
            )}
            {e.state !== "Completed" && " · " + countdown(daysUntil(e))}
          </p>
          {task?.minutes ? <p>Length · {task.minutes} min</p> : null}
          {task?.place && <p>Where · {task.place}</p>}
          {task?.notes && <p className="prose">{task.notes}</p>}
          {app.targets.has(e.target) && (
            <p>
              For ·{" "}
              <button className="link" onClick={() => { close(); app.openRecord(e.target); }}>
                {app.targets.get(e.target)}
              </button>
            </p>
          )}
          {!task && <p className="muted">This date comes from the linked record. Change it there and the calendar follows.</p>}
          <Actions e={e} />
          <footer className="formfoot">
            <button
              disabled={app.busy}
              onClick={() => app.exportIcs(calendar([e], app.targets), "applytrack-event")}
            >
              <Download /> Add to my calendar (.ics)
            </button>
            {task && (
              <button
                disabled={app.busy}
                className="danger"
                onClick={() => {
                  close();
                  app.deleteLater(task.id, task.title, { kind: "Untask", id: task.id });
                }}
              >
                Delete
              </button>
            )}
            {task && (
              <button className="primary" disabled={app.busy} onClick={() => setEditing(true)}>
                Edit
              </button>
            )}
          </footer>
        </div>
      )}
    </Modal>
  );
}


/* ---------- reminder settings ---------- */

const ruleText: Record<string, { section: string; title: string; unit: string; hint: string }> = {
  "Job review · days after": {
    section: "Professional",
    title: "Check on an application",
    unit: "days",
    hint: "after you apply, while it is still Applied or Under review",
  },
  "Outreach · days after": {
    section: "Academics",
    title: "Follow up with a professor",
    unit: "days",
    hint: "after your first email, if no reply is logged",
  },
  "First follow-up · days after": {
    section: "Academics",
    title: "Follow up a second time",
    unit: "days",
    hint: "after your follow-up email, if still no reply",
  },
  "PhD deadlines · days before": {
    section: "Academics",
    title: "Program deadlines",
    unit: "days",
    hint: "before each deadline of a program you have not submitted",
  },
  "Scholarship · days before": {
    section: "Academics",
    title: "Scholarship deadlines",
    unit: "days",
    hint: "before each scholarship deadline",
  },
  "Interview · hours before": {
    section: "Interviews and meetings",
    title: "Before an interview",
    unit: "hours",
    hint: "for interviews with a set time",
  },
};

export function ReminderSettings({ open, onClose }: { open: boolean; onClose: () => void }) {
  const app = useApp();
  const { plan, native, busy } = app;
  const [rules, setRules] = useState<Plan["rules"]>({});
  const [enabled, setEnabled] = useState(plan.enabled);
  useEffect(() => {
    if (!open) return;
    setRules({ ...defaults, ...plan.rules });
    setEnabled(plan.enabled);
  }, [open]);
  const sections = ["Professional", "Academics", "Interviews and meetings"];
  return (
    <Modal open={open} onClose={onClose} busy={busy} title="Reminders" label="Reminder settings">
      <form
        className="recordform"
        onSubmit={async (e) => {
          e.preventDefault();
          const clean = Object.fromEntries(
            Object.keys(defaults).map((k) => [k, [...new Set(rules[k] ?? [])].slice(0, 20)]),
          );
          if (await app.act({ kind: "Reminders", rules: clean, enabled: native ? enabled : plan.enabled })) {
            app.notify("Reminder settings saved.");
            onClose();
          }
        }}
      >
      <p className="muted">
        Reminders tell you when something needs attention. They never add rows to the calendar. Remove every value to turn one off.
      </p>
      {sections.map((s) => (
        <section className="formsec" key={s}>
          <h3>{s}</h3>
          {Object.keys(defaults)
            .filter((k) => ruleText[k].section === s)
            .map((k) => (
              <div className="rule" key={k}>
                <div>
                  <b>{ruleText[k].title}</b>
                  <small>{ruleText[k].hint}</small>
                </div>
                <NumberChips
                  label={ruleText[k].title}
                  unit={ruleText[k].unit}
                  max={ruleText[k].unit === "hours" ? 720 : 3650}
                  values={rules[k] ?? []}
                  onChange={(v) => setRules({ ...rules, [k]: v })}
                />
              </div>
            ))}
        </section>
      ))}
      {native && (
        <section className="formsec">
          <h3>On this computer</h3>
          <Toggle
            label="Desktop notifications"
            hint="They only say that something is due, never what."
            checked={enabled}
            onChange={setEnabled}
          />
          {app.background && (
            <Toggle
              label="Keep reminders running in the background"
              hint="Opens ApplyTrack at login and keeps it in the tray when the window is closed. Quit from the tray menu."
              checked={app.background.on}
              disabled={busy}
              onChange={(v) => void app.background!.set(v)}
            />
          )}
        </section>
      )}
      <footer className="formfoot">
        <button type="button" onClick={onClose}>
          Cancel
        </button>
        <button className="primary" disabled={busy}>
          Save reminders
        </button>
      </footer>
      </form>
    </Modal>
  );
}

/* ---------- calendar grids ---------- */

const HOUR = 44;
function TimeGrid({
  days,
  shown,
  today,
  open,
  add,
  pickDay,
}: {
  days: string[];
  shown: Event[];
  today: string;
  open: (e: Event) => void;
  add: (date: string, time?: string) => void;
  pickDay?: (d: string) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scroller.current?.scrollTo?.(0, 7 * HOUR);
  }, [days[0]]);
  const cols = { gridTemplateColumns: `56px repeat(${days.length}, minmax(0, 1fr))` };
  return (
    <div className="week">
      <div className="weekhead" style={cols}>
        <span />
        {days.map((d) => (
          <button key={d} className={"dayhead" + (d === today ? " today" : "")} onClick={() => pickDay?.(d)} disabled={!pickDay}>
            {fmtDay(d)}
          </button>
        ))}
      </div>
      <div className="allday" style={cols}>
        <small>All day</small>
        {days.map((d) => (
          <div key={d}>
            {shown
              .filter((e) => e.date === d && e.effective.length === 10)
              .map((e) => (
                <button key={e.id} className={"chip " + cls(e.kind)} onClick={() => open(e)} title={e.title}>
                  {e.title}
                </button>
              ))}
          </div>
        ))}
      </div>
      <div className="hours" ref={scroller} style={cols}>
        <div className="gutter">
          {Array.from({ length: 24 }, (_, h) => (
            <small key={h} style={{ height: HOUR }}>
              {String(h).padStart(2, "0")}:00
            </small>
          ))}
        </div>
        {days.map((d) => {
          const timed = shown.filter((e) => e.date === d && e.effective.length > 10);
          return (
            <div
              key={d}
              className={"col" + (d === today ? " today" : "")}
              style={{ height: 24 * HOUR }}
              title="Click an empty hour to add something"
              onClick={(ev) => {
                if (ev.target !== ev.currentTarget) return;
                const rect = ev.currentTarget.getBoundingClientRect();
                const h = Math.max(0, Math.min(23, Math.floor((ev.clientY - rect.top) / HOUR)));
                add(d, String(h).padStart(2, "0") + ":00");
              }}
            >
              {timed.map((e, i) => {
                const t = Temporal.Instant.from(new Date(e.effective).toISOString()).toZonedDateTimeISO(zone());
                const start = t.hour * 60 + t.minute;
                const len = Math.max(30, (e as Task).minutes || 30);
                // Earlier items still running when this one starts push it to the right.
                const overlaps = timed
                  .slice(0, i)
                  .filter((o) => o.timestamp + Math.max(30, (o as Task).minutes || 30) * 60000 > e.timestamp).length;
                return (
                  <button
                    key={e.id}
                    className={"chip " + cls(e.kind)}
                    style={{
                      top: (start / 60) * HOUR,
                      height: Math.min((len / 60) * HOUR, 24 * HOUR - (start / 60) * HOUR),
                      left: 3 + overlaps * 16,
                    }}
                    onClick={() => open(e)}
                    title={fmtTime(e) + " " + e.title}
                  >
                    <b>{fmtTime(e)}</b> {e.title}
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function YearView({
  year,
  shown,
  today,
  pickDay,
}: {
  year: number;
  shown: Event[];
  today: string;
  pickDay: (d: string) => void;
}) {
  const counts = new Map<string, Event[]>();
  for (const e of shown) counts.set(e.date, [...(counts.get(e.date) ?? []), e]);
  return (
    <div className="yearview">
      {Array.from({ length: 12 }, (_, m) => {
        const first = Temporal.PlainDate.from({ year, month: m + 1, day: 1 });
        const start = first.subtract({ days: first.dayOfWeek - 1 });
        const total = [...counts].filter(([d]) => d.startsWith(first.toString().slice(0, 7))).reduce((a, [, l]) => a + l.length, 0);
        return (
          <section key={m} className="minimonth">
            <header>
              <button className="link" onClick={() => pickDay(first.toString() + "|month")}>
                {first.toLocaleString("en", { month: "long" })}
              </button>
              {total > 0 && <small>{total}</small>}
            </header>
            <div className="days">
              {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
                <small key={i}>{d}</small>
              ))}
              {Array.from({ length: 42 }, (_, i) => {
                const d = start.add({ days: i });
                const v = d.toString();
                const list = counts.get(v) ?? [];
                const other = d.month !== m + 1;
                return (
                  <button
                    key={v}
                    className={(other ? "other " : "") + (v === today ? "today " : "") + (list.length && !other ? "has " + cls(list[0].kind) : "")}
                    aria-label={niceDate(v, true) + (list.length ? `, ${list.length} items` : "")}
                    title={list.map((e) => e.title).join("\n")}
                    onClick={() => pickDay(v)}
                    tabIndex={other ? -1 : 0}
                  >
                    {d.day}
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}

/* ---------- the calendar page ---------- */

type View = "Day" | "Week" | "Month" | "Year" | "Agenda";
export default function Planner({
  initialFilter,
  initialDate,
  openSettings,
}: {
  /** Set when another page asks for a view: "" is everything. */
  initialFilter?: string;
  initialDate?: string;
  openSettings: () => void;
}) {
  const app = useApp();
  const { events, busy, act, targets, track, trackOf } = app;
  const today = day(new Date().toISOString());
  const [cursor, move] = useState(initialDate || today);
  const [view, setView] = useState<View>(
    () =>
      initialDate ? "Day" : initialFilter !== undefined ? "Agenda" : (localStorage.getItem("calendarView") as View) || "Month",
  );
  const [filter, setFilter] = useState(() => initialFilter ?? (initialDate ? "" : localStorage.getItem("calendarFilter") ?? ""));
  useEffect(() => {
    // Overdue and Today are asked for from the dashboard, not a lasting choice.
    if (filter in filters) localStorage.setItem("calendarFilter", filter);
  }, [filter]);
  const [creating, create] = useState<Task | null>(null);
  const [focused, focus] = useState("");
  const [jump, setJump] = useState(false);
  const jumpRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!jump) return;
    const out = (e: globalThis.Event) => {
      if (!(e.target instanceof Node && jumpRef.current?.contains(e.target))) setJump(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setJump(false);
    };
    document.addEventListener("mousedown", out, true);
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("mousedown", out, true);
      document.removeEventListener("keydown", key, true);
    };
  }, [jump]);
  const inTrack = events.filter((e) => track === "all" || !e.target || trackOf(e.target) === track || !trackOf(e.target));
  const shown = subset(inTrack, filter);
  const date = Temporal.PlainDate.from(cursor);
  function changeView(v: View) {
    setView(v);
    localStorage.setItem("calendarView", v);
  }
  const days = (() => {
    if (view === "Day") return [cursor];
    const base = view === "Month" ? date.with({ day: 1 }) : date;
    const start = base.subtract({ days: base.dayOfWeek - 1 });
    return Array.from({ length: view === "Month" ? 42 : 7 }, (_, i) => start.add({ days: i }).toString());
  })();
  const current = focused ? events.find((e) => e.id === focused) : undefined;
  function travel(n: number) {
    if (!n) return move(today);
    const step =
      view === "Day" ? { days: n } : view === "Week" ? { weeks: n } : view === "Year" ? { years: n } : { months: n };
    move(date.add(step).toString());
  }
  function add(on: string, time = "") {
    focus("");
    create(blank(on, time));
  }
  function pickDay(v: string) {
    if (v.endsWith("|month")) {
      move(v.slice(0, 10));
      changeView("Month");
    } else {
      move(v);
      changeView("Day");
    }
  }
  const title =
    view === "Day"
      ? date.toLocaleString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })
      : view === "Week"
        ? fmtDay(days[0]) + " – " + fmtDay(days[6]) + " " + Temporal.PlainDate.from(days[6]).year
        : view === "Year"
          ? String(date.year)
          : date.toLocaleString("en", { month: "long", year: "numeric" });
  const counts = new Map<string, number>();
  for (const e of shown) counts.set(e.date, (counts.get(e.date) ?? 0) + 1);
  const kindCount = (k: string) => subset(inTrack, k).length;
  return (
    <div className="planner">
      <aside className="calside">
        <button id="add-record" className="primary wide" disabled={busy} onClick={() => add(view === "Day" ? cursor : today)}>
          <Plus /> Add to calendar
        </button>
        <MonthPicker key={cursor.slice(0, 7)} value={cursor} onPick={pickDay} marks={(d) => counts.get(d) ?? 0} />
        <h4>Show</h4>
        <div className="kindlist" role="group" aria-label="Filter agenda">
          {Object.entries(filters).map(([v, label]) => (
            <button key={v} aria-pressed={filter === v} onClick={() => setFilter(v)} className={v ? cls(v === "Completed" ? "done" : v) : ""}>
              <i className="dot" />
              {label}
              <b>{kindCount(v)}</b>
            </button>
          ))}
          {["Overdue", "Today"].includes(filter) && (
            <button aria-pressed onClick={() => setFilter("")}>
              <i className="dot" />
              {filter}
              <b>{shown.length}</b>
            </button>
          )}
        </div>
        <div className="calbuttons">
          <button onClick={openSettings}>
            <Bell /> Reminders
          </button>
          <button disabled={busy} onClick={() => app.exportIcs(calendar(shown, targets), "applytrack-calendar")}>
            <Download /> Export (.ics)
          </button>
        </div>
      </aside>
      <div className="calmain">
        <header className="calhead">
          <div className="nav">
            <button className="icon" aria-label="Previous period" onClick={() => travel(-1)} hidden={view === "Agenda"}>
              <ChevronLeft />
            </button>
            <button onClick={() => travel(0)}>Today</button>
            <button className="icon" aria-label="Next period" onClick={() => travel(1)} hidden={view === "Agenda"}>
              <ChevronRight />
            </button>
            {view !== "Agenda" && (
              <span className="jumpwrap" ref={jumpRef}>
                <button className="caltitle" aria-label={"Jump to a date, now showing " + title} onClick={() => setJump(!jump)}>
                  <CalendarDays /> {title}
                </button>
                {jump && (
                  <div className="popover datepop inline-pop">
                    <MonthPicker
                      value={cursor}
                      onPick={(v) => {
                        move(v);
                        setJump(false);
                      }}
                    />
                  </div>
                )}
              </span>
            )}
            {view === "Agenda" && <b className="caltitle static">Everything ahead</b>}
          </div>
          <Segmented<View>
            label="Calendar view"
            value={view}
            onChange={changeView}
            options={(["Day", "Week", "Month", "Year", "Agenda"] as View[]).map((v) => ({ value: v, label: v }))}
          />
        </header>
        {(view === "Day" || view === "Week") && (
          <TimeGrid days={days} shown={shown} today={today} open={(e) => focus(e.id)} add={add} pickDay={view === "Week" ? pickDay : undefined} />
        )}
        {view === "Day" && (
          <section className="daylist">
            <header>
              <h3>{shown.filter((e) => e.date === cursor).length ? "On this day" : "Nothing on this day"}</h3>
              <button onClick={() => add(cursor)}>
                <Plus /> Add on this day
              </button>
            </header>
            {shown
              .filter((e) => e.date === cursor)
              .map((e) => (
                <Row key={e.id} e={e} open={(x) => focus(x.id)} showDay={false} />
              ))}
          </section>
        )}
        {view === "Month" && (
          <div className="calendar">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
              <small key={d} className="dow">
                {d}
              </small>
            ))}
            {days.map((d) => {
              const items = shown.filter((e) => e.date === d);
              const other = !d.startsWith(cursor.slice(0, 7));
              return (
                <div
                  key={d}
                  className={"cell" + (d === today ? " today" : "") + (other ? " other" : "")}
                  onDoubleClick={() => add(d)}
                >
                  <button className="daynum" aria-label={niceDate(d, true)} onClick={() => pickDay(d)}>
                    {Number(d.slice(8))}
                  </button>
                  {items.slice(0, 3).map((e) => (
                    <button key={e.id} className={"chip " + cls(e.kind)} onClick={() => focus(e.id)} title={e.title}>
                      {e.effective.length > 10 && <b>{fmtTime(e)} </b>}
                      {e.title}
                    </button>
                  ))}
                  {items.length > 3 && (
                    <button className="more" onClick={() => pickDay(d)}>
                      +{items.length - 3} more
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {view === "Year" && <YearView year={date.year} shown={shown} today={today} pickDay={pickDay} />}
        {view === "Agenda" &&
          (shown.length ? (
            group(shown).map(([name, list]) => (
              <section key={name} className="agenda">
                <h3>
                  {name} <small>{list.length}</small>
                </h3>
                {list.map((e) => (
                  <Row key={e.id} e={e} open={(x) => focus(x.id)} showDay={!["Today", "Tomorrow"].includes(name)} />
                ))}
              </section>
            ))
          ) : (
            <div className="empty">
              <CalendarDays />
              <h2>{filter === "Completed" ? "Nothing completed yet" : "Nothing scheduled"}</h2>
              <p>Use Add, or give your jobs and applications deadlines and follow-up dates.</p>
            </div>
          ))}
      </div>
      {creating && (
        <Modal open onClose={() => create(null)} busy={busy} title="Add to calendar" label="New item">
          <TaskForm
            key={creating.id}
            task={creating}
            onCancel={() => create(null)}
            onSave={async (task) => {
              const ok = await act({ kind: "Task", task });
              if (ok) {
                create(null);
                setFilter("");
                move(day(task.due));
              }
              return ok;
            }}
          />
        </Modal>
      )}
      {current && <ItemPanel key={current.id} e={current} close={() => focus("")} />}
    </div>
  );
}

/** Dashboard card: what needs attention today, with one-click actions. */
export function TodayList({ openCalendar }: { openCalendar: (filter: string) => void }) {
  const app = useApp();
  const inTrack = app.events.filter(
    (e) => app.track === "all" || !e.target || !app.trackOf(e.target) || app.trackOf(e.target) === app.track,
  );
  const open = subset(inTrack, "");
  const overdue = open.filter((e) => e.state === "Overdue");
  const todays = open.filter((e) => e.state === "Today");
  const week = open.filter((e) => e.state === "Upcoming" && daysUntil(e) <= 7);
  const now = [...overdue, ...todays];
  const [focused, focus] = useState("");
  const current = focused ? app.events.find((e) => e.id === focused) : undefined;
  return (
    <section className="card todaylist">
      <header>
        <h2>Today</h2>
        <nav className="counts">
          <button onClick={() => openCalendar("Overdue")} className={overdue.length ? "alert" : ""}>
            <b>{overdue.length}</b> Overdue
          </button>
          <button onClick={() => openCalendar("Today")}>
            <b>{todays.length}</b> Today
          </button>
          <button onClick={() => openCalendar("")}>
            <b>{week.length}</b> Next 7 days
          </button>
        </nav>
      </header>
      {!now.length && (
        <p className="muted">
          Nothing due today.
          {week[0] && " Next up: " + week[0].title + " · " + fmtDay(week[0].date) + "."}
        </p>
      )}
      {now.slice(0, 6).map((e) => (
        <Row key={e.id} e={e} open={(x) => focus(x.id)} showDay={e.state === "Overdue"} />
      ))}
      {now.length > 6 && (
        <button className="link" onClick={() => openCalendar("")}>
          {now.length - 6} more in the calendar →
        </button>
      )}
      {current && <ItemPanel e={current} close={() => focus("")} />}
    </section>
  );
}
