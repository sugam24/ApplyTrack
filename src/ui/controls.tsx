/* Styled controls that look and behave the same everywhere. WebKitGTK draws
   native <select> and date inputs with its own colours and popups, so the app
   uses these instead. Each one keeps a hidden input when given a name, so
   forms can still read them with FormData. */
import { invoke } from "@tauri-apps/api/core";
import {
  useEffect,
  useLayoutEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { Temporal } from "@js-temporal/polyfill";
import {
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  MoreHorizontal,
  Search,
  X,
} from "lucide-react";

/* ---------- open windows ---------- */

/* Every open window, newest last. Messages and shortcuts go to the one on top:
   its place in the page says nothing about which window opened last. */
let windows: HTMLElement[] = [];
const watchers = new Set<() => void>();
const announce = () => [...watchers].forEach((f) => f());
export const topWindow = (): HTMLElement | null => windows.at(-1) ?? null;
/** Registers an open window; call the result when it closes. */
export function windowOpened(el: HTMLElement) {
  windows = [...windows.filter((w) => w !== el), el];
  announce();
  return () => {
    windows = windows.filter((w) => w !== el);
    announce();
  };
}
/** The window on top right now, or null when none is open. */
export function useTopWindow() {
  return useSyncExternalStore(
    (f) => {
      watchers.add(f);
      return () => watchers.delete(f);
    },
    topWindow,
    () => null,
  );
}

/* ---------- popover placement ---------- */

/** Where a popover sits: under its button, or above it (anchored by its bottom edge) when there is no room below. */
type Place = { top?: number; bottom?: number; left: number; width: number; maxHeight: number; end: number };
/** Fixed position under (or above) an anchor, kept inside the window. */
function usePlace(
  anchor: React.RefObject<HTMLElement | null>,
  open: boolean,
  minWidth = 0,
) {
  const [place, setPlace] = useState<Place>();
  useLayoutEffect(() => {
    if (!open || !anchor.current) return;
    const measure = () => {
      const r = anchor.current!.getBoundingClientRect();
      const width = Math.max(r.width, minWidth);
      const below = window.innerHeight - r.bottom - 12;
      const above = r.top - 12;
      const up = below < 240 && above > below;
      const maxHeight = Math.max(160, Math.min(380, up ? above : below));
      setPlace({
        width,
        maxHeight,
        left: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)),
        end: r.right,
        ...(up ? { bottom: window.innerHeight - r.top + 6 } : { top: r.bottom + 6 }),
      });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [open, anchor, minWidth]);
  return place;
}
/** Closes on a click outside, Escape or scrolling something else. */
function useDismiss(
  refs: React.RefObject<HTMLElement | null>[],
  open: boolean,
  close: () => void,
) {
  useEffect(() => {
    if (!open) return;
    const inside = (t: EventTarget | null) =>
      refs.some((r) => r.current && t instanceof Node && r.current.contains(t));
    const down = (e: Event) => {
      if (!inside(e.target)) close();
    };
    // Only a scroll that moves the button away closes the list: a text field scrolling
    // to its caret, or another list scrolling, leaves it open.
    const scroll = (e: Event) => {
      const t = e.target;
      const anchor = refs[0]?.current;
      if (inside(t) || !anchor) return;
      if (t === document || (t instanceof Node && t.contains(anchor))) close();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        e.preventDefault();
        close();
      }
    };
    document.addEventListener("mousedown", down, true);
    document.addEventListener("scroll", scroll, true);
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("mousedown", down, true);
      document.removeEventListener("scroll", scroll, true);
      document.removeEventListener("keydown", key, true);
    };
  }, [open]);
}

/* ---------- Select ---------- */

export type Option = {
  value: string;
  label: string;
  hint?: string;
  group?: string;
  dot?: string;
};
export const opts = (values: string[]): Option[] =>
  values.map((v) => ({ value: v, label: v }));

export function Select({
  value,
  options,
  onChange,
  name,
  label,
  placeholder = "Choose…",
  disabled,
  searchable,
  className,
  id,
  required,
  compact,
}: {
  value: string;
  options: Option[];
  onChange?: (value: string) => void;
  name?: string;
  label?: string;
  placeholder?: string;
  disabled?: boolean;
  searchable?: boolean;
  className?: string;
  id?: string;
  required?: boolean;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const auto = useId();
  const buttonId = id ?? auto;
  const button = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const place = usePlace(button, open, 200);
  const close = () => {
    setOpen(false);
    setQuery("");
  };
  useDismiss([button, pop], open, close);
  const search = searchable ?? options.length > 12;
  const shown = options.filter((o) =>
    (o.label + " " + (o.hint ?? "") + " " + (o.group ?? ""))
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const current = options.find((o) => o.value === value);
  useEffect(() => {
    if (!open) return;
    const i = Math.max(
      0,
      shown.findIndex((o) => o.value === value),
    );
    setActive(i);
    requestAnimationFrame(() =>
      list.current
        ?.querySelector<HTMLElement>(`[data-index="${i}"]`)
        ?.scrollIntoView?.({ block: "nearest" }),
    );
  }, [open]);
  function choose(o: Option) {
    close();
    if (o.value !== value) onChange?.(o.value);
    button.current?.focus();
  }
  function key(e: React.KeyboardEvent) {
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = Math.max(
        0,
        Math.min(shown.length - 1, active + (e.key === "ArrowDown" ? 1 : -1)),
      );
      setActive(next);
      list.current
        ?.querySelector<HTMLElement>(`[data-index="${next}"]`)
        ?.scrollIntoView?.({ block: "nearest" });
    } else if (e.key === "Enter" || (e.key === " " && !search)) {
      e.preventDefault();
      if (shown[active]) choose(shown[active]);
    } else if (e.key === "Tab") close();
    else if (!search && e.key.length === 1) {
      // The same letter again moves on to the next option that starts with it.
      const at = shown.map((_, n) => (active + 1 + n) % shown.length);
      const i = at.find((n) => shown[n].label.toLowerCase().startsWith(e.key.toLowerCase()));
      if (i !== undefined) {
        setActive(i);
        list.current?.querySelector<HTMLElement>(`[data-index="${i}"]`)?.scrollIntoView?.({ block: "nearest" });
      }
    }
  }
  let lastGroup: string | undefined;
  return (
    <>
      <button
        id={buttonId}
        ref={button}
        type="button"
        className={"select" + (compact ? " compact" : "") + (className ? " " + className : "")}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={label}
        disabled={disabled}
        onClick={() => (open ? close() : setOpen(true))}
        onKeyDown={key}
      >
        {current?.dot && <i className="dot" style={{ background: current.dot }} />}
        <span className={current ? "" : "placeholder"}>
          {current?.label ?? placeholder}
        </span>
        <ChevronDown className="chev" />
      </button>
      {name && (
        <input
          type="hidden"
          name={name}
          value={value}
          required={required}
        />
      )}
      {open && (
        <div
          ref={pop}
          className="popover"
          style={place ? { top: place.top, bottom: place.bottom, left: place.left, width: place.width } : { visibility: "hidden" }}
        >
          {search && (
            <div className="popsearch">
              <Search />
              <input
                autoFocus
                aria-label={"Search " + (label ?? "options")}
                value={query}
                placeholder="Type to search"
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActive(0);
                }}
                onKeyDown={key}
              />
            </div>
          )}
          <div
            ref={list}
            role="listbox"
            aria-label={label}
            aria-labelledby={label ? undefined : buttonId}
            className="options-list"
            style={{ maxHeight: (place?.maxHeight ?? 300) - 12 - (search ? 52 : 0) }}
          >
            {!shown.length && <p className="none">No matches</p>}
            {shown.map((o, i) => {
              const header = o.group && o.group !== lastGroup ? o.group : "";
              lastGroup = o.group;
              return (
                <div key={o.value + i}>
                  {header && <small className="optgroup">{header}</small>}
                  <button
                    type="button"
                    role="option"
                    data-index={i}
                    aria-selected={o.value === value}
                    className={i === active ? "active" : ""}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => choose(o)}
                  >
                    {o.dot && <i className="dot" style={{ background: o.dot }} />}
                    <span>
                      {o.label}
                      {o.hint && <small>{o.hint}</small>}
                    </span>
                    {o.value === value && <Check className="tick" />}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}

/* ---------- Menu (⋯) ---------- */

export function Menu({
  label,
  items,
  icon,
  text,
  disabled,
}: {
  label: string;
  items: { label: string; onClick: () => void; danger?: boolean; hidden?: boolean }[];
  icon?: ReactNode;
  text?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const place = usePlace(button, open, 190);
  useDismiss([button, pop], open, () => setOpen(false));
  return (
    <>
      <button
        ref={button}
        type="button"
        className={text ? "" : "icon"}
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(!open);
        }}
        onKeyDown={(e) => {
          if (!open || e.key !== "ArrowDown") return;
          e.preventDefault();
          pop.current?.querySelector("button")?.focus();
        }}
      >
        {icon ?? <MoreHorizontal />}
        {text}
      </button>
      {open && (
        <div
          ref={pop}
          role="menu"
          className="popover menu"
          onKeyDown={(e) => {
            if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
            e.preventDefault();
            const list = [...e.currentTarget.querySelectorAll("button")];
            const at = list.indexOf(document.activeElement as HTMLButtonElement);
            list[(at + (e.key === "ArrowDown" ? 1 : list.length - 1)) % list.length]?.focus();
          }}
          style={
            place
              ? { top: place.top, bottom: place.bottom, maxHeight: place.maxHeight, overflowY: "auto", left: Math.max(8, Math.min(place.end, window.innerWidth - 8) - place.width), width: place.width }
              : { visibility: "hidden" }
          }
        >
          {items
            .filter((i) => !i.hidden)
            .map((i) => (
              <button
                key={i.label}
                type="button"
                role="menuitem"
                className={i.danger ? "danger" : ""}
                onClick={(e) => {
                  e.stopPropagation();
                  setOpen(false);
                  i.onClick();
                }}
              >
                {i.label}
              </button>
            ))}
        </div>
      )}
    </>
  );
}

/* ---------- Segmented control ---------- */

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  small,
}: {
  value: T;
  options: { value: T; label: string; count?: number }[];
  onChange: (v: T) => void;
  label: string;
  small?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={"seg" + (small ? " small" : "")}>
      {options.map((o) => (
        <button
          type="button"
          role="radio"
          key={o.value}
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
        >
          {o.label}
          {o.count !== undefined && <b>{o.count}</b>}
        </button>
      ))}
    </div>
  );
}

/** Filter chips: one active at a time, each with a count. */
export function Chips({
  value,
  options,
  onChange,
  label,
}: {
  value: string;
  options: { value: string; label: string; count: number; color?: string; hint?: string }[];
  onChange: (v: string) => void;
  label: string;
}) {
  return (
    <div className="chips" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          type="button"
          key={o.value}
          title={o.hint}
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
        >
          {o.color && <i className="dot" style={{ background: o.color }} />}
          {o.label}
          <b>{o.count}</b>
        </button>
      ))}
    </div>
  );
}

/** A switch for yes/no settings. */
export function Toggle({
  checked,
  onChange,
  label,
  hint,
  disabled,
  name,
}: {
  checked: boolean;
  onChange?: (v: boolean) => void;
  label: string;
  hint?: string;
  disabled?: boolean;
  name?: string;
}) {
  return (
    <label className="toggle">
      <input
        type="checkbox"
        role="switch"
        name={name}
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange?.(e.target.checked)}
      />
      <span className="track" aria-hidden />
      <span>
        {label}
        {hint && <small>{hint}</small>}
      </span>
    </label>
  );
}

/* ---------- dates ---------- */

export const iso = (d: Temporal.PlainDate) => d.toString();
export function todayIso() {
  return Temporal.Now.plainDateISO().toString();
}
const valid = (v: string) => {
  try {
    return /^\d{4}-\d\d-\d\d$/.test(v) && Temporal.PlainDate.from(v).toString() === v;
  } catch {
    return false;
  }
};
/** "20 Dec 2026", or "" for an empty value. */
export function niceDate(v: string, weekday = false) {
  if (!valid(v)) return v;
  return Temporal.PlainDate.from(v).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(weekday ? { weekday: "short" } : {}),
  });
}
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const FULL = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
/** Reads what someone typed: 2026-12-20, 20 Dec 2026, Dec 20 2026, 20/12/2026.
    Anything else, a date without its year included, is null: never a guess. */
export function parseDate(text: string) {
  const t = text.trim().toLowerCase().replace(/(\d)(st|nd|rd|th)\b/, "$1");
  if (!t) return "";
  let y = "", m = 0, d = "";
  let x: RegExpExecArray | null;
  if ((x = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(t))) [y, m, d] = [x[1], Number(x[2]), x[3]];
  else if ((x = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(t))) [y, m, d] = [x[3], Number(x[2]), x[1]];
  else {
    const month = (w: string) => (w === "sept" ? 9 : (w.length === 3 ? MONTHS.indexOf(w) : FULL.indexOf(w)) + 1);
    if ((x = /^(\d{1,2})[\s-]*([a-z]+)[.,]?[\s-]*(\d{4})$/.exec(t))) [y, m, d] = [x[3], month(x[2]), x[1]];
    else if ((x = /^([a-z]+)\.?\s*(\d{1,2})(?:,\s*|\s+)(\d{4})$/.exec(t))) [y, m, d] = [x[3], month(x[1]), x[2]];
    else return null;
  }
  const v = `${y}-${String(m).padStart(2, "0")}-${d.padStart(2, "0")}`;
  return Number(y) >= 1900 && Number(y) < 2200 && valid(v) ? v : null;
}
const months = Array.from({ length: 12 }, (_, i) =>
  Temporal.PlainDate.from({ year: 2026, month: i + 1, day: 1 }).toLocaleString("en", {
    month: "short",
  }),
);
export const monthNames = months;

/** A month grid with free movement between days, months and years. */
export function MonthPicker({
  value,
  onPick,
  marks,
  min,
}: {
  value: string;
  onPick: (v: string) => void;
  marks?: (date: string) => number;
  min?: string;
}) {
  const start = valid(value) ? Temporal.PlainDate.from(value) : Temporal.Now.plainDateISO();
  const [cursor, move] = useState(start.with({ day: 1 }));
  const [mode, setMode] = useState<"days" | "months" | "years">("days");
  const today = todayIso();
  const first = cursor.subtract({ days: cursor.dayOfWeek - 1 });
  const decade = Math.floor(cursor.year / 12) * 12;
  return (
    <div className="monthpicker">
      <header>
        <button
          type="button"
          className="icon"
          aria-label="Previous"
          onClick={() =>
            move(
              mode === "days"
                ? cursor.subtract({ months: 1 })
                : cursor.subtract({ years: mode === "months" ? 1 : 12 }),
            )
          }
        >
          <ChevronLeft />
        </button>
        <button
          type="button"
          className="title"
          aria-label="Choose month and year"
          onClick={() => setMode(mode === "days" ? "months" : mode === "months" ? "years" : "days")}
        >
          {mode === "days"
            ? cursor.toLocaleString("en", { month: "long", year: "numeric" })
            : mode === "months"
              ? cursor.year
              : decade + " – " + (decade + 11)}
          <ChevronDown />
        </button>
        <button
          type="button"
          className="icon"
          aria-label="Next"
          onClick={() =>
            move(
              mode === "days"
                ? cursor.add({ months: 1 })
                : cursor.add({ years: mode === "months" ? 1 : 12 }),
            )
          }
        >
          <ChevronRight />
        </button>
      </header>
      {mode === "days" && (
        <div className="days">
          {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => (
            <small key={d}>{d}</small>
          ))}
          {Array.from({ length: 42 }, (_, i) => {
            const d = first.add({ days: i });
            const v = d.toString();
            const n = marks?.(v) ?? 0;
            return (
              <button
                type="button"
                key={v}
                aria-label={niceDate(v, true)}
                aria-pressed={v === value}
                disabled={!!min && v < min}
                className={
                  (d.month !== cursor.month ? "other " : "") +
                  (v === today ? "today " : "") +
                  (n ? "marked" : "")
                }
                onClick={() => onPick(v)}
              >
                {d.day}
              </button>
            );
          })}
        </div>
      )}
      {mode === "months" && (
        <div className="grid12">
          {months.map((m, i) => (
            <button
              type="button"
              key={m}
              aria-pressed={cursor.month === i + 1}
              onClick={() => {
                move(cursor.with({ month: i + 1 }));
                setMode("days");
              }}
            >
              {m}
            </button>
          ))}
        </div>
      )}
      {mode === "years" && (
        <div className="grid12">
          {Array.from({ length: 12 }, (_, i) => decade + i).map((y) => (
            <button
              type="button"
              key={y}
              aria-pressed={cursor.year === y}
              onClick={() => {
                move(cursor.with({ year: y }));
                setMode("months");
              }}
            >
              {y}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function DateField({
  value,
  onChange,
  name,
  label,
  required,
  disabled,
  min,
  placeholder = "Pick a date",
  clearable = true,
}: {
  value: string;
  onChange?: (v: string) => void;
  name?: string;
  label?: string;
  required?: boolean;
  disabled?: boolean;
  min?: string;
  placeholder?: string;
  clearable?: boolean;
}) {
  const [inner, setInner] = useState(value);
  const current = onChange ? value : inner;
  const [text, setText] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const place = usePlace(wrap, open, 290);
  useDismiss([wrap, pop], open, () => setOpen(false));
  const [bad, setBad] = useState("");
  const input = useRef<HTMLInputElement>(null);
  // Text that is not a date stays where it was typed, and the form cannot be saved around it.
  useEffect(() => input.current?.setCustomValidity(bad), [bad]);
  useEffect(() => {
    if (document.activeElement === input.current) return;
    setBad("");
    setText(null);
  }, [value]);
  function set(v: string) {
    setBad("");
    setText(null);
    if (!onChange) setInner(v);
    if (v !== current) onChange?.(v);
  }
  const trouble = (v: string | null) =>
    v === null
      ? `${label ? label + ": write" : "Write"} a full date, like 20 Dec 2026.`
      : v && min && v < min
        ? `${label ? label + ": choose" : "Choose"} ${niceDate(min)} or later.`
        : "";
  /** True when the typed text was taken (or left as it was). */
  function commit(t: string) {
    const v = parseDate(t);
    const wrong = trouble(v);
    if (wrong) {
      setText(t);
      setBad(wrong);
      return;
    }
    set(v === "" && !clearable ? current : v!);
  }
  return (
    <>
    <div className={"datefield" + (bad ? " invalid" : "")} ref={wrap}>
      <CalendarDays className="lead" aria-hidden />
      <input
        ref={input}
        aria-label={label}
        aria-invalid={!!bad || undefined}
        disabled={disabled}
        required={required}
        placeholder={placeholder}
        value={text ?? niceDate(current)}
        onFocus={() => setText(text ?? current)}
        onChange={(e) => {
          setText(e.target.value);
          setBad("");
          const v = parseDate(e.target.value);
          // "2026-1-1" may be the start of "2026-1-15", so it waits until the field is left.
          if (trouble(v) || (v === "" && !clearable) || /^\d{4}\D\d{1,2}\D\d$/.test(e.target.value.trim())) return;
          if (!onChange) setInner(v!);
          onChange?.(v!);
        }}
        onBlur={(e) => {
          if (text !== null) commit(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.ctrlKey && text !== null) {
            e.preventDefault();
            commit(text);
          }
          if (e.key === "ArrowDown") setOpen(true);
        }}
      />
      {((clearable && current) || bad) && !disabled && (
        <button
          type="button"
          className="icon ghost"
          aria-label={"Clear " + (label ?? "date")}
          onClick={() => set(clearable ? "" : current)}
        >
          <X />
        </button>
      )}
      <button
        type="button"
        className="icon ghost"
        aria-label={"Open calendar for " + (label ?? "date")}
        disabled={disabled}
        onClick={() => setOpen(!open)}
      >
        <ChevronDown />
      </button>
      {name && <input type="hidden" name={name} value={current} />}
      {open && (
        <div
          ref={pop}
          className="popover datepop"
          style={place ? { top: place.top, bottom: place.bottom, left: place.left } : { visibility: "hidden" }}
        >
          <MonthPicker
            value={current}
            min={min}
            onPick={(v) => {
              set(v);
              setOpen(false);
            }}
          />
          <footer>
            <button type="button" disabled={!!min && todayIso() < min} onClick={() => { set(todayIso()); setOpen(false); }}>
              Today
            </button>
            {clearable && (
              <button type="button" onClick={() => { set(""); setOpen(false); }}>
                Clear
              </button>
            )}
          </footer>
        </div>
      )}
    </div>
    {bad && <small role="alert" className="fhint bad">{bad}</small>}
    </>
  );
}

const times = Array.from({ length: 96 }, (_, i) =>
  String(Math.floor(i / 4)).padStart(2, "0") + ":" + String((i % 4) * 15).padStart(2, "0"),
);
export function TimeField({
  value,
  onChange,
  name,
  label,
  required,
}: {
  value: string;
  onChange: (v: string) => void;
  name?: string;
  label?: string;
  required?: boolean;
}) {
  const [text, setText] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const place = usePlace(wrap, open, 140);
  useDismiss([wrap, pop], open, () => setOpen(false));
  const input = useRef<HTMLInputElement>(null);
  const [bad, setBad] = useState("");
  useEffect(() => input.current?.setCustomValidity(bad), [bad]);
  const pick = (v: string) => {
    setBad("");
    setText(null);
    onChange(v);
  };
  useEffect(() => {
    if (open)
      requestAnimationFrame(() =>
        pop.current
          ?.querySelector<HTMLElement>(`[data-time="${value || "09:00"}"]`)
          ?.scrollIntoView?.({ block: "center" }),
      );
  }, [open]);
  const parse = (t: string) => {
    const m = /^(\d{1,2})(?::?(\d\d))?\s*(am|pm)?$/i.exec(t.trim());
    if (!m) return null;
    let h = Number(m[1]);
    const min = Number(m[2] || 0);
    if (m[3]) h = (h % 12) + (m[3].toLowerCase() === "pm" ? 12 : 0);
    if (h > 23 || min > 59) return null;
    return String(h).padStart(2, "0") + ":" + String(min).padStart(2, "0");
  };
  return (
    <>
    <div className={"datefield time" + (bad ? " invalid" : "")} ref={wrap}>
      <Clock className="lead" aria-hidden />
      <input
        ref={input}
        aria-invalid={!!bad || undefined}
        aria-label={label}
        required={required}
        placeholder="No time"
        value={text ?? value}
        onFocus={() => setText(text ?? value)}
        onChange={(e) => {
          setText(e.target.value);
          setBad("");
          const v = e.target.value.trim() ? parse(e.target.value) : "";
          if (v !== null) onChange(v);
        }}
        onBlur={(e) => {
          const t = e.target.value.trim();
          if (t && parse(t) === null) setBad(`${label ?? "This time"}: write a time like 14:30 or 2:30 pm.`);
          else setText(null);
        }}
      />
      {(value || bad) && (
        <button type="button" className="icon ghost" aria-label={"Clear " + (label ?? "time")} onClick={() => pick("")}>
          <X />
        </button>
      )}
      <button type="button" className="icon ghost" aria-label={"Choose " + (label ?? "time")} onClick={() => setOpen(!open)}>
        <ChevronDown />
      </button>
      {name && <input type="hidden" name={name} value={value} />}
      {open && (
        <div
          ref={pop}
          className="popover timepop"
          style={place ? { top: place.top, bottom: place.bottom, left: place.left, width: place.width } : { visibility: "hidden" }}
          role="listbox"
          aria-label={label}
        >
          {times.map((t) => (
            <button
              type="button"
              role="option"
              aria-selected={t === value}
              data-time={t}
              key={t}
              onClick={() => {
                pick(t);
                setOpen(false);
              }}
            >
              {t}
            </button>
          ))}
        </div>
      )}
    </div>
    {bad && <small role="alert" className="fhint bad">{bad}</small>}
    </>
  );
}

/** A list of whole numbers shown as removable chips, such as reminder days. */
export function NumberChips({
  values,
  onChange,
  unit,
  label,
  max = 3650,
}: {
  values: number[];
  onChange: (v: number[]) => void;
  unit: string;
  label: string;
  max?: number;
}) {
  const [text, setText] = useState("");
  const add = () => {
    const n = Number(text.trim());
    if (Number.isInteger(n) && n >= 1 && n <= max && !values.includes(n))
      onChange([...values, n].sort((a, b) => b - a));
    setText("");
  };
  return (
    <div className="numchips" role="group" aria-label={label}>
      {values.map((v) => (
        <span key={v} className="numchip">
          {v} {v === 1 ? unit.replace(/s$/, "") : unit}
          <button
            type="button"
            aria-label={`Remove ${v} ${unit} from ${label}`}
            onClick={() => onChange(values.filter((x) => x !== v))}
          >
            <X />
          </button>
        </span>
      ))}
      <input
        aria-label={"Add to " + label}
        inputMode="numeric"
        placeholder={values.length ? "+ add" : "Off · type a number"}
        value={text}
        onChange={(e) => setText(e.target.value.replace(/\D/g, ""))}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === ",") {
            e.preventDefault();
            add();
          }
        }}
        onBlur={add}
      />
    </div>
  );
}

/** A modal built on <dialog>, opened and closed by the `open` prop. */
export function Modal({
  open,
  onClose,
  title,
  children,
  wide,
  side,
  label,
  busy,
  footer,
  className,
  formKey,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  wide?: boolean;
  side?: boolean;
  label?: string;
  busy?: boolean;
  footer?: ReactNode;
  className?: string;
  /** Changes when the window moves on to a new, untouched form (the next person, another job). */
  formKey?: string | number;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  /* A form is "changed" when what it shows differs from how it looked before the first
     key press or click in it. Closing a changed form asks first. */
  const before = useRef<string | null>(null);
  const [asking, ask] = useState(false);
  const [problem, setProblem] = useState("");
  const keep = useRef<HTMLButtonElement>(null);
  const shown = () => {
    const forms = [...(ref.current?.querySelectorAll("form") ?? [])];
    return forms
      .map((f) => {
        const values = [...f.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea")]
          .filter((i) => i.type !== "file" && !i.closest(".popover"))
          .map((i) => (i.type === "checkbox" || i.type === "radio" ? String((i as HTMLInputElement).checked) : i.value));
        const words = (n: HTMLElement) => n.innerText ?? n.textContent ?? "";
        let text = words(f);
        for (const n of f.querySelectorAll<HTMLElement>('[role="alert"], .callout, .popover')) text = text.replace(words(n), "");
        // Choices made with buttons, such as a segmented control or a star rating.
        const picked = [...f.querySelectorAll<HTMLElement>('[aria-checked="true"], [aria-pressed="true"]')]
          .filter((n) => !n.closest(".popover"))
          .map((n) => n.getAttribute("aria-label") || words(n));
        return values.join("\u0001") + "\u0002" + text.replace(/\s+/g, " ").trim() + "\u0002" + picked.join("\u0001");
      })
      .join("\u0003");
  };
  const interacted = useRef(false);
  const remember = () => {
    if (interacted.current) return;
    interacted.current = true;
    before.current = shown();
  };
  const [quitting, setQuitting] = useState(false);
  useEffect(() => {
    if (!open) return;
    const entry = {
      changed: () => before.current !== null && shown() !== before.current,
      askQuit: () => {
        setQuitting(true);
        ask(true);
      },
    };
    openForms.add(entry);
    return () => {
      openForms.delete(entry);
    };
  }, [open]);
  const attemptClose = () => {
    if (busy) return;
    setQuitting(false);
    if (before.current !== null && shown() !== before.current) {
      ask(true);
      return;
    }
    onClose();
  };
  useEffect(() => {
    if (asking) keep.current?.focus();
  }, [asking]);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      ask(false);
      setProblem("");
      d.showModal();
      // The browser puts focus on the first button, which is Close: a ring on the X looks like a mistake.
      // Start in the first field instead, or on the window itself when there is nothing to type in.
      const active = document.activeElement;
      if (active instanceof HTMLElement && active.getAttribute("aria-label") === "Close") {
        const field = d.querySelector<HTMLElement>(
          '.modalbody input:not([type="hidden"]):not([type="file"]):not([type="checkbox"]):not([disabled]), .modalbody textarea:not([disabled])',
        );
        if (field && !d.classList.contains("side")) field.focus();
        else d.focus();
      }
    }
    if (!open && d.open) d.close();
  }, [open]);
  useEffect(() => {
    if (open && ref.current) return windowOpened(ref.current);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    before.current = null;
    interacted.current = false;
    const t = window.setTimeout(() => {
      if (!interacted.current) before.current = shown();
    }, 60);
    return () => window.clearTimeout(t);
  }, [open, formKey]);
  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      aria-label={label ?? (typeof title === "string" ? title : undefined)}
      className={(wide ? "wide " : "") + (side ? "side " : "") + (className ?? "")}
      onCancel={(e) => {
        e.preventDefault();
        // A file picker that was cancelled sends its own "cancel" event, which bubbles up to here:
        // only Escape on the window itself closes it.
        if (e.target !== e.currentTarget) return;
        if (asking) ask(false);
        else attemptClose();
      }}
      onClose={(e) => {
        // The browser closed the window by itself: put it back, then ask as usual.
        if (e.target !== e.currentTarget || !open || e.currentTarget.open) return;
        e.currentTarget.showModal();
        attemptClose();
      }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) attemptClose();
      }}
      onPointerDownCapture={remember}
      onKeyDownCapture={remember}
      onInputCapture={() => setProblem("")}
      onInvalidCapture={(e) => {
        // WebKitGTK does not always show the browser's own "fill in this field" bubble,
        // so say which field is missing and bring it into view.
        const el = e.target as HTMLInputElement;
        if (problem && problem.startsWith("Fill in")) return;
        if (el.validity?.customError) {
          setProblem(el.validationMessage);
          el.scrollIntoView?.({ block: "center" });
          return;
        }
        const name =
          el.closest(".field")?.querySelector(".flabel")?.textContent ||
          el.getAttribute("aria-label") ||
          el.placeholder ||
          "the highlighted field";
        setProblem(`Fill in “${name.trim()}” or remove it, then save again.`);
        el.closest("form")?.classList.add("tried");
        el.scrollIntoView?.({ block: "center" });
      }}
      onSubmitCapture={() => setProblem("")}
      onClickCapture={(e) => {
        const t = e.target as HTMLElement;
        const b = t.closest?.("button");
        if (!b || !t.closest("form")) return;
        // Every form's own Cancel button goes through the same check as the X and Escape.
        if (b.type === "button" && b.textContent?.trim() === "Cancel") {
          e.preventDefault();
          e.stopPropagation();
          attemptClose();
        }
      }}
    >
      {open && (
        <>
          <header className="modalhead">
            <h2>{title}</h2>
            <button
              type="button"
              className="icon"
              aria-label="Close"
              disabled={busy}
              onClick={attemptClose}
            >
              <X />
            </button>
          </header>
          <div className="modalbody">{children}</div>
          {problem && (
            <p role="alert" className="modalproblem">
              {problem}
            </p>
          )}
          {footer && <footer className="modalfoot">{footer}</footer>}
          {asking && (
            <div className="discard" role="alertdialog" aria-label="Discard changes?">
              <p>
                <b>{quitting ? "Close ApplyTrack without saving?" : "Discard what you entered?"}</b> This form is not saved yet.
              </p>
              <button ref={keep} type="button" onClick={() => ask(false)}>
                Keep editing
              </button>
              <button
                type="button"
                className="primary danger-fill"
                onClick={() => {
                  ask(false);
                  before.current = null;
                  interacted.current = true;
                  if (quitting) void invoke("close_now");
                  else onClose();
                }}
              >
                {quitting ? "Close without saving" : "Discard"}
              </button>
            </div>
          )}
        </>
      )}
    </dialog>
  );
}

/* Open forms, so closing the whole window can ask first too. */
const openForms = new Set<{ changed: () => boolean; askQuit: () => void }>();
if (typeof window !== "undefined")
  (window as unknown as { __applytrackClose?: () => void }).__applytrackClose = () => {
    const unsaved = [...openForms].find((f) => f.changed());
    if (unsaved) {
      unsaved.askQuit();
      void invoke("close_asked");
    }
    else void invoke("close_now");
  };

/** A labelled form row. */
export function Field({
  label,
  children,
  hint,
  wide,
  group,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
  wide?: boolean;
  /** For controls made of several buttons, which a <label> must not wrap. */
  group?: boolean;
}) {
  const Tag = group ? "div" : "label";
  return (
    <Tag className={"field" + (wide ? " wide" : "") + (group ? " group" : "")}>
      <span className="flabel">{label}</span>
      {children}
      {hint && <small className="fhint">{hint}</small>}
    </Tag>
  );
}
