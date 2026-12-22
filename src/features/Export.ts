/* One record as a readable report: saved as a text file or printed to PDF. */
import type { Job } from "./jobs";
import { fields as jobFields } from "./jobs";
import type { Academic } from "./Academics";
import type { CvDrop } from "./Drops";
import { dropTag } from "./Drops";
import type { Doc } from "./Vault";
import type { Plan } from "./schedule";
import { describe } from "./Attach";
import { academicTag, countryOf, groupOf, historyDate, jobTag, utcDay } from "./status";
import { day } from "./schedule";
import { niceDate } from "../ui/controls";

export type Section = { heading: string; rows?: [string, string][]; text?: string; list?: string[] };
export type Report = { title: string; subtitle: string; file: string; sections: Section[] };

type Source = { jobs: Job[]; academics: Academic[]; drops: CvDrop[]; docs: Doc[]; plan: Plan; targets: Map<string, string> };

const dateLike = (v: string) => (/^\d{4}-\d\d-\d\d$/.test(v) ? niceDate(v) : v);
const rows = (pairs: [string, string | undefined][]) =>
  pairs.filter((p): p is [string, string] => !!p[1] && !!p[1].trim()).map(([k, v]) => [k, dateLike(v.trim())] as [string, string]);
/** A file name that is safe on any system: letters, digits and dashes. */
export const fileName = (...parts: string[]) =>
  parts
    .join("-")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100) || "ApplyTrack-record";

function common(id: string, s: Source): Section[] {
  const out: Section[] = [];
  const docs = s.docs.filter((d) => d.links.includes(id)).map((d) => `${d.filename} (${d.category})`);
  if (docs.length) out.push({ heading: "Documents", list: docs });
  const tasks = s.plan.tasks
    .filter((t) => t.target === id)
    .sort((a, b) => a.due.localeCompare(b.due))
    .map((t) => `${niceDate(day(t.due))} · ${t.kind} · ${t.title}${s.plan.marks[t.id] === "done" ? " (done)" : ""}`);
  if (tasks.length) out.push({ heading: "Calendar", list: tasks });
  return out;
}

export function report(id: string, s: Source): Report | undefined {
  const job = s.jobs.find((j) => j.id === id);
  if (job) {
    const d = job.details;
    const skip = new Set(["cv", "cover", "description", "notes", "url", "website"]);
    const sections: Section[] = [
      {
        heading: "Application",
        rows: rows([
          ["Status", `${job.status} (${groupOf("Job", job.status)})`],
          ["Applied on", job.date],
          ...Object.entries(jobFields)
            .filter(([k]) => !skip.has(k))
            .map(([k, label]) => [label, d[k]] as [string, string]),
        ]),
      },
      { heading: "Links", rows: rows([["Posting", d.url], ["Company website", d.website]]) },
      {
        heading: "What you sent",
        rows: rows([
          ["CV", d.cv ? describe(d.cv, s.docs) : ""],
          ["Cover letter", d.cover?.startsWith("doc:") ? describe(d.cover, s.docs) : d.cover ? "Written in ApplyTrack (below)" : ""],
        ]),
      },
    ];
    if (d.cover && !d.cover.startsWith("doc:")) sections.push({ heading: "Cover letter", text: d.cover });
    if (d.description) sections.push({ heading: "Job description", text: d.description });
    if (d.notes) sections.push({ heading: "Notes", text: d.notes });
    sections.push(...common(id, s));
    if (job.history.length)
      sections.push({
        heading: "History",
        list: job.history.map((h) => h.replace(/^\d{4}-\d\d-\d\d[ T][\d:]+( UTC)? · /, () => niceDate(historyDate(h)) + " · ")),
      });
    return {
      title: `${jobTag(job)} · ${job.title}`,
      subtitle: job.company,
      file: fileName(jobTag(job), job.company, job.title),
      sections: sections.filter((x) => x.text || x.list?.length || x.rows?.length),
    };
  }
  const a = s.academics.find((x) => x.id === id);
  if (a) {
    const byId = new Map(s.academics.map((x) => [x.id, x]));
    const f = a.body.fields;
    const sections: Section[] = [
      {
        heading: "Overview",
        rows: rows([
          ["Status", `${a.status} (${groupOf(a.kind, a.status)})`],
          ["Country", countryOf(a, byId)],
          ...Object.entries(f).filter(([k]) => k !== "Notes" && k !== "Country"),
        ]),
      },
    ];
    const linked = a.links.map((l) => s.targets.get(l)).filter(Boolean) as string[];
    if (linked.length) sections.push({ heading: "Linked records", list: linked });
    if (a.body.checklist.length)
      sections.push({ heading: "Checklist", list: a.body.checklist.map((c) => (c.done ? "[x] " : "[ ] ") + c.text) });
    if (a.body.recommenders.length)
      sections.push({
        heading: "Recommenders",
        list: a.body.recommenders.map((r) =>
          [r.name, r.invited && "invited " + niceDate(r.invited), r.submitted && "submitted " + niceDate(r.submitted)]
            .filter(Boolean)
            .join(" · "),
        ),
      });
    if (a.body.contacts.length)
      sections.push({
        heading: "Contact log",
        list: a.body.contacts.map((c) => `${niceDate(c.date)} · ${c.direction}${c.notes ? " · " + c.notes : ""}`),
      });
    for (const r of a.body.resources ?? [])
      sections.push(r.kind === "Link" ? { heading: r.title || "Link", text: r.value } : { heading: r.title || r.kind, text: r.value });
    if (f.Notes) sections.push({ heading: "Notes", text: f.Notes });
    sections.push(...common(id, s));
    return {
      title: `${academicTag(a)} · ${a.name}`,
      subtitle: a.kind === "PhD" ? f.Degree || "PhD" : a.kind,
      file: fileName(academicTag(a), a.name),
      sections: sections.filter((x) => x.text || x.list?.length || x.rows?.length),
    };
  }
  const drop = s.drops.find((x) => x.id === id);
  if (drop) {
    const earlier = s.drops
      .filter((x) => !x.deleted && x.id !== id && x.company.trim().toLowerCase() === drop.company.trim().toLowerCase())
      .sort((x, y) => y.dropped.localeCompare(x.dropped))
      .map((x) => `${niceDate(x.dropped)} · ${describe(x.cv, s.docs) || "No CV recorded"} · ${x.status}`);
    const sections: Section[] = [
      {
        heading: "CV drop",
        rows: rows([
          ["Status", drop.status],
          ["Dropped on", drop.dropped],
          ["CV sent", drop.cv ? describe(drop.cv, s.docs) : ""],
          ["Roles or teams", drop.interest],
          ["Where", drop.url],
          ["Company website", drop.website],
          ["Contact", drop.contact],
        ]),
      },
    ];
    if (drop.notes) sections.push({ heading: "Notes", text: drop.notes });
    if (earlier.length) sections.push({ heading: "Other drops at this company", list: earlier });
    sections.push(...common(id, s));
    return {
      title: `${dropTag(drop)} · CV drop`,
      subtitle: drop.company,
      file: fileName(dropTag(drop), drop.company, "CV-drop"),
      sections: sections.filter((x) => x.text || x.list?.length || x.rows?.length),
    };
  }
  return undefined;
}

/** The report as plain text, readable in any editor. */
export function asText(r: Report, made = new Date()) {
  const lines = [r.title, r.subtitle, "=".repeat(Math.max(r.title.length, r.subtitle.length)), ""];
  for (const s of r.sections) {
    lines.push(s.heading, "-".repeat(s.heading.length));
    if (s.rows) {
      const width = Math.max(...s.rows.map(([k]) => k.length));
      for (const [k, v] of s.rows) lines.push(`${(k + ":").padEnd(width + 2)}${v}`);
    }
    if (s.list) for (const item of s.list) lines.push("- " + item);
    if (s.text) lines.push(s.text);
    lines.push("");
  }
  lines.push(`Exported from ApplyTrack on ${niceDate(utcDay(made.toISOString()))}`);
  return lines.join("\n") + "\n";
}
