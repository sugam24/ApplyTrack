/* Fees and stipends shown in the person's home currency. Amounts are read
   from what was typed ("€1,500", "1500 EUR", "$90", "USD 25,000–30,000") and
   converted with saved rates: always approximate, always labeled. */
export type Rates = { per_eur: Record<string, number>; date: string; fetched: string; notes: string[]; stale: boolean };

export const homeCurrencies = ["NPR", "USD", "EUR", "INR", "GBP", "CAD", "AUD", "CHF", "JPY", "SGD", "AED", "CNY"];
export const DEFAULT_HOME = "NPR";

const SYMBOLS: [RegExp, string][] = [
  [/€/, "EUR"],
  [/£/, "GBP"],
  [/₹/, "INR"],
  [/¥/, "JPY"],
  [/C\$|CA\$/, "CAD"],
  [/A\$|AU\$/, "AUD"],
  [/S\$/, "SGD"],
  [/NRs\.?|Rs\.?|रु/, "NPR"],
  [/\$/, "USD"],
];
const WORDS: [RegExp, string][] = [
  [/\beuros?\b/i, "EUR"],
  [/\bdollars?\b/i, "USD"],
  [/\bpounds?\b/i, "GBP"],
  [/\brupees?\b/i, "INR"],
];

export type Amount = { low: number; high: number; currency: string; rest: string };

/** The first amount (or range) in a piece of text, with its currency. */
export function readAmount(text: string, hint = ""): Amount | null {
  if (!text) return null;
  const m = /(\d{1,3}(?:[,.\s]\d{3})+|\d+(?:\.\d+)?)\s*([kK])?(?:\s*(?:-|–|to)\s*(?:[^\d\s]{0,4}\s*)?(\d{1,3}(?:[,.\s]\d{3})+|\d+(?:\.\d+)?)\s*([kK])?)?/.exec(text);
  if (!m) return null;
  const num = (s: string, k?: string) => {
    const clean = /[,.\s]\d{3}$/.test(s) && !/\.\d{1,2}$/.test(s) ? s.replace(/[,.\s]/g, "") : s.replace(/,/g, "");
    const n = parseFloat(clean);
    return k ? n * 1000 : n;
  };
  const low = num(m[1], m[2] || m[4]);
  const high = m[3] ? num(m[3], m[4]) : low;
  if (!Number.isFinite(low) || low <= 0) return null;
  let currency = "";
  const code = /\b(USD|EUR|GBP|INR|NPR|CAD|AUD|CHF|JPY|SGD|AED|CNY|SEK|NOK|DKK|PLN|CZK|HKD|KRW|NZD)\b/i.exec(text);
  if (code) currency = code[1].toUpperCase();
  for (const [re, c] of SYMBOLS) if (!currency && re.test(text)) currency = c;
  for (const [re, c] of WORDS) if (!currency && re.test(text)) currency = c;
  if (!currency && /^[A-Z]{3}$/.test(hint.trim().toUpperCase())) currency = hint.trim().toUpperCase();
  if (!currency) return null;
  return { low, high, currency, rest: text };
}

export function convert(value: number, from: string, to: string, rates: Rates | null) {
  if (from === to) return value;
  const a = rates?.per_eur[from];
  const b = rates?.per_eur[to];
  if (!a || !b) return null;
  return (value / a) * b;
}

const round = (n: number) => {
  const digits = n >= 100000 ? -3 : n >= 1000 ? -2 : n >= 100 ? -1 : 0;
  const f = 10 ** -digits;
  return Math.round(n / f) * f;
};
const locale = (currency: string) => (["NPR", "INR"].includes(currency) ? "en-IN" : "en-US");
export const format = (n: number, currency: string) =>
  currency + " " + round(n).toLocaleString(locale(currency), { maximumFractionDigits: 0 });

/** "≈ NPR 2,37,000" for the text, or "" when it cannot be converted. */
export function approx(text: string, home: string, rates: Rates | null, hint = "") {
  const a = readAmount(text, hint);
  if (!a || a.currency === home) return "";
  const low = convert(a.low, a.currency, home, rates);
  const high = convert(a.high, a.currency, home, rates);
  if (low === null || high === null) return "";
  return "≈ " + (a.high !== a.low ? format(low, home) + " – " + round(high).toLocaleString(locale(home)) : format(low, home));
}
