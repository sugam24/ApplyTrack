import { useEffect, useRef, useState } from "react";
import { Temporal } from "@js-temporal/polyfill";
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

export type Targets = Map<string, string>;
export type Op =
  | { kind: "Task"; task: Task }
  | { kind: "Untask"; id: string }
  | { kind: "Mark"; id: string; value: string }
  | { kind: "Reminders"; rules: Plan["rules"]; enabled: boolean };
type Props = {
  events: Event[];
  plan: Plan;
  targets: Targets;
  busy: boolean;
  native: boolean;
  act: (op: Op) => Promise<boolean>;
  openRecord: (id: string) => void;
  exportIcs: (ics: string, name: string) => Promise<boolean>;
  background?: { on: boolean; set: (on: boolean) => Promise<void> };
  initialFilter: string;
};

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
    : new Date(e.effective).toLocaleTimeString(undefined, {
        hour: "2-digit",
        minute: "2-digit",
      });
const fmtDay = (date: string) =>
  Temporal.PlainDate.from(date).toLocaleString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
const zones = (() => {
  try {
    return [
      ...new Set(Intl.supportedValuesOf("timeZone").map(canonical)),
    ].sort();
  } catch {
    return [];
  }
})();

/** Snooze choices, as the instant the item should come back. */
function snoozeUntil(choice: string, e: Event, date?: string) {
  const tz = zone();
  const nowZ = Temporal.Now.zonedDateTimeISO(tz);
  const morning = (d: Temporal.PlainDate) =>
    d.toZonedDateTime({ timeZone: tz, plainTime: "09:00" });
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

function Actions({
  e,
  busy,
  act,
}: {
  e: Event;
  busy: boolean;
  act: Props["act"];
}) {
  const [picking, pickDate] = useState(false);
  const done = e.state === "Completed";
  const mark = (value: string) => act({ kind: "Mark", id: e.id, value });
  return (
    <nav>
      <button disabled={busy} onClick={() => mark(done ? "" : "done")}>
        {done ? "Reopen" : "Done"}
      </button>
      {!done && e.state === "Snoozed" && (
        <button disabled={busy} onClick={() => mark("")}>
          Unsnooze
        </button>
      )}
      {!done && e.state !== "Snoozed" && !picking && (
        <select
          aria-label={"Snooze " + e.title}
          disabled={busy}
          value=""
          onChange={(ev) => {
            const v = ev.target.value;
            if (v === "pick") pickDate(true);
            else if (v) void mark(snoozeUntil(v, e));
          }}
        >
          <option value="">Snooze…</option>
          <option value="hour">1 hour</option>
          <option value="tomorrow">Tomorrow morning</option>
          <option value="week">Next week</option>
          <option value="pick">Pick a date…</option>
        </select>
      )}
      {picking && (
        <input
          type="date"
          aria-label={"Snooze until date for " + e.title}
          min={day(new Date().toISOString())}
          autoFocus
          onBlur={() => pickDate(false)}
          onChange={(ev) => {
            if (!ev.target.value) return;
            pickDate(false);
            void mark(snoozeUntil("date", e, ev.target.value));
          }}
        />
      )}
    </nav>
  );
}

/** One line of the agenda or a day list. Clicking the title opens details. */
function Row({
  e,
  props,
  open,
  showDay,
}: {
  e: Event;
  props: Props;
  open: (e: Event) => void;
  showDay: boolean;
}) {
  const n = daysUntil(e);
  return (
    <article className={cls(e.kind)}>
      <span className="when">
        {showDay && <b>{fmtDay(e.date)}</b>}
        {fmtTime(e)}
      </span>
      <div>
        <button className="link title" onClick={() => open(e)}>
          {e.title}
        </button>
        <small>
          <span className="tag">{e.kind}</span>
          {["Deadline", "Decision"].includes(e.kind) &&
            e.state !== "Completed" &&
            " " + countdown(n)}
          {e.state === "Snoozed" && " · snoozed"}
          {props.targets.has(e.target) && " · " + props.targets.get(e.target)}
        </small>
      </div>
      <Actions e={e} busy={props.busy} act={props.act} />
    </article>
  );
}

export function TaskForm({
  task,
  targets,
  busy,
  onSave,
  onCancel,
  heading,
  cancelLabel = "Cancel",
}: {
  cancelLabel?: string;
  task: Task;
  targets: Targets;
  busy: boolean;
  onSave: (task: Task) => Promise<boolean>;
  onCancel: () => void;
  heading?: string;
}) {
  const [kind, setKind] = useState(task.kind);
  const local = task.zone
    ? Temporal.Instant.from(task.due).toZonedDateTimeISO(task.zone)
    : null;
  const [time, setTime] = useState(
    local?.toPlainTime().toString().slice(0, 5) || "",
  );
  const [error, report] = useState("");
  return (
    <form
      className="taskform"
      onSubmit={async (e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const get = (k: string) => String(data.get(k) || "").trim();
        const tz = time ? canonical(get("zone")) || zone() : "";
        let due = get("date");
        if (tz && !zones.includes(tz) && tz !== "UTC") {
          report(
            "Choose a time zone from the list, for example " + zone() + ".",
          );
          return;
        }
        try {
          if (time) due = instant(due, time, tz);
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
          zone: tz,
          target: get("target"),
          notes: get("notes"),
          place: get("place"),
          minutes: time ? Number(get("minutes")) || 0 : 0,
        });
        if (!ok) report("Not saved. Check the message above and try again.");
      }}
    >
      {heading && <h3>{heading}</h3>}
      <div className="grid">
        <label>
          Title
          <input
            autoFocus
            name="title"
            required
            pattern=".*\S.*"
            maxLength={250}
            defaultValue={task.title}
          />
        </label>
        <label>
          Type
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            <option>Task</option>
            <option>Interview</option>
            <option>Deadline</option>
          </select>
        </label>
        <label>
          Date
          <input
            type="date"
            name="date"
            required
            defaultValue={local?.toPlainDate().toString() || task.due}
          />
        </label>
        <label>
          Time {kind !== "Interview" && "(optional)"}
          <input
            type="time"
            name="time"
            required={kind === "Interview"}
            value={time}
            onChange={(e) => setTime(e.target.value)}
          />
        </label>
        {time && (
          <>
            <label>
              Length
              <select name="minutes" defaultValue={String(task.minutes || 60)}>
                {[15, 30, 45, 60, 90, 120, 180].map((m) => (
                  <option key={m} value={m}>
                    {m < 60 ? m + " min" : m / 60 + " h"}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Time zone
              <input
                name="zone"
                list="zones"
                defaultValue={task.zone || zone()}
              />
              <datalist id="zones">
                {zones.map((z) => (
                  <option key={z} value={z} />
                ))}
              </datalist>
            </label>
          </>
        )}
        <label>
          For
          <select name="target" defaultValue={task.target}>
            <option value="">Nothing linked</option>
            {[...targets].map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Where (link or place)
          <input name="place" maxLength={1000} defaultValue={task.place} />
        </label>
      </div>
      <label>
        Notes
        <textarea
          name="notes"
          rows={3}
          maxLength={5000}
          defaultValue={task.notes}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <nav>
        <button disabled={busy} className="primary">
          Save
        </button>
        <button type="button" onClick={onCancel}>
          {cancelLabel}
        </button>
      </nav>
    </form>
  );
}

export function blank(
  date: string,
  time = "",
  extra: Partial<Task> = {},
): Task {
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
function Panel({
  e,
  props,
  close,
}: {
  e: Event;
  props: Props;
  close: () => void;
}) {
  const task = props.plan.tasks.find((t) => t.id === e.id);
  const [editing, setEditing] = useState(false);
  if (editing && task)
    return (
      <section className="pad panel" aria-label="Edit item">
        <TaskForm
          task={task}
          targets={props.targets}
          busy={props.busy}
          heading="Edit"
          onCancel={() => setEditing(false)}
          onSave={async (t) => {
            const ok = await props.act({ kind: "Task", task: t });
            if (ok) close();
            return ok;
          }}
        />
      </section>
    );
  return (
    <section className={"pad panel " + cls(e.kind)} aria-label="Item details">
      <header>
        <h3>{e.title}</h3>
        <button onClick={close} aria-label="Close details">
          ✕
        </button>
      </header>
      <p>
        <span className="tag">{e.kind}</span>{" "}
        {["Overdue", "Snoozed", "Completed"].includes(e.state) &&
          e.state + " · "}
        {fmtDay(e.date)} · {fmtTime(e)}
        {e.zone && e.zone !== zone() && (
          <>
            {" "}
            (
            {new Date(e.due).toLocaleString(undefined, {
              timeZone: e.zone,
            })}{" "}
            {e.zone})
          </>
        )}
        {e.state !== "Completed" && " · " + countdown(daysUntil(e))}
      </p>
      {task?.minutes ? <p>Length · {task.minutes} min</p> : null}
      {task?.place && <p>Where · {task.place}</p>}
      {task?.notes && <p className="notes">{task.notes}</p>}
      {props.targets.has(e.target) && (
        <p>
          For ·{" "}
          <button className="link" onClick={() => props.openRecord(e.target)}>
            {props.targets.get(e.target)}
          </button>
        </p>
      )}
      {!task && (
        <p className="hint">
          This date comes from the linked record. Change it there and the
          calendar follows.
        </p>
      )}
      <Actions e={e} busy={props.busy} act={props.act} />
      <nav>
        {task && (
          <button disabled={props.busy} onClick={() => setEditing(true)}>
            Edit
          </button>
        )}
        <button
          disabled={props.busy}
          onClick={() =>
            props.exportIcs(calendar([e], props.targets), "applytrack-event")
          }
        >
          Add to my calendar (.ics)
        </button>
        {task && (
          <button
            disabled={props.busy}
            className="danger"
            onClick={async () => {
              if (
                !window.confirm(
                  'Delete "' + task.title + '"? This cannot be undone.',
                )
              )
                return;
              if (await props.act({ kind: "Untask", id: task.id })) close();
            }}
          >
            Delete
          </button>
        )}
      </nav>
    </section>
  );
}

function Settings(props: Props) {
  const { plan, act, native, busy, background } = props;
  const [note, report] = useState("");
  return (
    <details className="rules">
      <summary>Reminder settings</summary>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          const rules: Plan["rules"] = {};
          for (const k of Object.keys(defaults)) {
            const raw = String(form.get(k)).trim();
            const values = raw
              ? raw.split(",").map((v) => Number(v.trim()))
              : [];
            if (
              values.length > 20 ||
              values.some((v) => !Number.isInteger(v) || v < 1 || v > 3650)
            ) {
              report("Enter up to 20 whole numbers from 1 to 3650.");
              return;
            }
            rules[k] = [...new Set(values)];
          }
          if (
            await act({
              kind: "Reminders",
              rules,
              enabled: native ? form.has("enabled") : plan.enabled,
            })
          )
            report("Reminder settings saved.");
        }}
      >
        <p>
          These decide when you get a reminder. Separate numbers with commas.
          Leave a box empty to turn that reminder off. Reminders don’t add rows
          to the calendar.
        </p>
        <div className="grid">
          {Object.entries({ ...defaults, ...plan.rules }).map(([k, v]) => (
            <label key={k}>
              {k}
              <input name={k} defaultValue={v.join(", ")} />
            </label>
          ))}
        </div>
        {native && (
          <label className="inline">
            <input
              name="enabled"
              type="checkbox"
              defaultChecked={plan.enabled}
            />
            Desktop notifications (they say only that something is due)
          </label>
        )}
        <button disabled={busy}>Save reminder settings</button>
        {note && <p role="status">{note}</p>}
      </form>
      {native && background && (
        <label className="inline">
          <input
            type="checkbox"
            checked={background.on}
            disabled={busy}
            onChange={(e) => void background.set(e.target.checked)}
          />
          Keep reminders running: open ApplyTrack at login and keep it in the
          tray when the window is closed. Use Quit in the tray menu to stop it.
        </label>
      )}
    </details>
  );
}

const HOUR = 44;
function WeekGrid({
  days,
  shown,
  today,
  open,
  add,
}: {
  days: string[];
  shown: Event[];
  today: string;
  open: (e: Event) => void;
  add: (date: string, time?: string) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scroller.current?.scrollTo?.(0, 7 * HOUR);
  }, [days[0]]);
  return (
    <div className="week">
      <div className="weekhead">
        <span />
        {days.map((d) => (
          <b key={d} className={d === today ? "today" : ""}>
            {fmtDay(d)}
          </b>
        ))}
      </div>
      <div className="allday">
        <small>All day</small>
        {days.map((d) => (
          <div key={d}>
            {shown
              .filter((e) => e.date === d && e.effective.length === 10)
              .map((e) => (
                <button
                  key={e.id}
                  className={"chip " + cls(e.kind)}
                  onClick={() => open(e)}
                >
                  {e.title}
                </button>
              ))}
          </div>
        ))}
      </div>
      <div className="hours" ref={scroller}>
        <div className="gutter">
          {Array.from({ length: 24 }, (_, h) => (
            <small key={h} style={{ height: HOUR }}>
              {String(h).padStart(2, "0")}:00
            </small>
          ))}
        </div>
        {days.map((d) => {
          const timed = shown.filter(
            (e) => e.date === d && e.effective.length > 10,
          );
          return (
            <div
              key={d}
              className={"col" + (d === today ? " today" : "")}
              style={{ height: 24 * HOUR }}
              onClick={(ev) => {
                if (ev.target !== ev.currentTarget) return;
                const rect = ev.currentTarget.getBoundingClientRect();
                const h = Math.max(
                  0,
                  Math.min(23, Math.floor((ev.clientY - rect.top) / HOUR)),
                );
                add(d, String(h).padStart(2, "0") + ":00");
              }}
            >
              {timed.map((e, i) => {
                const t = Temporal.Instant.from(
                  new Date(e.effective).toISOString(),
                ).toZonedDateTimeISO(zone());
                const start = t.hour * 60 + t.minute;
                const len = Math.max(30, (e as Task).minutes || 30);
                const overlaps = timed
                  .slice(0, i)
                  .filter(
                    (o) =>
                      Math.abs(
                        Date.parse(o.effective) - Date.parse(e.effective),
                      ) <
                      len * 60000,
                  ).length;
                return (
                  <button
                    key={e.id}
                    className={"chip " + cls(e.kind)}
                    style={{
                      top: (start / 60) * HOUR,
                      height: Math.min(
                        (len / 60) * HOUR,
                        24 * HOUR - (start / 60) * HOUR,
                      ),
                      left: 2 + overlaps * 14,
                    }}
                    onClick={() => open(e)}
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

export default function Planner(props: Props) {
  const { events, busy, act, targets } = props;
  const today = day(new Date().toISOString());
  const [cursor, move] = useState(today);
  const [view, setView] = useState("Agenda");
  const [filter, setFilter] = useState(props.initialFilter);
  const [creating, create] = useState<Task | null>(null);
  const [focused, focus] = useState<string>("");
  const [selected, pick] = useState("");
  const shown = subset(events, filter);
  const date = Temporal.PlainDate.from(cursor);
  const base = view === "Month" ? date.with({ day: 1 }) : date;
  const start = base.subtract({ days: base.dayOfWeek - 1 });
  const days = Array.from({ length: view === "Month" ? 42 : 7 }, (_, i) =>
    start.add({ days: i }).toString(),
  );
  const current = focused ? events.find((e) => e.id === focused) : undefined;
  function travel(n: number) {
    move(
      n
        ? date.add(view === "Week" ? { weeks: n } : { months: n }).toString()
        : today,
    );
    pick("");
  }
  function add(on: string, time = "") {
    focus("");
    create(blank(on, time));
  }
  function open(e: Event) {
    create(null);
    focus(e.id);
  }
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        focus("");
        create(null);
      }
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, []);
  const title =
    view === "Week"
      ? fmtDay(days[0]) + " – " + fmtDay(days[6])
      : date.toLocaleString("en", { month: "long", year: "numeric" });
  const dayList = selected ? shown.filter((e) => e.date === selected) : [];
  return (
    <div className="planner">
      <header>
        <nav className="views">
          {["Agenda", "Week", "Month"].map((v) => (
            <button
              key={v}
              aria-current={v === view ? "page" : undefined}
              onClick={() => {
                setView(v);
                pick("");
              }}
            >
              {v}
            </button>
          ))}
        </nav>
        <select
          aria-label="Filter agenda"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          {Object.entries(filters).map(([v, label]) => (
            <option key={v} value={v}>
              {label}
            </option>
          ))}
          {["Overdue", "Today"].includes(filter) && (
            <option value={filter}>{filter}</option>
          )}
        </select>
        <span className="spacer" />
        <button
          disabled={busy}
          onClick={() =>
            props.exportIcs(calendar(shown, targets), "applytrack-calendar")
          }
        >
          Export to calendar
        </button>
        <button
          id="add-task"
          disabled={busy}
          className="primary"
          onClick={() => add(selected || today)}
        >
          + Add
        </button>
      </header>
      {creating && (
        <section className="pad panel" aria-label="New item">
          <TaskForm
            key={creating.id}
            task={creating}
            targets={targets}
            busy={busy}
            heading="New task, interview or deadline"
            onCancel={() => create(null)}
            onSave={async (task) => {
              const ok = await act({ kind: "Task", task });
              if (ok) {
                create(null);
                setFilter("");
                pick("");
                move(day(task.due));
              }
              return ok;
            }}
          />
        </section>
      )}
      {current && (
        <Panel
          key={current.id}
          e={current}
          props={props}
          close={() => focus("")}
        />
      )}
      {view !== "Agenda" && (
        <div className="tools">
          <button aria-label="Previous period" onClick={() => travel(-1)}>
            ‹
          </button>
          <button onClick={() => travel(0)}>Today</button>
          <button aria-label="Next period" onClick={() => travel(1)}>
            ›
          </button>
          <b>{title}</b>
        </div>
      )}
      {view === "Week" && (
        <WeekGrid
          days={days}
          shown={shown}
          today={today}
          open={open}
          add={add}
        />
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
                className={
                  "cell" +
                  (d === today ? " today" : "") +
                  (other ? " other" : "") +
                  (selected === d ? " picked" : "")
                }
              >
                <button
                  className="daynum"
                  aria-label={d}
                  aria-pressed={selected === d}
                  onClick={() => pick(selected === d ? "" : d)}
                >
                  {Number(d.slice(8))}
                </button>
                {items.slice(0, 3).map((e) => (
                  <button
                    key={e.id}
                    className={"chip " + cls(e.kind)}
                    onClick={() => open(e)}
                  >
                    {e.effective.length > 10 && <b>{fmtTime(e)} </b>}
                    {e.title}
                  </button>
                ))}
                {items.length > 3 && (
                  <button className="more" onClick={() => pick(d)}>
                    +{items.length - 3} more
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
      {view === "Month" && selected && (
        <section className="daylist">
          <header>
            <h3>{fmtDay(selected)}</h3>
            <button onClick={() => add(selected)}>+ Add on this day</button>
          </header>
          {!dayList.length && <p className="empty">Nothing on this day.</p>}
          {dayList.map((e) => (
            <Row key={e.id} e={e} props={props} open={open} showDay={false} />
          ))}
        </section>
      )}
      {view === "Agenda" &&
        (shown.length ? (
          group(shown).map(([name, list]) => (
            <section key={name} className="agenda">
              <h3>
                {name} <small>{list.length}</small>
              </h3>
              {list.map((e) => (
                <Row
                  key={e.id}
                  e={e}
                  props={props}
                  open={open}
                  showDay={!["Today", "Tomorrow"].includes(name)}
                />
              ))}
            </section>
          ))
        ) : (
          <div className="empty">
            {filter === "Completed"
              ? "Nothing completed yet."
              : "Nothing scheduled. Use + Add, or add deadlines and follow-up dates to your jobs and applications."}
          </div>
        ))}
      <Settings {...props} />
    </div>
  );
}

/** Overview card: what needs attention today, with one-click actions. */
export function TodayList({
  events,
  props,
  openCalendar,
}: {
  events: Event[];
  props: Omit<Props, "events" | "initialFilter" | "plan" | "exportIcs"> & {
    plan: Plan;
  };
  openCalendar: (filter: string) => void;
}) {
  const open = subset(events, "");
  const overdue = open.filter((e) => e.state === "Overdue");
  const todays = open.filter((e) => e.state === "Today");
  const week = open.filter((e) => e.state === "Upcoming" && daysUntil(e) <= 7);
  const now = [...overdue, ...todays];
  const rowProps = {
    ...props,
    events,
    initialFilter: "",
    exportIcs: async () => false,
  } as Props;
  return (
    <section className="pad todaylist">
      <header>
        <h2>Today</h2>
        <nav>
          <button onClick={() => openCalendar("Overdue")}>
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
        <p className="empty">
          Nothing due today.
          {week[0] &&
            " Next up: " + week[0].title + " · " + fmtDay(week[0].date) + "."}
        </p>
      )}
      {now.slice(0, 8).map((e) => (
        <Row
          key={e.id}
          e={e}
          props={rowProps}
          open={() => openCalendar("")}
          showDay={e.state === "Overdue"}
        />
      ))}
      {now.length > 8 && (
        <button className="link" onClick={() => openCalendar("")}>
          {now.length - 8} more in the calendar →
        </button>
      )}
    </section>
  );
}
