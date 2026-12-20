import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ShieldCheck, FlaskConical } from "lucide-react";

const lists = {
  domains: "Protected domains",
  blocked: "Blocked senders and recipients",
  protectedLabels: "Protected labels",
  protectedThreads: "Protected conversation IDs",
  sensitive: "Sensitive subject phrases",
  contacts: "Approved contacts",
  labels: "Approved labels",
  threads: "Approved conversation IDs",
};
type List = keyof typeof lists;
type Policy = Record<List, string[]> & {
  mode: "Strict" | "Balanced" | "Automatic";
  history: string;
  start: string;
  end: string;
  subdomains: boolean;
};
const ranges = {
  "7d": "7 days",
  "30d": "30 days",
  "90d": "90 days",
  "6m": "6 months",
  "12m": "12 months",
  custom: "Custom dates",
};
const modes = {
  Strict: "Require an approved contact, label or conversation.",
  Balanced:
    "Also allow relevant recruiting platforms. Ask before reading unfamiliar candidates.",
  Automatic:
    "Include unfamiliar messages with an application signal without asking. Exclusions still win.",
};
const inputFields = {
  from: "From",
  to: "To",
  cc: "Cc",
  bcc: "Bcc",
  subject: "Subject",
  labels: "Labels",
  thread: "Conversation ID",
  date: "Message date",
};
type Example = Record<keyof typeof inputFields, string> & {
  sent: boolean;
  complete: boolean;
};
const examples: Record<string, Partial<Example>> = {
  "Bank domain": { from: "team@alerts.bank.test", thread: "approved-thread" },
  "One-time code": {
    subject: "Your interview verification OTP 123456",
    thread: "approved-thread",
  },
  "Blocked recipient": {
    bcc: "personal@example.test",
    thread: "approved-thread",
  },
  "Protected conversation": {
    thread: "private-thread",
    from: "mentor@campus.test",
  },
  "Protected label": { labels: "Private", thread: "approved-thread" },
  "Missing metadata": { complete: false },
  "Approved contact": { from: "mentor@campus.test" },
  "Known platform": { from: "recruiting@jobs.lever.co" },
  "Unknown sender": {},
  "Unrelated message": { subject: "Lunch plans" },
};
function sample(name: string): Example {
  const now = new Date();
  return {
    from: "hiring@employer.test",
    to: "me@example.test",
    cc: "",
    bcc: "",
    subject: "Interview invitation",
    thread: "new-thread",
    labels: "Inbox",
    date: new Date(+now - now.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 10),
    sent: false,
    complete: true,
    ...examples[name],
  };
}
const split = (s: string) =>
  s.trim() ? s.split(",").map((v) => v.trim()) : [];
type Report = {
  decision: "Blocked" | "Allowed" | "Ignored" | "Review";
  reason: string;
  requests: number;
};
export async function simulate(policy: Policy, example: Example, once = false) {
  const { to, cc, bcc, labels, ...other } = example;
  return invoke<Report>("simulate_privacy", {
    policy,
    metadata: {
      ...other,
      id: "local-fixture",
      to: split(to),
      cc: split(cc),
      bcc: split(bcc),
      labels: split(labels),
    },
    once,
  });
}

export async function checkPrivacyBridge() {
  const policy = await invoke<Policy>("privacy_rules", { update: null });
  for (const name of Object.keys(examples)) {
    const expected = ["Approved contact", "Known platform"].includes(name)
      ? "Allowed"
      : name === "Unknown sender"
        ? "Review"
        : name === "Unrelated message"
          ? "Ignored"
          : "Blocked";
    const result = await simulate(policy, sample(name));
    if (
      result.decision !== expected ||
      result.requests !== Number(expected === "Allowed")
    )
      throw Error("Synthetic privacy check failed");
  }
}

export default function Privacy({ onSaved }: { onSaved?: () => void } = {}) {
  const [policy, change] = useState<Policy>();
  const [saved, remember] = useState<Policy>();
  const [error, issue] = useState("");
  const [pending, working] = useState(false);
  const [fixture, choose] = useState("Bank domain");
  const [message, edit] = useState(sample("Bank domain"));
  const [report, show] = useState<Report>();
  const [notice, tell] = useState("");
  const [rules, configure] = useState(false);
  async function load(update: Policy | null) {
    working(true);
    issue("");
    tell("");
    try {
      const result = await invoke<Policy>("privacy_rules", { update });
      remember(result);
      change(result);
      show(undefined);
      if (update) {
        tell("Saved to encrypted storage.");
        onSaved?.();
      }
    } catch (e) {
      issue(String(e));
    } finally {
      working(false);
    }
  }
  useEffect(() => {
    void load(null);
  }, []);
  if (!policy)
    return error ? (
      <section className="pad">
        <p role="alert">{error}</p>
        <button onClick={() => load(null)}>Retry</button>
      </section>
    ) : (
      <p>Loading privacy rules…</p>
    );
  const draft = policy;
  function clean(): Policy {
    const result = { ...draft };
    for (const key of Object.keys(lists) as List[])
      result[key] = [
        ...new Set(result[key].map((s) => s.trim()).filter(Boolean)),
      ];
    return result;
  }
  function update(patch: Partial<Policy>) {
    change({ ...draft, ...patch });
    issue("");
    show(undefined);
    tell("");
  }
  function add(k: List, value: string) {
    update({ [k]: [...draft[k], value] });
    tell("Draft updated. Run again to check it, then save to keep this rule.");
  }
  async function test(once = false) {
    working(true);
    issue("");
    show(undefined);
    tell("");
    try {
      show(await simulate(clean(), message, once));
    } catch (e) {
      issue(String(e));
    } finally {
      working(false);
    }
  }
  const dirty = JSON.stringify(saved) !== JSON.stringify(policy);
  return (
    <div className="privacy">
      <section className="pad">
        <header>
          <h2>
            <ShieldCheck /> Email privacy
          </h2>
          <small>Offline simulator</small>
        </header>
        <p>
          Gmail read-only access can cover your entire mailbox, including
          attachments. Local filters cannot limit a stolen token. A separate
          mailbox with selective forwarding can reduce exposure, but may miss
          sent mail.
        </p>
        <p>
          Protected senders, recipients, domains, labels, conversations and
          sensitive subjects override approvals. No domain list covers every
          bank. The starting examples use fictitious addresses.
        </p>
        <fieldset disabled={pending}>
          <div className="grid">
            <label>
              Privacy mode
              <select
                value={policy.mode}
                onChange={(e) =>
                  update({ mode: e.target.value as Policy["mode"] })
                }
              >
                {Object.keys(modes).map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </label>
            <label>
              History range
              <select
                value={policy.history}
                onChange={(e) => update({ history: e.target.value })}
              >
                {Object.entries(ranges).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {policy.history === "custom" && (
            <div className="grid">
              <label>
                Start date
                <input
                  type="date"
                  value={policy.start}
                  onChange={(e) => update({ start: e.target.value })}
                />
              </label>
              <label>
                End date
                <input
                  type="date"
                  value={policy.end}
                  onChange={(e) => update({ end: e.target.value })}
                />
              </label>
            </div>
          )}
          <p>{modes[policy.mode]}</p>
          <button aria-expanded={rules} onClick={() => configure(!rules)}>
            {rules ? "Hide" : "Edit"} exclusions and approvals
          </button>
          {rules && (
            <>
              <p>
                One value per line. Use bare domains and plain email addresses.
                Label names and conversation IDs refer to individual messages’
                metadata.
              </p>
              <label className="inline">
                <input
                  type="checkbox"
                  checked={policy.subdomains}
                  onChange={(e) => update({ subdomains: e.target.checked })}
                />
                Protect subdomains too
              </label>
              {["Exclusions", "Approvals"].map((title, i) => (
                <div key={title}>
                  <h3>{title}</h3>
                  <div className="grid">
                    {(Object.keys(lists) as List[])
                      .slice(i ? 5 : 0, i ? 8 : 5)
                      .map((k) => (
                        <label key={k}>
                          {lists[k]}
                          <textarea
                            autoComplete="off"
                            spellCheck={false}
                            rows={3}
                            value={policy[k].join("\n")}
                            onChange={(e) =>
                              update({ [k]: e.target.value.split("\n") })
                            }
                          />
                        </label>
                      ))}
                  </div>
                </div>
              ))}
            </>
          )}
          <footer>
            <button
              className="primary"
              disabled={!dirty}
              onClick={() => load(clean())}
            >
              Save rules
            </button>
            {dirty && (
              <>
                <button
                  onClick={() => {
                    change(saved);
                    show(undefined);
                    issue("");
                    tell("");
                  }}
                >
                  Discard changes
                </button>
                <small>Unsaved · leaving this page discards changes</small>
              </>
            )}
          </footer>
        </fieldset>
      </section>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      <section className="pad">
        <header>
          <h2>
            <FlaskConical /> Privacy simulator
          </h2>
        </header>
        <p>
          Test the current draft using synthetic metadata only. A mock counter
          stands in for the mailbox. No message content is read or saved.
        </p>
        <fieldset disabled={pending}>
          <label>
            Example
            <select
              value={fixture}
              onChange={(e) => {
                choose(e.target.value);
                edit(sample(e.target.value));
                show(undefined);
                issue("");
                tell("");
              }}
            >
              {Object.keys(examples).map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
          <p>
            {message.from} · {message.subject}
          </p>
          <details>
            <summary>Inspect or change metadata</summary>
            <p>
              Separate recipients and labels with commas. Use made-up details
              only.
            </p>
            <div className="grid">
              {(Object.keys(inputFields) as (keyof typeof inputFields)[]).map(
                (key) => (
                  <label key={key}>
                    {inputFields[key]}
                    <input
                      type={key === "date" ? "date" : "text"}
                      autoComplete="off"
                      value={message[key]}
                      onChange={(e) => {
                        edit({ ...message, [key]: e.target.value });
                        show(undefined);
                      }}
                    />
                  </label>
                ),
              )}
            </div>
            <label className="inline">
              <input
                type="checkbox"
                checked={message.sent}
                onChange={(e) => {
                  edit({ ...message, sent: e.target.checked });
                  show(undefined);
                }}
              />
              Outgoing message
            </label>
            <label className="inline">
              <input
                type="checkbox"
                checked={message.complete}
                onChange={(e) => {
                  edit({ ...message, complete: e.target.checked });
                  show(undefined);
                }}
              />
              Critical metadata is complete
            </label>
          </details>
          <footer>
            <button className="primary" onClick={() => test()}>
              Run simulation
            </button>
          </footer>
          {report && (
            <div className="verdict" role="status">
              <header>
                <b>{report.decision}</b>
                <span>
                  {report.requests} mock body{" "}
                  {report.requests === 1 ? "request" : "requests"}
                </span>
              </header>
              <p>{report.reason}</p>
              {report.decision === "Review" && (
                <footer>
                  <button onClick={() => test(true)}>Read once</button>
                  <button
                    onClick={() =>
                      show({
                        decision: "Ignored",
                        reason: "Ignored for this simulation",
                        requests: 0,
                      })
                    }
                  >
                    Ignore
                  </button>
                  {!message.sent && (
                    <>
                      <button onClick={() => add("contacts", message.from)}>
                        Allow sender
                      </button>
                      <button onClick={() => add("blocked", message.from)}>
                        Block sender
                      </button>
                      <button
                        onClick={() =>
                          add("domains", message.from.split("@")[1])
                        }
                      >
                        Block domain
                      </button>
                    </>
                  )}
                </footer>
              )}
            </div>
          )}
        </fieldset>
      </section>
    </div>
  );
}
