#!/usr/bin/env bash
# Checks what a browser cannot: the weekly notification and a due reminder from
# the installed program while it is hidden in the background, and Print or PDF.
# Runs on its own headless GNOME desktop with a private D-Bus, a throwaway home
# and synthetic records. No window opens on your screen, no printer is reachable.
# Usage: scripts/check-native.sh src-tauri/target/release/applytrack
# OUT=folder keeps the PDF; KEEP=1 keeps the throwaway home.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
binary=$(realpath "${1:?Pass the release executable}")
root=$(mktemp -d /tmp/applytrack-native.XXXXXXXX)
trap 'pkill -f -- "$root/app" 2>/dev/null || true; [ -n "${KEEP:-}" ] && echo "kept $root" || rm -rf -- "$root"' EXIT
mkdir -m700 "$root/run"; mkdir -p "$root/Documents"
cp "$binary" "$root/app"
env -i PATH=/usr/bin:/bin HOME="$root" LANG=C.UTF-8 XDG_RUNTIME_DIR="$root/run" \
  XDG_CONFIG_HOME="$root/config" XDG_CACHE_HOME="$root/cache" \
  XDG_SESSION_TYPE=wayland CUPS_SERVER=/nonexistent LD_LIBRARY_PATH="${LD_LIBRARY_PATH:-}" \
  GTK_A11Y=atspi NO_AT_BRIDGE=0 OUT="${OUT:-}" \
  timeout 400 dbus-run-session -- python3 "$here/native/check.py" "$root"
