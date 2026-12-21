import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Select, opts } from "../ui/controls";

type Proposal = {
  event: string;
  target: string;
  reason: string;
  strong: boolean;
};
type Entry = {
  key: string;
  review: boolean;
  date: string;
  proposal: Proposal | null;
};
type Choice = { key: string; target: string; event: string };
type Summary = {
  sender?: string;
  partial?: boolean;
  entries?: Entry[];
  imported?: (Choice & { date: string })[];
  connected: boolean;
  last: string | null;
  allowed: number;
  review: number;
  excluded: number;
  schedule: string;
};
type Action =
  | `${"Inspect" | "Allow" | "Block" | "Domain" | "Read" | "Analyze" | "Auto" | "Open"}:${string}`
  | "Status"
  | "Sync"
  | "Connect"
  | "Reconnect"
  | "Disconnect"
  | "Revoke"
  | "Manual"
  | "Startup"
  | "Every15"
  | "Cancel";

export function useGmail(active: boolean) {
  const [state, set] = useState<Summary>();
  const [pending, busy] = useState<Action>();
  const [error, note] = useState("");
  const running = useRef(false);
  const run = useCallback(
    async (action: Action) => {
      if (!active || running.current) return;
      running.current = true;
      busy(action);
      note("");
      try {
        const data = await invoke<Summary>("gmail", { action });
        set(data);
        return data;
      } catch (e) {
        note(String(e));
      } finally {
        busy(undefined);
        running.current = false;
      }
    },
    [active],
  );
  useEffect(() => {
    if (!active) return;
    let current = true;
    void run("Status").then((data) => {
      if (
        current &&
        data?.connected &&
        ["Startup", "Every15"].includes(data.schedule)
      )
        void run("Sync");
    });
    return () => {
      current = false;
    };
  }, [active, run]);
  useEffect(() => {
    if (!active || state?.schedule !== "Every15") return;
    const timer = window.setInterval(() => void run("Sync"), 900000);
    return () => window.clearInterval(timer);
  }, [active, state?.schedule, run]);
  const label = !active
    ? "Gmail unavailable"
    : !state
      ? "Gmail status unavailable"
      : !state.connected
        ? "Gmail disconnected"
        : pending === "Sync"
          ? "Syncing Gmail"
          : (state.last
              ? "Gmail last synced " + new Date(state.last).toLocaleString()
              : "Gmail connected · no sync yet") +
            ` · ${state.allowed + state.review} pending email ${
              state.allowed + state.review === 1 ? "review" : "reviews"
            }`;
  return {
    state,
    run,
    pending,
    error,
    label,
    cancel: async () => {
      try {
        await invoke("gmail", { action: "Cancel" });
      } catch (e) {
        note(String(e));
      }
    },
  };
}

export default function Gmail({
  mail,
  privacy,
  targets = new Map(),
  linkable = targets,
  commit,
  reload,
  add,
}: {
  mail: ReturnType<typeof useGmail>;
  privacy: () => void;
  targets?: Map<string, string>;
  /** Records a suggestion may link to. Defaults to targets. */
  linkable?: Map<string, string>;
  commit?: (decision: Choice) => Promise<boolean>;
  reload?: () => Promise<boolean>;
  add?: () => void;
}) {
  const [checked, confirm] = useState(false);
  const { state, run, pending, error, label } = mail;
  const [selected, select] = useState<string[]>([]);
  const [auto, enable] = useState(false);
  const [batch, setBatch] = useState(false);
  const [limit, more] = useState(20);
  const stopped = useRef(false);
  useEffect(
    () => () => {
      stopped.current = true;
    },
    [],
  );
  const entries = state?.entries ?? [];
  const chosen = entries.filter(
    (e) => !e.review && !e.proposal && selected.includes(e.key),
  );
  async function decide(choice: Choice) {
    if (await commit?.(choice)) await run("Status");
  }
  async function analyze() {
    stopped.current = false;
    setBatch(true);
    try {
      for (const e of chosen) {
        if (
          stopped.current ||
          !(await run(`${auto ? "Auto" : "Analyze"}:${e.key}`))
        )
          break;
        select((ids) => ids.filter((k) => k !== e.key));
        if (auto && !(await reload?.())) break;
      }
    } finally {
      setBatch(false);
    }
  }
  return (
    <div className="gmail">
      <section className="pad">
        <header>
          <h2>Gmail test account</h2>
          <small>{label}</small>
        </header>
        {error && <p role="alert">{error}</p>}
        {pending && (
          <div className="inline">
            <p role="status">
              {pending === "Connect" || pending === "Reconnect"
                ? "Complete sign-in in the system browser."
                : "Working…"}
            </p>
            {(["Connect", "Reconnect", "Sync"].includes(pending) || pending.includes(":")) &&
              !batch && <button onClick={mail.cancel}>Cancel</button>}
          </div>
        )}
        {!state ? (
          <button disabled={!!pending} onClick={() => run("Status")}>
            Reload status
          </button>
        ) : state.connected ? (
          <>
            <div className="stats">
              {[
                ["Eligible", state.allowed],
                ["Needs review", state.review],
                ["Excluded last sync", state.excluded],
              ].map(([title, n]) => (
                <div key={title}>
                  {title}
                  <b>{n}</b>
                </div>
              ))}
            </div>
            <p>
              Sync reads metadata only. Set the history range in Privacy. Saving
              rules clears pending suggestions and requires a fresh sync.
            </p>
            <label>
              Sync schedule
              <Select
                value={state.schedule}
                disabled={!!pending}
                onChange={(v) => run(v as Action)}
                options={[
                  { value: "Manual", label: "Manual only" },
                  { value: "Startup", label: "On launch" },
                  { value: "Every15", label: "On launch and every 15 minutes while open" },
                ]}
              />
            </label>
            <div className="inline">
              <button
                className="primary"
                disabled={!!pending}
                onClick={() => run("Sync")}
              >
                {state.partial ? "Resume sync" : "Sync now"}
              </button>
              {state.schedule !== "Manual" && (
                <button disabled={!!pending} onClick={() => run("Manual")}>
                  Pause automatic sync
                </button>
              )}
            </div>
            <h2>Historical preview · {entries.length} pending</h2>
            <p>
              Inspect a sender before granting permission. Read once or analyze
              requests one full message at a time. Inline data may arrive. Only
              plain text is analyzed in memory. No attachments are requested
              separately.
            </p>
            {entries.some((e) => !e.review && !e.proposal) && (
              <>
                <label className="inline">
                  <input
                    type="checkbox"
                    checked={auto}
                    disabled={batch}
                    onChange={(e) => enable(e.target.checked)}
                  />
                  Automatically apply strong matches from approved contacts in
                  this selection (confirmations, replies and rejections). Sender
                  addresses can be spoofed.
                </label>
                <div className="inline">
                  <button
                    disabled={batch}
                    onClick={() =>
                      select(
                        entries
                          .slice(0, limit)
                          .filter((e) => !e.review && !e.proposal)
                          .map((e) => e.key),
                      )
                    }
                  >
                    Select eligible on screen
                  </button>
                  <button
                    disabled={batch || !!pending || !chosen.length}
                    className="primary"
                    onClick={analyze}
                  >
                    Analyze selected ({chosen.length})
                  </button>
                </div>
              </>
            )}
            {batch && (
              <button
                onClick={() => {
                  stopped.current = true;
                  void mail.cancel();
                }}
              >
                Stop analysis
              </button>
            )}
            {entries.slice(0, limit).map((e) => (
              <ReviewRow
                key={e.key + !!e.proposal}
                entry={e}
                run={run}
                disabled={batch || !!pending}
                targets={linkable}
                decide={decide}
                add={add}
                checked={selected.includes(e.key)}
                toggle={() =>
                  select((ids) =>
                    ids.includes(e.key)
                      ? ids.filter((k) => k !== e.key)
                      : [...ids, e.key],
                  )
                }
              />
            ))}
            {entries.length > limit && (
              <button onClick={() => more(limit + 20)}>
                Show more messages
              </button>
            )}
            <h2>Renew sign-in</h2>
            <p>
              Google test projects expire sign-in after about seven days. If
              sync reports that authorization expired, reconnect with the same
              test account. Pending items, the checkpoint and imports stay.
            </p>
            <button disabled={!!pending} onClick={() => run("Reconnect")}>
              Reconnect test account
            </button>
            <h2>Remove connection</h2>
            <p>
              Imported events and deduplication fingerprints remain in the
              workspace. Disconnect removes the local refresh token, message IDs
              and checkpoint. Revoking also asks Google to remove this app’s
              access.
            </p>
            <div className="inline">
              <button disabled={!!pending} onClick={() => run("Disconnect")}>
                Disconnect locally
              </button>
              <button disabled={!!pending} onClick={() => run("Revoke")}>
                Revoke and disconnect
              </button>
            </div>
          </>
        ) : (
          <>
            <p>
              Use a separate Google test account containing only synthetic
              messages. Review metadata first. Content analysis is optional and
              imports are saved with your other records.
            </p>
            <div className="warning">
              <b>
                Google’s read-only permission covers the entire mailbox,
                including attachments.
              </b>
              <p>
                Even headers can be sensitive. Local exclusions cannot restrict
                a stolen token. Never paste a password, client secret or token
                into chat.
              </p>
            </div>
            <ol>
              <li>
                Enable Gmail API and register your test user in Google Cloud.
              </li>
              <li>
                Create a Desktop app OAuth client and download its JSON outside
                the project.
              </li>
              <li>
                Review exclusions and history range, then select the JSON in the
                native file picker.
              </li>
            </ol>
            <label className="inline">
              <input
                type="checkbox"
                checked={checked}
                disabled={!!pending}
                onChange={(e) => confirm(e.target.checked)}
              />
              I understand the scope and will use a test account.
            </label>
            <button
              className="primary"
              disabled={!checked || !!pending}
              onClick={() => {
                confirm(false);
                void run("Connect");
              }}
            >
              Connect test account
            </button>
          </>
        )}
        {!!state?.imported?.length && (
          <details>
            <summary>Imported events ({state.imported.length})</summary>
            {state.imported.map((i) => (
              <div className="inline" key={i.key}>
                {i.date} · {i.event} · {targets.get(i.target) ?? "Unavailable"}
                <button
                  disabled={!!pending || batch}
                  onClick={() => decide({ ...i, event: "Undo" })}
                >
                  Undo
                </button>
              </div>
            ))}
          </details>
        )}
        <button disabled={!!pending} onClick={privacy}>
          Review privacy rules
        </button>
      </section>
    </div>
  );
}

function ReviewRow({
  entry: e,
  run,
  disabled,
  targets,
  decide,
  add,
  checked,
  toggle,
}: {
  entry: Entry;
  run: ReturnType<typeof useGmail>["run"];
  disabled: boolean;
  targets: Map<string, string>;
  decide: (c: Choice) => Promise<void>;
  add?: () => void;
  checked: boolean;
  toggle: () => void;
}) {
  const [sender, setSender] = useState("");
  const [target, link] = useState(e.proposal?.target ?? "");
  const [event, edit] = useState(e.proposal?.event ?? "Uncertain");
  const p = e.proposal;
  return (
    <fieldset className="mailRow" disabled={disabled}>
      <legend>
        {e.date} ·{" "}
        {p
          ? "Review suggestion"
          : e.review
            ? "Permission required"
            : "Eligible"}{" "}
        · {e.key.slice(0, 6)}
      </legend>
      <div className="inline">
        {!e.review && !p && (
          <label className="inline">
            <input type="checkbox" checked={checked} onChange={toggle} />
            Select
          </label>
        )}
        <button onClick={() => run(`Open:${e.key}`)}>Open in Gmail</button>
        <button
          onClick={async () =>
            setSender((await run(`Inspect:${e.key}`))?.sender ?? "")
          }
        >
          Inspect sender
        </button>
        <button
          onClick={() => decide({ key: e.key, target: "", event: "Ignore" })}
        >
          Ignore
        </button>
      </div>
      {sender && (
        <>
          <p>{sender}</p>
          <div className="inline">
            {!p && (
              <button className="primary" onClick={() => run(`Read:${e.key}`)}>
                Read once
              </button>
            )}
            <button onClick={() => run(`Allow:${e.key}`)}>Allow sender</button>
            <button onClick={() => run(`Block:${e.key}`)}>Block sender</button>
            <button onClick={() => run(`Domain:${e.key}`)}>Block domain</button>
          </div>
        </>
      )}
      {p && (
        <>
          <p>
            {p.event} · {p.reason}
          </p>
          <div className="inline">
            <label>
              Event
              <Select
                value={event}
                onChange={edit}
                options={opts([
                  "Confirmation",
                  "Reply",
                  "Sent",
                  "Rejected",
                  "Interview",
                  "Assessment",
                  "Documents",
                  "Offer",
                  "Admission",
                  "Funding",
                  "Uncertain",
                ])}
              />
            </label>
            <label>
              Link to
              <Select
                searchable
                value={target}
                onChange={link}
                options={[
                  { value: "", label: "Choose record" },
                  ...Array.from(targets, ([id, label]) => ({ value: id, label })),
                ]}
              />
            </label>
          </div>
          <p>
            {["Interview", "Assessment", "Documents"].includes(event)
              ? "Create a review task due today."
              : event === "Rejected"
                ? "Mark an active application rejected."
                : event === "Confirmation"
                  ? "Mark an early application submitted or applied. Later stages stay unchanged."
                  : ["Reply", "Sent"].includes(event)
                    ? "Log communication and update early professor outreach stages."
                    : "Record this event without changing status."}
          </p>
          <div className="inline">
            <button
              disabled={!targets.has(target)}
              className="primary"
              onClick={() => decide({ key: e.key, target, event })}
            >
              Approve import
            </button>
            {!target && event === "Confirmation" && (
              <button onClick={add}>Add a job first</button>
            )}
          </div>
        </>
      )}
    </fieldset>
  );
}
