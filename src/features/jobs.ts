import Papa from "papaparse";
export const fields: Record<string, string> = {
  jobId: "Job ID",
  url: "Posting URL",
  website: "Company website",
  location: "Location",
  country: "Country",
  arrangement: "Remote arrangement",
  employment: "Employment type",
  salary: "Salary range",
  currency: "Currency",
  sponsorship: "Sponsorship",
  source: "Source",
  recruiter: "Recruiter",
  referral: "Referral",
  cv: "CV sent",
  cover: "Cover letter",
  deadline: "Deadline",
  followUp: "Follow-up",
  priority: "Priority",
  tags: "Keywords",
  description: "Description",
  notes: "Notes",
};
export const columns: Record<string, string> = {
  company: "Company",
  title: "Role",
  status: "Status",
  date: "Applied on",
  ...fields,
};
export type Draft = {
  company: string;
  title: string;
  status: string;
  date: string;
  details: Record<string, string>;
};
export type Job = Draft & {
  id: string;
  deleted: boolean;
  history: string[];
  /** Permanent number shown as J1, J2… */
  serial?: number;
};
export const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
export function posting(raw: string) {
  try {
    const url = new URL(raw);
    if (
      !["https:", "http:"].includes(url.protocol) ||
      url.password ||
      url.username
    )
      return "";
    for (const k of [...url.searchParams.keys()])
      if (/^(utm_.*|ref|source|gh_src|trk|fbclid|gclid)$/i.test(k))
        url.searchParams.delete(k);
    url.searchParams.sort();
    return (
      url.host.replace(/^www\./, "") +
      url.pathname.replace(/\/+$/, "") +
      url.search +
      (url.hash.startsWith("#/") ? url.hash : "")
    );
  } catch {
    return "";
  }
}

export function indexJobs(existing: Draft[]) {
  const ids = new Map<string, Draft>(),
    urls = new Map<string, Draft>(),
    titles = new Map<string, Draft>();
  function scan(job: Draft) {
    const company = norm(job.company);
    const id =
      job.details.jobId && JSON.stringify([company, norm(job.details.jobId)]);
    const url = job.details.url && posting(job.details.url);
    const title = JSON.stringify([
      company,
      norm(job.title).replace(/[^\p{L}\p{N}]+/gu, " "),
    ]);
    const previous = (id && ids.get(id)) || (url && urls.get(url));
    const similar = titles.get(title);
    if (id) ids.set(id, job);
    if (url) urls.set(url, job);
    titles.set(title, job);
    if (previous)
      return {
        duplicate: true,
        text:
          "Matching " +
          (id &&
          norm(previous.company) === company &&
          norm(previous.details.jobId || "") === norm(job.details.jobId)
            ? "job ID"
            : "posting URL") +
          " · " +
          previous.company +
          " — " +
          previous.title,
      };
    return {
      duplicate: false,
      text: similar ? "Similar role at this company · " + similar.title : "",
    };
  }
  existing.forEach(scan);
  return scan;
}

export function validate(d: Draft) {
  if (!d.company || !d.title) return "Company and role required";
  if (d.company.length > 250 || d.title.length > 250)
    return "Company or role exceeds 250 characters";
  if (!stages.includes(d.status)) return "Unknown status";
  if (d.details.url && !posting(d.details.url))
    return "Use an HTTP or HTTPS posting URL";
  if (d.details.website && !posting(d.details.website))
    return "Use an HTTP or HTTPS company website, such as https://example.com";
  if (Object.values(d.details).some((v) => v.length > 50000))
    return "Detail exceeds 50,000 characters";
  // A deadline may carry a time and zone: "2027-01-15 23:59 America/New_York".
  const deadline = d.details.deadline;
  if (deadline && !/^\d{4}-\d\d-\d\d( \d\d:\d\d [A-Za-z_]+(\/[A-Za-z0-9_+-]+)*)?$/.test(deadline))
    return "Use valid YYYY-MM-DD dates";
  for (const date of [d.date, deadline?.slice(0, 10), d.details.followUp]) {
    if (
      date &&
      (!/^\d{4}-\d\d-\d\d$/.test(date) ||
        !Number.isFinite(Date.parse(date)) ||
        new Date(date).toISOString().slice(0, 10) !== date)
    )
      return "Use valid YYYY-MM-DD dates";
  }
  return "";
}

export function readCsv(text: string) {
  const parsed = Papa.parse<string[]>(text, {
    skipEmptyLines: "greedy",
    delimitersToGuess: [",", ";", "\t"],
  });
  if (parsed.errors.length || parsed.data.length < 2)
    throw Error("Choose a CSV with headers and at least one complete record.");
  const [headers, ...rows] = parsed.data;
  if (
    rows.length > 10000 ||
    headers.length > 100 ||
    rows.some((r) => r.length !== headers.length)
  )
    throw Error(
      "Use up to 10,000 rows and 100 columns with consistent column counts.",
    );
  const mapping: Record<string, number> = {};
  for (const key of Object.keys(columns)) {
    mapping[key] = headers.findIndex((h) =>
      [
        key,
        columns[key],
        ...(key === "title"
          ? ["job title"]
          : key === "company"
            ? ["employer"]
            : []),
      ]
        .map(norm)
        .includes(norm(h)),
    );
  }
  return { headers, rows, mapping };
}
export function mapped(row: string[], mapping: Record<string, number>): Draft {
  const get = (k: string) => row[mapping[k]]?.trim() || "";
  const status = get("status");
  return {
    company: get("company"),
    title: get("title"),
    status: stages.find((s) => norm(s) === norm(status)) || status || "Saved",
    date: get("date"),
    details: Object.fromEntries(
      Object.keys(fields)
        .filter((k) => get(k))
        .map((k) => [k, get(k)]),
    ),
  };
}
/** Attached files are written by name; the file itself stays in Documents. */
export function writeCsv(jobs: Draft[], name: (value: string) => string = (v) => v) {
  return Papa.unparse(
    [
      Object.values(columns),
      ...jobs.map((j) => [
        j.company,
        j.title,
        j.status,
        j.date,
        ...Object.keys(fields).map((k) => name(j.details[k] || "")),
      ]),
    ],
    { escapeFormulae: /^[\s]*[=+@\-\t\r]/ },
  );
}
export const stages = [
  "Saved",
  "Preparing",
  "Applied",
  "Under review",
  "Screening",
  "Assessment",
  "Interview",
  "Final interview",
  "Offer",
  "Accepted",
  "Declined",
  "Rejected",
  "Withdrawn",
  "No response",
  "Expired",
];
