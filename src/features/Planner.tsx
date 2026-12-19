import { useState } from "react";
import { Temporal } from "@js-temporal/polyfill";
import {
  day,
  defaults,
  instant,
  labels,
  zone,
  type Event,
  type Plan,
  type Task,
} from "./schedule";

export type Targets = Map<string, string>;
type Props = {
  events: Event[];
  plan: Plan;
  targets: Targets;
  busy: boolean;
  native: boolean;
  save: (plan: Plan) => Promise<boolean>;
  initialFilter: string;
};
export function subset(events: Event[], filter: string) {
  return events.filter(
    (e) =>
      !filter ||
      e.state === filter ||
      (e.kind === filter && e.state !== "Completed"),
  );
}
export function Summary({
  events,
  open,
}: {
  events: Event[];
  open: (filter: string) => void;
}) {
  return (
    <>
      <header>
        <h2>Agenda</h2>
        <button onClick={() => open("")}>View calendar →</button>
      </header>
      <section className="counts">
        {["Overdue", "Today", "Interview", "Deadline", "Follow-up"].map((f) => (
          <button key={f} onClick={() => open(f)}>
            <b>{subset(events, f).length}</b>{" "}
            {f === "Interview"
              ? "Interviews"
              : f === "Deadline"
                ? "Deadlines"
                : f === "Follow-up"
                  ? "Follow-ups"
                  : f}
          </button>
        ))}
      </section>
    </>
  );
}

function Rules({ plan, save, native, busy }: Props) {
  const [error, report] = useState("");
  return (
    <details className="rules">
      <summary>Reminders and notifications</summary>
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
          if (await save({ ...plan, rules, enabled: form.has("enabled") }))
            report("Reminder settings saved.");
        }}
      >
        <p>Separate offsets with commas. Clear a field to disable the rule.</p>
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
            Private desktop notifications while open, with catch-up on launch
          </label>
        )}
        <button disabled={busy}>Save reminder settings</button>
        {error && <p role="status">{error}</p>}
      </form>
    </details>
  );
}

export default function Planner(props: Props) {
  const { events, plan, targets, busy, save } = props;
  const today = day(new Date().toISOString());
  const [cursor, move] = useState(today);
  const [view, setView] = useState("Agenda");
  const [filter, setFilter] = useState(props.initialFilter);
  const [edit, select] = useState<Task | null>(null);
  const [error, report] = useState("");
  const [selected, pick] = useState("");
  const [kind, type] = useState("Task");
  const shown = subset(events, filter);
  const date = Temporal.PlainDate.from(cursor);
  const base = view === "Month" ? date.with({ day: 1 }) : date;
  const start = base.subtract({ days: base.dayOfWeek - 1 });
  const days = Array.from({ length: view === "Month" ? 42 : 7 }, (_, i) =>
    start.add({ days: i }).toString(),
  );
  const rows =
    view === "Agenda"
      ? shown
      : shown.filter((e) =>
          selected ? e.date === selected : days.includes(e.date),
        );
  function travel(n: number) {
    move(
      n
        ? date.add(view === "Week" ? { weeks: n } : { months: n }).toString()
        : today,
    );
    pick("");
  }
  function open(task?: Task) {
    const value = task || {
      id: crypto.randomUUID(),
      kind: "Task",
      title: "",
      zone: "",
      due: selected || today,
      target: "",
    };
    select(value);
    type(value.kind);
    report("");
  }
  async function mark(id: string, value: string) {
    const marks = { ...plan.marks };
    if (value) marks[id] = value;
    else delete marks[id];
    await save({ ...plan, marks });
  }
  const local = edit?.zone
    ? Temporal.Instant.from(edit.due).toZonedDateTimeISO(edit.zone)
    : null;
  return (
    <div className="planner">
      <header>
        <nav>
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
        <button
          id="add-task"
          disabled={busy}
          className="primary"
          onClick={() => open()}
        >
          + Add task
        </button>
      </header>
      {edit && (
        <section className="pad">
          <form
            key={edit.id}
            onSubmit={async (e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              const get = (k: string) => String(data.get(k) || "").trim();
              const time = get("time"),
                tz = time ? get("zone") : "";
              let due = get("date");
              try {
                if (time) due = instant(due, time, tz);
              } catch {
                report(
                  "Use an IANA time zone and a time that is unambiguous during daylight-saving changes.",
                );
                return;
              }
              const task = {
                ...edit,
                title: get("title"),
                kind,
                due,
                zone: tz,
                target: get("target"),
              };
              const marks = { ...plan.marks };
              delete marks[task.id];
              if (
                await save({
                  ...plan,
                  marks,
                  tasks: [...plan.tasks.filter((t) => t.id !== task.id), task],
                })
              ) {
                select(null);
                move(day(due));
                setFilter("");
                pick("");
              }
            }}
          >
            <div className="grid">
              <label>
                Task title
                <input
                  autoFocus
                  name="title"
                  required
                  pattern=".*\S.*"
                  maxLength={250}
                  defaultValue={edit.title}
                />
              </label>
              <label>
                Type
                <select value={kind} onChange={(e) => type(e.target.value)}>
                  <option>Task</option>
                  <option>Interview</option>
                  <option>Deadline</option>
                </select>
              </label>
              <label>
                Due date
                <input
                  type="date"
                  name="date"
                  required
                  defaultValue={local?.toPlainDate().toString() || edit.due}
                />
              </label>
              <label>
                Time
                <input
                  type="time"
                  name="time"
                  required={kind === "Interview"}
                  defaultValue={local?.toPlainTime().toString().slice(0, 5)}
                />
              </label>
              <label>
                Time zone
                <input name="zone" defaultValue={edit.zone || zone()} />
              </label>
              <label>
                Linked record
                <select name="target" defaultValue={edit.target}>
                  <option value="">None</option>
                  {[...targets].map(([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <p>
              Leave time blank for a date-only task. Saving an edit reopens the
              task.
            </p>
            {error && <p role="alert">{error}</p>}
            <nav>
              <button disabled={busy} className="primary">
                Save task
              </button>
              <button type="button" onClick={() => select(null)}>
                Cancel
              </button>
            </nav>
          </form>
        </section>
      )}
      <Rules {...props} />
      <section>
        <div className="tools">
          <select
            aria-label="Filter agenda"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="">All items</option>
            {[...labels, "Interview", "Deadline", "Follow-up"].map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
          {view !== "Agenda" && (
            <>
              <button aria-label="Previous period" onClick={() => travel(-1)}>
                ‹
              </button>
              <button onClick={() => travel(0)}>Today</button>
              <button aria-label="Next period" onClick={() => travel(1)}>
                ›
              </button>
              <b>
                {date.toLocaleString("en", { month: "long", year: "numeric" })}
              </b>
            </>
          )}
        </div>
        {view !== "Agenda" && (
          <div className="calendar">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
              <small key={d}>{d}</small>
            ))}
            {days.map((d) => {
              const items = shown.filter((e) => e.date === d);
              return (
                <button
                  key={d}
                  aria-label={d}
                  aria-pressed={selected === d}
                  className={d === today ? "today" : ""}
                  onClick={() => pick(selected === d ? "" : d)}
                >
                  <b>{d.slice(5)}</b>
                  {items.slice(0, 2).map((e) => (
                    <small key={e.id}>{e.title}</small>
                  ))}
                  {items.length > 2 && <small>+{items.length - 2}</small>}
                </button>
              );
            })}
          </div>
        )}
        {!rows.length && <div className="empty">No items in this view.</div>}
        {rows.map((e) => {
          const task = plan.tasks.find((t) => t.id === e.id);
          const done = e.state === "Completed";
          return (
            <article key={e.id}>
              <div>
                <b>{e.title}</b>
                <small>
                  {e.state} · {e.kind} ·{" "}
                  {e.effective.length === 10
                    ? e.effective
                    : new Date(e.effective).toLocaleString()}{" "}
                  {e.zone &&
                    " · " +
                      new Date(e.due).toLocaleString(undefined, {
                        timeZone: e.zone,
                      }) +
                      " " +
                      e.zone}
                </small>
                {targets.has(e.target) && (
                  <small>{targets.get(e.target)}</small>
                )}
              </div>
              <nav>
                <button
                  disabled={busy}
                  onClick={() => mark(e.id, done ? "" : "done")}
                >
                  {done ? "Reopen" : "Done"}
                </button>
                {!done && (
                  <button
                    disabled={busy}
                    onClick={() =>
                      mark(
                        e.id,
                        e.state === "Snoozed"
                          ? ""
                          : new Date(
                              Math.max(Date.now(), e.timestamp) + 86400000,
                            ).toISOString(),
                      )
                    }
                  >
                    {e.state === "Snoozed" ? "Unsnooze" : "Snooze 24h"}
                  </button>
                )}
                {task && (
                  <button disabled={busy} onClick={() => open(task)}>
                    Edit
                  </button>
                )}
              </nav>
            </article>
          );
        })}
      </section>
    </div>
  );
}
