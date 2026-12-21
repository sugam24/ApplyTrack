import { it, expect } from "vitest";
import {
  readCsv,
  writeCsv,
  indexJobs,
  validate,
  mapped,
  type Draft,
} from "./jobs";
const job: Draft = {
  company: "Test, Inc.",
  title: "Designer",
  status: "Applied",
  date: "2026-12-12",
  details: {
    jobId: "R1",
    url: "https://www.example.org/post/1/?utm_source=abc&role=a",
    description: 'First line\n"quoted"',
  },
};
it("round trips quoted multiline details and protects spreadsheet formulas", () => {
  const data = readCsv(writeCsv([job]));
  expect(mapped(data.rows[0], data.mapping)).toEqual(job);
  expect(writeCsv([{ ...job, title: "=1+1" }])).toContain("'=1+1");
});
it("normalizes tracking parameters and distinguishes different role IDs", () => {
  const scan = indexJobs([job]);
  expect(
    scan({ ...job, details: { url: "http://example.org/post/1?role=a#ref" } })
      .duplicate,
  ).toBe(true);
  expect(
    scan({ ...job, details: { url: "https://example.org/post/1?role=b" } })
      .duplicate,
  ).toBe(false);
  expect(
    scan({ ...job, company: " Test, INC.", details: { jobId: "r1" } })
      .duplicate,
  ).toBe(true);
  expect(
    scan({ ...job, company: "Other", details: { jobId: "R1" } }).duplicate,
  ).toBe(false);
});
it("maps different headers and rejects invalid records", () => {
  const { rows, mapping } = readCsv(
    "Employer,Position,Status\nCompany,Developer,applied",
  );
  expect(validate(mapped(rows[0], mapping))).toBeTruthy();
  expect(validate(mapped(rows[0], { ...mapping, title: 1 }))).toBe("");
  expect(validate({ ...job, date: "2025-02-29" })).toBeTruthy();
  expect(() => readCsv("company,title\nshort")).toThrow();
});

it("accepts a deadline with a time and time zone", () => {
  const withDeadline = (deadline: string) => validate({ ...job, details: { ...job.details, deadline } });
  expect(withDeadline("2027-01-15")).toBe("");
  expect(withDeadline("2027-01-15 23:59 America/New_York")).toBe("");
  expect(withDeadline("2027-01-15 23:59 America/Argentina/Buenos_Aires")).toBe("");
  expect(withDeadline("2027-02-30 23:59 Europe/Berlin")).toBeTruthy();
  expect(withDeadline("2027-01-15 tomorrow")).toBeTruthy();
});
