// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { invoke } from "@tauri-apps/api/core";
import Privacy from "./Privacy";
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
const call = vi.mocked(invoke);
const policy = {
  mode: "Balanced",
  history: "30d",
  start: "",
  end: "",
  subdomains: true,
  domains: ["bank.test"],
  blocked: [],
  protectedLabels: [],
  protectedThreads: [],
  sensitive: [],
  contacts: [],
  labels: [],
  threads: [],
};
afterEach(() => {
  cleanup();
  call.mockReset();
});
it("keeps simulator metadata out of a saved policy and clears stale decisions", async () => {
  call
    .mockResolvedValueOnce(policy)
    .mockResolvedValueOnce({
      decision: "Blocked",
      reason: "Protected domain",
      requests: 0,
    })
    .mockResolvedValueOnce({ ...policy, mode: "Strict" });
  render(<Privacy />);
  fireEvent.click(await screen.findByText("Run simulation"));
  expect(await screen.findByText("0 mock body requests")).toBeTruthy();
  expect(call.mock.calls[1][1]).toMatchObject({
    once: false,
    metadata: { from: "team@alerts.bank.test", thread: "approved-thread" },
  });
  fireEvent.click(screen.getByRole("button", { name: /^Privacy mode/ }));
  fireEvent.click(screen.getByRole("option", { name: /^Strict/ }));
  expect(screen.queryByText("Protected domain")).toBeNull();
  fireEvent.click(screen.getByText("Save rules"));
  await screen.findByText("Privacy rules saved.");
  expect(call.mock.calls[2]).toEqual([
    "privacy_rules",
    { update: { ...policy, mode: "Strict" } },
  ]);
});
it("rechecks an unfamiliar sender once and never saves a one-time permission", async () => {
  call
    .mockResolvedValueOnce(policy)
    .mockResolvedValueOnce({
      decision: "Review",
      reason: "Permission required",
      requests: 0,
    })
    .mockResolvedValueOnce({
      decision: "Allowed",
      reason: "One-time permission",
      requests: 1,
    });
  render(<Privacy />);
  fireEvent.click(await screen.findByRole("button", { name: /^Example/ }));
  fireEvent.click(screen.getByRole("option", { name: /^Unknown sender/ }));
  fireEvent.click(screen.getByText("Run simulation"));
  fireEvent.click(await screen.findByText("Read once"));
  await screen.findByText("1 mock body request");
  expect(call.mock.calls[2]).toEqual([
    "simulate_privacy",
    { ...call.mock.calls[1][1], once: true },
  ]);
  expect(call).toHaveBeenCalledTimes(3);
});
it("blocks sender in the draft until explicitly saved", async () => {
  call
    .mockResolvedValueOnce(policy)
    .mockResolvedValueOnce({
      decision: "Review",
      reason: "Permission required",
      requests: 0,
    });
  render(<Privacy />);
  fireEvent.click(await screen.findByRole("button", { name: /^Example/ }));
  fireEvent.click(screen.getByRole("option", { name: /^Unknown sender/ }));
  fireEvent.click(screen.getByText("Run simulation"));
  fireEvent.click(await screen.findByText("Block sender"));
  fireEvent.click(screen.getByText("Edit exclusions and approvals"));
  expect(
    (
      screen.getByLabelText(
        "Blocked senders and recipients",
      ) as HTMLTextAreaElement
    ).value,
  ).toBe("hiring@employer.test");
  fireEvent.click(screen.getByText("Discard changes"));
  await waitFor(() =>
    expect(
      (
        screen.getByLabelText(
          "Blocked senders and recipients",
        ) as HTMLTextAreaElement
      ).value,
    ).toBe(""),
  );
  expect(call).toHaveBeenCalledTimes(2);
});
