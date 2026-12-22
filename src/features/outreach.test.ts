import { describe, expect, it } from "vitest";
import { fill, gmailLink, linkFor, mailtoLink, nameParts, nextStatus, recipientOf, unfilled, valuesFor } from "./mail";
import { approx, readAmount, type Rates } from "./money";
import { compose, describe as when, localDay, moment, parts } from "./deadline";
import { create } from "./Academics";
import type { Job } from "./jobs";

const job: Job = {
  id: "j1",
  company: "Example Analytics",
  title: "Data Engineer",
  status: "Saved",
  date: "",
  deleted: false,
  history: [],
  details: { recruiter: "Alex Rivera <alex@example.test>", jobId: "EA-1" },
};

describe("templates", () => {
  it("fills placeholders from a job and leaves the rest visible", () => {
    const v = valuesFor(job, { academics: [], mine: { my_name: "Synthetic Person" } });
    expect(v.first_name).toBe("Alex");
    const out = fill("Dear {first_name}, about {role} at {company} ({job_id}). {program} — {my_name}", v);
    expect(out).toBe("Dear Alex, about Data Engineer at Example Analytics (EA-1). {program} — Synthetic Person");
    expect(unfilled(out, "Re: {role}")).toEqual(["program", "role"]);
    expect(recipientOf(job)).toBe("alex@example.test");
    expect(nextStatus(job)).toBe("Applied");
  });
  it("reads professor names, universities and research areas", () => {
    const uni = create("University", { name: "Example University" });
    const prof = create("Professor", { name: "Prof. Dr. Jane Q. Doe", links: [uni.id] });
    prof.body.fields["Research areas"] = "Agentic AI, robotics";
    prof.body.fields["Email addresses"] = "jane.doe@example.edu; jd@lab.example.edu";
    const program = create("PhD", { name: "PhD in Computer Science", links: [uni.id, prof.id] });
    const v = valuesFor(prof, { academics: [uni, prof, program], mine: {} });
    expect([v.first_name, v.last_name, v.university, v.research_area, v.program]).toEqual([
      "Jane",
      "Doe",
      "Example University",
      "Agentic AI",
      "PhD in Computer Science",
    ]);
    expect(recipientOf(prof)).toBe("jane.doe@example.edu");
    expect(nextStatus({ ...prof, status: "Ready" })).toBe("Contacted");
    expect(nameParts("Herr Prof. Max Mustermann").last).toBe("Mustermann");
  });
  it("builds Gmail and mailto links and copies long bodies instead", () => {
    const g = gmailLink("a@example.edu", "Hello & welcome", "Line 1\nLine 2");
    expect(g).toContain("view=cm&fs=1&to=a%40example.edu&su=Hello%20%26%20welcome&body=Line%201%0ALine%202");
    expect(mailtoLink("a@example.edu", "Hi", "x\ny")).toBe("mailto:a%40example.edu?subject=Hi&body=x%0D%0Ay");
    const long = "word ".repeat(3000);
    expect(linkFor("gmail", "a@example.edu", "S", long).copied).toBe(true);
    expect(linkFor("gmail", "a@example.edu", "S", long).url).not.toContain("body=");
    expect(linkFor("mail", "a@example.edu", "S", "short").copied).toBe(false);
  });
});

describe("deadlines with a time zone", () => {
  it("keeps date-only deadlines and converts timed ones", () => {
    expect(parts("2026-12-15")).toEqual({ date: "2026-12-15", time: "", zone: "" });
    const v = compose({ date: "2026-12-15", time: "23:59", zone: "America/New_York" });
    expect(v).toBe("2026-12-15 23:59 America/New_York");
    expect(moment(v)).toBe("2026-12-16T04:59:00Z");
    expect(localDay(v, "Asia/Kathmandu")).toBe("2026-12-16");
    const d = when(v, "Asia/Kathmandu");
    expect(d.local).toBe("16 Dec 2026, 10:44 AM");
    expect(d.original).toBe("11:59 PM New York on 15 Dec");
    expect(when("2027-01-15 23:59 Europe/Berlin", "Europe/Berlin").original).toBe("");
  });
});

describe("fees in the home currency", () => {
  const rates: Rates = { per_eur: { EUR: 1, USD: 1.07, NPR: 158.1, INR: 98.7 }, date: "2026-12-21", fetched: "", notes: [], stale: false };
  it("reads amounts in common forms", () => {
    expect(readAmount("€1,500 per semester")).toMatchObject({ low: 1500, currency: "EUR" });
    expect(readAmount("Approx. 330 EUR per semester")).toMatchObject({ low: 330, currency: "EUR" });
    expect(readAmount("$90 application fee")).toMatchObject({ low: 90, currency: "USD" });
    expect(readAmount("120,000–150,000", "usd")).toMatchObject({ low: 120000, high: 150000, currency: "USD" });
    expect(readAmount("$150K – $180K")).toMatchObject({ low: 150000, high: 180000 });
    expect(readAmount("None")).toBeNull();
    expect(readAmount("1500")).toBeNull();
  });
  it("converts and labels approximately", () => {
    expect(approx("330 EUR", "NPR", rates)).toBe("≈ NPR 52,200");
    expect(approx("$90", "NPR", rates)).toBe("≈ NPR 13,300");
    expect(approx("1,000 NPR", "NPR", rates)).toBe("");
    expect(approx("100 CHF", "NPR", rates)).toBe("");
  });
});

it("splits names with titles, suffixes, particles and commas", () => {
  const n = (s: string) => { const p = nameParts(s); return [p.first, p.last]; };
  expect(n("Prof. Dr. Jane Q. Doe")).toEqual(["Jane", "Doe"]);
  expect(n("Doe, Jane")).toEqual(["Jane", "Doe"]);
  expect(n("John Smith Jr.")).toEqual(["John", "Smith"]);
  expect(n("Jane Doe, PhD")).toEqual(["Jane", "Doe"]);
  expect(n("Ludwig van der Berg")).toEqual(["Ludwig", "van der Berg"]);
});
