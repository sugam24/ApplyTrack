import { createRoot } from "react-dom/client";
import App from "./App";
import "./style.css";

// Development only: `?bridge=5199` drives the real Rust storage started by
// scripts/ui-bridge.sh. Production builds drop this block entirely.
if (import.meta.env.DEV) {
  const port = new URLSearchParams(location.search).get("bridge");
  if (port && /^\d+$/.test(port)) {
    const w = window as unknown as Record<string, unknown>;
    w.isTauri = true;
    w.__TAURI_INTERNALS__ = {
      invoke: async (cmd: string, args?: unknown) => {
        const r = await fetch(`http://127.0.0.1:${port}/${cmd}`, {
          method: "POST",
          body: JSON.stringify(args ?? {}),
        });
        const body = await r.json();
        if (!r.ok) throw body;
        return body;
      },
      transformCallback: () => 0,
    };
  }
}
createRoot(document.getElementById("root")!).render(<App />);
