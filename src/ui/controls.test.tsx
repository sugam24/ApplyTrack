// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { DateField, Modal, Select, TimeField, parseDate, topWindow } from "./controls";

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
});
afterEach(cleanup);

it("reads full dates and never guesses from part of one", () => {
  for (const t of ["2026-12-20", "20 Dec 2026", "20 december 2026", "Dec 20, 2026", "December 20 2026", "20/12/2026", "20.12.2026", "20th Dec 2026", "2026/12/20", "20-dec-2026"])
    expect(parseDate(t), t).toBe("2026-12-20");
  expect(parseDate("5 Sept 2026")).toBe("2026-09-05");
  for (const t of ["20 Dec", "Dec 2026", "20", "2026", "20 Dec 20", "2026-13-01", "31/02/2026", "tomorrow", "1", "20 Dex 2026", "2026-12-201"])
    expect(parseDate(t), t).toBeNull();
  expect(parseDate("  ")).toBe("");
});

it("keeps wrong text in a date field, says so, and stops the form", () => {
  const change = vi.fn();
  render(<DateField label="Due" value="2026-12-01" onChange={change} />);
  const input = screen.getByLabelText("Due") as HTMLInputElement;
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: "20 Dec" } });
  fireEvent.blur(input);
  expect(change).not.toHaveBeenCalled();
  expect(input.value).toBe("20 Dec");
  expect(screen.getByRole("alert").textContent).toMatch(/full date/);
  expect(input.validity.customError).toBe(true);
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: "20 Dec 2026" } });
  fireEvent.blur(input);
  expect(change).toHaveBeenLastCalledWith("2026-12-20");
  expect(screen.queryByRole("alert")).toBeNull();
  expect(input.validity.customError).toBe(false);
});

it("does not take a typed date before the earliest one", () => {
  const change = vi.fn();
  render(<DateField label="Until" value="" min="2026-12-10" onChange={change} />);
  const input = screen.getByLabelText("Until");
  fireEvent.change(input, { target: { value: "2026-12-09" } });
  fireEvent.blur(input);
  expect(change).not.toHaveBeenCalled();
  expect(screen.getByRole("alert").textContent).toMatch(/10 Dec 2026 or later/);
});

it("keeps a wrong time visible instead of quietly dropping it", () => {
  const change = vi.fn();
  render(<TimeField label="Time" value="10:00" onChange={change} />);
  const input = screen.getByLabelText("Time") as HTMLInputElement;
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: "25:99" } });
  fireEvent.blur(input);
  expect(input.value).toBe("25:99");
  expect(screen.getByRole("alert")).toBeTruthy();
});

it("moves to the next option when the same letter is typed again", () => {
  const change = vi.fn();
  render(<Select label="Pick" value="" searchable={false} onChange={change} options={["Alpha", "Beta", "Bravo"].map((v) => ({ value: v, label: v }))} />);
  const b = screen.getByRole("button", { name: /Pick/ });
  fireEvent.click(b);
  fireEvent.keyDown(b, { key: "b" });
  fireEvent.keyDown(b, { key: "b" });
  fireEvent.keyDown(b, { key: "Enter" });
  expect(change).toHaveBeenCalledWith("Bravo");
});

it("knows the window on top by when it opened, not its place in the page", () => {
  function Two() {
    const [first, setFirst] = useState(false);
    return (
      <>
        <Modal open={first} onClose={() => setFirst(false)} title="Opened last" label="Opened last">x</Modal>
        <Modal open onClose={() => {}} title="Opened first" label="Opened first"><button onClick={() => setFirst(true)}>go</button></Modal>
      </>
    );
  }
  render(<Two />);
  expect(topWindow()?.getAttribute("aria-label")).toBe("Opened first");
  fireEvent.click(screen.getByText("go"));
  expect(topWindow()?.getAttribute("aria-label")).toBe("Opened last");
});
