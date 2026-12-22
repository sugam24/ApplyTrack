import { useEffect, useState } from "react";
import { KeywordSearch, matchKeywords, noKeywords, since, useRemembered, type Keywords } from "../ui/filters";
import {
  Archive,
  CalendarPlus,
  Download,
  FileText,
  GraduationCap,
  Link2,
  NotebookPen,
  Paperclip,
  Pencil,
  Plus,
  Search,
  X,
  Eye,
  Globe,
  Mail,
  ListChecks,
} from "lucide-react";
import LinkFill, { type Fetched } from "./LinkFill";
import { DeadlineField, When } from "../ui/when";
import { PapersPage, ProfessorPapers } from "./Papers";
import { LettersPage, RecordLetters } from "./Letters";
import { EmailLog } from "./EmailLog";
import { Approx } from "./Approx";
import { localDay } from "./deadline";
import { VPD_WEEKS, day, shift } from "./schedule";
import type { SavedLink } from "./mail";
import config from "./academics.json";
import { accept, checkFile, size, type Doc } from "./Vault";
import {
  QUIET_DAYS,
  academicQuiet,
  academicTag,
  countryChoices,
  countryOf,
  deadlineOf,
  degreeOf,
  groupHints,
  groupOf,
  groups,
  sentOn,
  universityOf,
} from "./status";
import {
  GroupBadge,
  LinkOut,
  StatusSelect,
  Tag,
  groupColor,
  statusOptions,
  useApp,
  webAddress,
  type Preset,
} from "../app/context";
import {
  Chips,
  DateField,
  Field,
  Toggle,
  Menu,
  Modal,
  Segmented,
  Select,
  niceDate,
  opts,
  todayIso,
} from "../ui/controls";
import { blank } from "./Planner";
import { LocalClock, LocalTime } from "../ui/localtime";
import { placeOf, placeOfRecord, shortZone } from "./places";
import { allZones } from "./deadline";

/** Files to attach or detach when an academic record is saved. */
export type FileChanges = { upload: File[]; attach: string[]; detach: string[] };

export type Kind = keyof typeof config;
export type Resource = { kind: "Link" | "Note" | "SOP"; title: string; value: string };
type Body = {
  fields: Record<string, string>;
  checklist: { text: string; done: boolean }[];
  contacts: { date: string; direction: string; notes: string }[];
  recommenders: {
    name: string;
    invited: string;
    submitted: string;
    received: string;
    reminder: string;
  }[];
  resources?: Resource[];
};
export type Academic = {
  id: string;
  name: string;
  kind: Kind;
  status: string;
  archived: boolean;
  links: string[];
  body: Body;
  /** Permanent number shown as A1, A2… */
  serial?: number;
};
export const kindNames: Record<Kind, string> = {
  University: "Universities",
  Professor: "Professors",
  PhD: "Programs",
  Scholarship: "Scholarships",
};
export const singular: Record<Kind, string> = {
  University: "university",
  Professor: "professor",
  PhD: "program",
  Scholarship: "scholarship",
};
const choices: Record<string, string[]> = {
  "Award type": ["Scholarship", "Fellowship", "RA", "TA", "GA", "Waiver"],
  Priority: ["Normal", "High", "Low"],
  "Match rating": ["Unrated", "1", "2", "3", "4", "5"],
  Degree: ["PhD", "Master's"],
  "uni-assist": ["No", "Yes"],
  ...Object.fromEntries(
    ["Funding", "Accepting students", "International applicants", "Fee waiver"].map((k) => [
      k,
      ["Unknown", "Yes", "No"],
    ]),
  ),
};
const dateField = (key: string) =>
  /deadline$|^Next follow-up$|^Opening date$|^Submitted on$|^Expected result$|^Apply by$|^Contact by$/i.test(key);
/** Deadlines may carry a time and time zone. */
const deadlineField = (key: string) => /deadline$|^Apply by$|^Contact by$/i.test(key);
const moneyField = (key: string) => ["Fee", "Tuition", "Semester fee", "Amount", "Stipend"].includes(key);
/** The document checklist offered for programs until the person edits it in Settings. */
export const defaultChecklist = [
  "Transcripts",
  "Degree certificate",
  "CV",
  "Statement of purpose / motivation letter",
  "Letters of recommendation",
  "IELTS or TOEFL score",
  "GRE score",
  "Passport copy",
  "Certified copies",
  "VPD from uni-assist",
];
export const VPD_SOURCE = "https://www.uni-assist.de/en/how-to-apply/plan-your-application/vpd/";
const urlField = (key: string) => /URL$|Website/.test(key);
const longField = (key: string) =>
  ["Notes", "Research areas", "Eligibility", "Funding details", "Departments", "Decision", "Language requirements"].includes(key);

/** Form sections per record type. Fields not listed land in "More". */
const layout: Record<Kind, [string, string[]][]> = {
  PhD: [
    ["Program", ["Degree", "Country", "Department", "Intake"]],
    ["Links", ["Program URL", "Portal URL", "Application reference", "uni-assist"]],
    ["Dates", ["Opening date", "Priority deadline", "Funding deadline", "Submission deadline", "Submitted on"]],
    ["Costs and tests", ["Tuition", "Semester fee", "Fee", "Fee waiver", "Tests", "Language requirements", "Funding details"]],
    ["Outcome", ["Decision"]],
  ],
  Scholarship: [
    ["Award", ["Award type", "Sponsor", "Country", "Cycle"]],
    ["Links", ["Official URL"]],
    ["Dates", ["Deadline", "Submitted on", "Expected result"]],
    ["Money", ["Amount", "Currency", "Duration", "Tuition", "Stipend"]],
    ["Eligibility", ["International applicants", "Eligibility"]],
  ],
  Professor: [
    ["Professor", ["Department", "Email addresses", "Time zone", "Research areas"]],
    ["Links", ["Lab URL", "Faculty URL", "Scholar URL"]],
    ["Fit", ["Match rating", "Funding", "Accepting students", "Intake", "Priority", "Contact by", "Next follow-up"]],
  ],
  University: [["University", ["Country", "City", "Time zone", "Website", "Apply by", "Departments"]]],
};

export function create(kind: Kind, extra: Partial<Academic> = {}): Academic {
  return {
    kind,
    name: "",
    id: crypto.randomUUID(),
    status: config[kind].stages[0],
    links: [],
    archived: false,
    body: {
      fields: Object.fromEntries(
        config[kind].fields.filter((f) => choices[f]).map((f) => [f, choices[f][0]]),
      ),
      checklist: [],
      contacts: [],
      recommenders: [],
      resources: [],
    },
    ...extra,
  };
}

const useIndex = () => {
  const { academics } = useApp();
  return new Map(academics.map((a) => [a.id, a]));
};

/* ---------- the list ---------- */

type Sub = "PhD" | "Scholarship" | "Professor";
const subs: Sub[] = ["PhD", "Scholarship", "Professor"];
const NO_COUNTRY = "Not set";
export default function AcademicsPage({ preset }: { preset: Preset }) {
  const app = useApp();
  const { academics, busy, now } = app;
  const byId = useIndex();
  const [filters, setFilter, setFilters] = useRemembered(
    "academics",
    { sub: "PhD" as Sub, kw: noKeywords as Keywords, group: "", country: "", degree: "" },
    {
      sub: subs.includes(preset.sub as Sub) ? (preset.sub as Sub) : undefined,
      kw: preset.query ? { ...noKeywords, text: preset.query } : undefined,
      group: preset.group,
      country: preset.country,
    },
  );
  const { kw, group, country, degree } = filters;
  const sub: Sub = subs.includes(filters.sub) ? filters.sub : "PhD";
  const [paperView, setPaperView] = useState<"" | "Papers" | "Letters">(preset.sub === "Papers" || preset.sub === "Letters" ? preset.sub : "");
  const setGroup = (v: string) => setFilter("group", v);
  const setCountry = (v: string) => setFilter("country", v);
  const setDegree = (v: string) => setFilter("degree", v);
  const search = (text: string) => setFilter("kw", { ...kw, terms: [], text });
  const live = academics.filter((a) => !a.archived);
  const ofKind = live.filter((a) => a.kind === sub);
  const countryList = [...new Set(ofKind.map((a) => countryOf(a, byId)).filter(Boolean))].sort();
  if (ofKind.some((a) => !countryOf(a, byId))) countryList.push(NO_COUNTRY);
  const base = ofKind.filter(
    (a) =>
      (!country || (countryOf(a, byId) || NO_COUNTRY) === country) &&
      (!degree || degreeOf(a) === degree) &&
      matchKeywords(
        kw,
        [
          academicTag(a),
          a.name,
          a.status,
          countryOf(a, byId),
          ...a.links.map((id) => byId.get(id)?.name),
          ...Object.values(a.body.fields),
          ...(a.body.resources ?? []).map((r) => r.title),
        ].join(" "),
      ),
  );
  const count = (g: string) =>
    base.filter((a) => (g === "quiet" ? academicQuiet(a, now) : !g || groupOf(a.kind, a.status) === g)).length;
  const shown = base
    .filter((a) => (group === "quiet" ? academicQuiet(a, now) : !group || groupOf(a.kind, a.status) === group))
    .sort((a, b) => (b.serial ?? 0) - (a.serial ?? 0));
  function tab(k: Sub) {
    setFilters((f) => ({ ...f, sub: k, group: "", degree: "" }));
  }
  const add = () => app.newAcademic(sub);
  const [many, pickMany] = useState(false);
  const switcher = (
    <Segmented<Sub | "Papers" | "Letters">
      label="Academic records"
      value={paperView || sub}
      onChange={(k) => {
        setPaperView(k === "Papers" || k === "Letters" ? k : "");
        if (k !== "Papers" && k !== "Letters") tab(k);
      }}
      options={[
        ...(["PhD", "Scholarship", "Professor"] as Sub[]).map((k) => ({
          value: k,
          label: kindNames[k],
          count: live.filter((a) => a.kind === k).length,
        })),
        { value: "Papers" as const, label: "Papers", count: app.papers.filter((p) => !app.hidden.has(p.id)).length },
        { value: "Letters" as const, label: "Letters", count: app.letters.filter((l) => !app.hidden.has(l.id)).length },
      ]}
    />
  );
  if (paperView === "Papers") return <PapersPage switcher={switcher} />;
  if (paperView === "Letters") return <LettersPage switcher={switcher} />;
  return (
    <>
      <div className="toolbar">
        {switcher}
        <KeywordSearch
          label="Search academic records"
          placeholder="Search names, universities, tags or notes · Enter adds another keyword"
          value={kw}
          onChange={(k) => setFilter("kw", k)}
        />
        {sub === "PhD" && (
          <button disabled={busy} onClick={() => app.addFromLink("program")}>
            <Globe /> Add from link
          </button>
        )}
        {sub === "Professor" && (
          <button disabled={busy || !shown.length} onClick={() => pickMany(true)}>
            <Mail /> Email several
          </button>
        )}
        <button id="add-record" className="primary" disabled={busy} onClick={add}>
          <Plus /> Add {singular[sub]}
        </button>
      </div>
      <div className="filterrow">
        <Chips
          label="Filter by status"
          value={group}
          onChange={setGroup}
          options={[
            { value: "", label: "All", count: count("") },
            ...groups
              .filter((g) => sub !== "Professor" || g !== "Closed")
              .map((g) => ({ value: g, label: g, count: count(g), color: groupColor[g], hint: groupHints[g] })),
            {
              value: "quiet",
              label: `Waiting ${QUIET_DAYS}+ days`,
              count: count("quiet"),
              color: "var(--g-noreply)",
              hint: "Sent or emailed, no reply logged for a month",
            },
          ]}
        />
        <div className="selects">
          {sub === "PhD" && (
            <Select
              compact
              label="Degree"
              value={degree}
              onChange={setDegree}
              options={[
                { value: "", label: "PhD and Master's" },
                { value: "PhD", label: "PhD only" },
                { value: "Master's", label: "Master's only" },
              ]}
            />
          )}
          <Select
            compact
            label="Country"
            value={country}
            onChange={setCountry}
            options={[{ value: "", label: "All countries" }, ...opts(withCurrent(countryList, country))]}
          />
        </div>
      </div>
      {shown.length ? (
        <div className="tablewrap">
          <table className="records">
            <thead>
              <tr>
                <th>Tag</th>
                <th>{sub === "PhD" ? "Program" : sub === "Scholarship" ? "Award" : "Professor"}</th>
                <th>{sub === "Scholarship" ? "Sponsor and country" : "University and country"}</th>
                <th>Status</th>
                <th>{sub === "Professor" ? "Last contact" : "Deadline"}</th>
                <th>{sub === "Professor" ? "Funding" : "Sent"}</th>
                <th className="actions"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((a) => {
                const uni = universityOf(a, byId);
                const f = a.body.fields;
                const deadline = deadlineOf(a);
                const quiet = academicQuiet(a, now);
                const last = a.body.contacts.map((c) => c.date).sort().at(-1);
                return (
                  <tr key={a.id} className="clickable" onClick={() => app.openRecord(a.id)}>
                    <td><Tag value={academicTag(a)} track="academic" /></td>
                    <td>
                      <div className="cellmain">
                        <b>{a.name}</b>
                        {a.kind === "PhD" && <span className="pill">{degreeOf(a)}</span>}
                      </div>
                      <small>{[f.Department, f.Intake || f.Cycle].filter(Boolean).join(" · ")}</small>
                    </td>
                    <td>
                      {a.kind === "Scholarship" ? f.Sponsor || uni?.name || "—" : uni?.name || "—"}
                      <small>{countryOf(a, byId) || "Country not set"}</small>
                      <LocalClock place={placeOfRecord(a, byId)} />
                    </td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <StatusSelect
                        kind={a.kind}
                        label={"Status for " + a.name}
                        value={a.status}
                        disabled={busy}
                        onChange={(status) => void app.saveAcademic({ ...a, status })}
                      />
                      {quiet > 0 && <small className="warn">No reply for {quiet} days</small>}
                    </td>
                    <td className="nowrap">
                      {a.kind === "Professor" ? (
                        last ? (
                          <>{niceDate(last)}<small className="since">{since(last, now)}</small></>
                        ) : f["Contact by"] ? (
                          <>Contact by <Due date={f["Contact by"]} /></>
                        ) : (
                          "—"
                        )
                      ) : deadline ? (
                        <Due date={deadline} />
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="nowrap">
                      {a.kind === "Professor" ? (
                        f.Funding || "Unknown"
                      ) : sentOn(a) ? (
                        <>
                          {niceDate(sentOn(a))}
                          <small className="since">{since(sentOn(a), now)}</small>
                        </>
                      ) : (
                        "Not yet"
                      )}
                    </td>
                    <td className="actions" onClick={(e) => e.stopPropagation()}>
                      <Menu
                        label={"Actions for " + a.name}
                        disabled={busy}
                        items={[
                          { label: "Open", onClick: () => app.openRecord(a.id) },
                          { label: "Edit", onClick: () => app.editAcademic(a) },
                          { label: "Write email", hidden: a.kind === "Scholarship", onClick: () => app.writeEmail([a.id]) },
                          {
                            label: "Schedule a task or meeting",
                            onClick: () => app.schedule(blank(todayIso(), "", { target: a.id, title: a.name })),
                          },
                          {
                            label: "Mark as no reply",
                            hidden: groupOf(a.kind, a.status) !== "In progress",
                            onClick: () => void app.saveAcademic({ ...a, status: "No response" }),
                          },
                          { label: "Archive", danger: true, onClick: () => void app.saveAcademic({ ...a, archived: true }) },
                        ]}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty">
          <GraduationCap />
          <h2>{ofKind.length ? "No matching records" : `No ${kindNames[sub].toLowerCase()} yet`}</h2>
          {ofKind.length ? (
            <button
              onClick={() => {
                search("");
                setGroup("");
                setCountry("");
                setDegree("");
              }}
            >
              Clear filters
            </button>
          ) : (
            <p>
              {sub === "PhD"
                ? "Add a PhD or Master's program. You can create its university at the same time."
                : sub === "Scholarship"
                  ? "Track funding on its own, or link it to a program."
                  : "Keep professors, their papers, emails and replies together."}
            </p>
          )}
        </div>
      )}
      <EmailMany open={many} people={shown} onClose={() => pickMany(false)} />
    </>
  );
}
const withCurrent = (list: string[], v?: string) => (v && !list.includes(v) ? [...list, v] : list);

/** Choose several professors; their emails are then written one at a time. */
function EmailMany({ open, people, onClose }: { open: boolean; people: Academic[]; onClose: () => void }) {
  const app = useApp();
  const [chosen, choose] = useState<string[]>([]);
  useEffect(() => {
    if (open) choose([]);
  }, [open]);
  const byId = useIndex();
  const sent = (a: Academic) => a.body.contacts.some((c) => c.direction === "Sent");
  return (
    <Modal open={open} onClose={onClose} title="Email several professors" label="Email several">
      <form
        className="recordform"
        onSubmit={(e) => {
          e.preventDefault();
          if (!chosen.length) return;
          onClose();
          app.writeEmail(people.filter((p) => chosen.includes(p.id)).map((p) => p.id));
        }}
      >
        <p className="muted">
          Each professor gets their own email, filled in for them and opened one after another. Nothing is sent as one
          group email.
        </p>
        <div className="inline">
          <button type="button" onClick={() => choose(people.filter((p) => !sent(p)).map((p) => p.id))}>
            Choose everyone not emailed yet
          </button>
          <button type="button" onClick={() => choose([])}>
            Clear
          </button>
        </div>
        <ul className="picklist">
          {people.map((p) => (
            <li key={p.id}>
              <label className="check">
                <input
                  type="checkbox"
                  checked={chosen.includes(p.id)}
                  onChange={(e) => choose(e.target.checked ? [...chosen, p.id] : chosen.filter((x) => x !== p.id))}
                />
                <Tag value={academicTag(p)} track="academic" /> {p.name}
                <small className="muted">
                  {p.status}
                  {sent(p) ? " · emailed before" : ""}
                </small>
                <LocalClock place={placeOfRecord(p, byId)} />
              </label>
            </li>
          ))}
        </ul>
        <footer className="formfoot">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="primary" disabled={!chosen.length}>
            Write {chosen.length || ""} email{chosen.length === 1 ? "" : "s"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}

export function Due({ date: value }: { date: string }) {
  // Timed deadlines ("2027-01-15 23:59 America/New_York") count on the person's own day.
  const date = localDay(value);
  const days = Math.round((Date.parse(date) - Date.parse(todayIso())) / 86400000);
  return (
    <span className={"due" + (days < 0 ? " past" : days <= 7 ? " soon" : "")}>
      {niceDate(date)}
      <small>{days === 0 ? "today" : days < 0 ? `${-days} d ago` : `in ${days} d`}</small>
    </span>
  );
}

/* ---------- universities (Organizations page) ---------- */

export function Universities({ query }: { query: string }) {
  const app = useApp();
  const { academics, busy } = app;
  const live = academics.filter((a) => !a.archived);
  const unis = live
    .filter((a) => a.kind === "University")
    .filter((u) =>
      [u.name, academicTag(u), ...Object.values(u.body.fields)].join(" ").toLowerCase().includes(query.trim().toLowerCase()),
    )
    .sort((a, b) => a.name.localeCompare(b.name));
  if (!unis.length)
    return (
      <div className="empty">
        <GraduationCap />
        <h2>{live.some((a) => a.kind === "University") ? "No matching universities" : "No universities yet"}</h2>
        <p>Add one here, or while adding a program or professor.</p>
      </div>
    );
  return (
    <div className="cards">
      {unis.map((u) => {
        const related = live.filter((a) => a.links.includes(u.id));
        const programs = related.filter((a) => a.kind === "PhD");
        const profs = related.filter((a) => a.kind === "Professor");
        return (
          <article key={u.id} className="orgcard" onClick={() => app.openRecord(u.id)} tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) app.openRecord(u.id); }}>
            <header>
              <Tag value={academicTag(u)} track="academic" />
              <div>
                <h3>{u.name}</h3>
                <small>{[u.body.fields.City, u.body.fields.Country].filter(Boolean).join(", ") || "Country not set"}</small>
                <LocalClock place={placeOfRecord(u, new Map([[u.id, u]]))} />
              </div>
              <span onClick={(e) => e.stopPropagation()}>
                <Menu
                  label={"Actions for " + u.name}
                  disabled={busy}
                  items={[
                    { label: "Edit", onClick: () => app.editAcademic(u) },
                    { label: "Add a program here", onClick: () => app.newAcademic("PhD", { links: [u.id] }) },
                    { label: "Add a professor here", onClick: () => app.newAcademic("Professor", { links: [u.id] }) },
                    { label: "Archive", danger: true, onClick: () => void app.saveAcademic({ ...u, archived: true }) },
                  ]}
                />
              </span>
            </header>
            {u.body.fields.Website && <LinkOut url={u.body.fields.Website} />}
            <div className="orgstats">
              <span><b>{programs.length}</b> {programs.length === 1 ? "program" : "programs"}</span>
              <span><b>{profs.length}</b> {profs.length === 1 ? "professor" : "professors"}</span>
            </div>
            {programs.length > 0 && (
              <div className="mini">
                {programs.slice(0, 4).map((p) => (
                  <GroupBadge key={p.id} kind="PhD" status={p.status} />
                ))}
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
}

export function ArchivedAcademics() {
  const app = useApp();
  const archived = app.academics.filter((a) => a.archived);
  if (!archived.length)
    return (
      <div className="empty">
        <Archive />
        <h2>Archive is empty</h2>
        <p>Programs, scholarships, professors and universities you archive wait here.</p>
      </div>
    );
  return (
    <div className="tablewrap">
      <table className="records">
        <thead>
          <tr>
            <th>Tag</th>
            <th>Name</th>
            <th>Type</th>
            <th>Status</th>
            <th className="actions"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          {archived.map((a) => (
            <tr key={a.id} className="clickable" onClick={() => app.openRecord(a.id)}>
              <td><Tag value={academicTag(a)} track="academic" /></td>
              <td><b>{a.name}</b></td>
              <td>{singular[a.kind][0].toUpperCase() + singular[a.kind].slice(1)}</td>
              <td><GroupBadge kind={a.kind} status={a.status} /></td>
              <td className="actions">
                <button
                  disabled={app.busy}
                  onClick={(e) => {
                    e.stopPropagation();
                    void app.saveAcademic({ ...a, archived: false });
                  }}
                >
                  Restore
                </button>
                <button
                  className="danger"
                  disabled={app.busy}
                  onClick={(e) => {
                    e.stopPropagation();
                    app.purge(a.id, a.name);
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

/* ---------- details panel ---------- */

export function AcademicPanel({ record: a, onClose }: { record: Academic; onClose: () => void }) {
  const app = useApp();
  const byId = useIndex();
  const { docs, busy, plan, now } = app;
  const f = a.body.fields;
  const uni = universityOf(a, byId);
  const country = countryOf(a, byId);
  const related = app.academics.filter(
    (b) => b.id !== uni?.id && (a.links.includes(b.id) || b.links.includes(a.id)),
  );
  const files = docs.filter((d) => d.links.includes(a.id));
  const urls = config[a.kind].fields.filter((k) => urlField(k) && f[k]);
  const resources = a.body.resources ?? [];
  const quiet = academicQuiet(a, now);
  const shownFacts = config[a.kind].fields.filter(
    (k) => f[k] && !urlField(k) && !longField(k) && k !== "Documents" && !(choices[k] && f[k] === choices[k][0] && k !== "Degree"),
  );
  const tasks = plan.tasks.filter((t) => t.target === a.id);
  const checklist = a.body.checklist;
  return (
    <div className="panelbody">
      <div className="panelhead">
        <Tag value={academicTag(a)} track="academic" />
        <div>
          <h3>
            {a.name} {a.kind === "PhD" && <span className="pill">{degreeOf(a)}</span>}
          </h3>
          <p>
            {[singular[a.kind][0].toUpperCase() + singular[a.kind].slice(1), uni?.name, country]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
      </div>
      {!a.archived && (
        <LocalTime
          place={placeOfRecord(a, byId)}
          remind={
            a.kind === "Professor"
              ? (date, time) => app.schedule(blank(date, time, { target: a.id, title: "Email " + a.name }))
              : undefined
          }
        />
      )}
      <div className="panelactions">
        {a.archived ? (
          <GroupBadge kind={a.kind} status={a.status} />
        ) : (
          <StatusSelect
            kind={a.kind}
            label={"Status for " + a.name}
            value={a.status}
            disabled={busy}
            onChange={(status) => void app.saveAcademic({ ...a, status })}
          />
        )}
        {!a.archived && (
          <>
            <button disabled={busy} onClick={() => { onClose(); app.editAcademic(a); }}>
              <Pencil /> Edit
            </button>
            {a.kind !== "Scholarship" && (
              <button className="primary" disabled={busy} onClick={() => app.writeEmail([a.id])}>
                <Mail /> Write email
              </button>
            )}
            <button
              disabled={busy}
              onClick={() => app.schedule(blank(todayIso(), "", { target: a.id, title: a.name }))}
            >
              <CalendarPlus /> Schedule
            </button>
            <Menu
              label="Export"
              text="Export"
              icon={<Download />}
              items={[
                { label: "Text file (.txt)", onClick: () => app.exportRecord(a.id, "text") },
                { label: "PDF (opens the print window)", onClick: () => app.exportRecord(a.id, "pdf") },
              ]}
            />
          </>
        )}
        <button
          disabled={busy}
          className={a.archived ? "" : "ghosted"}
          onClick={() => {
            void app.saveAcademic({ ...a, archived: !a.archived });
            onClose();
          }}
        >
          {a.archived ? "Restore" : <><Archive /> Archive</>}
        </button>
        {a.archived && (
          <button className="danger" disabled={busy} onClick={() => app.purge(a.id, a.name)}>
            Delete forever
          </button>
        )}
      </div>
      {quiet > 0 && (
        <div className="callout warn">
          No reply logged for {quiet} days.
          <button disabled={busy} onClick={() => void app.saveAcademic({ ...a, status: "No response" })}>
            Mark as no reply
          </button>
        </div>
      )}
      {a.kind === "PhD" && f["uni-assist"] === "Yes" && !a.archived && (
        <div className="callout vpd">
          <b>Applies via uni-assist.</b>{" "}
          {f["Submission deadline"] ? (
            <>
              Request your VPD by <b>{niceDate(shift(localDay(f["Submission deadline"]), -7 * VPD_WEEKS))}</b> ({VPD_WEEKS} weeks
              before the deadline).{" "}
            </>
          ) : (
            <>Add the submission deadline to see when to request your VPD. </>
          )}
          A VPD takes 4–6 weeks and is valid for one year. <LinkOut url={VPD_SOURCE}>uni-assist: VPD</LinkOut>
        </div>
      )}
      {(urls.length > 0 || uni?.body.fields.Website) && (
        <div className="linkrow">
          {uni?.body.fields.Website && <LinkOut url={uni.body.fields.Website}>{uni.name}</LinkOut>}
          {urls.map((k) => (
            <LinkOut key={k} url={f[k]}>{k.replace(/ URL$/, "")}</LinkOut>
          ))}
        </div>
      )}
      {shownFacts.length > 0 && (
        <dl className="facts">
          {shownFacts.map((k) => (
            <div key={k}>
              <dt>{k === "uni-assist" ? "Applies via uni-assist" : k}</dt>
              <dd>
                {deadlineField(k) ? <When value={f[k]} /> : dateField(k) ? niceDate(f[k]) : f[k]}
                {moneyField(k) && <Approx text={f[k]} hint={f.Currency} />}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {config[a.kind].fields.filter((k) => longField(k) && f[k]).map((k) => (
        <div key={k}>
          <h4>{k}</h4>
          <p className="prose">{f[k]}</p>
        </div>
      ))}
      {resources.length > 0 && (
        <>
          <h4>Notes, papers and links</h4>
          <ul className="resources">
            {resources.map((r, i) => (
              <li key={i}>
                {r.kind === "Link" ? (
                  <>
                    <Link2 /> <span>{r.title}</span> <LinkOut url={r.value} />
                  </>
                ) : (
                  <details>
                    <summary>
                      {r.kind === "SOP" ? <FileText /> : <NotebookPen />} {r.title}
                    </summary>
                    <p className="prose">{r.value || "Empty"}</p>
                  </details>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {files.length > 0 && (
        <>
          <h4>Files</h4>
          <ul className="doclist">
            {files.map((d) => (
              <li key={d.digest}>
                <span className="k">{d.category}</span>
                <button className="link" onClick={() => app.view(d)}>{d.filename}</button>
              </li>
            ))}
          </ul>
        </>
      )}
      {checklist.length > 0 && (
        <>
          <h4>
            Checklist <small>{checklist.filter((c) => c.done).length}/{checklist.length} done</small>
          </h4>
          <ul className="checklist">
            {checklist.map((item, i) => (
              <li key={i}>
                <label className="check">
                  <input
                    type="checkbox"
                    disabled={busy || a.archived}
                    checked={item.done}
                    onChange={() =>
                      void app.saveAcademic({
                        ...a,
                        body: {
                          ...a.body,
                          checklist: checklist.map((v, n) => (n === i ? { ...v, done: !v.done } : v)),
                        },
                      })
                    }
                  />
                  {item.text}
                </label>
              </li>
            ))}
          </ul>
        </>
      )}
      {a.body.recommenders.length > 0 && (
        <>
          <h4>Recommendation letters</h4>
          <ul className="timeline">
            {a.body.recommenders.map((r, i) => (
              <li key={i}>
                <b>{r.name}</b>
                <span>
                  {r.received
                    ? "Received " + niceDate(r.received)
                    : r.submitted
                      ? "Submitted " + niceDate(r.submitted)
                      : r.invited
                        ? "Invited " + niceDate(r.invited)
                        : "Not invited yet"}
                  {r.reminder && !r.received && " · remind " + niceDate(r.reminder)}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {a.kind === "Professor" && (
        <>
          <h4>Emails and meetings</h4>
          {a.body.contacts.length ? (
            <ul className="timeline">
              {[...a.body.contacts]
                .sort((x, y) => y.date.localeCompare(x.date))
                .map((c, i) => (
                  <li key={i}>
                    <time>{niceDate(c.date)}</time>
                    <span>
                      <b>{c.direction}</b>
                      {c.notes && " · " + c.notes}
                    </span>
                  </li>
                ))}
            </ul>
          ) : (
            <p className="muted">Nothing logged yet. Use Edit to log an email you sent.</p>
          )}
        </>
      )}
      {a.kind === "Professor" && <ProfessorPapers record={a.id} />}
      <RecordLetters record={a} />
      <EmailLog target={a.id} />
      {related.length > 0 && (
        <>
          <h4>Linked</h4>
          <div className="linkchips">
            {related.map((b) => (
              <button key={b.id} onClick={() => app.openRecord(b.id)}>
                <Tag value={academicTag(b)} track="academic" /> {b.name}
              </button>
            ))}
          </div>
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
      {f.Documents && <p className="legacy">Earlier note about documents: {f.Documents}</p>}
    </div>
  );
}

/* ---------- editor ---------- */

function Files({
  id,
  docs,
  view,
  changes,
  setChanges,
}: {
  id: string;
  docs: Doc[];
  view?: (doc: Doc) => void;
  changes: FileChanges;
  setChanges: (c: FileChanges) => void;
}) {
  const [problem, report] = useState("");
  const linked = docs.filter(
    (d) => (d.links.includes(id) && !changes.detach.includes(d.digest)) || changes.attach.includes(d.digest),
  );
  const others = docs.filter((d) => !linked.includes(d));
  return (
    <>
      <ul className="filelist">
        {linked.map((d) => (
          <li key={d.digest}>
            {view ? (
              <button type="button" className="link" onClick={() => view(d)}>
                <Eye /> {d.filename}
              </button>
            ) : (
              d.filename
            )}
            <small>{d.category}</small>
            <button
              type="button"
              className="icon"
              aria-label={"Detach " + d.filename}
              onClick={() =>
                setChanges({
                  ...changes,
                  attach: changes.attach.filter((x) => x !== d.digest),
                  detach: d.links.includes(id) ? [...changes.detach, d.digest] : changes.detach,
                })
              }
            >
              <X />
            </button>
          </li>
        ))}
        {changes.upload.map((f, i) => (
          <li key={f.name + i}>
            <span>
              New: <b>{f.name}</b> ({size(f.size)})
            </span>
            <button
              type="button"
              className="icon"
              aria-label={"Remove " + f.name}
              onClick={() => setChanges({ ...changes, upload: changes.upload.filter((_, n) => n !== i) })}
            >
              <X />
            </button>
          </li>
        ))}
      </ul>
      <div className="inline">
        {others.length > 0 && (
          <Select
            label="Attach a saved document"
            value=""
            placeholder="Attach a saved document…"
            options={others.map((d) => ({ value: d.digest, label: d.filename, hint: d.category }))}
            onChange={(v) =>
              setChanges({
                ...changes,
                attach: [...changes.attach, v],
                detach: changes.detach.filter((x) => x !== v),
              })
            }
          />
        )}
        <label className="button">
          <Paperclip /> Upload a file
          <input
            type="file"
            accept={accept}
            aria-label="Upload a file for this record"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              const error = checkFile(file);
              report(error);
              if (!error) setChanges({ ...changes, upload: [...changes.upload, file] });
            }}
          />
        </label>
      </div>
      {problem && <p role="alert">{problem}</p>}
    </>
  );
}

/** Picks several linked records, shown as removable chips. */
export function LinkPicker({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Academic[];
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  const chosen = options.filter((o) => value.includes(o.id));
  const rest = options.filter((o) => !value.includes(o.id));
  return (
    <div className="linkpicker">
      <div className="linkchips">
        {chosen.map((o) => (
          <span key={o.id} className="chip">
            <Tag value={academicTag(o)} track="academic" /> {o.name}
            <button type="button" aria-label={"Unlink " + o.name} onClick={() => onChange(value.filter((x) => x !== o.id))}>
              <X />
            </button>
          </span>
        ))}
        {!chosen.length && <span className="muted">None linked</span>}
      </div>
      {rest.length > 0 && (
        <Select
          label={label}
          value=""
          placeholder={label + "…"}
          searchable
          options={rest.map((o) => ({ value: o.id, label: o.name, hint: academicTag(o) }))}
          onChange={(id) => onChange([...value, id])}
        />
      )}
    </div>
  );
}

const NEW_UNI = "__new__";
export function AcademicEditor({
  initial,
  open,
  onClose,
  link,
  onSaved,
}: {
  initial?: Academic;
  open: boolean;
  onClose: () => void;
  /** Start from a link (a saved link, or "Add from link"). */
  link?: SavedLink;
  /** Called with the id once a record started from a link is saved. */
  onSaved?: (id: string) => void;
}) {
  const app = useApp();
  const { academics, busy, native, docs } = app;
  const [draft, set] = useState<Academic | undefined>(initial);
  const [changes, setChanges] = useState<FileChanges>({ upload: [], attach: [], detach: [] });
  const [uniChoice, setUniChoice] = useState("");
  const [newUni, setNewUni] = useState({ name: "", country: "", city: "" });
  const [problem, report] = useState("");
  useEffect(() => {
    if (!open || !initial) return;
    set({ ...initial, body: { ...initial.body, resources: initial.body.resources ?? [] } });
    setChanges({ upload: [], attach: [], detach: [] });
    const uni = initial.links.find((id) => academics.find((a) => a.id === id)?.kind === "University");
    setUniChoice(uni ?? "");
    setNewUni({ name: "", country: "", city: "" });
    report("");
  }, [open, initial]);
  if (!draft) return <Modal open={false} onClose={onClose} title="" >{null}</Modal>;
  const { kind, body } = draft;
  const spec = config[kind];
  const existing = academics.some((a) => a.id === draft.id);
  const universities = academics.filter((a) => a.kind === "University" && (!a.archived || a.id === uniChoice));
  const patch = (values: Partial<Body>) => set({ ...draft, body: { ...body, ...values } });
  const setField = (k: string, v: string) => patch({ fields: { ...body.fields, [k]: v } });
  const uniIds = new Set(academics.filter((a) => a.kind === "University").map((a) => a.id));
  const otherLinks = draft.links.filter((id) => !uniIds.has(id));
  const listed = new Set(layout[kind].flatMap(([, list]) => list));
  const more = spec.fields.filter((k) => !listed.has(k) && k !== "Notes" && k !== "Documents");
  const sections: [string, string[]][] = [...layout[kind], ...(more.length ? [["More", more] as [string, string[]]] : [])];
  const resources = body.resources ?? [];

  function renderField(k: string) {
    const v = body.fields[k] ?? "";
    if (k === "uni-assist")
      return (
        <div key={k} className="field">
          <span className="flabel">uni-assist</span>
          <Toggle
            label="Applies via uni-assist"
            hint="Adds a VPD reminder 8 weeks before the deadline"
            checked={v === "Yes"}
            onChange={(on) => setField(k, on ? "Yes" : "No")}
          />
        </div>
      );
    if (deadlineField(k))
      return (
        <Field key={k} label={k} group>
          <DeadlineField label={k} value={v} onChange={(x) => setField(k, x)} />
        </Field>
      );
    if (k === "Degree")
      return (
        <div key={k} className="field">
          <span className="flabel">Degree</span>
          <Segmented
            label="Degree"
            value={v || "PhD"}
            onChange={(x) => setField(k, x)}
            options={choices.Degree.map((c) => ({ value: c, label: c }))}
          />
        </div>
      );
    if (k === "Time zone") {
      // Worked out from the city and country; chosen by hand only when that is not right.
      const uni = kind === "University" ? draft! : academics.find((a) => a.id === uniChoice);
      const set = kind === "University" ? "" : uni?.body.fields["Time zone"];
      const found = set ? { zone: set } : uni ? placeOf(uni.body.fields.City ?? "", uni.body.fields.Country ?? "", uni.name) : null;
      const auto = found && "zone" in found ? shortZone(found.zone) + " time" : "";
      return (
        <Field
          key={k}
          label="Time zone"
          hint={
            v
              ? "Used for the local time shown with this record"
              : auto
                ? "Change it only if this is not right"
                : found && "ask" in found
                  ? "Add the city with its state, like “Austin, TX”, or choose the zone"
                  : kind === "University" ? "Found from the country and city" : "Found from the university's city"
          }
        >
          <Select
            searchable
            value={v}
            options={[{ value: "", label: auto ? "Automatic: " + auto : "Automatic" }, ...allZones().map((z) => ({ value: z, label: z.replace(/_/g, " ") }))]}
            onChange={(x) => setField(k, x)}
          />
        </Field>
      );
    }
    if (k === "City")
      return (
        <Field key={k} label="City">
          <input value={v} placeholder="City, or City, State" onChange={(e) => setField(k, e.target.value)} />
        </Field>
      );
    if (k === "Country")
      return (
        <Field key={k} label="Country" hint={kind === "PhD" ? "Leave empty to use the university's" : "Add more countries in Settings"}>
          <Select
            value={v}
            placeholder="Choose a country"
            options={[{ value: "", label: "Not set" }, ...opts(countryChoices(app.countries, v))]}
            onChange={(x) => setField(k, x)}
          />
        </Field>
      );
    if (choices[k])
      return (
        <Field key={k} label={k}>
          <Select value={v || choices[k][0]} options={opts(withCurrent(choices[k], v))} onChange={(x) => setField(k, x)} />
        </Field>
      );
    if (dateField(k))
      return (
        <Field key={k} label={k}>
          <DateField label={k} value={v} onChange={(x) => setField(k, x)} placeholder="None" />
        </Field>
      );
    if (longField(k))
      return (
        <Field key={k} label={k} wide>
          <textarea rows={3} value={v} onChange={(e) => setField(k, e.target.value)} />
        </Field>
      );
    return (
      <Field key={k} label={k}>
        <input
          value={v}
          placeholder={urlField(k) ? "https://…" : undefined}
          onChange={(e) => setField(k, e.target.value)}
          onBlur={(e) => urlField(k) && setField(k, webAddress(e.target.value))}
        />
      </Field>
    );
  }

  const standard = app.plan.checklist ?? defaultChecklist;
  function addChecklist() {
    const have = new Set(body.checklist.map((c) => c.text.toLowerCase()));
    patch({ checklist: [...body.checklist, ...standard.filter((t) => !have.has(t.toLowerCase())).map((text) => ({ text, done: false }))] });
  }
  function current() {
    const f = body.fields;
    return {
      name: draft!.name,
      university: uniChoice === NEW_UNI ? newUni.name : academics.find((a) => a.id === uniChoice)?.name ?? "",
      degree: f.Degree === "Master's" ? f.Degree : "",
      country: f.Country ?? "",
      intake: f.Intake ?? "",
      deadline: f["Submission deadline"] ?? "",
      fee: f.Tuition ?? "",
      semesterFee: f["Semester fee"] ?? "",
      appFee: f.Fee ?? "",
      language: f["Language requirements"] ?? "",
      tests: f.Tests ?? "",
      uniAssist: f["uni-assist"] === "Yes" ? "Yes" : "",
    };
  }
  function fillFrom(values: Record<string, string>, found: Fetched) {
    if (!draft) return;
    const f = { ...body.fields };
    const map: Record<string, string> = {
      country: "Country",
      intake: "Intake",
      deadline: "Submission deadline",
      fee: "Tuition",
      semesterFee: "Semester fee",
      appFee: "Fee",
      language: "Language requirements",
      tests: "Tests",
    };
    for (const [from, to] of Object.entries(map)) if (values[from]) f[to] = values[from];
    if (values.degree) f.Degree = values.degree === "Master's" ? "Master's" : "PhD";
    if (values.uniAssist === "Yes") f["uni-assist"] = "Yes";
    if (!f["Program URL"]) f["Program URL"] = found.url;
    if (values.apply && /^https?:\/\//.test(values.apply.split(/\s/).find((w) => /^https?:\/\//.test(w)) ?? "") && !f["Portal URL"])
      f["Portal URL"] = values.apply.split(/\s/).find((w) => /^https?:\/\//.test(w))!.replace(/[.,;)]+$/, "");
    const notes = [
      values.deadlineText && "Deadline as written: " + values.deadlineText,
      values.duration && "Duration: " + values.duration,
      values.apply && !f["Portal URL"]?.length && "Where to apply: " + values.apply,
    ].filter(Boolean);
    if (notes.length) f.Notes = [f.Notes, ...notes].filter(Boolean).join("\n");
    let checklist = body.checklist;
    if (!checklist.length && (f["uni-assist"] === "Yes" || f.Country === "Germany"))
      checklist = standard.map((text) => ({ text, done: false }));
    set({ ...draft, name: values.name ?? draft.name, body: { ...body, fields: f, checklist } });
    if (values.university) {
      const known = academics.find((a) => a.kind === "University" && !a.archived && a.name.toLowerCase() === values.university.toLowerCase());
      if (known) setUniChoice(known.id);
      else {
        setUniChoice(NEW_UNI);
        setNewUni({ name: values.university, country: values.country ?? "", city: values.city ?? "" });
      }
    }
    if (found.text) {
      const name = ("Program page - " + (values.name || draft.name || "program")).replace(/[^\p{L}\p{N} ._-]+/gu, " ").replace(/\s+/g, " ").slice(0, 100);
      setChanges({ ...changes, upload: [...changes.upload, new File([found.url + "\n\n" + found.text], name + ".txt", { type: "text/plain" })] });
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !draft) return;
    const fields = Object.fromEntries(
      Object.entries(draft.body.fields).map(([k, v]) => [k, urlField(k) ? webAddress(v) : v.trim() === v ? v : v.trim()]),
    );
    for (const r of draft.body.resources ?? []) {
      if (!r.title.trim()) {
        report("Every note or link needs a short title.");
        return;
      }
      if (r.kind === "Link" && !/^https?:\/\/\S+$/.test(webAddress(r.value))) {
        report(`“${r.title}” needs a web address starting with https://`);
        return;
      }
    }
    let links = otherLinks;
    if (kind !== "University") {
      if (uniChoice === NEW_UNI) {
        if (!newUni.name.trim()) {
          report("Give the new university a name, or choose an existing one.");
          return;
        }
        const uni = create("University", { name: newUni.name.trim() });
        uni.body.fields.Country = newUni.country;
        if (newUni.city.trim()) uni.body.fields.City = newUni.city.trim();
        if (!(await app.saveAcademic(uni))) return;
        // Saved: if the program itself still needs a change, it must not be made a second time.
        setUniChoice(uni.id);
        links = [...links, uni.id];
      } else if (uniChoice) links = [...links, uniChoice];
      else if (kind === "PhD") {
        report("Choose the university for this program, or add a new one.");
        return;
      }
    }
    const record: Academic = {
      ...draft,
      name: draft.name.trim(),
      links,
      body: {
        ...draft.body,
        fields,
        resources: (draft.body.resources ?? []).map((r) => ({
          ...r,
          title: r.title.trim(),
          value: r.kind === "Link" ? webAddress(r.value) : r.value,
        })),
      },
    };
    if (await app.saveAcademic(record, changes)) {
      if (!existing) onSaved?.(record.id);
      onClose();
    }
  }

  const linkKinds = (spec.links as Kind[]).filter((k) => k !== "University");
  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      wide
      label="Academic record"
      title={(existing ? `Edit ${academicTag(draft)} · ` : "Add ") + (existing ? draft.name || singular[kind] : singular[kind])}
    >
      <form className="recordform" onSubmit={submit}>
        <fieldset disabled={busy}>
          {kind === "PhD" && (!existing || link) && (
            <LinkFill kind="program" url={link?.url || body.fields["Program URL"]} auto={!!link?.url} current={current} onFill={fillFrom} />
          )}
          <section className="formsec">
            <div className="grid">
              <Field label={spec.label.replace("Program name", "Program name")}>
                <input
                  autoFocus
                  required
                  pattern=".*\S.*"
                  maxLength={250}
                  value={draft.name}
                  placeholder={kind === "PhD" ? "e.g. PhD in Computer Science" : undefined}
                  onChange={(e) => set({ ...draft, name: e.target.value })}
                />
              </Field>
              <Field label="Status">
                <Select
                  value={draft.status}
                  options={statusOptions(kind).length ? statusOptions(kind) : opts(spec.stages)}
                  onChange={(status) => set({ ...draft, status })}
                />
              </Field>
              {kind !== "University" && (
                <Field label={kind === "PhD" ? "University" : "University (optional)"}>
                  <Select
                    searchable
                    value={uniChoice}
                    placeholder={kind === "PhD" ? "Choose a university" : "None"}
                    options={[
                      ...(kind === "PhD" ? [] : [{ value: "", label: "None" }]),
                      ...universities.map((u) => ({
                        value: u.id,
                        label: u.name,
                        hint: [academicTag(u), u.body.fields.Country].filter(Boolean).join(" · "),
                      })),
                      { value: NEW_UNI, label: "+ Add a new university" },
                    ]}
                    onChange={setUniChoice}
                  />
                </Field>
              )}
            </div>
            {uniChoice === NEW_UNI && (
              <div className="grid nested">
                <Field label="New university name">
                  <input
                    value={newUni.name}
                    onChange={(e) => setNewUni({ ...newUni, name: e.target.value })}
                    placeholder="e.g. Example State University"
                  />
                </Field>
                <Field label="Its country">
                  <Select
                    value={newUni.country}
                    placeholder="Choose a country"
                    options={opts(countryChoices(app.countries, newUni.country))}
                    onChange={(country) => setNewUni({ ...newUni, country })}
                  />
                </Field>
                <Field label="Its city" hint="Shows the right local time there">
                  <input value={newUni.city} onChange={(e) => setNewUni({ ...newUni, city: e.target.value })} placeholder="City, or City, State" />
                </Field>
              </div>
            )}
          </section>
          {sections.map(([title, keys]) => (
            <section className="formsec" key={title}>
              <h3>{title}</h3>
              <div className="grid">{keys.filter((k) => spec.fields.includes(k)).map(renderField)}</div>
            </section>
          ))}
          {linkKinds.length > 0 && (
            <section className="formsec">
              <h3>Linked records</h3>
              <div className="grid">
                {linkKinds.map((k) => (
                  <Field key={k} label={kindNames[k]} wide group>
                    <LinkPicker
                      label={"Link " + singular[k]}
                      options={academics.filter((a) => a.kind === k && (!a.archived || draft.links.includes(a.id)))}
                      value={otherLinks.filter((id) => academics.find((a) => a.id === id)?.kind === k)}
                      onChange={(ids) =>
                        set({
                          ...draft,
                          links: [
                            ...draft.links.filter((id) => academics.find((a) => a.id === id)?.kind !== k),
                            ...ids,
                          ],
                        })
                      }
                    />
                  </Field>
                ))}
              </div>
            </section>
          )}
          {kind === "Professor" && (
            <section className="formsec">
              <h3>Emails and meetings</h3>
              {body.contacts.map((c, i) => {
                const update = (v: Partial<typeof c>) =>
                  patch({ contacts: body.contacts.map((x, n) => (n === i ? { ...x, ...v } : x)) });
                return (
                  <div key={i} className="rowedit">
                    <DateField label="Contact date" value={c.date} onChange={(date) => update({ date })} clearable={false} />
                    <Select
                      label="Contact type"
                      value={c.direction}
                      options={opts(["Sent", "Reply", "Meeting", "Bounce", "Vacation reply"])}
                      onChange={(direction) => update({ direction })}
                    />
                    <input aria-label="Summary" placeholder="What was it about?" value={c.notes} onChange={(e) => update({ notes: e.target.value })} />
                    <button type="button" className="icon" aria-label="Remove contact entry" onClick={() => patch({ contacts: body.contacts.filter((_, n) => n !== i) })}>
                      <X />
                    </button>
                  </div>
                );
              })}
              <button type="button" onClick={() => patch({ contacts: [...body.contacts, { date: todayIso(), direction: "Sent", notes: "" }] })}>
                <Plus /> Log an email or meeting
              </button>
            </section>
          )}
          {kind === "PhD" && (
            <section className="formsec">
              <h3>Recommendation letters</h3>
              {body.recommenders.map((r, i) => {
                const update = (k: keyof typeof r, v: string) =>
                  patch({ recommenders: body.recommenders.map((x, n) => (n === i ? { ...x, [k]: v } : x)) });
                return (
                  <div key={i} className="recommender">
                    <input aria-label="Recommender" required pattern=".*\S.*" placeholder="Recommender's name" value={r.name} onChange={(e) => update("name", e.target.value)} />
                    {(["invited", "submitted", "received", "reminder"] as const).map((k) => (
                      <Field key={k} label={k === "reminder" ? "Remind on" : k[0].toUpperCase() + k.slice(1)}>
                        <DateField label={k[0].toUpperCase() + k.slice(1)} value={r[k]} onChange={(v) => update(k, v)} placeholder="—" />
                      </Field>
                    ))}
                    <button type="button" className="icon" aria-label="Remove recommender" onClick={() => patch({ recommenders: body.recommenders.filter((_, n) => n !== i) })}>
                      <X />
                    </button>
                  </div>
                );
              })}
              <button
                type="button"
                onClick={() =>
                  patch({ recommenders: [...body.recommenders, { name: "", invited: "", submitted: "", received: "", reminder: "" }] })
                }
              >
                <Plus /> Add recommender
              </button>
            </section>
          )}
          <section className="formsec">
            <h3>Notes, papers and links</h3>
            <p className="muted">
              Paste anything useful: a paper by the professor, a lab page, your statement of purpose, an email draft.
            </p>
            {resources.map((r, i) => {
              const update = (v: Partial<Resource>) =>
                patch({ resources: resources.map((x, n) => (n === i ? { ...x, ...v } : x)) });
              return (
                <div key={i} className={"resource " + r.kind.toLowerCase()}>
                  <div className="reshead">
                    <span className="pill">{r.kind === "SOP" ? "Statement" : r.kind}</span>
                    <input aria-label="Title" placeholder="Title" value={r.title} onChange={(e) => update({ title: e.target.value })} />
                    <button type="button" className="icon" aria-label={"Remove " + (r.title || "item")} onClick={() => patch({ resources: resources.filter((_, n) => n !== i) })}>
                      <X />
                    </button>
                  </div>
                  {r.kind === "Link" ? (
                    <input aria-label="Web address" placeholder="https://…" value={r.value} onChange={(e) => update({ value: e.target.value })} onBlur={(e) => update({ value: webAddress(e.target.value) })} />
                  ) : (
                    <textarea aria-label={r.kind === "SOP" ? "Statement text" : "Note text"} rows={r.kind === "SOP" ? 10 : 4} value={r.value} onChange={(e) => update({ value: e.target.value })} placeholder={r.kind === "SOP" ? "Paste or write your statement of purpose" : "Write or paste anything"} />
                  )}
                </div>
              );
            })}
            <div className="inline">
              <button type="button" onClick={() => patch({ resources: [...resources, { kind: "Link", title: kind === "Professor" ? "Paper" : "Link", value: "" }] })}>
                <Link2 /> Add paper or link
              </button>
              <button type="button" onClick={() => patch({ resources: [...resources, { kind: "Note", title: "Note", value: "" }] })}>
                <NotebookPen /> Add note
              </button>
              {kind !== "University" && (
                <button type="button" onClick={() => patch({ resources: [...resources, { kind: "SOP", title: "Statement of purpose", value: "" }] })}>
                  <FileText /> Add statement of purpose
                </button>
              )}
            </div>
          </section>
          {native && (
            <section className="formsec">
              <h3>Files</h3>
              <p className="muted">CV, SOP, transcripts, writing samples. Files stay in your ApplyTrack Documents folder.</p>
              <Files id={draft.id} docs={docs} view={app.view} changes={changes} setChanges={setChanges} />
            </section>
          )}
          <section className="formsec">
            <h3>Checklist</h3>
            {body.checklist.map((item, i) => (
              <div className="rowedit check" key={i}>
                <input
                  aria-label={"Complete item " + (i + 1)}
                  type="checkbox"
                  checked={item.done}
                  onChange={(e) => patch({ checklist: body.checklist.map((x, n) => (n === i ? { ...x, done: e.target.checked } : x)) })}
                />
                <input
                  required
                  pattern=".*\S.*"
                  aria-label={"Item " + (i + 1)}
                  value={item.text}
                  onChange={(e) => patch({ checklist: body.checklist.map((x, n) => (n === i ? { ...x, text: e.target.value } : x)) })}
                />
                <button type="button" className="icon" aria-label={"Remove item " + (i + 1)} onClick={() => patch({ checklist: body.checklist.filter((_, n) => n !== i) })}>
                  <X />
                </button>
              </div>
            ))}
            <div className="inline">
              <button type="button" onClick={() => patch({ checklist: [...body.checklist, { text: "", done: false }] })}>
                <Plus /> Add checklist item
              </button>
              {kind === "PhD" && (
                <button type="button" onClick={addChecklist}>
                  <ListChecks /> Add the document checklist
                </button>
              )}
            </div>
          </section>
          {spec.fields.includes("Notes") && (
            <section className="formsec">
              <h3>Notes</h3>
              <textarea aria-label="Notes" rows={4} value={body.fields.Notes ?? ""} onChange={(e) => setField("Notes", e.target.value)} />
              {body.fields.Documents && <p className="legacy">Earlier note about documents: {body.fields.Documents}</p>}
            </section>
          )}
        </fieldset>
        {problem && <p role="alert" className="callout danger">{problem}</p>}
        <footer className="formfoot">
          <button type="button" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button disabled={busy} className="primary">
            Save {singular[kind]}
          </button>
        </footer>
      </form>
    </Modal>
  );
}
