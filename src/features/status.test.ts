import { expect, it } from "vitest";
import { paperLink } from "./papers";
import { historyDate, utcDay } from "./status";

it("shows the person's own day for times kept in UTC", () => {
  const at = new Date(Date.UTC(2026, 11, 20, 20, 25, 37));
  const own = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}-${String(at.getDate()).padStart(2, "0")}`;
  expect(utcDay("2026-12-20 20:25:37")).toBe(own);
  expect(historyDate("2026-12-20 20:25:37 UTC · Applied")).toBe(own);
  expect(utcDay("2026-12-20")).toBe("2026-12-20");
  expect(historyDate("Applied")).toBe("");
});

it("turns DOIs and bare addresses into links, and leaves other text alone", () => {
  expect(paperLink("10.1000/xyz123")).toBe("https://doi.org/10.1000/xyz123");
  expect(paperLink("doi: 10.1000/xyz123")).toBe("https://doi.org/10.1000/xyz123");
  expect(paperLink("example.org/paper.pdf")).toBe("https://example.org/paper.pdf");
  expect(paperLink("https://example.org/a")).toBe("https://example.org/a");
  expect(paperLink("see my notes")).toBe("see my notes");
});
