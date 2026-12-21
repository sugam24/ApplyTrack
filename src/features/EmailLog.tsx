/* Emails logged as sent for one record, newest first. */
import { useApp } from "../app/context";
import { niceDate } from "../ui/controls";
import { versionLabel } from "./cvs";

export function EmailLog({ target }: { target: string }) {
  const { outreach, docs, view, cvs } = useApp();
  const emails = outreach.emails.filter((e) => e.target === target);
  if (!emails.length) return null;
  return (
    <>
      <h4>Emails you sent</h4>
      <ul className="timeline emails">
        {emails.map((e) => (
          <li key={e.id}>
            <time>{niceDate(e.sent)}</time>
            <details>
              <summary>
                <b>{e.subject || "(no subject)"}</b>
                <small>
                  {e.recipient ? "to " + e.recipient + " · " : ""}
                  {e.template}
                </small>
              </summary>
              <p className="prose">{e.body}</p>
              {e.cv && (() => {
                const doc = docs.find((d) => d.digest === e.cv);
                return (
                  <p className="small">
                    CV attached:{" "}
                    {doc ? (
                      <button className="link" onClick={() => view(doc)}>
                        {doc.filename}
                      </button>
                    ) : (
                      "a file no longer in ApplyTrack"
                    )}
                    {versionLabel(cvs, e.cv) && <span className="muted"> · {versionLabel(cvs, e.cv)}</span>}
                  </p>
                );
              })()}
            </details>
          </li>
        ))}
      </ul>
    </>
  );
}
