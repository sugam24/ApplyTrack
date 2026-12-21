/* Deadlines may carry a time and the time zone they were given in, written
   "2026-12-15 23:59 America/New_York". Date-only deadlines stay as they were. */
import { Temporal } from "@js-temporal/polyfill";
import { canonical, zone } from "./schedule";

export type Parts = { date: string; time: string; zone: string };

export function parts(value: string): Parts {
  const m = /^(\d{4}-\d\d-\d\d)(?: (\d\d:\d\d) (\S+))?$/.exec(value.trim());
  if (!m) return { date: value.slice(0, 10), time: "", zone: "" };
  return { date: m[1], time: m[2] ?? "", zone: m[3] ?? "" };
}
export const compose = (p: Parts) => (p.date && p.time && p.zone ? `${p.date} ${p.time} ${p.zone}` : p.date);
export const timed = (value: string) => !!parts(value).time;

/** The moment a timed deadline falls, as an ISO instant, or "" for a date only. */
export function moment(value: string) {
  const p = parts(value);
  if (!p.time) return "";
  try {
    return Temporal.PlainDateTime.from(p.date + "T" + p.time)
      .toZonedDateTime(p.zone, { disambiguation: "compatible" })
      .toInstant()
      .toString();
  } catch {
    return "";
  }
}

/** The calendar day a deadline falls on for the person. */
export function localDay(value: string, tz = zone()) {
  const at = moment(value);
  if (!at) return parts(value).date;
  return Temporal.Instant.from(at).toZonedDateTimeISO(tz).toPlainDate().toString();
}

const short = (z: string) => z.split("/").at(-1)!.replace(/_/g, " ");
const clock = (zdt: Temporal.ZonedDateTime) =>
  zdt.toPlainTime().toLocaleString("en-US", { hour: "numeric", minute: "2-digit" });

/** "16 Dec 2026, 10:44 AM" in the person's zone, plus "11:59 PM New York" as given. */
export function describe(value: string, tz = zone()): { local: string; original: string } {
  const at = moment(value);
  const p = parts(value);
  if (!at) return { local: p.date, original: "" };
  const here = Temporal.Instant.from(at).toZonedDateTimeISO(tz);
  const there = Temporal.Instant.from(at).toZonedDateTimeISO(p.zone);
  const date = here.toPlainDate().toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const sameZone = canonical(tz) === canonical(p.zone);
  return {
    local: `${date}, ${clock(here)}`,
    original: sameZone
      ? ""
      : `${clock(there)} ${short(p.zone)}${there.toPlainDate().equals(here.toPlainDate()) ? "" : " on " + there.toPlainDate().toLocaleString("en-GB", { day: "numeric", month: "short" })}`,
  };
}

/** Zones people meet most in applications, then every other one. */
export const commonZones = [
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/Toronto",
  "Europe/Berlin",
  "Europe/London",
  "Europe/Amsterdam",
  "Europe/Paris",
  "Europe/Zurich",
  "Asia/Kathmandu",
  "Asia/Kolkata",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Australia/Sydney",
  "UTC",
];
export function allZones() {
  try {
    const all = [...new Set(Intl.supportedValuesOf("timeZone").map(canonical))].sort();
    return [...commonZones, ...all.filter((z) => !commonZones.includes(z))];
  } catch {
    return commonZones;
  }
}
