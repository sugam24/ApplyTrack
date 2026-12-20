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
