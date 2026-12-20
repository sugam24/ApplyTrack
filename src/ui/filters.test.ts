import { expect, it } from "vitest";
import { matchKeywords, noKeywords, since } from "./filters";

it("matches all or any of several keywords", () => {
  const hay = "J3 Example Labs Backend Engineer Berlin Germany";
  const k = { ...noKeywords, terms: ["backend", "germany"] };
  expect(matchKeywords(k, hay)).toBe(true);
  expect(matchKeywords({ ...k, terms: ["backend", "remote"] }, hay)).toBe(false);
  expect(matchKeywords({ ...k, terms: ["backend", "remote"], mode: "any" }, hay)).toBe(true);
  expect(matchKeywords({ ...k, text: "  " }, hay)).toBe(true);
  expect(matchKeywords({ ...noKeywords, text: "lab" }, hay)).toBe(true);
  expect(matchKeywords(noKeywords, "")).toBe(true);
});

it("says how long ago a date was", () => {
  const now = new Date("2026-12-20T12:00:00");
  expect(since("2026-12-20", now)).toBe("today");
  expect(since("2026-12-08", now)).toBe("12 d ago");
  expect(since("2026-11-01", now)).toBe("7 wk ago");
  expect(since("2026-06-01", now)).toBe("6 mo ago");
  expect(since("", now)).toBe("");
});
