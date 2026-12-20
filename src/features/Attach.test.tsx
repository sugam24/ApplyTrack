// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import Attach, { choiceValue, describe, parseChoice } from "./Attach";

afterEach(cleanup);
const doc = {
  digest: "d1",
  filename: "Synthetic CV.pdf",
  category: "CV",
  created: "2026-12-01 10:00:00",
  size: 4096,
  links: [],
};
it("reads and writes saved values, keeping older typed notes", () => {
  expect(parseChoice("doc:d1")).toEqual({ mode: "doc", digest: "d1" });
  expect(parseChoice("cv_v3.pdf")).toEqual({ mode: "text", text: "cv_v3.pdf" });
  expect(choiceValue({ mode: "doc", digest: "" })).toBe("");
  expect(describe("doc:d1", [doc])).toBe("Synthetic CV.pdf");
  expect(describe("plain note", [doc])).toBe("plain note");
});
it("picks a saved CV, then a new file, and offers View", () => {
  const change = vi.fn();
  const view = vi.fn();
  render(
    <Attach field="cv" label="CV sent" category="CV" docs={[doc]} native allowText={false} onChange={change} view={view} />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Choose saved CV sent" }));
  fireEvent.click(screen.getByRole("option", { name: /^Synthetic CV\.pdf/ }));
  expect(change).toHaveBeenLastCalledWith({ mode: "doc", digest: "d1" });
  fireEvent.click(screen.getByText("View"));
  expect(view).toHaveBeenCalledWith(doc);
  const file = new File(["%PDF"], "New CV.pdf");
  fireEvent.change(screen.getByLabelText("Upload CV sent"), { target: { files: [file] } });
  expect(change).toHaveBeenLastCalledWith({ mode: "file", file });
  expect(screen.getByText("New CV.pdf")).toBeTruthy();
});
it("lets a cover letter be written as text", () => {
  const change = vi.fn();
  render(
    <Attach field="cover" label="Cover letter" category="Cover letter" docs={[]} native allowText onChange={change} view={vi.fn()} />,
  );
  fireEvent.click(screen.getByText("Write it here"));
  fireEvent.change(screen.getByLabelText("Cover letter text"), { target: { value: "Dear team" } });
  expect(change).toHaveBeenLastCalledWith({ mode: "text", text: "Dear team" });
});
