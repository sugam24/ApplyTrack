import { useEffect, useMemo, useRef, useState } from "react";
import {
  BriefcaseBusiness,
  CalendarPlus,
  Download,
  FileUp,
  Globe,
  Inbox,
  Mail,
  Pencil,
  Plus,
  Search,
  Trash2,
  ArrowDown,
  ArrowUp,
} from "lucide-react";
import {
  fields,
  indexJobs,
  norm,
  validate,
  stages,
  type Draft,
  type Job,
} from "./jobs";
import Attach, { choiceValue, describe, parseChoice, type Choice } from "./Attach";
import { encode, type Doc } from "./Vault";
import {
  countryChoices,
  QUIET_DAYS,
  groupOf,
  groupHints,
  groups,
  historyDate,
  jobTag,
  lastUpdate,
  quietDays,
  type Group,
} from "./status";
import {
  GroupBadge,
  LinkOut,
  StatusSelect,
  Tag,
  groupColor,
  useApp,
  webAddress,
  type Preset,
} from "../app/context";
import {
  Chips,
  DateField,
  Field,
  Menu,
  Modal,
  Select,
  niceDate,
  opts,
  todayIso,
} from "../ui/controls";
import { blank } from "./Planner";
import { day } from "./schedule";
import { LocalTime } from "../ui/localtime";
import { placeOfJob } from "./places";
import LinkFill, { type Fetched } from "./LinkFill";
import { DeadlineField, When } from "../ui/when";
import { versionLabel } from "./cvs";
import { EmailLog } from "./EmailLog";
import { Approx } from "./Approx";
import type { SavedLink } from "./mail";
import { ProTabs } from "./Drops";
import { KeywordSearch, matchKeywords, noKeywords, since, useRemembered, type Keywords } from "../ui/filters";

type Sort = { key: string; up: boolean };
const sorters: Record<string, (a: Job, b: Job) => number> = {
  tag: (a, b) => (a.serial ?? 0) - (b.serial ?? 0),
  company: (a, b) => a.company.localeCompare(b.company),
  role: (a, b) => a.title.localeCompare(b.title),
  status: (a, b) => stages.indexOf(a.status) - stages.indexOf(b.status),
  applied: (a, b) => (a.date || "").localeCompare(b.date || ""),
  updated: (a, b) => lastUpdate(a).localeCompare(lastUpdate(b)),
};

/** Websites people already saved, by company. */
export function companySites(jobs: Job[]) {
  const sites = new Map<string, string>();
  for (const j of jobs)
    if (j.details.website && !sites.has(norm(j.company)))
      sites.set(norm(j.company), j.details.website);
  return sites;
}

export default function JobsPage({ preset }: { preset: Preset }) {
  const app = useApp();
  const { jobs, busy, now } = app;
  const active = jobs.filter((j) => !j.deleted);
  const [filters, setFilter] = useRemembered(
    "jobs",
    { kw: noKeywords as Keywords, group: "", country: "" },
    {
      kw: preset.query ? { ...noKeywords, text: preset.query } : undefined,
      group: preset.group,
      country: preset.country,
    },
  );
  const { kw, group, country } = filters;
  const setGroup = (v: string) => setFilter("group", v);
  const setCountry = (v: string) => setFilter("country", v);
  const search = (text: string) => setFilter("kw", { ...kw, terms: [], text });
  const usedCountries = [...new Set(active.map((j) => j.details.country).filter(Boolean))].sort();
  const [sort, setSort] = useState<Sort>(() => {
    try {
      return JSON.parse(localStorage.getItem("jobSort") || "") as Sort;
    } catch {
      return { key: "tag", up: false };
    }
  });
  const [selected, pick] = useState<string[]>([]);
  const [limit, show] = useState(100);
  useEffect(() => {
    pick([]);
    show(100);
  }, [kw, group, country]);
  const sites = companySites(active);
  const searched = active.filter(
    (j) =>
      (!country || j.details.country === country) &&
      matchKeywords(kw, [jobTag(j), j.company, j.title, j.status, ...Object.values(j.details)].join(" ")),
  );
  const count = (g: string) =>
    searched.filter((j) =>
      g === "quiet" ? quietDays(j, now) : !g || groupOf("Job", j.status) === g,
    ).length;
  const shown = searched.filter((j) =>
    group === "quiet"
      ? quietDays(j, now)
      : !group || groupOf("Job", j.status) === group,
  );
  shown.sort(sorters[sort.key] ?? sorters.tag);
  if (!sort.up) shown.reverse();
  function sortBy(key: string) {
    const next = { key, up: sort.key === key ? !sort.up : key === "company" || key === "role" };
    setSort(next);
    localStorage.setItem("jobSort", JSON.stringify(next));
  }
  const head = (key: string, label: string) => (
    <th className={key === "updated" ? "updated" : undefined} aria-sort={sort.key === key ? (sort.up ? "ascending" : "descending") : undefined}>
      <button type="button" className="sorter" onClick={() => sortBy(key)}>
        {label}
        {sort.key === key && (sort.up ? <ArrowUp /> : <ArrowDown />)}
      </button>
    </th>
  );
  const visible = shown.slice(0, limit);
  const all = visible.length > 0 && visible.every((j) => selected.includes(j.id));
  const [bulk, setBulk] = useState("");
  return (
    <>
      <div className="toolbar">
        <ProTabs />
        <KeywordSearch
          label="Search jobs"
          placeholder="Search company, role, tag or notes · Enter adds another keyword"
          value={kw}
          onChange={(k) => setFilter("kw", k)}
        />
        <button disabled={busy} onClick={() => app.addFromLink("job")}>
          <Globe /> Add from link
        </button>
        <button id="add-record" className="primary" disabled={busy} onClick={() => app.editJob()}>
          <Plus /> Add job
        </button>
        <button disabled={busy} onClick={() => app.editDrop({})}>
          <FileUp /> Drop a CV
        </button>
      </div>
      <div className="filterrow">
        <Chips
          label="Filter by status"
          value={group}
          onChange={setGroup}
          options={[
            { value: "", label: "All", count: count("") },
            ...groups.map((g) => ({
              value: g,
              label: g,
              count: count(g),
              color: groupColor[g],
              hint: groupHints[g],
            })),
            {
              value: "quiet",
              label: `Waiting ${QUIET_DAYS}+ days`,
              count: count("quiet"),
              color: "var(--g-noreply)",
              hint: "Sent, still in progress, and nothing has changed for a month",
            },
          ]}
        />
        <div className="selects">
          <Select
            compact
            label="Country"
            value={country}
            onChange={setCountry}
            options={[
              { value: "", label: "All countries" },
              ...opts(countryChoices(usedCountries, country)),
            ]}
          />
        </div>
      </div>
      {selected.length > 0 && (
        <div className="bulkbar" role="region" aria-label="Selected jobs">
          <b>{selected.length} selected</b>
          <Select
            label="New status for selected jobs"
            value={bulk}
            placeholder="Set status…"
            options={stages.map((s) => ({
              value: s,
              label: s,
              group: groupOf("Job", s),
              dot: groupColor[groupOf("Job", s)],
            }))}
            onChange={async (s) => {
              setBulk(s);
              if (await app.bulkStatus(selected, s)) pick([]);
              setBulk("");
            }}
          />
          <button
            disabled={busy}
            onClick={() => {
              void app.trashJobs(active.filter((j) => selected.includes(j.id)), true);
              pick([]);
            }}
          >
            <Trash2 /> Move to trash
          </button>
          <button disabled={busy} onClick={() => app.writeEmail(selected)}>
            <Mail /> Write emails, one by one
          </button>
          <button onClick={() => pick([])}>Clear selection</button>
        </div>
      )}
      {shown.length ? (
        <div className="tablewrap">
          <table className="records">
            <thead>
              <tr>
                <th className="check">
                  <input
                    type="checkbox"
                    aria-label="Select all shown jobs"
                    checked={all}
                    onChange={(e) => pick(e.target.checked ? visible.map((j) => j.id) : [])}
                  />
                </th>
                {head("tag", "Tag")}
                {head("company", "Company")}
                {head("role", "Role")}
                {head("status", "Status")}
                {head("applied", "Applied")}
                {head("updated", "Updated")}
                <th className="actions">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visible.map((j) => {
                const quiet = quietDays(j, now);
                const site = j.details.website || sites.get(norm(j.company));
                return (
                  <tr key={j.id} onClick={() => app.openRecord(j.id)} className="clickable">
                    <td className="check" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        aria-label={`Select ${j.company} · ${j.title}`}
                        checked={selected.includes(j.id)}
                        onChange={(e) =>
                          pick(
                            e.target.checked
                              ? [...selected, j.id]
                              : selected.filter((id) => id !== j.id),
                          )
                        }
                      />
                    </td>
                    <td>
                      <Tag value={jobTag(j)} track="professional" />
                    </td>
                    <td>
                      <div className="cellmain">
                        <b>{j.company}</b>
                        {site && <LinkOut url={site}><Globe /></LinkOut>}
                      </div>
                      {(j.details.location || j.details.country) && (
                        <small>{[j.details.location, j.details.country].filter((x, i, all) => x && all.indexOf(x) === i).join(", ")}</small>
                      )}
                    </td>
                    <td>
                      <div className="cellmain">{j.title}</div>
                      {j.details.employment && <small>{j.details.employment}</small>}
                    </td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <StatusSelect
                        kind="Job"
                        label={"Status for " + j.title}
                        value={j.status}
                        disabled={busy}
                        onChange={(s) => app.setJobStatus(j, s)}
                      />
                      {quiet > 0 && <small className="warn">No change for {quiet} days</small>}
                    </td>
                    <td className="nowrap">
                      {j.date ? niceDate(j.date) : "—"}
                      {j.date && <small className="since">{since(j.date, now)}</small>}
                    </td>
                    <td className="nowrap muted updated">{lastUpdate(j) ? niceDate(lastUpdate(j)) : "—"}</td>
                    <td className="actions" onClick={(e) => e.stopPropagation()}>
                      <Menu
                        label={"Actions for " + j.company + " · " + j.title}
                        disabled={busy}
                        items={[
                          { label: "Open", onClick: () => app.openRecord(j.id) },
                          { label: "Edit", onClick: () => app.editJob(j) },
                          {
                            label: "Schedule interview or follow-up",
                            onClick: () =>
                              app.schedule(
                                blank(todayIso(), "", {
                                  target: j.id,
                                  title: "Follow up · " + j.company,
                                }),
                              ),
                          },
                          {
                            label: "Mark as no reply",
                            hidden: groupOf("Job", j.status) !== "In progress",
                            onClick: () => app.setJobStatus(j, "No response"),
                          },
                          { label: "Move to trash", danger: true, onClick: () => app.trashJob(j, true) },
                        ]}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {shown.length > limit && (
            <button className="more" onClick={() => show(limit + 100)}>
              Show more · {limit} of {shown.length}
            </button>
          )}
        </div>
      ) : (
        <div className="empty">
          <BriefcaseBusiness />
          <h2>{active.length ? "No matching jobs" : "No jobs yet"}</h2>
          {active.length ? (
            <button
              onClick={() => {
                search("");
                setGroup("");
                setCountry("");
              }}
            >
              Clear filters
            </button>
          ) : (
            <p>Add the first role you applied for. Press Ctrl + N any time.</p>
          )}
        </div>
      )}
    </>
  );
}

/* ---------- job details panel ---------- */

export function JobPanel({ job, onClose }: { job: Job; onClose: () => void }) {
  const app = useApp();
  const { docs, plan, busy, now } = app;
  const quiet = quietDays(job, now);
  const site = job.details.website || companySites(app.jobs).get(norm(job.company));
  const linkedDocs = docs.filter((d) => d.links.includes(job.id));
  const tasks = plan.tasks.filter((t) => t.target === job.id);
  const d = job.details;
  const facts: [string, string][] = (
    [
      ["Applied", job.date ? niceDate(job.date) : ""],
      ["Location", d.location],
      ["Country", d.country],
      ["Work style", d.arrangement],
      ["Employment", d.employment],
      ["Salary", [d.salary, d.currency].filter(Boolean).join(" ")],
      ["Deadline", d.deadline ? "deadline" : ""],
      ["Follow-up", d.followUp ? niceDate(d.followUp) : ""],
      ["Source", d.source],
      ["Referral", d.referral],
      ["Recruiter", d.recruiter],
      ["Sponsorship", d.sponsorship],
      ["Priority", d.priority],
      ["Job ID", d.jobId],
      ["Keywords", d.tags],
    ] as [string, string][]
  ).filter(([, v]) => v);
  const cv = d.cv ? docs.find((x) => "doc:" + x.digest === d.cv) : undefined;
  const cover = d.cover?.startsWith("doc:")
    ? docs.find((x) => "doc:" + x.digest === d.cover)
    : undefined;
  return (
    <div className="panelbody">
      <div className="panelhead">
        <Tag value={jobTag(job)} track="professional" />
        <div>
          <h3>{job.title}</h3>
          <p>
            {job.company}
            {site && (
              <>
                {" · "}
                <LinkOut url={site} />
              </>
            )}
          </p>
        </div>
      </div>
      {!job.deleted && <JobTime job={job} />}
      <div className="panelactions">
        {job.deleted ? (
          <GroupBadge kind="Job" status={job.status} />
        ) : (
          <StatusSelect
            kind="Job"
            label={"Status for " + job.title}
            value={job.status}
            disabled={busy}
            onChange={(s) => app.setJobStatus(job, s)}
          />
        )}
        {!job.deleted && (
          <>
            <button disabled={busy} onClick={() => { onClose(); app.editJob(job); }}>
              <Pencil /> Edit
            </button>
            <button className="primary" disabled={busy} onClick={() => app.writeEmail([job.id])}>
              <Mail /> Write email
            </button>
            <button
              disabled={busy}
              onClick={() =>
                app.schedule(blank(todayIso(), "", { target: job.id, title: "Follow up · " + job.company }))
              }
            >
              <CalendarPlus /> Schedule
            </button>
            <Menu
              label="Export"
              text="Export"
              icon={<Download />}
              items={[
                { label: "Text file (.txt)", onClick: () => app.exportRecord(job.id, "text") },
                { label: "PDF (opens the print window)", onClick: () => app.exportRecord(job.id, "pdf") },
              ]}
            />
          </>
        )}
        <button
          disabled={busy}
          className={job.deleted ? "" : "danger ghosted"}
          onClick={() => {
            app.trashJob(job, !job.deleted);
            onClose();
          }}
        >
          {job.deleted ? "Restore" : <><Trash2 /> Trash</>}
        </button>
        {job.deleted && (
          <button className="danger" disabled={busy} onClick={() => app.purge(job.id, job.company + " · " + job.title)}>
            Delete forever
          </button>
        )}
      </div>
      {quiet > 0 && (
        <div className="callout warn">
          Nothing has changed for {quiet} days. If they never answered, mark it so it counts as no reply.
          <button disabled={busy} onClick={() => app.setJobStatus(job, "No response")}>
            Mark as no reply
          </button>
        </div>
      )}
      {d.url && (
        <p className="row">
          <span className="k">Posting</span> <LinkOut url={d.url} />
        </p>
      )}
      {facts.length > 0 && (
        <dl className="facts">
          {facts.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>
                {k === "Deadline" ? <When value={d.deadline} /> : v}
                {k === "Salary" && <Approx text={v} hint={d.currency} />}
              </dd>
            </div>
          ))}
        </dl>
      )}
      <h4>What you sent</h4>
      <ul className="doclist">
        <li>
          <span className="k">CV</span>
          {cv ? (
            <span>
              <button className="link" onClick={() => app.view(cv)}>{cv.filename}</button>
              {versionLabel(app.cvs, cv.digest) && <small className="muted"> · {versionLabel(app.cvs, cv.digest)}</small>}
            </span>
          ) : d.cv ? (
            describe(d.cv, docs)
          ) : (
            <span className="muted">Not recorded</span>
          )}
        </li>
        <li>
          <span className="k">Cover letter</span>
          {cover ? (
            <button className="link" onClick={() => app.view(cover)}>{cover.filename}</button>
          ) : d.cover ? (
            <details>
              <summary>Written letter</summary>
              <p className="prose">{d.cover}</p>
            </details>
          ) : (
            <span className="muted">Not recorded</span>
          )}
        </li>
        {linkedDocs
          .filter((x) => x !== cv && x !== cover)
          .map((x) => (
            <li key={x.digest}>
              <span className="k">{x.category}</span>
              <button className="link" onClick={() => app.view(x)}>{x.filename}</button>
            </li>
          ))}
      </ul>
      {(d.description || d.notes) && (
        <>
          <h4>Notes</h4>
          {d.notes && <p className="prose">{d.notes}</p>}
          {d.description && (
            <details>
              <summary>Job description</summary>
              <p className="prose">{d.description}</p>
            </details>
          )}
        </>
      )}
      {tasks.length > 0 && (
        <>
          <h4>In the calendar</h4>
          <ul className="timeline">
            {tasks.map((t) => (
              <li key={t.id}>
                <time>{niceDate(day(t.due))}</time>
                <span>
                  {t.kind} · {t.title}
                  {plan.marks[t.id] === "done" && " · done"}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      <EmailLog target={job.id} />
      <h4>History</h4>
      <ul className="timeline">
        {job.history.map((h, i) => {
          const date = historyDate(h);
          const text = h.replace(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d UTC · /, "");
          return (
            <li key={i}>
              {date && <time>{niceDate(date)}</time>}
              <span>{text}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Shown when the job has a place; a remote job has no local time. */
function JobTime({ job }: { job: Job }) {
  const place = placeOfJob(job);
  return place && "zone" in place ? <LocalTime place={place} /> : null;
}

/* ---------- add and edit ---------- */

const choices: Record<string, string[]> = {
  arrangement: ["On-site", "Hybrid", "Remote"],
  employment: ["Full-time", "Part-time", "Internship", "Contract", "Freelance", "Temporary"],
  priority: ["High", "Normal", "Low"],
  sponsorship: ["Not needed", "Needed", "Offered", "Not offered", "Unknown"],
};
const withCurrent = (list: string[], v?: string) =>
  v && !list.includes(v) ? [...list, v] : list;

export function JobForm({
  open,
  job,
  company: presetCompany,
  title: presetTitle,
  link,
  onClose,
  save,
}: {
  open: boolean;
  job?: Job;
  company?: string;
  /** A role title already known, such as one found on a watched job list. */
  title?: string;
  /** Start from a link: read it right away when it holds an address. */
  link?: SavedLink;
  onClose: () => void;
  save: (
    draft: Draft,
    id: string | undefined,
    uploads: { field: string; filename: string; encoded: string }[],
  ) => Promise<boolean>;
}) {
  const app = useApp();
  const { busy, native, docs, jobs } = app;
  const [status, setStatus] = useState(job?.status ?? "Applied");
  const [country, setCountry] = useState(job?.details.country ?? "");
  const [sel, setSel] = useState<Record<string, string>>({});
  const [warning, warn] = useState("");
  const [problem, report] = useState("");
  const [hint, suggest] = useState("");
  const [round, reset] = useState(0);
  /** After "Save and add another": nothing of the first job, its link included, carries over. */
  const [next, setNext] = useState(false);
  const [deadline, setDeadline] = useState(job?.details.deadline ?? "");
  const advert = useRef<Fetched | null>(null);
  const files = useRef<Record<string, Choice>>({});
  const form = useRef<HTMLFormElement>(null);
  const website = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!open) return;
    setStatus(job?.status ?? "Applied");
    setCountry(job?.details.country ?? "");
    setDeadline(job?.details.deadline ?? "");
    advert.current = null;
    setNext(false);
    setSel(Object.fromEntries(Object.keys(choices).map((k) => [k, job?.details[k] ?? ""])));
    files.current = { cv: parseChoice(job?.details.cv), cover: parseChoice(job?.details.cover) };
    warn("");
    report("");
    suggest("");
    reset((n) => n + 1);
  }, [open, job]);
  const active = jobs.filter((j) => !j.deleted);
  const sites = useMemo(() => companySites(active), [active]);
  const companies = [...new Map(active.map((j) => [norm(j.company), j.company])).values()];
  const startCompany = job?.company ?? presetCompany ?? "";
  const input = (k: string) => form.current?.elements.namedItem(k) as HTMLInputElement | HTMLTextAreaElement | null;
  function current() {
    const now: Record<string, string> = {};
    for (const k of ["title", "company", "location", "jobId", "website", "salary", "currency"]) now[k] = input(k)?.value ?? "";
    return { ...now, country, deadline, arrangement: sel.arrangement ?? "", employment: sel.employment ?? "" };
  }
  function fillFrom(values: Record<string, string>, found: Fetched) {
    for (const [k, v] of Object.entries(values)) {
      const el = input(k);
      // Only ticked values arrive here, and a filled field is ticked only on purpose.
      if (el && "value" in el) el.value = v;
    }
    const pick = (list: string[], v?: string) =>
      v ? list.find((c) => c.toLowerCase().replace(/[^a-z]/g, "") === v.toLowerCase().replace(/[^a-z]/g, "")) ?? v : "";
    const nextSel = { ...sel };
    if (values.arrangement) nextSel.arrangement = pick(choices.arrangement, values.arrangement);
    if (values.employment) nextSel.employment = pick(choices.employment, values.employment);
    setSel(nextSel);
    if (values.country) setCountry(pick(app.countries, values.country));
    if (values.deadline) setDeadline(values.deadline);
    const url = input("url");
    if (url && !url.value.trim()) url.value = found.url;
    const description = input("description");
    if (description && !description.value.trim() && found.text) description.value = found.text.slice(0, 50000);
    if (found.text) advert.current = found;
    form.current?.dispatchEvent(new Event("change", { bubbles: true }));
  }
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const field = (k: string) => String(data.get(k) ?? "").trim();
    const another = (e.nativeEvent as SubmitEvent).submitter?.id === "another";
    const draft: Draft = {
      company: field("company"),
      title: field("title"),
      status,
      date: ["Saved", "Preparing"].includes(status) ? "" : field("date"),
      details: {},
    };
    for (const k of Object.keys(fields)) {
      if (k === "cv" || k === "cover") continue;
      let v = k === "country" ? country : k in choices ? sel[k] ?? "" : field(k);
      if (k === "url" || k === "website") v = webAddress(v);
      if (v) draft.details[k] = v;
    }
    const uploads: { field: string; filename: string; encoded: string }[] = [];
    for (const k of ["cv", "cover"]) {
      const c = files.current[k] ?? { mode: "none" };
      if (c.mode === "file") {
        if (native) uploads.push({ field: k, filename: c.file.name, encoded: await encode(c.file) });
        else draft.details[k] = c.file.name;
      } else if (choiceValue(c)) draft.details[k] = choiceValue(c);
    }
    if (advert.current?.text && native) {
      const name = ("Advert - " + draft.company + " - " + draft.title).replace(/[^\p{L}\p{N} ._-]+/gu, " ").replace(/\s+/g, " ").slice(0, 100);
      const bytes = new TextEncoder().encode(advert.current.url + "\n\n" + advert.current.text);
      let binary = "";
      bytes.forEach((b) => (binary += String.fromCharCode(b)));
      uploads.push({ field: "advert", filename: name + ".txt", encoded: btoa(binary) });
    }
    const err = validate(draft);
    if (err) {
      report(err);
      return;
    }
    const match = indexJobs(active.filter((j) => j.id !== job?.id))(draft);
    if (match.duplicate && warning !== match.text) {
      warn(match.text);
      return;
    }
    if (!(await save(draft, job?.id, uploads))) return;
    if (another) {
      files.current = {};
      advert.current = null;
      setNext(true);
      setDeadline("");
      report("");
      setStatus("Applied");
      setCountry("");
      setSel({});
      warn("");
      suggest("");
      reset((n) => n + 1);
      form.current?.closest("dialog")?.querySelector(".modalbody")?.scrollTo?.(0, 0);
    } else onClose();
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      wide
      formKey={round}
      title={job ? `Edit ${jobTag(job)} · ${job.company}` : "Add job"}
      label={job ? "Edit job" : "Add job"}
    >
      <form
        ref={form}
        key={round}
        className="recordform"
        onSubmit={submit}
        onChange={(e) => {
          const data = new FormData(e.currentTarget);
          const role = norm(String(data.get("title") ?? ""));
          const employer = norm(String(data.get("company") ?? ""));
          const similar = active.find(
            (j) =>
              j.id !== job?.id &&
              norm(j.company) === employer &&
              role.length >= 3 &&
              (norm(j.title).includes(role) || role.includes(norm(j.title))),
          );
          suggest(similar ? `You already have ${jobTag(similar)} · ${similar.title} (${similar.status}) here.` : "");
          warn("");
          report("");
        }}
      >
        {(!job || link) && (
          <LinkFill
            kind="job"
            url={next ? "" : link?.url || job?.details.url}
            auto={!next && !!link?.url}
            current={current}
            onFill={fillFrom}
          />
        )}
        <section className="formsec">
          <h3>Role</h3>
          <div className="grid">
            <Field label="Company">
              <input
                name="company"
                list="known-companies"
                defaultValue={startCompany}
                maxLength={250}
                required
                pattern=".*\S.*"
                autoFocus
                onBlur={(e) => {
                  const known = sites.get(norm(e.target.value));
                  if (known && website.current && !website.current.value) website.current.value = known;
                }}
              />
            </Field>
            <Field label="Role">
              <input name="title" defaultValue={job?.title ?? (next ? "" : presetTitle)} maxLength={250} required pattern=".*\S.*" />
            </Field>
            <Field label="Status">
              <Select
                value={status}
                options={stages.map((s) => ({
                  value: s,
                  label: s,
                  group: groupOf("Job", s),
                  dot: groupColor[groupOf("Job", s) as Group],
                }))}
                onChange={setStatus}
                searchable={false}
              />
            </Field>
            {!["Saved", "Preparing"].includes(status) && (
              <Field label="Applied on">
                {job && !job.date && !["Saved", "Preparing"].includes(job.status) ? (
                  // Sent, but the day was never recorded: it stays empty until you give one.
                  <DateField name="date" value="" placeholder="Not recorded" />
                ) : (
                  <DateField name="date" value={job?.date || todayIso()} clearable={false} />
                )}
              </Field>
            )}
            <Field label="Location">
              <input name="location" defaultValue={job?.details.location} placeholder="City, or Remote" />
            </Field>
            <Field label="Country" hint="Add more countries in Settings">
              <Select
                value={country}
                placeholder="Choose a country"
                options={[{ value: "", label: "Not set" }, ...opts(countryChoices(app.countries, country))]}
                onChange={setCountry}
              />
            </Field>
            <Field label="Work style">
              <Select
                value={sel.arrangement ?? ""}
                placeholder="Not set"
                options={[{ value: "", label: "Not set" }, ...opts(withCurrent(choices.arrangement, job?.details.arrangement))]}
                onChange={(v) => setSel({ ...sel, arrangement: v })}
              />
            </Field>
          </div>
          <datalist id="known-companies">
            {companies.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </section>
        <section className="formsec">
          <h3>Links</h3>
          <div className="grid">
            <Field label="Posting URL" hint="The job advert">
              <input name="url" defaultValue={job?.details.url} placeholder="https://…" />
            </Field>
            <Field label="Company website" hint="Filled in for companies you already track">
              <input
                ref={website}
                name="website"
                defaultValue={job?.details.website ?? sites.get(norm(startCompany)) ?? ""}
                placeholder="example.com"
              />
            </Field>
            <Field label="Job ID">
              <input name="jobId" defaultValue={job?.details.jobId} />
            </Field>
          </div>
        </section>
        <section className="formsec">
          <h3>What you sent</h3>
          <div className="attachments">
            <Attach
              field="cv"
              label="CV sent"
              category="CV"
              docs={docs}
              native={native}
              initial={job?.details.cv}
              allowText={false}
              view={app.view}
              library={app.cvs}
              onChange={(c) => (files.current.cv = c)}
            />
            <Attach
              field="cover"
              label="Cover letter"
              category="Cover letter"
              docs={docs}
              native={native}
              initial={job?.details.cover}
              allowText
              view={app.view}
              onChange={(c) => (files.current.cover = c)}
            />
          </div>
        </section>
        <section className="formsec">
          <h3>Details</h3>
          <div className="grid">
            <Field label="Employment type">
              <Select
                value={sel.employment ?? ""}
                options={[{ value: "", label: "Not set" }, ...opts(withCurrent(choices.employment, job?.details.employment))]}
                onChange={(v) => setSel({ ...sel, employment: v })}
              />
            </Field>
            <Field label="Deadline" group>
              <DeadlineField label="Deadline" name="deadline" value={deadline} onChange={setDeadline} />
            </Field>
            <Field label="Follow up on" hint="Shows in your calendar">
              <DateField name="followUp" value={job?.details.followUp ?? ""} placeholder="None" />
            </Field>
            <Field label="Priority">
              <Select
                value={sel.priority ?? ""}
                options={[{ value: "", label: "Not set" }, ...opts(withCurrent(choices.priority, job?.details.priority))]}
                onChange={(v) => setSel({ ...sel, priority: v })}
              />
            </Field>
            <Field label="Source" hint="Where you found it">
              <input name="source" defaultValue={job?.details.source} placeholder="LinkedIn, referral, careers page…" />
            </Field>
            <Field label="Referral">
              <input name="referral" defaultValue={job?.details.referral} />
            </Field>
            <Field label="Recruiter">
              <input name="recruiter" defaultValue={job?.details.recruiter} />
            </Field>
            <Field label="Salary range">
              <input name="salary" defaultValue={job?.details.salary} />
            </Field>
            <Field label="Currency">
              <input name="currency" defaultValue={job?.details.currency} placeholder="USD, EUR, NPR…" />
            </Field>
            <Field label="Visa sponsorship">
              <Select
                value={sel.sponsorship ?? ""}
                options={[{ value: "", label: "Not set" }, ...opts(withCurrent(choices.sponsorship, job?.details.sponsorship))]}
                onChange={(v) => setSel({ ...sel, sponsorship: v })}
              />
            </Field>
            <Field label="Keywords" hint="Your own words to search by">
              <input name="tags" defaultValue={job?.details.tags} />
            </Field>
          </div>
        </section>
        <section className="formsec">
          <h3>Notes</h3>
          <div className="grid">
            <Field label="Notes" wide>
              <textarea name="notes" rows={4} defaultValue={job?.details.notes} placeholder="Anything worth remembering" />
            </Field>
            <Field label="Job description" wide>
              <textarea name="description" rows={4} defaultValue={job?.details.description} placeholder="Paste the advert so it stays with you" />
            </Field>
          </div>
        </section>
        {hint && !warning && <p className="callout">{hint}</p>}
        {warning && <p role="alert" className="callout warn">{warning}. Save again to keep both applications.</p>}
        {problem && <p role="alert" className="callout danger">{problem}</p>}
        {!native && <p className="muted">Practice mode: sample jobs last for this session only.</p>}
        <footer className="formfoot">
          <button type="button" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          {!job && (
            <button id="another" disabled={busy}>
              Save and add another
            </button>
          )}
          <button className="primary" disabled={busy}>
            {warning ? "Save anyway" : job ? "Save changes" : "Save job"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}

export function TrashJobs() {
  const app = useApp();
  const trashed = app.jobs.filter((j) => j.deleted);
  if (!trashed.length)
    return (
      <div className="empty">
        <Inbox />
        <h2>Trash is empty</h2>
        <p>Jobs you move to the trash wait here until you restore them.</p>
      </div>
    );
  return (
    <div className="tablewrap">
      <table className="records">
        <thead>
          <tr>
            <th>Tag</th>
            <th>Company</th>
            <th>Role</th>
            <th>Status</th>
            <th className="actions"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          {trashed.map((j) => (
            <tr key={j.id} className="clickable" onClick={() => app.openRecord(j.id)}>
              <td><Tag value={jobTag(j)} track="professional" /></td>
              <td><b>{j.company}</b></td>
              <td>{j.title}</td>
              <td><GroupBadge kind="Job" status={j.status} /></td>
              <td className="actions">
                <button
                  disabled={app.busy}
                  onClick={(e) => {
                    e.stopPropagation();
                    app.trashJob(j, false);
                  }}
                >
                  Restore
                </button>
                <button
                  className="danger"
                  disabled={app.busy}
                  onClick={(e) => {
                    e.stopPropagation();
                    app.purge(j.id, j.company + " · " + j.title);
                  }}
                >
                  Delete forever
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export type { Doc };
