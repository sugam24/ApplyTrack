#!/usr/bin/env bash
# Serve the real Rust storage to a browser for hands-on UI checks. Uses a
# throwaway folder in /tmp with synthetic data only. Pair with `npm run dev`.
set -euo pipefail
root=${APPLYTRACK_BRIDGE_ROOT:-$(mktemp -d /tmp/applytrack-ui.XXXXXXXX)}
cd "$(dirname "$0")/../src-tauri"
echo "Data folder: $root/Documents/ApplyTrack"
env HOME="$root" APPLYTRACK_BRIDGE_ROOT="$root" \
  cargo test --locked --offline --release --features tauri/custom-protocol \
  bridge::ui_bridge -- --ignored --exact --nocapture
