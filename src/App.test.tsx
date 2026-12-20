// @vitest-environment jsdom
import { beforeEach, it, expect, afterEach } from "vitest";
import {
  cleanup,
  within,
  fireEvent,
  screen,
  render,
  waitFor,
} from "@testing-library/react";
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
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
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

it("groups distinct roles, warns on a repeated ID and permits reapplication", async () => {
  render(<App />);
  async function add(title: string, id: string, duplicate = false) {
    fireEvent.click(screen.getByRole("button", { name: "Add job" }));
    for (const [key, value] of [
      ["Company", "Sample Co"],
      ["Role", title],
      ["Job ID", id],
    ])
      fireEvent.change(screen.getByLabelText(key), { target: { value } });
    fireEvent.click(screen.getByText("Save job"));
    if (duplicate) {
      expect(screen.getByRole("alert").textContent).toContain(
        "Matching job ID",
      );
      fireEvent.click(screen.getByText("Save anyway"));
    }
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  }
  await add("Analyst", "01");
  await add("Researcher", "02");
  await add("Analyst", "01", true);
  fireEvent.click(screen.getByText("Companies"));
  fireEvent.click(screen.getByText("3 roles"));
  expect(screen.getAllByText("Edit")).toHaveLength(3);
  fireEvent.click(screen.getAllByText("Edit")[0]);
  expect((screen.getByLabelText("Job ID") as HTMLInputElement).value).toBe(
    "01",
  );
  fireEvent.change(screen.getByLabelText("Job ID"), {
    target: { value: "03" },
  });
  fireEvent.click(screen.getByText("Save changes"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.getByText("03")).toBeTruthy();
});

it("previews a mapped CSV, skips invalid and duplicate rows and imports selected jobs", async () => {
  render(<App />);
  fireEvent.click(screen.getByText("CSV"));
  const text = async () =>
    "Company,Position,Job ID,Status\nTest,Developer,42,Applied\nTest,Developer,42,Applied\nTest,Intern,43,Unrecognized";
  fireEvent.change(screen.getByLabelText("Choose CSV"), {
    target: { files: [{ text, size: 120 }] },
  });
  await screen.findByText("Map columns");
  fireEvent.change(screen.getByRole("combobox", { name: "Role" }), {
    target: { value: "1" },
  });
  expect(screen.getByText(/Matching job ID/)).toBeTruthy();
  expect(screen.getByText("Unknown status")).toBeTruthy();
  fireEvent.click(screen.getByText("Import 1 job"));
  expect(await screen.findByText("Developer")).toBeTruthy();
  expect(screen.getAllByText("Edit")).toHaveLength(1);
});

it("links five professors to a PhD, edits its checklist and tracks an independent award", async () => {
  render(<App />);
  const click = (text: string | RegExp) =>
    fireEvent.click(screen.getByText(text));
  const fill = (label: string, value: string) =>
    fireEvent.change(within(screen.getByRole("dialog")).getByLabelText(label), {
      target: { value },
    });
  async function save(kind: string) {
    click("Save " + kind);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  }
  click("Academics");
  click("Add university");
  fill("University name", "Example College");
  await save("university");
  click(/^Professors ·/);
  for (let i = 1; i <= 5; i++) {
    click("Add professor");
    fill("Professor name", "Faculty " + i);
    if (i === 1) {
      fill("Stage", "Interested");
      fill("Funding", "Unknown");
      click(/Log communication/);
      fill("Contact date", "2026-12-12");
      fill("Contact type", "Reply");
    }
    await save("professor");
  }
  expect(screen.getByText(/Last reply 2026-12-12/)).toBeTruthy();
  click(/^PhD applications ·/);
  click("Add PhD application");
  fill("Program name", "Physics");
  const university = screen.getByLabelText("University") as HTMLSelectElement;
  fill("University", university.options[1].value);
  for (let i = 1; i <= 5; i++)
    fireEvent.click(screen.getByLabelText(new RegExp("Faculty " + i)));
  click(/Add checklist item/);
  fill("Item 1", "Transcript");
  click(/Add recommender/);
  fill("Recommender", "Dr Sample");
  fill("Invited", "2026-10-01");
  await save("PhD application");
  expect(screen.getAllByText(/^Faculty /)).toHaveLength(5);
  click(/Checklist ·/);
  fireEvent.click(screen.getByLabelText("Transcript"));
  expect(screen.getByText(/1\/1 complete/)).toBeTruthy();
  click("View and edit");
  expect((screen.getByLabelText("Invited") as HTMLInputElement).value).toBe(
    "2026-10-01",
  );
  await save("PhD application");
  click(/^Scholarships ·/);
  click("Add scholarship");
  fill("Award name", "Independent Award");
  fill("Deadline", "2027-05-01");
  await save("scholarship");
  expect(screen.getByText("Independent Award")).toBeTruthy();
  expect(screen.queryByText("Physics")).toBeNull();
  click("Archive");
  fireEvent.click(screen.getByLabelText("Archived"));
  click("Restore");
  fireEvent.click(screen.getByLabelText("Archived"));
  expect(screen.getByText("Independent Award")).toBeTruthy();
}, 15000);

it("drills into a dashboard count, completes, reopens and deletes a task and navigates calendar views", async () => {
  render(<App />);
  fireEvent.click(screen.getByText("Calendar"));
  fireEvent.click(screen.getByText("+ Add"));
  const form = screen.getByRole("region", { name: "New item" });
  fireEvent.change(within(form).getByLabelText("Title"), {
    target: { value: "Prepare transcript" },
  });
  fireEvent.change(within(form).getByLabelText("Notes"), {
    target: { value: "Certified copy" },
  });
  fireEvent.click(within(form).getByText("Save"));
  await screen.findByText("Prepare transcript");
  fireEvent.click(screen.getByText("Overview"));
  expect(screen.getByRole("heading", { name: "Today" })).toBeTruthy();
  expect(screen.getByText("Prepare transcript")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /1 Today/ }));
  expect(screen.getByText("Prepare transcript")).toBeTruthy();
  fireEvent.click(screen.getByText("Done"));
  expect(screen.queryByText("Prepare transcript")).toBeNull();
  fireEvent.change(screen.getByLabelText("Filter agenda"), {
    target: { value: "Completed" },
  });
  fireEvent.click(screen.getByText("Prepare transcript"));
  expect(screen.getByText("Certified copy")).toBeTruthy();
  const panel = screen.getByRole("region", { name: "Item details" });
  fireEvent.click(within(panel).getByText("Reopen"));
  window.confirm = () => true;
  fireEvent.click(within(panel).getByText("Delete"));
  await waitFor(() =>
    expect(screen.queryByText("Prepare transcript")).toBeNull(),
  );
  fireEvent.change(screen.getByLabelText("Filter agenda"), {
    target: { value: "" },
  });
  expect(screen.queryByText("Prepare transcript")).toBeNull();
  fireEvent.click(screen.getByText("Week"));
  expect(screen.getByText("All day")).toBeTruthy();
  expect(screen.getByText("07:00")).toBeTruthy();
  fireEvent.click(screen.getByText("Month"));
  expect(screen.getByText("Sun")).toBeTruthy();
});
it("offers to schedule the interview when a job reaches the interview stage", async () => {
  render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "Add job" }));
  fireEvent.change(screen.getByLabelText("Company"), {
    target: { value: "Northwind" },
  });
  fireEvent.change(screen.getByLabelText("Role"), {
    target: { value: "Analyst" },
  });
  fireEvent.click(screen.getByText("Save job"));
  fireEvent.change(screen.getByLabelText("Status for Analyst"), {
    target: { value: "Interview" },
  });
  const prompt = screen.getByRole("dialog", { name: "Schedule interview" });
  const later = new Date(Date.now() + 3 * 86400000);
  const date = new Date(later.getTime() - later.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
  fireEvent.change(within(prompt).getByLabelText("Date"), {
    target: { value: date },
  });
  fireEvent.change(within(prompt).getByLabelText(/^Time/), {
    target: { value: "10:30" },
  });
  fireEvent.change(within(prompt).getByLabelText("Where (link or place)"), {
    target: { value: "Video call" },
  });
  fireEvent.click(within(prompt).getByText("Save"));
  await waitFor(() =>
    expect(
      screen.queryByRole("dialog", { name: "Schedule interview" }),
    ).toBeNull(),
  );
  fireEvent.click(screen.getByText("Calendar"));
  expect(screen.getByText("Interview · Northwind · Analyst")).toBeTruthy();
  // Moving to Final interview with an interview already planned asks nothing.
  fireEvent.click(screen.getByText("Jobs"));
  fireEvent.change(screen.getByLabelText("Status for Analyst"), {
    target: { value: "Final interview" },
  });
  expect(
    screen.queryByRole("dialog", { name: "Schedule interview" }),
  ).toBeNull();
});
it("navigates to analytics and exposes a keyboard focus target and text preference", () => {
  render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "Analytics" }));
  expect(document.activeElement).toBe(
    screen.getByRole("heading", { name: "Analytics" }),
  );
  expect(screen.getAllByText("No records in this cohort.")).toHaveLength(4);
  fireEvent.click(screen.getByText("Settings"));
  fireEvent.click(screen.getByLabelText("Larger text"));
  expect(document.querySelector(".shell")?.getAttribute("data-large")).toBe(
    "true",
  );
});
