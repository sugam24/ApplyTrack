import { describe, expect, it } from "vitest";
import { due, methodHelp, methodNames, stillListed, type Role, type Watch } from "./watch";
import { blankPaper, citeLine, paperText, reviewFields } from "./papers";

const watch = (over: Partial<Watch> = {}): Watch => ({
  id: "w1", name: "Example Corp", url: "https://careers.example.com", method: "greenhouse", board: "examplecorp",
  keywords: "", match_all: false, places: "", notify: true, added: "2026-12-01", checked: "", status: "", ...over,
});
const role = (over: Partial<Role> = {}): Role => ({
  watch: "w1", key: "1", title: "Data Engineer", location: "Berlin", url: "https://x.example/1", posted: "",
  first_seen: "2026-12-20 09:00", last_seen: "2026-12-21 09:00", state: "new", ...over,
});

describe("watched companies", () => {
  it("checks each company once a day", () => {
    const list = [watch(), watch({ id: "w2", checked: "2026-12-21 08:00" }), watch({ id: "w3", checked: "2026-12-20 23:59" })];
    expect(due(list, new Date(2026, 11, 21, 12, 0))).toEqual(["w1", "w3"]);
    const failed = watch({ checked: "2026-12-21 08:00", status: "Last check failed: The site took too long to answer." });
    expect(due([failed], new Date(2026, 11, 21, 10, 0))).toEqual([]);
    expect(due([failed], new Date(2026, 11, 21, 11, 30))).toEqual(["w1"]);
  });
  it("names every method and says how a page is checked", () => {
    for (const m of ["greenhouse", "lever", "ashby", "workable", "smartrecruiters", "personio", "recruitee", "page"]) expect(methodNames[m]).toBeTruthy();
    expect(methodHelp("page")).toMatch(/no public job list/);
    expect(methodHelp("lever")).toMatch(/once a day/);
  });
  it("tells when a role left the list", () => {
    const w = watch({ checked: "2026-12-21 09:00", status: "4 open roles" });
    expect(stillListed(role(), w)).toBe(true);
    expect(stillListed(role({ last_seen: "2026-12-20 09:00" }), w)).toBe(false);
    expect(stillListed(role({ last_seen: "2026-12-20 09:00" }), { ...w, status: "Last check failed: timeout" })).toBe(true);
  });
});

describe("paper reviews", () => {
  it("cites and searches by notes and professors", () => {
    const p = { ...blankPaper(["a1"]), title: "Graphs for Good", authors: "A. Example", venue: "NeurIPS", year: "2025", questions: "Ask about sparsity" };
    expect(citeLine(p)).toBe("A. Example · NeurIPS 2025");
    expect(citeLine({ ...p, authors: "", venue: "" })).toBe("2025");
    const text = paperText(p, (id) => (id === "a1" ? "Dr. Ada Example" : ""));
    expect(text).toContain("sparsity");
    expect(text).toContain("Dr. Ada Example");
    expect(reviewFields.map((f) => f.label)).toContain("Questions to ask the professor");
  });
});
