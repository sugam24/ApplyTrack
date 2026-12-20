// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import Vault, { guessKind } from "./Vault";

afterEach(cleanup);
it("saves a dropped synthetic CV as a file linked to the chosen job", async () => {
  const run = vi.fn().mockResolvedValue(true);
  render(
    <Vault
      busy={false}
      run={run}
      view={vi.fn()}
      docs={[]}
      targets={new Map([["j", "Example role"]])}
    />,
  );
  fireEvent.drop(screen.getByText("Drop a file here or click to choose"), {
    dataTransfer: { files: [new File(["sample"], "Sample_Resume.txt")] },
  });
  fireEvent.click(screen.getByLabelText("Example role"));
  fireEvent.click(screen.getByText("Save document"));
  await screen.findByText(/Saved “Sample_Resume.txt”/);
  expect(run).toHaveBeenCalledWith({
    kind: "Document",
    filename: "Sample_Resume.txt",
    category: "CV",
    encoded: btoa("sample"),
    targets: ["j"],
  });
  expect(screen.getByText("Drop a file here or click to choose")).toBeTruthy();
});
it("rejects unsupported files before saving", () => {
  const run = vi.fn();
  render(
    <Vault busy={false} run={run} view={vi.fn()} docs={[]} targets={new Map()} />,
  );
  fireEvent.drop(screen.getByText("Drop a file here or click to choose"), {
    dataTransfer: { files: [new File(["sample"], "fixture.html")] },
  });
  expect(screen.getByRole("status").textContent).toContain("PDF, Word");
  expect(
    (screen.getByText("Save document") as HTMLButtonElement).disabled,
  ).toBe(true);
  expect(run).not.toHaveBeenCalled();
});
it("guesses the type from common file names", () => {
  expect(guessKind("sugam_dahal_cv_JOB_ORIENTED_.pdf")).toBe("CV");
  expect(guessKind("Cover Letter - Acme.docx")).toBe("Cover letter");
  expect(guessKind("resume.pdf")).toBe("CV");
  expect(guessKind("photo.png")).toBe("");
});
it("asks before removing a document", async () => {
  const run = vi.fn().mockResolvedValue(true);
  const doc = {
    digest: "abc",
    filename: "Old CV.pdf",
    category: "CV",
    created: "2026-12-01 10:00:00",
    size: 2048,
    links: [],
  };
  render(
    <Vault busy={false} run={run} view={vi.fn()} docs={[doc]} targets={new Map()} />,
  );
  fireEvent.click(screen.getByLabelText("Remove Old CV.pdf"));
  expect(run).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Remove"));
  expect(run).toHaveBeenCalledWith({ kind: "Unfile", digest: "abc" });
});
