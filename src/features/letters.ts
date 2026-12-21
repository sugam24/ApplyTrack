/* Letters per academic record: statements of purpose, motivation letters…
   with every version kept and the submitted one remembered. */
import { niceDate } from "../ui/controls";

export type LetterVersion = { id: string; file: string; text: string; added: string; submitted: string; note: string };
export type Letter = {
  id: string;
  record: string;
  kind: string;
  status: "draft" | "final";
  word_limit: number;
  added: string;
  position?: number;
  /** Newest first: the first one is the current version. */
  versions: LetterVersion[];
};

export const letterKinds = ["Statement of purpose", "Motivation letter", "Personal statement", "Research proposal", "Cover letter"];

export function words(text: string) {
  const t = text.trim();
  return t ? t.split(/\s+/).length : 0;
}

/** "ok", "near" (90% of the limit or more) or "over". */
export function limitState(count: number, limit: number) {
  if (!limit) return "ok";
  if (count > limit) return "over";
  return count >= limit * 0.9 ? "near" : "ok";
}

/** The newest submitted version, if any. */
export function submittedVersion(l: Letter) {
  return l.versions.find((v) => v.submitted);
}

/** Draft, Final or Submitted, with the day it was submitted. */
export function letterStatus(l: Letter): { key: "draft" | "final" | "submitted"; label: string } {
  const sent = submittedVersion(l);
  if (sent) {
    const edited = l.versions[0] !== sent;
    return { key: "submitted", label: "Submitted " + niceDate(sent.submitted) + (edited ? " · edited since" : "") };
  }
  return l.status === "final" ? { key: "final", label: "Final" } : { key: "draft", label: "Draft" };
}

/** When the letter last changed. */
export const updated = (l: Letter) => l.versions[0]?.added ?? l.added;

export const blankLetter = (record: string, kind = letterKinds[0]): Letter => ({
  id: "",
  record,
  kind,
  status: "draft",
  word_limit: 0,
  added: "",
  versions: [],
});
