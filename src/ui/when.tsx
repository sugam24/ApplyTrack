/* Deadlines with an optional time and time zone. */
import { useState } from "react";
import { Clock, X } from "lucide-react";
import { DateField, Select, TimeField, niceDate, opts } from "./controls";
import { allZones, compose, describe, parts } from "../features/deadline";
import { zone } from "../features/schedule";

/** Date, and on request a time plus the zone it was given in. */
export function DeadlineField({
  value,
  onChange,
  label,
  name,
  placeholder = "None",
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  name?: string;
  placeholder?: string;
}) {
  const p = parts(value);
  const [withTime, setWithTime] = useState(!!p.time);
  const set = (next: Partial<typeof p>) => {
    const merged = { ...p, ...next };
    onChange(withTime || next.time ? compose(merged) : merged.date);
  };
  const shown = describe(value);
  return (
    <div className="deadlinefield">
      <DateField label={label} value={p.date} onChange={(d) => set({ date: d })} placeholder={placeholder} />
      {withTime ? (
        <div className="inline tight">
          <TimeField label={label + " time"} value={p.time} onChange={(t) => set({ time: t, zone: p.zone || zone() })} />
          <Select
            label={label + " time zone"}
            searchable
            value={p.zone || zone()}
            options={opts(allZones())}
            onChange={(z) => set({ zone: z, time: p.time || "23:59" })}
          />
          <button
            type="button"
            className="icon ghost"
            aria-label={"Remove the time from " + label}
            title="Date only"
            onClick={() => {
              setWithTime(false);
              onChange(p.date);
            }}
          >
            <X />
          </button>
        </div>
      ) : (
        p.date && (
          <button type="button" className="link small" onClick={() => { setWithTime(true); onChange(compose({ date: p.date, time: "23:59", zone: zone() })); }}>
            <Clock /> Add a time and time zone
          </button>
        )
      )}
      {p.time && shown.original && <small className="fhint">Your time: {shown.local} · as given: {shown.original}</small>}
      {name && <input type="hidden" name={name} value={value} />}
    </div>
  );
}

/** A deadline in the person's time, with the original zone in small text. */
export function When({ value }: { value: string }) {
  if (!value) return null;
  const p = parts(value);
  if (!p.time) return <>{niceDate(p.date)}</>;
  const d = describe(value);
  return (
    <span className="when">
      {d.local}
      {d.original && <small> ({d.original})</small>}
    </span>
  );
}
