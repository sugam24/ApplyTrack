/* Email templates: placeholders, filling them from a record, and the links that
   open a new email in Gmail or the mail app. ApplyTrack never sends mail. */
import type { Job } from "./jobs";
import type { Academic } from "./Academics";

export type Category = { id: string; track: "professional" | "academic"; name: string; position?: number };
export type Template = {
  id: string;
  category: string;
  name: string;
  subject: string;
  body: string;
  follow_up?: number | null;
  position?: number;
};
export type Email = {
  id: string;
  target: string;
  sent: string;
  recipient: string;
  template: string;
  subject: string;
  body: string;
  /** Checksum of the CV file sent with it, or empty. */
  cv?: string;
};
export type SavedLink = {
  id: string;
  kind: "job" | "program";
  url: string;
  note: string;
  apply_by: string;
  added: string;
  record: string;
};
export type Outreach = { categories: Category[]; templates: Template[]; emails: Email[]; links: SavedLink[] };
export const noOutreach: Outreach = { categories: [], templates: [], emails: [], links: [] };

/** Built-in placeholders, in the order the insert menu shows them. */
export const placeholders: { key: string; label: string; from: string }[] = [
  { key: "first_name", label: "First name", from: "Professor or recruiter name" },
  { key: "last_name", label: "Last name", from: "Professor or recruiter name" },
  { key: "full_name", label: "Full name", from: "Professor or recruiter name" },
  { key: "company", label: "Company", from: "Job" },
  { key: "role", label: "Role", from: "Job" },
  { key: "job_id", label: "Job ID", from: "Job" },
  { key: "university", label: "University", from: "Linked university" },
  { key: "department", label: "Department", from: "Professor or program" },
  { key: "research_area", label: "Research area", from: "Professor's first research area" },
  { key: "program", label: "Program", from: "Program, or the professor's linked program" },
  { key: "intake", label: "Intake", from: "Program or professor" },
  { key: "my_name", label: "Your name", from: "Your details" },
  { key: "my_email", label: "Your email", from: "Your details" },
  { key: "my_phone", label: "Your phone", from: "Your details" },
  { key: "my_city", label: "Your city", from: "Your details" },
  { key: "my_website", label: "Your website", from: "Your details" },
  { key: "my_linkedin", label: "Your LinkedIn", from: "Your details" },
  { key: "my_github", label: "Your GitHub", from: "Your details" },
  { key: "my_scholar", label: "Your Google Scholar", from: "Your details" },
  { key: "my_orcid", label: "Your ORCID", from: "Your details" },
  { key: "my_portfolio", label: "Your portfolio", from: "Your details" },
  { key: "my_links", label: "Your links", from: "Your details, or your website, LinkedIn and GitHub in one line" },
];
/** Values the person types once on the Templates page. */
export const personal = [
  "my_name",
  "my_email",
  "my_phone",
  "my_city",
  "my_website",
  "my_linkedin",
  "my_github",
  "my_scholar",
  "my_orcid",
  "my_portfolio",
  "my_links",
];
/** Labels for the details form. */
export const personalLabels: Record<string, string> = {
  my_name: "Your name",
  my_email: "Your email",
  my_phone: "Your phone",
  my_city: "City and country",
  my_website: "Website",
  my_linkedin: "LinkedIn",
  my_github: "GitHub",
  my_scholar: "Google Scholar",
  my_orcid: "ORCID",
  my_portfolio: "Portfolio",
  my_links: "Links line (optional)",
};
/** The details that are web addresses. */
export const personalLinks = ["my_website", "my_linkedin", "my_github", "my_scholar", "my_orcid", "my_portfolio"];

const TOKEN = /\{([a-z][a-z0-9_]{0,39})\}/g;
export const keyOk = (k: string) => /^[a-z][a-z0-9_]{0,39}$/.test(k);

/** Every {placeholder} still in the text, once each. */
export function unfilled(...texts: string[]) {
  const found = new Set<string>();
  for (const t of texts) for (const m of t.matchAll(TOKEN)) found.add(m[1]);
  return [...found];
}

/** Replaces placeholders that have a value; the rest stay visible. */
export function fill(text: string, values: Record<string, string>) {
  return text.replace(TOKEN, (whole, key: string) => (values[key]?.trim() ? values[key].trim() : whole));
}

const TITLES = /^(prof(essor)?|dr|mr|mrs|ms|mx|sir|herr|frau|univ\.?-?prof|apl|pd|priv\.?-?doz|dr\.?-?ing|dipl\.?-?(ing|inf|math|phys))\.?$/i;
/** Parts of a degree that need their full stop, so "Phil" stays a name: Dr. rer. nat., Dr. med. */
const DEGREES = /^((rer|nat|med|phil|habil|jur|oec|pol|agr|h\.?c|techn)\.|habil)$/i;
const AFTER = /^(ph\.?d|m\.?d|[mb]\.?sc|d\.?sc|d\.?phil|mba|jr|sr|ii|iii|iv)\.?$/i;
/** Small words that belong to the last name when written in small letters: Anna von der Heide. */
const PARTICLES = /^(von|van|der|den|de|del|della|di|da|dos|du|la|le|ten|ter|zu|zur|vom|bin|ibn|al|el|af)$/;
/** "Prof. Dr. Jane Q. Doe, PhD" → Jane, Doe. "Doe, Jane" too. Titles and degrees are dropped. */
export function nameParts(full: string) {
  const groups = full
    .replace(/\(.*?\)/g, " ")
    .split(",")
    .map((g) => g.split(/\s+/).filter((w) => w && !TITLES.test(w) && !DEGREES.test(w)))
    .map((g) => g.filter((w, i) => !(AFTER.test(w) && (i > 0 || g.length === 1))))
    .filter((g) => g.length);
  if (!groups.length) return { first: "", last: "", full: "" };
  const [one, two] = groups;
  // "Doe, Jane": a last name alone before the comma. Otherwise what follows it is a place or a role.
  const words = two && (one.length === 1 || PARTICLES.test(one[0])) ? [...two, ...one] : one;
  const small = words.findIndex((w, i) => i > 0 && i < words.length - 1 && PARTICLES.test(w));
  const last = words.length > 1 ? (small > 0 ? words.slice(small).join(" ") : words[words.length - 1]) : "";
  return { first: words[0], last, full: words.join(" ") };
}

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
export const firstEmail = (text = "") => EMAIL.exec(text)?.[0] ?? "";

export type Context = { academics: Academic[]; mine: Record<string, string> };

/** Values for one record: a job, professor, program, scholarship or university. */
export function valuesFor(record: Job | Academic | undefined, ctx: Context): Record<string, string> {
  const values: Record<string, string> = { ...ctx.mine };
  // {my_links} falls back to the links typed one by one, in one line.
  if (!values.my_links?.trim())
    values.my_links = personalLinks.map((k) => values[k]?.trim()).filter(Boolean).join(" · ");
  if (!record) return values;
  const byId = new Map(ctx.academics.map((a) => [a.id, a]));
  if ("company" in record) {
    const recruiter = (record.details.recruiter ?? "").replace(EMAIL, "").replace(/[<>()]/g, " ").trim();
    const n = nameParts(recruiter);
    Object.assign(values, {
      company: record.company,
      role: record.title,
      job_id: record.details.jobId ?? "",
      first_name: n.first,
      last_name: n.last,
      full_name: n.full,
    });
    return values;
  }
  const f = record.body.fields;
  const linked = record.links.map((id) => byId.get(id)).filter(Boolean) as Academic[];
  const back = ctx.academics.filter((a) => a.links.includes(record.id));
  const uni = linked.find((a) => a.kind === "University");
  const program = record.kind === "PhD" ? record : [...linked, ...back].find((a) => a.kind === "PhD");
  if (record.kind === "Professor") {
    const n = nameParts(record.name);
    Object.assign(values, { first_name: n.first, last_name: n.last, full_name: n.full });
  }
  Object.assign(values, {
    university: record.kind === "University" ? record.name : uni?.name ?? "",
    department: f.Department ?? program?.body.fields.Department ?? "",
    research_area: (f["Research areas"] ?? "").split(/[;,\n]/)[0]?.trim() ?? "",
    program: program?.name ?? "",
    intake: f.Intake || program?.body.fields.Intake || "",
  });
  return values;
}

/** Who the email goes to, read from the record. */
export function recipientOf(record: Job | Academic | undefined) {
  if (!record) return "";
  if ("company" in record) return firstEmail(record.details.recruiter) || firstEmail(record.details.notes);
  return firstEmail(record.body.fields["Email addresses"]);
}

/* ---------- opening a new email ---------- */

/** Links longer than this may be cut off or refused, so the body is copied instead.
   Browsers accept far longer addresses, but Google's servers refuse very long
   requests; 8,000 characters leaves room. Mail apps vary more, so mailto stays short. */
export const GMAIL_LIMIT = 8000;
export const MAILTO_LIMIT = 2000;

const enc = (s: string) => encodeURIComponent(s);

export function gmailLink(to: string, subject: string, body: string) {
  return (
    "https://mail.google.com/mail/?view=cm&fs=1" +
    (to ? "&to=" + enc(to) : "") +
    "&su=" +
    enc(subject) +
    (body ? "&body=" + enc(body) : "")
  );
}
export function mailtoLink(to: string, subject: string, body: string) {
  const query = ["subject=" + enc(subject), ...(body ? ["body=" + enc(body.replace(/\r?\n/g, "\r\n"))] : [])].join("&");
  return "mailto:" + to.split(/[,;\s]+/).filter(Boolean).map(enc).join(",") + "?" + query;
}

/** The link to open, and whether the body had to be left out to fit. */
export function linkFor(app: "gmail" | "mail", to: string, subject: string, body: string) {
  const make = app === "gmail" ? gmailLink : mailtoLink;
  const limit = app === "gmail" ? GMAIL_LIMIT : MAILTO_LIMIT;
  const full = make(to, subject, body);
  if (full.length <= limit) return { url: full, copied: false };
  return { url: make(to, subject, ""), copied: true };
}

/** The status a record moves to once the first email is sent, if it should move. */
export function nextStatus(record: Job | Academic): string {
  if ("company" in record) return ["Saved", "Preparing"].includes(record.status) ? "Applied" : "";
  if (record.kind === "Professor") {
    if (["Shortlisted", "Researching", "Ready"].includes(record.status)) return "Contacted";
    if (["Contacted", "Awaiting response"].includes(record.status)) return "Follow-up sent";
  }
  return "";
}
