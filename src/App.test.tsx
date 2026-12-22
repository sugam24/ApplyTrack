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
afterEach(() => {
  cleanup();
  localStorage.clear();
});
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});

const nav = (name: string) =>
  fireEvent.click(
    within(screen.getByRole("navigation", { name: "Main" })).getByRole(
      "button",
      { name: new RegExp("^" + name) },
    ),
  );
const show = (name: "Both" | "Academics" | "Professional") =>
  fireEvent.click(
    within(screen.getByRole("radiogroup", { name: "Show" })).getByRole(
      "radio",
      { name },
    ),
  );
/** Opens a styled dropdown by its label and picks an option. */
function pick(label: string, option: string, root: HTMLElement = document.body) {
  const named = new RegExp("^" + label.replace(/[()+.]/g, "\\$&") + "( |$)");
  fireEvent.click(within(root).getByRole("button", { name: named }));
  const list = screen.getByRole("listbox");
  fireEvent.click(
    within(list).getByRole("option", { name: new RegExp("^" + option) }),
  );
}
const dialog = (name: string) => screen.getByRole("dialog", { name });
function fill(label: string, value: string, root: HTMLElement = document.body) {
  fireEvent.change(within(root).getByLabelText(label), { target: { value } });
}
async function closed(name: string) {
  await waitFor(() => expect(screen.queryByRole("dialog", { name })).toBeNull());
}
async function addJob(company: string, role: string, id = "") {
  fireEvent.click(screen.getByRole("button", { name: "Add job" }));
  const form = dialog("Add job");
  fill("Company", company, form);
  fill("Role", role, form);
  if (id) fill("Job ID", id, form);
  fireEvent.click(within(form).getByText("Save job"));
}
function jobs() {
  nav("Applications");
  show("Professional");
}

it("adds a role with a J tag, groups its status and filters by group", async () => {
  render(<App />);
  jobs();
  await addJob("Example", "Designer");
  await closed("Add job");
  const row = screen.getByText("Designer").closest("tr")!;
  expect(within(row).getByText("J1")).toBeTruthy();
  expect(
    within(row).getByRole("button", { name: "Status for Designer" }).textContent,
  ).toContain("Applied");
  pick("Status for Designer", "Rejected", row);
  const filters = screen.getByRole("group", { name: "Filter by status" });
  fireEvent.click(within(filters).getByRole("button", { name: /^In progress/ }));
  expect(screen.queryByText("Designer")).toBeNull();
  fireEvent.click(within(filters).getByRole("button", { name: /^Rejected/ }));
  expect(screen.getByText("Designer")).toBeTruthy();
  fill("Search jobs", "Other");
  expect(screen.getByText("No matching jobs")).toBeTruthy();
});

it("opens a dashboard tile as a filtered list", async () => {
  render(<App />);
  jobs();
  await addJob("Example", "Designer");
  await closed("Add job");
  pick("Status for Designer", "Offer");
  nav("Dashboard");
  fireEvent.click(screen.getByRole("button", { name: /^Offers & admits/ }));
  expect(screen.getByRole("heading", { name: "Applications" })).toBeTruthy();
  expect(screen.getByText("Designer")).toBeTruthy();
});

it("remembers the theme across launches", () => {
  render(<App />);
  nav("Settings");
  fireEvent.click(
    within(screen.getByRole("radiogroup", { name: "Appearance" })).getByRole(
      "radio",
      { name: "Dark" },
    ),
  );
  cleanup();
  expect(
    render(<App />).container.firstElementChild?.getAttribute("data-theme"),
  ).toBe("Dark");
});

it("opens, saves and searches using keyboard shortcuts", async () => {
  render(<App />);
  jobs();
  const shortcut = (key: string) =>
    fireEvent.keyDown(window, { key, ctrlKey: true });
  shortcut("n");
  expect(dialog("Add job")).toBeTruthy();
  shortcut("Enter");
  expect(dialog("Add job")).toBeTruthy();
  fill("Company", "Sample Labs", dialog("Add job"));
  fill("Role", "Engineer", dialog("Add job"));
  shortcut("Enter");
  await closed("Add job");
  expect(screen.getByText("Sample Labs")).toBeTruthy();
  shortcut("k");
  await new Promise(requestAnimationFrame);
  expect(document.activeElement).toBe(screen.getByLabelText("Search jobs"));
});

it("moves jobs to trash and restores their history", async () => {
  render(<App />);
  jobs();
  await addJob("Sample", "Researcher");
  await closed("Add job");
  fireEvent.click(screen.getByText("Researcher"));
  const panel = dialog("Record details");
  fireEvent.click(within(panel).getByText("Trash"));
  await closed("Record details");
  expect(screen.queryByText("Researcher")).toBeNull();
  nav("Trash");
  fireEvent.click(screen.getByText("Restore"));
  nav("Applications");
  fireEvent.click(screen.getByText("Researcher"));
  const history = within(dialog("Record details"));
  expect(history.getByText("Restored")).toBeTruthy();
  expect(history.getByText("Moved to trash")).toBeTruthy();
});

it("groups distinct roles under a company, warns on a repeated ID and permits reapplication", async () => {
  render(<App />);
  jobs();
  await addJob("Sample Co", "Analyst", "01");
  await closed("Add job");
  await addJob("Sample Co", "Researcher", "02");
  await closed("Add job");
  await addJob("Sample Co", "Analyst", "01");
  expect(screen.getByRole("alert").textContent).toContain("Matching job ID");
  fireEvent.click(screen.getByText("Save anyway"));
  await closed("Add job");
  expect(screen.getByText("J3")).toBeTruthy();
  nav("Organizations");
  expect(screen.getByText("3 roles")).toBeTruthy();
  fireEvent.click(screen.getByText("3 roles"));
  expect(screen.getByRole("heading", { name: "Applications" })).toBeTruthy();
  expect(screen.getAllByText("Analyst")).toHaveLength(2);
  fireEvent.click(screen.getByText("J1"));
  fireEvent.click(within(dialog("Record details")).getByText("Edit"));
  const form = dialog("Edit job");
  expect((within(form).getByLabelText("Job ID") as HTMLInputElement).value).toBe("01");
  fill("Job ID", "03", form);
  fireEvent.click(within(form).getByText("Save changes"));
  await closed("Edit job");
  fireEvent.click(screen.getByText("J1"));
  expect(within(dialog("Record details")).getByText("03")).toBeTruthy();
});

it("previews a mapped CSV, skips invalid and duplicate rows and imports selected jobs", async () => {
  render(<App />);
  nav("Import & export");
  const text = async () =>
    "Company,Position,Job ID,Status\nTest,Developer,42,Applied\nTest,Developer,42,Applied\nTest,Intern,43,Unrecognized";
  fireEvent.change(screen.getByLabelText("Choose CSV"), {
    target: { files: [{ text, size: 120 }] },
  });
  await screen.findByText("Map columns");
  pick("Role", "2\\. Position");
  expect(screen.getByText(/Matching job ID/)).toBeTruthy();
  expect(screen.getByText("Unknown status")).toBeTruthy();
  fireEvent.click(screen.getByText("Import 1 job"));
  expect(await screen.findByText("Developer")).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Applications" })).toBeTruthy();
});

it("links professors and a university to a program, keeps papers and an SOP, and archives an award", async () => {
  render(<App />);
  nav("Applications");
  show("Academics");
  const segment = (name: RegExp) =>
    fireEvent.click(
      within(screen.getByRole("radiogroup", { name: "Academic records" })).getByRole("radio", { name }),
    );
  async function save(kind: string) {
    fireEvent.click(within(dialog("Academic record")).getByText("Save " + kind));
    await closed("Academic record");
  }
  segment(/^Professors/);
  for (let i = 1; i <= 3; i++) {
    fireEvent.click(screen.getByRole("button", { name: "Add professor" }));
    const form = dialog("Academic record");
    fill("Professor name", "Faculty " + i, form);
    if (i === 1) {
      pick("University (optional)", "\\+ Add a new university", form);
      fill("New university name", "Example College", form);
      pick("Its country", "United States", form);
      fireEvent.click(within(form).getByText(/Log an email or meeting/));
      fill("Summary", "Asked about openings", form);
    }
    await save("professor");
  }
  expect(screen.getByText("A4")).toBeTruthy();
  segment(/^Programs/);
  fireEvent.click(screen.getByRole("button", { name: "Add program" }));
  let form = dialog("Academic record");
  fill("Program name", "PhD in Physics", form);
  pick("University", "Example College", form);
  fireEvent.click(
    within(within(form).getByRole("radiogroup", { name: "Degree" })).getByRole("radio", { name: "PhD" }),
  );
  for (let i = 1; i <= 3; i++) pick("Link professor", "Faculty " + i, form);
  fireEvent.click(within(form).getByText(/Add checklist item/));
  fill("Item 1", "Transcript", form);
  fireEvent.click(within(form).getByText(/Add paper or link/));
  fill("Title", "Paper on lattices", form);
  fill("Web address", "example.org/paper", form);
  fireEvent.click(within(form).getByText(/Add statement of purpose/));
  fill("Statement text", "Why I want to study physics", form);
  await save("program");
  fireEvent.click(screen.getByText("PhD in Physics"));
  const panel = within(dialog("Record details"));
  expect(panel.getAllByText(/^Faculty /)).toHaveLength(3);
  expect(panel.getByText("Paper on lattices")).toBeTruthy();
  expect(panel.getByText(/Example College · United States/)).toBeTruthy();
  fireEvent.click(panel.getByLabelText("Transcript"));
  expect(panel.getByText(/1\/1/)).toBeTruthy();
  fireEvent.click(panel.getByRole("button", { name: "Close" }));
  await closed("Record details");
  segment(/^Scholarships/);
  fireEvent.click(screen.getByRole("button", { name: "Add scholarship" }));
  form = dialog("Academic record");
  fill("Award name", "Independent Award", form);
  await save("scholarship");
  expect(screen.getByText("Independent Award")).toBeTruthy();
  expect(screen.queryByText("PhD in Physics")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Actions for Independent Award" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Archive" }));
  await waitFor(() => expect(screen.queryByText("Independent Award")).toBeNull());
  nav("Trash");
  fireEvent.click(screen.getByText("Restore"));
  nav("Applications");
  segment(/^Scholarships/);
  expect(screen.getByText("Independent Award")).toBeTruthy();
}, 20000);

it("completes, reopens and deletes a task and switches calendar views", async () => {
  render(<App />);
  nav("Calendar");
  fireEvent.click(screen.getByText("Add to calendar"));
  const form = dialog("New item");
  fill("Title", "Prepare transcript", form);
  fill("Notes", "Certified copy", form);
  fireEvent.click(within(form).getByText("Save"));
  await closed("New item");
  nav("Dashboard");
  expect(screen.getByRole("heading", { name: "Today" })).toBeTruthy();
  expect(screen.getByText("Prepare transcript")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /1 Today/ }));
  expect(screen.getByRole("heading", { name: "Calendar" })).toBeTruthy();
  expect(screen.getAllByText("Prepare transcript").length).toBeGreaterThan(0);
  fireEvent.click(screen.getAllByText("Done")[0]);
  const filter = within(screen.getByRole("group", { name: "Filter agenda" }));
  fireEvent.click(filter.getByRole("button", { name: /^Completed/ }));
  fireEvent.click(screen.getAllByText("Prepare transcript")[0]);
  const panel = within(dialog("Item details"));
  expect(panel.getByText("Certified copy")).toBeTruthy();
  fireEvent.click(panel.getByText("Reopen"));
  window.confirm = () => true;
  fireEvent.click(panel.getByText("Delete"));
  await waitFor(() => expect(screen.queryByText("Prepare transcript")).toBeNull());
  const views = within(screen.getByRole("radiogroup", { name: "Calendar view" }));
  fireEvent.click(views.getByRole("radio", { name: "Week" }));
  expect(screen.getByText("All day")).toBeTruthy();
  expect(screen.getByText("07:00")).toBeTruthy();
  fireEvent.click(views.getByRole("radio", { name: "Month" }));
  expect(screen.getAllByText("Sun").length).toBeGreaterThan(0);
  fireEvent.click(views.getByRole("radio", { name: "Year" }));
  expect(screen.getByText("January")).toBeTruthy();
});

it("offers to schedule the interview when a job reaches the interview stage", async () => {
  render(<App />);
  jobs();
  await addJob("Northwind", "Analyst");
  await closed("Add job");
  pick("Status for Analyst", "Interview");
  const prompt = dialog("Schedule interview");
  const later = new Date(Date.now() + 3 * 86400000);
  const date = new Date(later.getTime() - later.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
  fill("Date", date, prompt);
  fireEvent.change(within(prompt).getByRole("textbox", { name: "Time" }), {
    target: { value: "10:30" },
  });
  fireEvent.blur(within(prompt).getByRole("textbox", { name: "Time" }));
  fill("Where (link or place)", "Video call", prompt);
  fireEvent.click(within(prompt).getByText("Save"));
  await closed("Schedule interview");
  nav("Calendar");
  expect(screen.getAllByText("Interview · Northwind · Analyst").length).toBeGreaterThan(0);
  // Moving to Final interview with an interview already planned asks nothing.
  nav("Applications");
  pick("Status for Analyst", "Final interview");
  expect(screen.queryByRole("dialog", { name: "Schedule interview" })).toBeNull();
});

it("navigates to insights and exposes a keyboard focus target and text preference", () => {
  render(<App />);
  nav("Insights");
  expect(document.activeElement).toBe(
    screen.getByRole("heading", { name: "Insights" }),
  );
  nav("Settings");
  fireEvent.click(screen.getByRole("switch", { name: /Larger text/ }));
  expect(document.querySelector(".shell")?.getAttribute("data-large")).toBe(
    "true",
  );
});

it("asks before deleting a trashed job forever and offers undo", async () => {
  render(<App />);
  jobs();
  await addJob("Sample", "Tester");
  await closed("Add job");
  fireEvent.click(screen.getByText("Tester"));
  fireEvent.click(within(dialog("Record details")).getByText("Trash"));
  await closed("Record details");
  nav("Trash");
  expect(screen.getByText(/Nothing is ever removed automatically/)).toBeTruthy();
  fireEvent.click(screen.getByText("Delete forever"));
  fireEvent.click(within(dialog("Delete forever")).getByText("Keep it"));
  await closed("Delete forever");
  expect(screen.getByText("Tester")).toBeTruthy();
  fireEvent.click(screen.getByText("Delete forever"));
  fireEvent.click(within(dialog("Delete forever")).getByRole("button", { name: "Delete forever" }));
  await waitFor(() => expect(screen.queryByText("Tester")).toBeNull());
  fireEvent.click(screen.getByRole("button", { name: /^Undo/ }));
  expect(screen.getByText("Tester")).toBeTruthy();
});

it("records a CV drop, drops again with a new CV and keeps the earlier one", async () => {
  render(<App />);
  jobs();
  // "Drop a CV" sits next to "Add job" and opens the drops view after saving.
  fireEvent.click(within(screen.getByRole("radiogroup", { name: "Professional records" })).getByRole("radio", { name: /^CV drops/ }));
  fireEvent.click(screen.getByRole("button", { name: "Drop a CV" }));
  let form = dialog("Drop a CV");
  fill("Company", "Example Labs", form);
  fireEvent.change(within(form).getByLabelText(/^Roles or teams/), { target: { value: "Backend" } });
  fireEvent.change(within(form).getByLabelText("Upload CV sent"), {
    target: { files: [new File(["v1"], "cv-v1.pdf", { type: "application/pdf" })] },
  });
  fireEvent.click(within(form).getByText("Save drop"));
  await closed("Drop a CV");
  const card = screen.getByRole("article", { name: "CV drop Example Labs" });
  expect(within(card).getByText("D1")).toBeTruthy();
  expect(within(card).getByText("cv-v1.pdf")).toBeTruthy();
  fireEvent.click(within(card).getByRole("button", { name: /Drop again/ }));
  form = dialog("Drop a CV");
  expect((within(form).getByLabelText("Company") as HTMLInputElement).value).toBe("Example Labs");
  fireEvent.change(within(form).getByLabelText("Upload CV sent"), {
    target: { files: [new File(["v2"], "cv-v2.pdf", { type: "application/pdf" })] },
  });
  fireEvent.click(within(form).getByText("Save drop"));
  await closed("Drop a CV");
  const again = screen.getByRole("article", { name: "CV drop Example Labs" });
  expect(within(again).getByText("cv-v2.pdf")).toBeTruthy();
  expect(within(again).getByText("Earlier drops")).toBeTruthy();
  expect(within(again).getByText("cv-v1.pdf")).toBeTruthy();
  pick("Status for Example Labs", "In touch", again);
  expect(within(again).getByRole("button", { name: "Status for Example Labs" }).textContent).toContain("In touch");
});

it("keeps my own country list and uses it for jobs", async () => {
  render(<App />);
  nav("Settings");
  const list = screen.getByRole("list", { name: "Your countries" });
  expect(within(list).getByText("United States")).toBeTruthy();
  expect(within(list).getByText("Germany")).toBeTruthy();
  fill("Country to add", "canada");
  fireEvent.click(screen.getByRole("button", { name: /Add country/ }));
  await waitFor(() => expect(within(screen.getByRole("list", { name: "Your countries" })).getByText("Canada")).toBeTruthy());
  jobs();
  fireEvent.click(screen.getByRole("button", { name: "Add job" }));
  const form = dialog("Add job");
  fill("Company", "Example", form);
  fill("Role", "Engineer", form);
  pick("Country", "Canada", form);
  fireEvent.click(within(form).getByText("Save job"));
  await closed("Add job");
  const row = screen.getByText("Engineer").closest("tr")!;
  expect(within(row).getByText("Canada")).toBeTruthy();
});

it("searches by several keywords and remembers filters next time", async () => {
  const first = render(<App />);
  jobs();
  await addJob("Example", "Backend Engineer");
  await closed("Add job");
  await addJob("Sample", "Data Analyst");
  await closed("Add job");
  const box = screen.getByLabelText("Search jobs");
  fireEvent.change(box, { target: { value: "backend" } });
  fireEvent.keyDown(box, { key: "Enter" });
  fireEvent.change(box, { target: { value: "analyst" } });
  fireEvent.keyDown(box, { key: "Enter" });
  expect(screen.getByRole("button", { name: "Remove keyword backend" })).toBeTruthy();
  expect(screen.queryByText("Backend Engineer")).toBeNull();
  fireEvent.click(within(screen.getByRole("radiogroup", { name: "Keywords must match" })).getByRole("radio", { name: "Match any" }));
  expect(screen.getByText("Backend Engineer")).toBeTruthy();
  expect(screen.getByText("Data Analyst")).toBeTruthy();
  first.unmount();
  render(<App />);
  jobs();
  expect(screen.getByRole("button", { name: "Remove keyword analyst" })).toBeTruthy();
});

it("keeps a half-filled form when a file picker is cancelled, and asks before throwing it away", async () => {
  render(<App />);
  jobs();
  fireEvent.click(screen.getByRole("button", { name: "Add job" }));
  const form = dialog("Add job");
  await new Promise((r) => setTimeout(r, 100));
  // The file picker's own "cancel" bubbles up to the window: the form must stay.
  const picker = form.querySelector('input[type="file"]')!;
  picker.dispatchEvent(new Event("cancel", { bubbles: true }));
  expect(screen.getByRole("dialog", { name: "Add job" })).toBeTruthy();
  fill("Company", "Example", form);
  picker.dispatchEvent(new Event("cancel", { bubbles: true }));
  expect(screen.queryByRole("alertdialog")).toBeNull();
  // Escape, the X and Cancel all ask first.
  fireEvent(dialog("Add job"), new Event("cancel"));
  expect(screen.getByRole("alertdialog", { name: "Discard changes?" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Keep editing" }));
  expect((within(dialog("Add job")).getByLabelText("Company") as HTMLInputElement).value).toBe("Example");
  fireEvent.click(within(dialog("Add job")).getByText("Cancel"));
  fireEvent.click(screen.getByRole("button", { name: "Discard" }));
  await closed("Add job");
  // An untouched form closes straight away.
  fireEvent.click(screen.getByRole("button", { name: "Add job" }));
  fireEvent.click(within(dialog("Add job")).getByRole("button", { name: "Close" }));
  await closed("Add job");
});

it("takes an email address as where a CV was dropped, and offers Undo after the trash", async () => {
  render(<App />);
  jobs();
  fireEvent.click(within(screen.getByRole("radiogroup", { name: "Professional records" })).getByRole("radio", { name: /^CV drops/ }));
  fireEvent.click(screen.getByRole("button", { name: "Drop a CV" }));
  const form = dialog("Drop a CV");
  fill("Company", "Mail Labs", form);
  fireEvent.change(within(form).getByLabelText(/^Where you dropped it/), { target: { value: "hr@mail-labs.test" } });
  fireEvent.click(within(form).getByText("Save drop"));
  await closed("Drop a CV");
  const card = screen.getByRole("article", { name: "CV drop Mail Labs" });
  expect(within(card).getByText("hr@mail-labs.test")).toBeTruthy();
  fireEvent.click(within(card).getByRole("button", { name: /Actions for/ }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Move to trash" }));
  expect(screen.queryByRole("article", { name: "CV drop Mail Labs" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  expect(screen.getByRole("article", { name: "CV drop Mail Labs" })).toBeTruthy();
});

it("says which field is missing when the browser blocks a save", async () => {
  render(<App />);
  jobs();
  fireEvent.click(screen.getByRole("button", { name: "Add job" }));
  const form = dialog("Add job");
  const company = within(form).getByLabelText("Company") as HTMLInputElement;
  fireEvent.invalid(company);
  expect(within(dialog("Add job")).getByRole("alert").textContent).toContain("Company");
});

it("trashes several jobs at once and one Undo brings all of them back", async () => {
  render(<App />);
  jobs();
  for (const r of ["Alpha role", "Beta role"]) { await addJob("Bulk Co " + r[0], r); await closed("Add job"); }
  fireEvent.click(screen.getByRole("checkbox", { name: /Select all/i }));
  fireEvent.click(within(screen.getByRole("region", { name: "Selected jobs" })).getByRole("button", { name: "Move to trash" }));
  await waitFor(() => expect(screen.queryByText("Alpha role")).toBeNull());
  expect(screen.queryByText("Beta role")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /^Undo/ }));
  await waitFor(() => expect(screen.getByText("Alpha role")).toBeTruthy());
  expect(screen.getByText("Beta role")).toBeTruthy();
});

it("opens the empty form again after Save and add another", async () => {
  render(<App />);
  jobs();
  fireEvent.click(screen.getByRole("button", { name: "Add job" }));
  fill("Company", "First Co", dialog("Add job"));
  fill("Role", "First role", dialog("Add job"));
  fireEvent.click(within(dialog("Add job")).getByText("Save and add another"));
  await waitFor(() => expect((within(dialog("Add job")).getByLabelText("Company") as HTMLInputElement).value).toBe(""));
  expect(screen.getByText("First role")).toBeTruthy();
});
