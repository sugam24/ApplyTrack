/* A fee or stipend in the person's home currency, clearly approximate. */
import { useApp } from "../app/context";
import { approx } from "./money";

export function Approx({ text, hint = "" }: { text: string; hint?: string }) {
  const { rates, home } = useApp();
  const value = approx(text, home, rates, hint);
  if (!value) return null;
  const title =
    (rates?.notes ?? []).join(" ") + (rates?.stale ? " Saved rates: the latest download failed, so these may be out of date." : "");
  return (
    <small className="approx" title={title}>
      {value} <span className="muted">approx.{rates?.stale ? " (saved rates)" : ""}</span>
    </small>
  );
}
