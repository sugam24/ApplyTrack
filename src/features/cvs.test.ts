import { describe, expect, it } from "vitest";
import { ago, choices, daysSince, versionLabel, type Library } from "./cvs";
import { valuesFor } from "./mail";

const lib: Library = {
  cvs: [
    { id: "a", name: "Data engineering", track: "professional", versions: [{ digest: "d2", added: "2026-12-20 10:00:00.000" }, { digest: "d1", added: "2026-11-01 09:00:00" }] },
    { id: "b", name: "Research", track: "academic", versions: [{ digest: "r1", added: "2026-10-01 08:00:00" }] },
    { id: "c", name: "Empty", track: "both", versions: [] },
  ],
  defaults: {},
};

describe("your CVs", () => {
  it("counts days since a version was added", () => {
    const now = new Date("2026-12-21T12:00:00Z");
    expect(daysSince("2026-12-21 09:00:00", now)).toBe(0);
    expect(ago("2026-12-20 10:00:00.000", now)).toBe("yesterday");
    expect(ago("2026-11-01 09:00:00", now)).toBe("50 days ago");
    expect(ago("2026-06-01 09:00:00", now)).toBe("7 months ago");
    expect(daysSince("not a date", now)).toBe(0);
  });
  it("names the CV and version of a file", () => {
    expect(versionLabel(lib, "d2")).toMatch(/^Data engineering · current, added /);
    expect(versionLabel(lib, "d1")).toMatch(/^Data engineering · added /);
    expect(versionLabel(lib, "zz")).toBe("");
  });
  it("offers only CVs with a file that suit the track", () => {
    expect(choices(lib, [], "professional").map((c) => c.digest)).toEqual(["d2"]);
    expect(choices(lib, [], "academic").map((c) => c.cv.name)).toEqual(["Research"]);
  });
  it("builds {my_links} from the links typed one by one", () => {
    const v = valuesFor(undefined, { academics: [], mine: { my_website: "https://a.example", my_github: "https://github.com/a" } });
    expect(v.my_links).toBe("https://a.example · https://github.com/a");
    expect(valuesFor(undefined, { academics: [], mine: { my_links: "own line", my_github: "x" } }).my_links).toBe("own line");
  });
});
