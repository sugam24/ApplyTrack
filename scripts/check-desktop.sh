#!/usr/bin/env bash
# Check single-instance handoff, stale socket recovery and background start
# with a private D-Bus, a disposable keyring and throwaway profile folders.
# A window opens briefly on the current desktop. No personal profile is used.
set -euo pipefail
binary=${1:?Pass the release executable}
root=$(mktemp -d /tmp/applytrack-desktop.XXXXXXXX)
trap 'pkill -f -- "$root/app" 2>/dev/null || true; rm -rf -- "$root"' EXIT
mkdir -m700 "$root/run"
cp "$binary" "$root/app"
wayland="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}/${WAYLAND_DISPLAY:-wayland-0}"
env -i PATH=/usr/bin:/bin HOME="$root" XDG_RUNTIME_DIR="$root/run" \
  XDG_DATA_HOME="$root/data" XDG_CONFIG_HOME="$root/config" XDG_CACHE_HOME="$root/cache" \
  WAYLAND_DISPLAY="$wayland" XDG_SESSION_TYPE=wayland LD_LIBRARY_PATH="${LD_LIBRARY_PATH:-}" \
  dbus-run-session -- bash -eu -c '
    root=$1
    printf %s synthetic-test-only | gnome-keyring-daemon --unlock --components=secrets >/dev/null
    sock="$root/data/dev.applytrack.desktop/desktop.sock"
    wait_for() { for _ in $(seq 100); do [ -S "$sock" ] && return 0; sleep 0.2; done; return 1; }
    "$root/app" & first=$!
    wait_for || { echo "FAIL first instance did not listen"; exit 1; }
    timeout 15s "$root/app"; echo "PASS second launch handed off and exited"
    kill -0 "$first" && echo "PASS first instance still running"
    kill -KILL "$first"; wait "$first" 2>/dev/null || true
    [ -S "$sock" ] && echo "PASS stale socket left after a crash"
    "$root/app" & again=$!
    sleep 3
    kill -0 "$again" && echo "PASS restart after a crash recovers the stale socket"
    timeout 15s "$root/app"; echo "PASS handoff after recovery"
    kill -TERM "$again"; wait "$again" 2>/dev/null || true
    mkdir -p "$root/config/autostart"
    printf "[Desktop Entry]\nType=Application\nName=ApplyTrack\nExec=%s --background\n" "$root/app" \
      > "$root/config/autostart/applytrack.desktop"
    "$root/app" --background & hidden=$!
    sleep 4
    kill -0 "$hidden" && echo "PASS background start keeps running"
    timeout 15s "$root/app"; echo "PASS launcher click reaches the background instance"
    kill -TERM "$hidden"; wait "$hidden" 2>/dev/null || true
  ' bash "$root"
