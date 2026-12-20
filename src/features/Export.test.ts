import { expect, it } from "vitest";
import { asText, fileName, report } from "./Export";
import { initial } from "./schedule";

it("writes one job as readable text", () => {
  const job = {
    id: "j1",
    company: "Example Labs",
    title: "Backend Engineer",
    status: "Interview",
    date: "2026-12-01",
    deleted: false,
    serial: 3,
    details: { country: "Germany", url: "https://example.test/job", notes: "Asked about Rust", cv: "doc:abc" },
    history: ["2026-12-01 09:00:00 UTC · Added · Applied"],
  };
  const docs = [{ digest: "abc", filename: "CV_Dec.pdf", category: "CV", created: "", links: ["j1"], size: 1 }];
  const r = report("j1", { jobs: [job], academics: [], drops: [], docs: docs as never, plan: initial, targets: new Map() })!;
  expect(r.file).toBe("J3-Example-Labs-Backend-Engineer");
  const text = asText(r, new Date("2026-12-20"));
  expect(text).toContain("J3 · Backend Engineer");
  expect(text).toContain("Country:");
  expect(text).toContain("Germany");
  expect(text).toContain("CV_Dec.pdf");
  expect(text).toContain("Asked about Rust");
  expect(text).toContain("1 Dec 2026");
  expect(text).toContain("- 1 Dec 2026 · Added · Applied");
  expect(fileName("A1", "Universität / Ü")).toBe("A1-Universitat-U");
});
