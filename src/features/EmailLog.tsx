/* Emails logged as sent for one record, newest first. */
import { useApp } from "../app/context";
import { niceDate } from "../ui/controls";

export function EmailLog({ target }: { target: string }) {
  const { outreach } = useApp();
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
            </details>
          </li>
        ))}
      </ul>
    </>
  );
}
