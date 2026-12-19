// @vitest-environment jsdom
import { beforeEach, it, expect, afterEach } from "vitest";
import { cleanup, fireEvent, screen, render } from "@testing-library/react";
import App from "./App";
afterEach(cleanup);
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});

it("adds a sample role and follows the updated count to matching jobs", () => {
  render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "Add job" }));
  fireEvent.change(screen.getByLabelText("Company"), {
    target: { value: "Example" },
  });
  fireEvent.change(screen.getByLabelText("Role"), {
    target: { value: "Designer" },
  });
  fireEvent.click(screen.getByText("Save job"));
  const status = screen.getByLabelText(
    "Status for Designer",
  ) as HTMLSelectElement;
  expect(status.value).toBe("Applied");
  fireEvent.change(status, { target: { value: "Interview" } });
  fireEvent.click(screen.getByText("Overview"));
  fireEvent.click(screen.getByRole("button", { name: "Interview 1" }));
  expect(screen.getByText("Example")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Search jobs"), {
    target: { value: "Other" },
  });
  expect(screen.getByText("No matching jobs")).toBeTruthy();
});
it("remembers the theme across launches", () => {
  render(<App />);
  fireEvent.click(screen.getByText("Settings"));
  fireEvent.change(screen.getByLabelText("Appearance"), {
    target: { value: "Dark" },
  });
  cleanup();
  expect(
    render(<App />).container.firstElementChild?.getAttribute("data-theme"),
  ).toBe("Dark");
});

it("opens, saves and searches using keyboard shortcuts", async () => {
  render(<App />);
  const shortcut = (key: string) =>
    fireEvent.keyDown(window, { key, ctrlKey: true });
  shortcut("n");
  expect(screen.getByRole("dialog")).toBeTruthy();
  shortcut("Enter");
  expect(screen.getByRole("dialog")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Company"), {
    target: { value: "Sample Labs" },
  });
  fireEvent.change(screen.getByLabelText("Role"), {
    target: { value: "Engineer" },
  });
  shortcut("Enter");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByText("Sample Labs")).toBeTruthy();
  fireEvent.click(screen.getByText("Settings"));
  shortcut("k");
  await new Promise(requestAnimationFrame);
  expect(document.activeElement).toBe(screen.getByLabelText("Search jobs"));
});

it("moves jobs to trash and restores their history", () => {
  render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "Add job" }));
  fireEvent.change(screen.getByLabelText("Company"), {
    target: { value: "Sample" },
  });
  fireEvent.change(screen.getByLabelText("Role"), {
    target: { value: "Researcher" },
  });
  fireEvent.click(screen.getByText("Save job"));
  fireEvent.click(screen.getByText("Move to trash"));
  expect(screen.queryByText("Sample")).toBeNull();
  fireEvent.click(screen.getByText("Trash"));
  fireEvent.click(screen.getByText("Restore"));
  fireEvent.click(screen.getByText("Jobs"));
  expect(screen.getByText("Restored")).toBeTruthy();
  expect(screen.getByText("Moved to trash")).toBeTruthy();
});
