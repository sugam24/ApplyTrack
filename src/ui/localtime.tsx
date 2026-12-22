/* The local time where a professor, university or company is, and whether it
   is a good moment to email them. */
import { useSyncExternalStore } from "react";
import { CalendarPlus, Clock3 } from "lucide-react";
import { useApp } from "../app/context";
import { clockAt, type Place, type Unsure } from "../features/places";

/* One timer for every clock on the page, on the minute. */
let minute = 0;
let timer = 0;
const listeners = new Set<() => void>();
function tick() {
  minute++;
  listeners.forEach((f) => f());
  timer = window.setTimeout(tick, 60000 - (Date.now() % 60000) + 20);
}
function subscribe(f: () => void) {
  if (!listeners.size) timer = window.setTimeout(tick, 60000 - (Date.now() % 60000) + 20);
  listeners.add(f);
  return () => {
    listeners.delete(f);
    if (!listeners.size) window.clearTimeout(timer);
  };
}
/** Draws again on every new minute, and when the window is used again after sleep. */
const useMinute = () => {
  useApp();
  useSyncExternalStore(subscribe, () => minute);
};

const HOLIDAYS = "Office hours are 9 AM to 5 PM on workdays. Public holidays are not known.";

/** "3:45 PM Tue there" with a coloured dot, for lists. */
export function LocalClock({ place }: { place: Place | Unsure | null }) {
  useMinute();
  const c = place && "zone" in place ? clockAt(place) : null;
  if (!c || !place || !("zone" in place)) return null;
  return (
    <small
      className={"localclock " + c.mood}
      title={`${place.where}: ${c.note.toLowerCase()} · ${c.offset}${c.next ? ` · office hours start ${c.next.local} your time` : ""}`}
    >
      <i aria-hidden />
      {c.time} {c.day}
      <span className="sr-only"> local time, {c.note}</span>
    </small>
  );
}

/** The local time with what it means for an email: in record details and "Write email". */
export function LocalTime({ place, remind }: { place: Place | Unsure | null; remind?: (date: string, time: string) => void }) {
  useMinute();
  const { busy } = useApp();
  if (!place) return null;
  if (!("zone" in place))
    return (
      <p className="localtime ask">
        <Clock3 /> <span>{place.ask}</span>
      </p>
    );
  const c = clockAt(place);
  if (!c) return null;
  return (
    <div className={"localtime " + c.mood} role="note" aria-label="Local time" title={HOLIDAYS}>
      <Clock3 />
      <div>
        <p>
          <b>
            {c.time}, {c.day}
          </b>{" "}
          in {place.where} <span className="muted">· {c.offset}</span>
          {place.how === "name" && <span className="muted"> · zone guessed from the name; add the city to be sure</span>}
        </p>
        <p>
          <span className="mood">{c.note}</span>
          {c.until && <span className="muted"> · office hours there end at {c.until} your time</span>}
          {c.next && (
            <span className="muted">
              {" "}
              · next good time: <b>{c.next.local}</b> your time ({c.next.there} there)
            </span>
          )}
        </p>
      </div>
      {remind && c.next && (
        <button type="button" disabled={busy} onClick={() => remind(c.next!.date, c.next!.time)}>
          <CalendarPlus /> Remind me then
        </button>
      )}
    </div>
  );
}
