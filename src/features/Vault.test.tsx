// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import Vault from "./Vault";

afterEach(cleanup);
it("imports a dropped synthetic document with the chosen record link", async () => {
  const run = vi.fn().mockResolvedValue(true);
  render(
    <Vault
      busy={false}
      run={run}
      docs={[]}
      targets={new Map([["j", "Example role"]])}
    />,
  );
  fireEvent.drop(screen.getByText("Drop a document here"), {
    dataTransfer: { files: [new File(["sample"], "fixture.txt")] },
  });
  fireEvent.click(screen.getByText("Link records (0 saved)"));
  fireEvent.click(screen.getByLabelText("Example role"));
  fireEvent.click(screen.getByText("Import encrypted copy"));
  await screen.findByText(/Document saved/);
  expect(run).toHaveBeenCalledWith({
    kind: "Document",
    filename: "fixture.txt",
    category: "CV",
    encoded: btoa("sample"),
    targets: ["j"],
  });
  expect(screen.getByText("Drop a document here")).toBeTruthy();
});
it("rejects unsupported drops without invoking the native bridge", () => {
  const run = vi.fn();
  render(<Vault busy={false} run={run} docs={[]} targets={new Map()} />);
  fireEvent.drop(screen.getByText("Drop a document here"), {
    dataTransfer: { files: [new File(["sample"], "fixture.html")] },
  });
  fireEvent.click(screen.getByText("Import encrypted copy"));
  expect(screen.getByRole("status").textContent).toContain("supported");
  expect(run).not.toHaveBeenCalled();
});
