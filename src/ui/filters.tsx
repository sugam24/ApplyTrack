/* Filters each page remembers, and a search box that takes several keywords. */
import { useEffect, useState, type KeyboardEvent } from "react";
import { Search, X } from "lucide-react";
import { Segmented } from "./controls";

/** Search state: finished keywords, the text still being typed, and how they combine. */
export type Keywords = { terms: string[]; text: string; mode: "all" | "any" };
export const noKeywords: Keywords = { terms: [], text: "", mode: "all" };

/** Every keyword (all) or at least one (any) appears somewhere in the record. */
export function matchKeywords(k: Keywords, haystack: string) {
  const words = [...k.terms, k.text.trim()].map((t) => t.toLowerCase()).filter(Boolean);
  if (!words.length) return true;
  const hay = haystack.toLowerCase();
  return k.mode === "any" ? words.some((w) => hay.includes(w)) : words.every((w) => hay.includes(w));
}
export const hasKeywords = (k: Keywords) => k.terms.length > 0 || k.text.trim() !== "";

/**
 * A page's filters, saved per page so they are still set next time. A preset
 * (for example a click on the dashboard) replaces the saved values it names.
 */
export function useRemembered<T extends Record<string, unknown>>(page: string, defaults: T, preset: Partial<T> = {}) {
  const key = "filters:" + page;
  const [state, setState] = useState<T>(() => {
    let saved: Partial<T> = {};
    try {
      saved = JSON.parse(localStorage.getItem(key) || "{}") as Partial<T>;
    } catch {
      saved = {};
    }
    const given = Object.fromEntries(Object.entries(preset).filter(([, v]) => v !== undefined && v !== "")) as Partial<T>;
    const merged = { ...defaults, ...saved, ...given };
    // A preset names exactly what to show, so other remembered filters are cleared.
    return Object.keys(given).length ? { ...defaults, ...given, ...pick(saved, ["sort"]) } : merged;
  });
  useEffect(() => {
    localStorage.setItem(key, JSON.stringify(state));
  }, [key, state]);
  const set = <K extends keyof T>(name: K, value: T[K]) => setState((s) => ({ ...s, [name]: value }));
  return [state, set, setState] as const;
}
function pick<T>(o: Partial<T>, keys: string[]) {
  return Object.fromEntries(Object.entries(o).filter(([k]) => keys.includes(k))) as Partial<T>;
}

/** The search box: press Enter or type a comma to keep a keyword and add another. */
export function KeywordSearch({
  value,
  onChange,
  label,
  placeholder,
}: {
  value: Keywords;
  onChange: (k: Keywords) => void;
  label: string;
  placeholder: string;
}) {
  const add = (text: string) => {
    const t = text.trim().replace(/,+$/, "").trim();
    if (!t || value.terms.some((x) => x.toLowerCase() === t.toLowerCase())) return { ...value, text: "" };
    return { ...value, terms: [...value.terms, t], text: "" };
  };
  function key(e: KeyboardEvent<HTMLInputElement>) {
    if ((e.key === "Enter" || e.key === ",") && value.text.trim()) {
      e.preventDefault();
      onChange(add(value.text));
    } else if (e.key === "Backspace" && !value.text && value.terms.length) {
      onChange({ ...value, terms: value.terms.slice(0, -1) });
    } else if (e.key === "Escape" && (value.text || value.terms.length)) {
      e.stopPropagation();
      onChange({ ...value, terms: [], text: "" });
    }
  }
  const several = value.terms.length + (value.text.trim() ? 1 : 0) > 1;
  return (
    <>
      <div className="searchbox keywords">
        <Search />
        {value.terms.map((t) => (
          <span className="keyword" key={t}>
            {t}
            <button
              type="button"
              aria-label={"Remove keyword " + t}
              onClick={() => onChange({ ...value, terms: value.terms.filter((x) => x !== t) })}
            >
              <X />
            </button>
          </span>
        ))}
        <input
          id="page-search"
          aria-label={label}
          placeholder={value.terms.length ? "Add another keyword" : placeholder}
          value={value.text}
          onChange={(e) => {
            const v = e.target.value;
            onChange(v.endsWith(",") ? add(v) : { ...value, text: v });
          }}
          onKeyDown={key}
        />
        {hasKeywords(value) ? (
          <button
            type="button"
            className="icon clear"
            aria-label="Clear search"
            title="Clear search"
            onClick={() => onChange({ ...value, terms: [], text: "" })}
          >
            <X />
          </button>
        ) : (
          <kbd>Ctrl K</kbd>
        )}
      </div>
      {several && (
        <Segmented<"all" | "any">
          small
          label="Keywords must match"
          value={value.mode}
          onChange={(mode) => onChange({ ...value, mode })}
          options={[
            { value: "all", label: "Match all" },
            { value: "any", label: "Match any" },
          ]}
        />
      )}
    </>
  );
}

/** "today", "3 d", "5 wk", "4 mo": how long ago a date was, for list badges. */
export function since(date: string, now = new Date()) {
  if (!date) return "";
  const days = Math.floor((now.getTime() - Date.parse(date + "T00:00:00")) / 86400000);
  if (Number.isNaN(days) || days < 0) return "";
  if (days === 0) return "today";
  if (days < 7 * 8) return (days < 14 ? `${days} d` : `${Math.floor(days / 7)} wk`) + " ago";
  return `${Math.floor(days / 30)} mo ago`;
}
