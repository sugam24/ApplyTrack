/* Small SVG charts. Colours come from CSS variables so light and dark themes
   each use their own validated steps. Every mark has a hover tooltip, and
   every chart can be read as a table by screen readers. */
import { useEffect, useRef, useState, type ReactNode } from "react";

export type Series = { name: string; color: string };
type Tip = { x: number; y: number; body: ReactNode } | null;

function useTip() {
  const [tip, setTip] = useState<Tip>(null);
  const box = useRef<HTMLDivElement>(null);
  const show = (e: React.MouseEvent, body: ReactNode) => {
    const r = box.current?.getBoundingClientRect();
    if (!r) return;
    setTip({ x: e.clientX - r.left, y: e.clientY - r.top, body });
  };
  const view = tip && (
    <div
      className="charttip"
      style={{ left: tip.x, top: tip.y }}
      role="tooltip"
    >
      {tip.body}
    </div>
  );
  return { box, show, hide: () => setTip(null), view };
}

function niceMax(n: number) {
  if (n <= 4) return Math.max(1, n);
  const step = Math.pow(10, Math.floor(Math.log10(n)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * step >= n) return m * step;
  return 10 * step;
}

/** Stacked columns over time, one stack per period. */
export function Columns({
  rows,
  series,
  height = 190,
  label,
}: {
  rows: { label: string; values: number[] }[];
  series: Series[];
  height?: number;
  label: string;
}) {
  const t = useTip();
  const [W, setW] = useState(640);
  useEffect(() => {
    const el = t.box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const max = niceMax(Math.max(0, ...rows.map((r) => r.values.reduce((a, b) => a + b, 0))));
  const ticks = max <= 4 ? Array.from({ length: max + 1 }, (_, i) => i) : max % 2 ? [0, max] : [0, max / 2, max];
  const left = 30,
    bottom = 24,
    top = 8,
    H = height,
    plot = H - bottom - top;
  const slot = (W - left) / Math.max(1, rows.length);
  const bar = Math.min(34, slot * 0.62);
  const every = Math.ceil(rows.length / Math.max(2, Math.floor(W / 70)));
  return (
    <div className="chart" ref={t.box} onMouseLeave={t.hide}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} width={W} height={H}>
        {ticks.map((v) => {
          const y = top + plot - (v / max) * plot;
          return (
            <g key={v}>
              <line x1={left} x2={W} y1={y} y2={y} className={v ? "grid" : "axis"} />
              <text x={left - 6} y={y + 4} className="tick" textAnchor="end">
                {v}
              </text>
            </g>
          );
        })}
        {rows.map((r, i) => {
          let acc = 0;
          const x = left + i * slot + (slot - bar) / 2;
          const total = r.values.reduce((a, b) => a + b, 0);
          return (
            <g
              key={r.label + i}
              onMouseMove={(e) =>
                t.show(
                  e,
                  <>
                    <b>{r.label}</b>
                    {series.map((s, k) => (
                      <span key={s.name}>
                        <i className="dot" style={{ background: s.color }} />
                        {s.name} <b>{r.values[k]}</b>
                      </span>
                    ))}
                    {series.length > 1 && <span>Total <b>{total}</b></span>}
                  </>,
                )
              }
            >
              <rect x={left + i * slot} y={top} width={slot} height={plot} className="hit" />
              {r.values.map((v, k) => {
                if (!v) return null;
                const h = (v / max) * plot;
                const y = top + plot - acc - h;
                acc += h;
                const last = r.values.slice(k + 1).every((x) => !x);
                return (
                  <path
                    key={k}
                    d={roundTop(x, y + (k ? 0 : 0), bar, Math.max(1, h - (last ? 0 : 2)), last ? 3 : 0)}
                    fill={series[k].color}
                  />
                );
              })}
              {i % every === 0 && (
                <text x={x + bar / 2} y={H - 6} className="tick" textAnchor="middle">
                  {r.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {series.length > 1 && (
        <div className="legend">
          {series.map((s) => (
            <span key={s.name}>
              <i className="dot" style={{ background: s.color }} />
              {s.name}
            </span>
          ))}
        </div>
      )}
      {t.view}
      <div className="sr-only">
      <table>
        <caption>{label}</caption>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label}>
              <th>{r.label}</th>
              {r.values.map((v, k) => (
                <td key={k}>
                  {series[k].name} {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </div>
  );
}
function roundTop(x: number, y: number, w: number, h: number, r: number) {
  r = Math.min(r, h, w / 2);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

/** Horizontal bars with labels and values, longest first. */
export function Bars({
  rows,
  label,
  color = "var(--series-1)",
  empty = "Nothing to show yet.",
  onPick,
}: {
  rows: { label: string; value: number; color?: string; note?: string }[];
  label: string;
  color?: string;
  empty?: string;
  onPick?: (label: string) => void;
}) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <p className="muted">{empty}</p>;
  return (
    <ul className="bars" aria-label={label}>
      {rows.map((r) => (
        <li key={r.label}>
          <button
            type="button"
            className="barrow"
            disabled={!onPick}
            onClick={() => onPick?.(r.label)}
            title={`${r.label}: ${r.value}`}
          >
            <span className="barlabel">{r.label}</span>
            <span className="bartrack">
              <span
                className="barfill"
                style={{ width: Math.max(2, (r.value / max) * 100) + "%", background: r.color ?? color }}
              />
            </span>
            <b>{r.value}</b>
            {r.note && <small>{r.note}</small>}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** A ring split into named parts, with the total in the middle. */
export function Donut({
  parts,
  label,
  center,
  onPick,
}: {
  parts: { label: string; value: number; color: string }[];
  label: string;
  center?: string;
  onPick?: (label: string) => void;
}) {
  const t = useTip();
  const total = parts.reduce((a, b) => a + b.value, 0);
  const R = 52,
    r = 36,
    C = 64;
  let angle = -Math.PI / 2;
  const shown = parts.filter((p) => p.value);
  return (
    <div className="donut" ref={t.box} onMouseLeave={t.hide}>
      <svg viewBox="0 0 128 128" role="img" aria-label={label}>
        {!total && <circle cx={C} cy={C} r={(R + r) / 2} className="ring" strokeWidth={R - r} fill="none" />}
        {shown.map((p) => {
          const sweep = (p.value / total) * Math.PI * 2;
          const gap = shown.length > 1 ? 0.03 : 0;
          const a0 = angle + gap / 2,
            a1 = angle + sweep - gap / 2;
          angle += sweep;
          const large = a1 - a0 > Math.PI ? 1 : 0;
          const pt = (rad: number, a: number) => `${C + rad * Math.cos(a)},${C + rad * Math.sin(a)}`;
          const d =
            shown.length === 1
              ? `M${C},${C - R}A${R},${R} 0 1 1 ${C - 0.01},${C - R}L${C - 0.01},${C - r}A${r},${r} 0 1 0 ${C},${C - r}Z`
              : `M${pt(R, a0)}A${R},${R} 0 ${large} 1 ${pt(R, a1)}L${pt(r, a1)}A${r},${r} 0 ${large} 0 ${pt(r, a0)}Z`;
          return (
            <path
              key={p.label}
              d={d}
              fill={p.color}
              className={onPick ? "pick" : ""}
              onClick={() => onPick?.(p.label)}
              onMouseMove={(e) =>
                t.show(
                  e,
                  <>
                    <b>{p.label}</b>
                    <span>
                      {p.value} · {Math.round((p.value / total) * 100)}%
                    </span>
                  </>,
                )
              }
            />
          );
        })}
        <text x={C} y={C + 2} textAnchor="middle" className="donutnum">
          {total}
        </text>
        <text x={C} y={C + 18} textAnchor="middle" className="tick">
          {center ?? "total"}
        </text>
      </svg>
      <ul className="legend vertical">
        {parts.map((p) => (
          <li key={p.label}>
            <button type="button" disabled={!onPick} onClick={() => onPick?.(p.label)}>
              <i className="dot" style={{ background: p.color }} />
              <span>{p.label}</span>
              <b>{p.value}</b>
            </button>
          </li>
        ))}
      </ul>
      {t.view}
    </div>
  );
}

/** Steps that narrow: sent, answered, interviewed, offered. */
export function Funnel({
  steps,
  label,
}: {
  steps: { label: string; value: number; hint?: string }[];
  label: string;
}) {
  const top = Math.max(1, steps[0]?.value ?? 1);
  return (
    <ol className="funnel" aria-label={label}>
      {steps.map((s, i) => (
        <li key={s.label} title={s.hint}>
          <span className="flabel2">{s.label}</span>
          <span className="ftrack">
            <span
              className="ffill"
              style={{ width: Math.max(s.value ? 3 : 0, (s.value / top) * 100) + "%", opacity: 1 - i * 0.14 }}
            />
          </span>
          <b>{s.value}</b>
          <small>{i ? (steps[0].value ? Math.round((s.value / steps[0].value) * 100) + "%" : "—") : ""}</small>
        </li>
      ))}
    </ol>
  );
}

/** A thin stacked bar across the width: the whole pipeline at a glance. */
export function Pipeline({
  parts,
  label,
  onPick,
}: {
  parts: { label: string; value: number; color: string }[];
  label: string;
  onPick?: (label: string) => void;
}) {
  const total = parts.reduce((a, b) => a + b.value, 0);
  return (
    <div className="pipeline">
      <div className="pipebar" role="img" aria-label={label}>
        {total ? (
          parts
            .filter((p) => p.value)
            .map((p) => (
              <span
                key={p.label}
                title={`${p.label}: ${p.value}`}
                style={{ flex: p.value, background: p.color }}
              />
            ))
        ) : (
          <span className="emptybar" />
        )}
      </div>
      <div className="legend">
        {parts.map((p) => (
          <button type="button" key={p.label} disabled={!onPick} onClick={() => onPick?.(p.label)}>
            <i className="dot" style={{ background: p.color }} />
            {p.label} <b>{p.value}</b>
          </button>
        ))}
      </div>
    </div>
  );
}
