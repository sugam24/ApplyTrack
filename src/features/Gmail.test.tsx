// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { it, afterEach, expect, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import Gmail, { useGmail } from "./Gmail";
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
const call = vi.mocked(invoke);
const connected = {
  connected: true,
  last: null,
  schedule: "Manual",
  allowed: 2,
  review: 1,
  excluded: 3,
};
function Panel() {
  const mail = useGmail(true);
  return <Gmail mail={mail} privacy={() => {}} />;
}
afterEach(() => {
  cleanup();
  call.mockReset();
});
it("requires the test account acknowledgement and leaves manual sync idle", async () => {
  call
    .mockResolvedValueOnce({ connected: false })
    .mockResolvedValueOnce(connected);
  render(<Panel />);
  const connect = await screen.findByText("Connect test account");
  fireEvent.click(connect);
  expect(call).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(connect);
  await screen.findByText("Sync now");
  expect(call.mock.calls).toEqual([
    ["gmail", { action: "Status" }],
    ["gmail", { action: "Connect" }],
  ]);
});
it("renews an expired sign-in in place without disconnecting", async () => {
  call
    .mockResolvedValueOnce(connected)
    .mockRejectedValueOnce(
      "Google authorization expired or was denied. Reconnect the test account.",
    )
    .mockResolvedValueOnce(connected)
    .mockResolvedValueOnce({ ...connected, last: "2026-12-20T00:00:00Z" });
  render(<Panel />);
  fireEvent.click(await screen.findByText("Sync now"));
  await screen.findByRole("alert");
  fireEvent.click(screen.getByText("Reconnect test account"));
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  fireEvent.click(screen.getByText("Sync now"));
  await screen.findByText(/Gmail last synced .* · 3 pending email reviews/);
  expect(call.mock.calls.map((c) => c[1])).toEqual([
    { action: "Status" },
    { action: "Sync" },
    { action: "Reconnect" },
    { action: "Sync" },
  ]);
});
it("reports offline startup and permits retry without losing the session", async () => {
  call
    .mockResolvedValueOnce({ ...connected, schedule: "Startup" })
    .mockRejectedValueOnce("Offline")
    .mockResolvedValueOnce(connected);
  render(<Panel />);
  await screen.findByText("Offline");
  fireEvent.click(screen.getByText("Sync now"));
  await waitFor(() => expect(screen.queryByText("Offline")).toBeNull());
  expect(call.mock.calls.map((c) => c[1])).toEqual([
    { action: "Status" },
    { action: "Sync" },
    { action: "Sync" },
  ]);
});
it("inspects a pending sender and only reads after explicit permission", async () => {
  const data = {
    ...connected,
    entries: [
      { date: "2026-01-01", key: "sample", review: true, proposal: null },
    ],
  };
  call
    .mockResolvedValueOnce(data)
    .mockResolvedValueOnce({ ...data, sender: "new@portal.test" })
    .mockResolvedValueOnce({
      ...data,
      entries: [
        {
          ...data.entries[0],
          proposal: { target: "", event: "Confirmation", reason: "No match" },
        },
      ],
    });
  render(<Panel />);
  fireEvent.click(await screen.findByText("Inspect sender"));
  await screen.findByText("new@portal.test");
  expect(call).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByText("Read once"));
  await screen.findByText("Add a job first");
  expect(call.mock.calls.map((c) => c[1])).toEqual([
    { action: "Status" },
    { action: "Inspect:sample" },
    { action: "Read:sample" },
  ]);
});

it("links a TechNova confirmation only after approval, then permits undo", async () => {
  const commit = vi.fn().mockResolvedValue(true);
  const choice = { key: "confirmation", target: "role", event: "Confirmation" };
  const date = "2026-01-03";
  const entry = { date, key: choice.key, review: true, proposal: null };
  const empty = {
    ...connected,
    allowed: 0,
    review: 0,
    excluded: 2,
    entries: [],
    imported: [],
  };
  const pending = { ...empty, review: 1, entries: [entry] };
  call
    .mockResolvedValueOnce(empty)
    .mockResolvedValueOnce(pending)
    .mockResolvedValueOnce({ ...pending, sender: "hiring@portal.test" })
    .mockResolvedValueOnce({
      ...pending,
      entries: [
        {
          ...entry,
          proposal: { ...choice, strong: true, reason: "Company and job ID" },
        },
      ],
    })
    .mockResolvedValueOnce({ ...empty, imported: [{ ...choice, date }] })
    .mockResolvedValueOnce(empty);
  function Review() {
    const mail = useGmail(true);
    return (
      <Gmail
        mail={mail}
        privacy={() => {}}
        targets={new Map([["role", "TechNova Solutions · Software Engineer"]])}
        commit={commit}
      />
    );
  }
  render(<Review />);
  fireEvent.click(await screen.findByText("Sync now"));
  fireEvent.click(await screen.findByText("Inspect sender"));
  fireEvent.click(await screen.findByText("Read once"));
  const approve = await screen.findByText("Approve import");
  expect(screen.getByRole("button", { name: /Link to/ }).textContent).toContain(
    "TechNova Solutions",
  );
  expect(commit).not.toHaveBeenCalled();
  fireEvent.click(approve);
  fireEvent.click(await screen.findByText("Imported events (1)"));
  expect(commit).toHaveBeenCalledWith(choice);
  fireEvent.click(screen.getByText("Undo"));
  await waitFor(() => expect(screen.queryByText("Undo")).toBeNull());
  expect(commit).toHaveBeenLastCalledWith(
    expect.objectContaining({ ...choice, event: "Undo" }),
  );
});

it("offers only records an import can update in Link to", async () => {
  const entry = {
    date: "2026-01-03",
    key: "drop-reply",
    review: false,
    proposal: { event: "Reply", target: "", reason: "No match.", strong: false },
  };
  call.mockResolvedValueOnce({ ...connected, allowed: 1, review: 0, entries: [entry], imported: [] });
  function Review() {
    const mail = useGmail(true);
    const targets = new Map([
      ["role", "J1 · TechNova Solutions · Software Engineer"],
      ["old", "J2 · Old Corp · Analyst (trash)"],
      ["drop", "D1 · CV drop · Sample Labs"],
    ]);
    return (
      <Gmail
        mail={mail}
        privacy={() => {}}
        targets={targets}
        linkable={new Map([["role", targets.get("role")!]])}
      />
    );
  }
  render(<Review />);
  fireEvent.click(await screen.findByRole("button", { name: /Link to/ }));
  await screen.findByText("J1 · TechNova Solutions · Software Engineer");
  expect(screen.queryByText(/Sample Labs/)).toBeNull();
  expect(screen.queryByText(/Old Corp/)).toBeNull();
  expect(screen.getByText("Approve import").closest("button")!.hasAttribute("disabled")).toBe(true);
});
