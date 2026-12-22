/* CV drops: a CV left with a company that has no matching opening right now.
   Each drop keeps the CV that was sent, so you can see what you dropped last
   time and drop an updated CV again. */
import { KeywordSearch, matchKeywords, noKeywords, useRemembered, type Keywords } from "../ui/filters";
import { useEffect, useMemo, useRef, useState } from "react";
import { Eye, FileUp, Globe, Plus, RefreshCw, Search } from "lucide-react";
import Attach, {
  choiceValue,
  describe,
  parseChoice,
  type Choice,
} from "./Attach";
import { encode } from "./Vault";
import {
  daysSince,
  groupHints,
  groupOf,
  groups,
  tag,
  type Group,
} from "./status";
import { norm } from "./jobs";
import { companySites } from "./Jobs";
import {
  GroupBadge,
  LinkOut,
  StatusSelect,
  Tag,
  groupColor,
  useApp,
  useSpot,
  webAddress,
} from "../app/context";
import {
  Segmented,
  Chips,
  DateField,
  Field,
  Menu,
  Modal,
  Select,
  niceDate,
  todayIso,
} from "../ui/controls";
import { blank } from "./Planner";

export type CvDrop = {
  id: string;
  company: string;
  dropped: string;
  status: string;
  cv: string;
  url: string;
  website: string;
  interest: string;
  contact: string;
  notes: string;
  deleted: boolean;
  serial: number;
};
export type DropUpload = { field: string; filename: string; encoded: string };

export const dropStages = [
  "Dropped",
  "Acknowledged",
  "In touch",
  "Interview",
  "Offer",
  "Not now",
  "No response",
];
export const dropTag = (d: CvDrop) => tag("D", d.serial);
/** After this long without an answer, a fresh CV is worth sending. */
export const REDROP_DAYS = 90;

/** One company with its newest drop first. */
export type DropThread = { key: string; latest: CvDrop; earlier: CvDrop[] };
export function threads(drops: CvDrop[]): DropThread[] {
  const by = new Map<string, CvDrop[]>();
  for (const d of drops) {
    const key = norm(d.company);
    by.set(key, [...(by.get(key) ?? []), d]);
  }
  return [...by.entries()]
    .map(([key, list]) => {
      list.sort(
        (a, b) => b.dropped.localeCompare(a.dropped) || b.serial - a.serial,
      );
      return { key, latest: list[0], earlier: list.slice(1) };
    })
    .sort((a, b) => b.latest.dropped.localeCompare(a.latest.dropped));
}
/** Days since the newest drop, when it is old enough to drop again. */
export function redropDue(d: CvDrop, now = new Date()) {
  if (groupOf("Drop", d.status) === "Successful") return 0;
  const days = daysSince(d.dropped, now);
  return days >= REDROP_DAYS ? days : 0;
}
const ago = (days: number) =>
  days <= 0
    ? "today"
    : days === 1
      ? "yesterday"
      : days < 60
        ? `${days} days ago`
        : `${Math.round(days / 30)} months ago`;

function CvLink({ value }: { value: string }) {
  const { docs, view } = useApp();
  if (!value) return <span className="muted">No CV recorded</span>;
  const doc = value.startsWith("doc:")
    ? docs.find((d) => d.digest === value.slice(4))
    : undefined;
  if (!doc) return <span>{describe(value, docs)}</span>;
  return (
    <button
      type="button"
      className="link cvlink"
      title="Open this CV"
      onClick={() => view(doc)}
    >
      <Eye /> {doc.filename}
    </button>
  );
}

export default function DropsPage({ record }: { record?: string }) {
  const app = useApp();
  useSpot(record);
  const { drops, busy, now } = app;
  const active = drops.filter((d) => !d.deleted);
  const [filters, setFilter] = useRemembered("drops", { kw: noKeywords as Keywords, group: "" }, record ? { group: "" , kw: noKeywords } : {});
  const { kw, group } = filters;
  const setGroup = (v: string) => setFilter("group", v);
  const search = (text: string) => setFilter("kw", { ...kw, terms: [], text });
  const all = useMemo(() => threads(active), [active]);
  const searched = all.filter((t) =>
    matchKeywords(
      kw,
      [t.latest, ...t.earlier]
        .flatMap((d) => [dropTag(d), d.company, d.status, d.interest, d.contact, d.notes, describe(d.cv, app.docs)])
        .join(" "),
    ),
  );
  const match = (t: DropThread, g: string) =>
    !g ||
    (g === "redrop"
      ? redropDue(t.latest, now) > 0
      : groupOf("Drop", t.latest.status) === g);
  const shown = searched.filter((t) => match(t, group));
  const used = groups.filter((g) => g !== "Planned" && g !== "Closed");
  return (
    <>
      <div className="toolbar">
        <ProTabs />
        <KeywordSearch
          label="Search CV drops"
          placeholder="Search company, role, contact or CV file · Enter adds another keyword"
          value={kw}
          onChange={(k) => setFilter("kw", k)}
        />
        <button
          id="add-record"
          className="primary"
          disabled={busy}
          onClick={() => app.editDrop({})}
        >
          <Plus /> Drop a CV
        </button>
      </div>
      <Chips
        label="Filter CV drops"
        value={group}
        onChange={setGroup}
        options={[
          { value: "", label: "All", count: searched.length },
          ...used.map((g) => ({
            value: g,
            label:
              g === "Successful"
                ? "Offer"
                : g === "Rejected"
                  ? "Not now"
                  : g === "In progress"
                    ? "Waiting or talking"
                    : g,
            count: searched.filter((t) => match(t, g)).length,
            color: groupColor[g as Group],
            hint: groupHints[g as Group],
          })),
          {
            value: "redrop",
            label: `Due for a new drop`,
            count: searched.filter((t) => match(t, "redrop")).length,
            color: "var(--g-noreply)",
            hint: `Last drop was ${REDROP_DAYS}+ days ago and nothing came of it yet`,
          },
        ]}
      />
      {shown.length ? (
        <div className="drops">
          {shown.map((t) => (
            <DropCard key={t.key} thread={t} />
          ))}
        </div>
      ) : (
        <div className="empty">
          <FileUp />
          <h2>{active.length ? "No matching CV drops" : "No CV drops yet"}</h2>
          {active.length ? (
            <button
              onClick={() => {
                search("");
                setGroup("");
              }}
            >
              Clear filters
            </button>
          ) : (
            <p>
              When a company has a "Drop your CV" form or general inbox, record
              it here with the CV you sent.
            </p>
          )}
        </div>
      )}
    </>
  );
}

function DropCard({ thread }: { thread: DropThread }) {
  const app = useApp();
  const { latest: d, earlier } = thread;
  const due = redropDue(d, app.now);
  const site =
    d.website || [...thread.earlier].map((x) => x.website).find(Boolean) || "";
  return (
    <article className="card dropcard" data-record={[d, ...earlier].map((x) => x.id).join(" ")} aria-label={`CV drop ${d.company}`}>
      <header>
        <Tag value={dropTag(d)} track="professional" />
        <div className="dropname">
          <h3>{d.company}</h3>
          {site && (
            <LinkOut url={site}>
              <Globe />
            </LinkOut>
          )}
        </div>
        <StatusSelect
          kind="Drop"
          label={"Status for " + d.company}
          value={d.status}
          disabled={app.busy}
          onChange={(s) => app.setDropStatus(d, s)}
        />
        <button disabled={app.busy} onClick={() => app.editDrop({ from: d })}>
          <RefreshCw /> Drop again
        </button>
        <Menu
          label={"Actions for CV drop " + d.company}
          disabled={app.busy}
          items={[
            {
              label: "Edit this drop",
              onClick: () => app.editDrop({ drop: d }),
            },
            {
              label: "Schedule a follow-up",
              onClick: () =>
                app.schedule(
                  blank(todayIso(), "", {
                    target: d.id,
                    title: "Follow up on CV drop · " + d.company,
                  }),
                ),
            },
            { label: "Export as text (.txt)", onClick: () => app.exportRecord(d.id, "text") },
            { label: "Export as PDF", onClick: () => app.exportRecord(d.id, "pdf") },
            {
              label: "Move to trash",
              danger: true,
              onClick: () => app.trashDrop(d, true),
            },
          ]}
        />
      </header>
      <dl className="dropfacts">
        <div>
          <dt>Dropped</dt>
          <dd>
            {niceDate(d.dropped)}{" "}
            <small className="muted">
              · {ago(daysSince(d.dropped, app.now))}
            </small>
          </dd>
        </div>
        <div>
          <dt>CV sent</dt>
          <dd>
            <CvLink value={d.cv} />
          </dd>
        </div>
        {d.interest && (
          <div>
            <dt>For</dt>
            <dd>{d.interest}</dd>
          </div>
        )}
        {d.url && (
          <div>
            <dt>Where</dt>
            <dd>{/^https?:\/\//i.test(d.url) ? <LinkOut url={d.url} /> : d.url}</dd>
          </div>
        )}
        {d.contact && (
          <div>
            <dt>Contact</dt>
            <dd>{d.contact}</dd>
          </div>
        )}
      </dl>
      {d.notes && <p className="dropnotes">{d.notes}</p>}
      {due > 0 && (
        <p className="callout warn">
          Your last drop here was {ago(due)}. If your CV has changed since, drop
          the new one.
        </p>
      )}
      {earlier.length > 0 && (
        <details className="earlier">
          <summary>
            Earlier drops <b>{earlier.length}</b>
          </summary>
          <ul>
            {earlier.map((e) => (
              <li key={e.id}>
                <Tag value={dropTag(e)} track="professional" />
                <span className="nowrap">{niceDate(e.dropped)}</span>
                <CvLink value={e.cv} />
                <GroupBadge kind="Drop" status={e.status} />
                <Menu
                  label={"Actions for " + dropTag(e)}
                  disabled={app.busy}
                  items={[
                    { label: "Edit", onClick: () => app.editDrop({ drop: e }) },
                    {
                      label: "Move to trash",
                      danger: true,
                      onClick: () => app.trashDrop(e, true),
                    },
                  ]}
                />
              </li>
            ))}
          </ul>
        </details>
      )}
    </article>
  );
}

/** Switches the Professional applications page between jobs and CV drops. */
export function ProTabs() {
  const { proView, setProView, jobs, drops } = useApp();
  return (
    <Segmented<"jobs" | "drops">
      label="Professional records"
      value={proView}
      onChange={setProView}
      options={[
        { value: "jobs", label: "Jobs", count: jobs.filter((j) => !j.deleted).length },
        { value: "drops", label: "CV drops", count: drops.filter((d) => !d.deleted).length },
      ]}
    />
  );
}

export function DropForm({
  open,
  drop,
  from,
  onClose,
  save,
}: {
  open: boolean;
  /** A drop being edited. */
  drop?: CvDrop;
  /** An earlier drop to copy when dropping again. */
  from?: CvDrop;
  onClose: () => void;
  save: (drop: CvDrop, uploads: DropUpload[]) => Promise<boolean>;
}) {
  const app = useApp();
  const { busy, native, docs, jobs, drops } = app;
  const base = drop ?? from;
  const [status, setStatus] = useState(drop?.status ?? "Dropped");
  const [problem, report] = useState("");
  const [round, reset] = useState(0);
  const cv = useRef<Choice>({ mode: "none" });
  const website = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!open) return;
    setStatus(drop?.status ?? "Dropped");
    cv.current = parseChoice(drop?.cv);
    report("");
    reset((n) => n + 1);
  }, [open, drop, from]);
  const sites = useMemo(() => {
    const m = companySites(jobs.filter((j) => !j.deleted));
    for (const d of drops)
      if (d.website && !m.has(norm(d.company)))
        m.set(norm(d.company), d.website);
    return m;
  }, [jobs, drops]);
  const companies = [
    ...new Map(
      [...jobs, ...drops.map((d) => ({ company: d.company }))].map((j) => [
        norm(j.company),
        j.company,
      ]),
    ).values(),
  ];
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const field = (k: string) => String(data.get(k) ?? "").trim();
    const next: CvDrop = {
      id: drop?.id ?? "",
      company: field("company"),
      dropped: field("dropped") || todayIso(),
      status,
      cv: "",
      url: webAddress(field("url")),
      website: webAddress(field("website")),
      interest: field("interest"),
      contact: field("contact"),
      notes: field("notes"),
      deleted: false,
      serial: drop?.serial ?? 0,
    };
    // "Where you dropped it" may be a page, an email address or a place, so only a link
    // with some other scheme (like javascript:) is refused there.
    const otherScheme = !/\s/.test(next.url) && /^[a-z][a-z0-9+.-]*:/i.test(next.url) && !/^(https?|mailto):/i.test(next.url);
    if (next.url && (otherScheme || (/^https?:\/\//i.test(next.url) && !/^https?:\/\/[^\s]+\.[^\s]+/.test(next.url)))) {
      report("The drop page link does not look like a web address.");
      return;
    }
    if (next.website && !/^https?:\/\/[^\s]+\.[^\s]+/.test(next.website)) {
      report("The website does not look like a web address.");
      return;
    }
    const uploads: DropUpload[] = [];
    const c = cv.current;
    if (c.mode === "file") {
      if (native)
        uploads.push({
          field: "cv",
          filename: c.file.name,
          encoded: await encode(c.file),
        });
      else next.cv = c.file.name;
    } else next.cv = choiceValue(c);
    if (await save(next, uploads)) onClose();
  }
  const title = drop
    ? `Edit ${dropTag(drop)} · ${drop.company}`
    : from
      ? `Drop again · ${from.company}`
      : "Drop a CV";
  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      wide
      title={title}
      label={drop ? "Edit CV drop" : "Drop a CV"}
    >
      <form
        key={round}
        className="recordform"
        onSubmit={submit}
        onChange={() => report("")}
      >
        {from && !drop && (
          <p className="callout">
            <span>
              Last time, on {niceDate(from.dropped)}, you sent{" "}
              <CvLink value={from.cv} />. Choose or upload the CV you are
              sending now. The earlier drop stays in the history.
            </span>
          </p>
        )}
        <section className="formsec">
          <h3>Drop</h3>
          <div className="grid">
            <Field label="Company">
              <input
                name="company"
                list="drop-companies"
                defaultValue={base?.company ?? ""}
                maxLength={250}
                required
                pattern=".*\S.*"
                autoFocus={!from}
                onBlur={(e) => {
                  const known = sites.get(norm(e.target.value));
                  if (known && website.current && !website.current.value)
                    website.current.value = known;
                }}
              />
            </Field>
            <Field label="Dropped on">
              <DateField
                name="dropped"
                value={drop?.dropped ?? todayIso()}
                clearable={false}
              />
            </Field>
            <Field label="Status">
              <Select
                value={status}
                options={dropStages.map((s) => ({
                  value: s,
                  label: s,
                  group: groupOf("Drop", s),
                  dot: groupColor[groupOf("Drop", s)],
                }))}
                onChange={setStatus}
                searchable={false}
              />
            </Field>
            <Field
              label="Roles or teams"
              hint="What you would like them to consider you for"
            >
              <input
                name="interest"
                defaultValue={base?.interest}
                maxLength={1000}
                placeholder="Backend, ML, internships…"
              />
            </Field>
            <Field
              label="Where you dropped it"
              hint="The careers form, email address or page"
            >
              <input
                name="url"
                defaultValue={base?.url}
                placeholder="https://…"
              />
            </Field>
            <Field label="Company website">
              <input
                ref={website}
                name="website"
                defaultValue={base?.website ?? ""}
                placeholder="example.com"
              />
            </Field>
            <Field label="Contact person">
              <input
                name="contact"
                defaultValue={base?.contact}
                maxLength={500}
                placeholder="Name or email, if any"
              />
            </Field>
          </div>
          <datalist id="drop-companies">
            {companies.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </section>
        <section className="formsec">
          <h3>CV and notes</h3>
          <div className="attachments">
            <Attach
              field="cv"
              label="CV sent"
              category="CV"
              docs={docs}
              native={native}
              initial={drop?.cv}
              allowText={false}
              view={app.view}
              onChange={(c) => (cv.current = c)}
            />
          </div>
          <div className="dropnotesfield">
            <Field label="Notes" wide>
              <textarea
                name="notes"
                rows={3}
                defaultValue={drop?.notes}
                maxLength={20000}
                placeholder="What you wrote in the form, who referred you…"
              />
            </Field>
          </div>
        </section>
        {problem && (
          <p role="alert" className="callout danger">
            {problem}
          </p>
        )}
        <footer className="formfoot">
          <button type="button" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="primary" disabled={busy}>
            {drop ? "Save changes" : "Save drop"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}

export function TrashDrops() {
  const app = useApp();
  const trashed = app.drops.filter((d) => d.deleted);
  if (!trashed.length) return null;
  return (
    <>
      <h2 className="gap">CV drops</h2>
      <div className="tablewrap">
        <table className="records">
          <thead>
            <tr>
              <th>Tag</th>
              <th>Company</th>
              <th>Dropped</th>
              <th>Status</th>
              <th className="actions">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {trashed.map((d) => (
              <tr key={d.id}>
                <td>
                  <Tag value={dropTag(d)} track="professional" />
                </td>
                <td>
                  <b>{d.company}</b>
                </td>
                <td className="nowrap">{niceDate(d.dropped)}</td>
                <td>
                  <GroupBadge kind="Drop" status={d.status} />
                </td>
                <td className="actions">
                  <button
                    disabled={app.busy}
                    onClick={() => app.trashDrop(d, false)}
                  >
                    Restore
                  </button>
                  <button
                    className="danger"
                    disabled={app.busy}
                    onClick={() => app.purge(d.id, "CV drop · " + d.company)}
                  >
                    Delete forever
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
