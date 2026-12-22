/* Smaller pages: Organizations, Trash & archive, Import & export, Settings. */
import { useRemembered } from "../ui/filters";
import { TrashDrops } from "./Drops";
import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Building2, FolderOpen, Plus, Search, X } from "lucide-react";
import { norm, type Job } from "./jobs";
import { countries as allCountries, jobTag } from "./status";
import { GroupBadge, LinkOut, Tag, useApp } from "../app/context";
import { Field, Menu, Modal, Segmented, Select, Toggle, opts } from "../ui/controls";
import { homeCurrencies, type Rates } from "./money";
import { defaultChecklist } from "./Academics";
import { ArchivedAcademics, Universities } from "./Academics";
import { TrashJobs, companySites } from "./Jobs";

export function Organizations() {
  const app = useApp();
  const { pair, busy } = app;
  const [saved, setFilter] = useRemembered("organizations", { query: "" });
  const query = saved.query;
  const search = (v: string) => setFilter("query", v);
  const [renaming, rename] = useState<Job[]>();
  const [problem, report] = useState("");
  const live = app.jobs.filter((j) => !j.deleted);
  const companies = new Map<string, Job[]>();
  for (const j of live) {
    const k = norm(j.company);
    companies.set(k, [...(companies.get(k) ?? []), j]);
  }
  const sites = companySites(live);
  const shown = [...companies]
    .filter(([k, roles]) => (k + " " + roles.map((r) => r.title).join(" ")).includes(norm(query)))
    .sort(([a], [b]) => a.localeCompare(b));
  return (
    <>
      <div className="toolbar">
        <div className="searchbox">
          <Search />
          <input
            id="page-search"
            aria-label={pair === "professional" ? "Search companies" : "Search universities"}
            placeholder={pair === "professional" ? "Find a company" : "Find a university or country"}
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </div>
        <button
          id="add-record"
          className="primary"
          disabled={busy}
          onClick={() => (pair === "professional" ? app.editJob() : app.newAcademic("University"))}
        >
          <Plus /> {pair === "professional" ? "Add job" : "Add university"}
        </button>
      </div>
      {pair === "academic" ? (
        <Universities query={query} />
      ) : !shown.length ? (
        <div className="empty">
          <Building2 />
          <h2>{live.length ? "No matching companies" : "No companies yet"}</h2>
          <p>Companies appear here as you add jobs.</p>
        </div>
      ) : (
        <div className="cards">
          {shown.map(([key, roles]) => (
            <article
              key={key}
              className="orgcard"
              onClick={() => app.go("Applications", { query: roles[0].company })}
              tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) app.go("Applications", { query: roles[0].company }); }}
            >
              <header>
                <span className="orgicon">
                  <Building2 />
                </span>
                <div>
                  <h3>{roles[0].company}</h3>
                  <small>
                    {roles.length} {roles.length === 1 ? "role" : "roles"}
                  </small>
                </div>
                <span onClick={(e) => e.stopPropagation()}>
                  <Menu
                    label={"Actions for " + roles[0].company}
                    disabled={busy}
                    items={[
                      { label: "Add a job here", onClick: () => app.editJob(undefined, roles[0].company) },
                      { label: "Rename company", onClick: () => { report(""); rename(roles); } },
                    ]}
                  />
                </span>
              </header>
              {sites.get(key) && <LinkOut url={sites.get(key)!} />}
              <ul className="rolelist">
                {roles.map((j) => (
                  <li key={j.id}>
                    <Tag value={jobTag(j)} track="professional" />
                    <span>{j.title}</span>
                    <GroupBadge kind="Job" status={j.status} />
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      )}
      <Modal open={!!renaming} onClose={() => rename(undefined)} busy={busy} title="Rename company">
        {renaming && (
          <form
            className="recordform"
            onSubmit={async (e) => {
              e.preventDefault();
              const name = String(new FormData(e.currentTarget).get("name")).trim();
              if (!name) return;
              if (norm(name) !== norm(renaming[0].company) && companies.has(norm(name))) {
                report("A company with this name already exists.");
                return;
              }
              if (await app.run({ kind: "Rename", ids: renaming.map((j) => j.id), name })) rename(undefined);
            }}
          >
            <Field label="New company name">
              <input name="name" maxLength={250} required autoFocus defaultValue={renaming[0].company} />
            </Field>
            <p className="muted">This renames it on {renaming.length} {renaming.length === 1 ? "job" : "jobs"}. Each keeps a note of the old name in its history.</p>
            {problem && <p role="alert" className="callout danger">{problem}</p>}
            <footer className="formfoot">
              <button type="button" onClick={() => rename(undefined)}>Cancel</button>
              <button className="primary" disabled={busy}>Rename</button>
            </footer>
          </form>
        )}
      </Modal>
    </>
  );
}

export function TrashPage() {
  const { pair, jobs, drops } = useApp();
  const showJobs = jobs.some((j) => j.deleted) || !drops.some((d) => d.deleted);
  return (
    <>
      <p className="muted">
        {pair === "professional"
          ? "Jobs and CV drops in the trash stay here with their history for as long as you like. Nothing is ever removed automatically; only Delete forever removes one."
          : "Archived programs, scholarships, professors and universities stay here with everything they held. Nothing is ever removed automatically; only Delete forever removes one."}
      </p>
      {pair === "professional" ? (
        <>
          {showJobs && <TrashJobs />}
          <TrashDrops />
        </>
      ) : (
        <ArchivedAcademics />
      )}
    </>
  );
}

export function SettingsPage({
  theme,
  setTheme,
  large,
  setLarge,
  version,
  mail,
  verified,
  showIntro,
}: {
  theme: string;
  setTheme: (t: string) => void;
  large: boolean;
  setLarge: (v: boolean) => void;
  version: string;
  mail: string;
  verified: string | null;
  showIntro: () => void;
}) {
  const app = useApp();
  const { native, busy, folder } = app;
  return (
    <div className="settings">
      <section className="card">
        <h2>Appearance</h2>
        <Field label="Theme" group>
          <Segmented
            label="Appearance"
            value={theme}
            onChange={setTheme}
            options={["System", "Light", "Dark"].map((t) => ({ value: t, label: t }))}
          />
        </Field>
        <Toggle label="Larger text" checked={large} onChange={setLarge} />
        <button onClick={showIntro}>Show the getting started card</button>
      </section>
      <CountrySettings />
      <MoneySettings />
      <ChecklistSettings />
      <section className="card">
        <h2>Keyboard</h2>
        <dl className="keys">
          <div><dt><kbd>Ctrl</kbd> <kbd>K</kbd></dt><dd>Search the current page</dd></div>
          <div><dt><kbd>Ctrl</kbd> <kbd>N</kbd></dt><dd>Add a record on the current page</dd></div>
          <div><dt><kbd>Ctrl</kbd> <kbd>Enter</kbd></dt><dd>Save the open form</dd></div>
          <div><dt><kbd>Esc</kbd></dt><dd>Close a window or menu</dd></div>
        </dl>
      </section>
      {native && (
        <section className="card">
          <h2>Your data</h2>
          <p>
            Everything lives in <code>{folder}</code>: documents, records (a normal SQLite file in Data) and daily copies
            in Backups. Uninstalling ApplyTrack never touches this folder.
          </p>
          <p className="muted">
            {verified ? "Last automatic copy · " + new Date(verified.replace(" ", "T") + "Z").toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : "No automatic copy yet. One is made each day you use ApplyTrack."}
          </p>
          <div className="inline">
            <button onClick={() => invoke("document_file", { digest: null, action: "folder" }).catch((e) => app.notify(String(e), true))}>
              <FolderOpen /> Open ApplyTrack folder
            </button>
            <button disabled={busy} className="primary" onClick={() => app.run({ kind: "Export" })}>
              Save a backup copy…
            </button>
          </div>
          <h3>Restore</h3>
          <p className="muted">
            Restoring replaces all current records with the copy you choose. Your current records are saved to Backups
            first.
          </p>
          <div className="inline">
            <button disabled={busy} onClick={() => app.run({ kind: "LocalRestore" })}>
              Restore a daily copy…
            </button>
            <button disabled={busy} onClick={() => app.run({ kind: "Import" })}>
              Restore from a backup file…
            </button>
          </div>
        </section>
      )}
      <p className="muted small">
        ApplyTrack {version}{mail && " · " + mail}
      </p>
    </div>
  );
}

/** The person's own country list, offered in every country picker. */
function CountrySettings() {
  const app = useApp();
  const { countries, busy } = app;
  const [name, setName] = useState("");
  const [problem, report] = useState("");
  const clean = name.trim().replace(/\s+/g, " ");
  const known = allCountries.find((c) => c.toLowerCase() === clean.toLowerCase());
  async function add(e: React.FormEvent) {
    e.preventDefault();
    const value = known ?? clean;
    if (!value) return;
    if (countries.some((c) => c.toLowerCase() === value.toLowerCase())) {
      report(value + " is already in your list.");
      return;
    }
    if (value.length > 80) {
      report("That name is too long.");
      return;
    }
    if (await app.setCountries([...countries, value])) {
      setName("");
      report("");
    }
  }
  return (
    <section className="card">
      <h2>Countries</h2>
      <p className="muted">
        These appear in the Country menu for jobs, programs, universities and scholarships. Removing one here does not
        change records that already use it.
      </p>
      <ul className="countrylist" aria-label="Your countries">
        {countries.map((c) => (
          <li key={c}>
            {c}
            <button
              type="button"
              className="icon"
              aria-label={"Remove " + c}
              title={"Remove " + c}
              disabled={busy}
              onClick={() => void app.setCountries(countries.filter((x) => x !== c))}
            >
              <X />
            </button>
          </li>
        ))}
        {!countries.length && <li className="muted">No countries yet</li>}
      </ul>
      <form className="inline" onSubmit={add}>
        <input
          aria-label="Country to add"
          list="all-countries"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            report("");
          }}
          placeholder="Type a country, e.g. Canada"
          maxLength={80}
        />
        <datalist id="all-countries">
          {allCountries
            .filter((c) => !countries.includes(c))
            .map((c) => (
              <option key={c} value={c} />
            ))}
        </datalist>
        <button className="primary" disabled={busy || !clean}>
          <Plus /> Add country
        </button>
      </form>
      {problem && <p role="alert" className="callout warn">{problem}</p>}
    </section>
  );
}

/** Home currency for converted fees, and the saved exchange rates. */
function MoneySettings() {
  const app = useApp();
  const { rates, home, busy, native } = app;
  const [state, setState] = useState("");
  async function refresh() {
    setState("Downloading…");
    try {
      const fresh = await invoke<Rates>("exchange_rates", { refresh: true });
      setState(fresh.stale ? "Could not download new rates; the saved ones are still used." : "Rates updated.");
      await app.run({ kind: "Load" });
    } catch (e) {
      setState(String(e));
    }
  }
  return (
    <section className="card">
      <h2>Money</h2>
      <Field label="Show fees and salaries also in">
        <Select
          value={home}
          options={opts(homeCurrencies.includes(home) ? homeCurrencies : [home, ...homeCurrencies])}
          onChange={(currency) => void app.run({ kind: "Preferences", currency })}
          disabled={busy}
        />
      </Field>
      <p className="muted">
        Converted amounts are approximate and marked “approx.”. Rates come from Frankfurter (api.frankfurter.dev, central
        bank rates, no account) about once a day; only the request for rates is sent, nothing about you. Without a
        connection the last saved rates are used. NPR comes from Nepal Rastra Bank data; if it is missing it is worked
        out from INR at the fixed 1 INR = 1.6 NPR.
      </p>
      {native && (
        <p className="inline">
          <span className="muted">
            {rates ? `Rates of ${rates.date}${rates.stale ? " (saved copy)" : ""}` : "No rates saved yet."}
          </span>
          <button type="button" disabled={busy} onClick={() => void refresh()}>
            Update rates now
          </button>
          {state && <span role="status">{state}</span>}
        </p>
      )}
    </section>
  );
}

/** The document checklist offered for each program. */
function ChecklistSettings() {
  const app = useApp();
  const list = app.plan.checklist ?? defaultChecklist;
  const [item, setItem] = useState("");
  const save = (next: string[]) => app.run({ kind: "Preferences", checklist: next });
  return (
    <section className="card">
      <h2>Program document checklist</h2>
      <p className="muted">
        Added to a program with “Add the document checklist”, and to programs read from a German page. An APS
        certificate is not needed for Nepali certificates by default; add it here if a program asks for one.
      </p>
      <ul className="countrylist" aria-label="Checklist items">
        {list.map((c) => (
          <li key={c}>
            {c}
            <button type="button" className="icon" aria-label={"Remove " + c} title={"Remove " + c} disabled={app.busy} onClick={() => void save(list.filter((x) => x !== c))}>
              <X />
            </button>
          </li>
        ))}
      </ul>
      <form
        className="inline"
        onSubmit={(e) => {
          e.preventDefault();
          const t = item.trim();
          if (!t || list.some((x) => x.toLowerCase() === t.toLowerCase())) return;
          void save([...list, t]).then((ok) => ok && setItem(""));
        }}
      >
        <input aria-label="Checklist item to add" value={item} onChange={(e) => setItem(e.target.value)} placeholder="e.g. APS certificate" maxLength={200} />
        <button className="primary" disabled={app.busy || !item.trim()}>
          <Plus /> Add item
        </button>
        {!list.some((x) => /aps/i.test(x)) && (
          <button type="button" disabled={app.busy} onClick={() => void save([...list, "APS certificate (only if the program asks)"])}>
            Add APS (optional)
          </button>
        )}
        {app.plan.checklist && (
          <button type="button" disabled={app.busy} onClick={() => void save(defaultChecklist)}>
            Reset to the standard list
          </button>
        )}
      </form>
    </section>
  );
}
