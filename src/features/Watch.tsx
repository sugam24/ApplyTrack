/* Company watch: new roles from the job lists of companies you choose, and
   new lines on career pages that have no list. Checked once a day. */
import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Eye, Plus, RefreshCw, Search } from "lucide-react";
import { LinkOut, useApp, webAddress } from "../app/context";
import { Chips, Field, Menu, Modal, Segmented, niceDate, todayIso } from "../ui/controls";
import { prettyLink } from "./SavedLinks";
import { methodHelp, methodNames, stillListed, type Detected, type Role, type Watch } from "./watch";

type Show = "new" | "changes" | "saved" | "added" | "dismissed" | "companies";
const blank: Watch = { id: "", name: "", url: "", method: "", board: "", keywords: "", match_all: false, places: "", notify: true, added: "", checked: "", status: "" };

export default function WatchPage() {
  const app = useApp();
  const { watching, busy, hidden } = app;
  const [show, setShow] = useState<Show>(watching.watches.length ? "new" : "companies");
  const [editing, edit] = useState<Watch | null>(null);
  const [asking, ask] = useState<Watch | null>(null);
  const watches = watching.watches.filter((w) => !hidden.has(w.id));
  const byId = new Map(watches.map((w) => [w.id, w]));
  const roles = watching.roles.filter((r) => byId.has(r.watch));
  const of = (s: Role["state"]) => roles.filter((r) => r.state === s);
  const changes = watching.changes.filter((c) => byId.has(c.watch) && c.state !== "dismissed");
  const fresh = changes.filter((c) => c.state === "new");
  const count = { new: of("new").length, changes: fresh.length, saved: of("saved").length, added: of("added").length, dismissed: of("dismissed").length, companies: watches.length };
  const setRole = (r: Role, state: Role["state"]) => void app.run({ kind: "RoleState", watch: r.watch, key: r.key, state });
  async function later(r: Role) {
    const company = byId.get(r.watch)?.name ?? "";
    // Saved already, from here or by hand: one link is enough.
    if (app.outreach.links.some((l) => l.kind === "job" && l.url === r.url)) return setRole(r, "saved");
    const ok = await app.run({
      kind: "Keep",
      link: { id: crypto.randomUUID(), kind: "job", url: r.url, note: company + ": " + r.title + (r.location ? " (" + r.location + ")" : ""), apply_by: "", added: todayIso(), record: "" },
    });
    if (ok) setRole(r, "saved");
  }
  if (!app.native)
    return (
      <div className="empty">
        <Eye />
        <h2>Company watch works in the desktop app</h2>
        <p>It reads career pages once a day, which a browser preview cannot do.</p>
      </div>
    );
  const list = show === "companies" || show === "changes" ? [] : of(show);
  return (
    <>
      <div className="toolbar">
        <Chips
          label="Show in company watch"
          value={show}
          onChange={(v) => setShow(v as Show)}
          options={[
            { value: "new", label: "New roles", count: count.new },
            { value: "changes", label: "Page changes", count: count.changes },
            { value: "saved", label: "Saved for later", count: count.saved },
            { value: "added", label: "Added to Jobs", count: count.added },
            { value: "dismissed", label: "Dismissed", count: count.dismissed },
            { value: "companies", label: "Companies", count: count.companies },
          ]}
        />
        <span className="grow" />
        <button disabled={busy || app.checking || !watches.length} onClick={() => app.checkWatches(watches.map((w) => w.id))}>
          <RefreshCw className={app.checking ? "spin" : ""} /> {app.checking ? "Checking…" : "Check now"}
        </button>
        <button id="add-record" className="primary" disabled={busy} onClick={() => edit({ ...blank })}>
          <Plus /> Watch a company
        </button>
      </div>
      {show === "companies" ? (
        watches.length ? (
          <ul className="watchlist">
            {watches.map((w) => (
              <li key={w.id} className="watchcard">
                <header>
                  <h3>{w.name}</h3>
                  <span className={"pill" + (w.method === "page" ? " warn" : "")}>{methodNames[w.method] ?? w.method}</span>
                  <span className="grow" />
                  <Menu
                    label={"Actions for " + w.name}
                    disabled={busy}
                    items={[
                      { label: "Edit", onClick: () => edit(w) },
                      { label: "Stop watching", danger: true, onClick: () => ask(w) },
                    ]}
                  />
                </header>
                <LinkOut url={w.url}>{prettyLink(w.url)}</LinkOut>
                <p className="small">
                  {w.method === "page" ? "Every new line on the page" : w.keywords ? (w.match_all ? "All of: " : "Any of: ") + w.keywords : "Every role"}
                  {w.method !== "page" && w.places && " · in " + w.places}
                  {w.notify && <span className="muted"> · desktop notification on</span>}
                </p>
                <p className={"small " + (w.status.startsWith("Last check failed") ? "warnText" : "muted")}>
                  {w.checked ? "Checked " + niceDate(w.checked.slice(0, 10)) + " " + w.checked.slice(11) + " · " + w.status : "Not checked yet"}
                </p>
                <footer>
                  <button disabled={busy || app.checking} onClick={() => app.checkWatches([w.id])}>
                    <RefreshCw /> Check now
                  </button>
                </footer>
              </li>
            ))}
          </ul>
        ) : (
          <div className="empty">
            <Eye />
            <h2>No companies watched yet</h2>
            <p>
              Paste a company's career page. If its jobs are on Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Personio or Recruitee,
              ApplyTrack reads the list once a day and shows new roles that fit your keywords. Any other page, such as a Nepali company's
              careers page, is compared with the day before and the new lines are shown.
            </p>
          </div>
        )
      ) : show === "changes" ? (
        changes.length ? (
          <ul className="savedlinks">
            {changes.map((c) => {
              const w = byId.get(c.watch)!;
              return (
                <li key={c.id} className={"savedlink" + (c.state === "seen" ? " seen" : "")}>
                  <div className="main">
                    <b>{w.name}</b>
                    <small className="muted">
                      New on the page since the check before · found {niceDate(c.found.slice(0, 10))}
                    </small>
                    <ul className="changelines">
                      {c.added.split("\n").map((l, i) => (
                        <li key={i}>{l}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="acts">
                    <button onClick={() => app.openLink(w.url)}>Open page</button>
                    {c.state === "new" ? (
                      <button className="primary" disabled={busy} onClick={() => void app.run({ kind: "ChangeState", id: c.id, state: "seen" })}>
                        Mark as seen
                      </button>
                    ) : (
                      <button disabled={busy} onClick={() => void app.run({ kind: "ChangeState", id: c.id, state: "new" })}>
                        Mark as new
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="empty">
            <Search />
            <h2>No page changes yet</h2>
            <p>Pages without a job list are compared once a day. New lines, such as a new role, show here.</p>
          </div>
        )
      ) : list.length ? (
        <ul className="savedlinks">
          {list.map((r) => {
            const w = byId.get(r.watch);
            const listed = stillListed(r, w);
            return (
              <li key={r.watch + r.key} className="savedlink">
                <div className="main">
                  <LinkOut url={r.url}>{r.title}</LinkOut>
                  <p>
                    {w?.name}
                    {r.location && " · " + r.location}
                  </p>
                  <small className="muted">
                    {r.posted ? "Posted " + niceDate(r.posted) + " · " : ""}found {niceDate(r.first_seen.slice(0, 10))}
                    {!listed && " · no longer on the list"}
                  </small>
                </div>
                <div className="acts">
                  {r.state !== "added" && r.state !== "dismissed" && (
                    <button className="primary" disabled={busy} onClick={() => app.addRole(r)}>
                      Add to Jobs
                    </button>
                  )}
                  {r.state === "new" && (
                    <button disabled={busy} onClick={() => void later(r)}>
                      Save for later
                    </button>
                  )}
                  {r.state === "dismissed" ? (
                    <button disabled={busy} onClick={() => setRole(r, "new")}>
                      Restore
                    </button>
                  ) : (
                    r.state !== "added" && (
                      <button disabled={busy} onClick={() => setRole(r, "dismissed")}>
                        Dismiss
                      </button>
                    )
                  )}
                  {r.state === "added" && (
                    <button disabled={busy} onClick={() => setRole(r, "new")}>
                      Move back to new
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="empty">
          <Search />
          <h2>{show === "new" ? "No new roles" : show === "saved" ? "Nothing saved for later" : show === "added" ? "No roles added to Jobs yet" : "Nothing dismissed"}</h2>
          <p>
            {show === "new"
              ? watches.length
                ? "Roles that fit your keywords show here after each daily check. Use Check now to look right away."
                : "Watch a company first: its new roles that fit your keywords show here."
              : show === "dismissed"
                ? "Dismissed roles stay here and can be restored."
                : "Roles move here from New roles."}
          </p>
        </div>
      )}
      <WatchForm watch={editing} onClose={() => edit(null)} />
      <Modal open={!!asking} onClose={() => ask(null)} title="Stop watching this company?" label="Stop watching">
        {asking && (
          <>
            <p>
              “{asking.name}” and the roles found there leave this page. Jobs you already added stay. You get a few seconds to undo.
            </p>
            <footer className="formfoot">
              <button onClick={() => ask(null)}>Keep watching</button>
              <button
                className="primary danger-fill"
                onClick={() => {
                  app.deleteLater(asking.id, asking.name, { kind: "Unwatch", id: asking.id });
                  ask(null);
                }}
              >
                Stop watching
              </button>
            </footer>
          </>
        )}
      </Modal>
    </>
  );
}

function WatchForm({ watch, onClose }: { watch: Watch | null; onClose: () => void }) {
  const app = useApp();
  const [seen, setSeen] = useState<Watch | null>(null);
  const [url, setUrl] = useState("");
  const [found, setFound] = useState<Detected | null>(null);
  const [looking, setLooking] = useState(false);
  const [name, setName] = useState("");
  const [all, setAll] = useState(false);
  const [notify, setNotify] = useState(true);
  const [problem, report] = useState("");
  if (watch !== seen) {
    setSeen(watch);
    setUrl(watch?.url ?? "");
    setName(watch?.name ?? "");
    setAll(watch?.match_all ?? false);
    setNotify(watch?.notify ?? true);
    setFound(watch?.id ? { method: watch.method, board: watch.board, name: watch.name, count: 0, note: "" } : null);
    report("");
  }
  async function look() {
    const link = webAddress(url.trim());
    if (!/^https:\/\/[^\s/]+\.[^\s]+/i.test(link)) return report("Paste the full link of the career page, starting with https://");
    setLooking(true);
    report("");
    try {
      const d = await invoke<Detected>("watch_detect", { url: link });
      setFound(d);
      setUrl(link);
      if (!name.trim()) setName(d.name);
    } catch (e) {
      setFound(null);
      report(String(e));
    } finally {
      setLooking(false);
    }
  }
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!watch) return;
    if (!found) return report("Press Find job list first, so ApplyTrack knows how to read this page.");
    const data = new FormData(e.currentTarget);
    const ok = await app.run({
      kind: "Watch",
      watch: {
        ...watch,
        name: name.trim(),
        url: webAddress(url.trim()),
        method: found.method,
        board: found.board,
        keywords: String(data.get("keywords") ?? "").trim(),
        places: String(data.get("places") ?? "").trim(),
        match_all: all,
        notify,
      },
    });
    if (ok) {
      onClose();
      // A new company, or a new link, is read right away.
      window.setTimeout(() => app.checkWatches([]), 300);
    }
  }
  const isPage = found?.method === "page";
  return (
    <Modal open={!!watch} onClose={onClose} busy={app.busy || looking} title={watch?.id ? "Edit watched company" : "Watch a company"} label="Watched company">
      {watch && (
        <form className="recordform" onSubmit={submit} onInput={() => report("")}>
          <div className="grid">
            <Field label="Career page" wide group hint="The company's jobs page, or its Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Personio or Recruitee link">
              <div className="inline urlrow">
                <input
                  name="url"
                  aria-label="Career page"
                  value={url}
                  onChange={(e) => {
                    setUrl(e.target.value);
                    if (!watch.id || webAddress(e.target.value.trim()) !== watch.url) setFound(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void look();
                    }
                  }}
                  placeholder="https://…"
                  autoFocus
                  required
                />
                <button type="button" disabled={looking || !url.trim()} onClick={() => void look()}>
                  <Search /> {looking ? "Looking…" : "Find job list"}
                </button>
              </div>
            </Field>
            {found && (
              <p className={"callout wide" + (isPage ? " warn" : "")} role="status">
                {isPage ? (
                  <>
                    <b>No public job list found.</b> {methodHelp("page")}
                  </>
                ) : (
                  <>
                    <b>
                      Found {found.name ? found.name + "'s " : "a "}
                      {methodNames[found.method]}
                      {found.count ? " with " + found.count + " open role" + (found.count === 1 ? "" : "s") : ""}.
                    </b>{" "}
                    {methodHelp(found.method)}
                  </>
                )}
                {found.note && <> {found.note}</>}
              </p>
            )}
            <Field label="Company name">
              <input name="name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} placeholder="Example Corp" />
            </Field>
            {!isPage && (
              <>
                <Field label="Keywords" hint="Words in the role title, separated by commas. Empty shows every role." wide>
                  <input name="keywords" defaultValue={watch.keywords} placeholder="data engineer, machine learning, ML" maxLength={500} />
                </Field>
                <Field label="Match" group>
                  <Segmented
                    label="Keywords to match"
                    value={all ? "all" : "any"}
                    onChange={(v) => setAll(v === "all")}
                    options={[
                      { value: "any", label: "Any keyword" },
                      { value: "all", label: "All keywords" },
                    ]}
                  />
                </Field>
                <Field label="Places" hint="Optional, separated by commas: only roles whose location mentions one">
                  <input name="places" defaultValue={watch.places} placeholder="Remote, Germany, Nepal" maxLength={300} />
                </Field>
              </>
            )}
            <label className="check wide">
              <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
              Desktop notification when something new appears
            </label>
          </div>
          {problem && <p role="alert" className="callout warn">{problem}</p>}
          <footer className="formfoot">
            <button type="button" onClick={onClose}>
              Cancel
            </button>
            <button className="primary" disabled={app.busy || looking}>
              {watch.id ? "Save changes" : "Start watching"}
            </button>
          </footer>
        </form>
      )}
    </Modal>
  );
}
