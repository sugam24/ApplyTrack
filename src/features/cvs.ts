/* Named general CVs ("Data engineering", "AI/ML", "Research"…) with every
   version ever uploaded. The newest version is the current one. */
import type { Doc } from "./Vault";
import { niceDate } from "../ui/controls";

export type CvVersion = { digest: string; added: string };
export type Cv = {
  id: string;
  name: string;
  track: "professional" | "academic" | "both";
  position?: number;
  versions: CvVersion[];
};
export type Library = { cvs: Cv[]; defaults: Record<string, string> };
export const noLibrary: Library = { cvs: [], defaults: {} };

/** The current file of a CV, if it has one. */
export const currentOf = (cv: Cv) => cv.versions[0];

/** Days since a "YYYY-MM-DD HH:MM:SS" UTC time, counted in whole days. */
export function daysSince(added: string, now = new Date()) {
  const at = Date.parse(added.replace(" ", "T") + "Z");
  if (!Number.isFinite(at)) return 0;
  return Math.max(0, Math.floor((now.getTime() - at) / 86400000));
}

/** The local calendar day of a "YYYY-MM-DD HH:MM:SS" UTC time. */
export function localDay(added: string) {
  const at = new Date(added.replace(" ", "T") + "Z");
  if (!Number.isFinite(at.getTime())) return added.slice(0, 10);
  return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}-${String(at.getDate()).padStart(2, "0")}`;
}

/** "today", "yesterday", "12 days ago", "3 months ago". */
export function ago(added: string, now = new Date()) {
  const d = daysSince(added, now);
  if (d === 0) return "today";
  if (d === 1) return "yesterday";
  if (d < 60) return `${d} days ago`;
  const m = Math.round(d / 30);
  return m < 24 ? `${m} months ago` : `${Math.round(d / 365)} years ago`;
}

/** Which CV and version a stored file is, for labels such as "AI/ML CV · added 3 Dec 2026". */
export function versionOf(lib: Library, digest: string) {
  for (const cv of lib.cvs) {
    const i = cv.versions.findIndex((v) => v.digest === digest);
    if (i >= 0) return { cv, version: cv.versions[i], current: i === 0 };
  }
  return null;
}

export function versionLabel(lib: Library, digest: string) {
  const v = versionOf(lib, digest);
  return v ? `${v.cv.name} · ${v.current ? "current, " : ""}added ${niceDate(v.version.added.slice(0, 10))}` : "";
}

/** CVs that suit a track, with a current file, as choices for a picker. */
export function choices(lib: Library, docs: Doc[], track?: "professional" | "academic") {
  return lib.cvs
    .filter((cv) => cv.versions.length && (!track || cv.track === "both" || cv.track === track))
    .map((cv) => {
      const v = currentOf(cv);
      const doc = docs.find((d) => d.digest === v.digest);
      return { cv, digest: v.digest, label: cv.name + " · current", hint: doc?.filename ?? "" };
    });
}

export const trackNames: Record<Cv["track"], string> = {
  professional: "Jobs",
  academic: "Academic applications",
  both: "Jobs and academic",
};
