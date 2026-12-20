#!/usr/bin/env bash
# Upgrade an older encrypted hidden profile to the ~/Documents/ApplyTrack
# folder with the real release app, a private D-Bus and a disposable keyring.
# A window opens briefly. Only synthetic data in /tmp is used.
set -euo pipefail
app=${1:?Pass the release executable}
tests=${2:?Pass the compiled Rust test executable}
root=$(mktemp -d /tmp/applytrack-migration.XXXXXXXX)
trap 'pkill -f -- "$root/app" 2>/dev/null || true; rm -rf -- "$root"' EXIT
mkdir -m700 "$root/run"
cp "$app" "$root/app"
wayland="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}/${WAYLAND_DISPLAY:-wayland-0}"
env -i PATH=/usr/bin:/bin HOME="$root" XDG_RUNTIME_DIR="$root/run" \
  WAYLAND_DISPLAY="$wayland" XDG_SESSION_TYPE=wayland LD_LIBRARY_PATH="${LD_LIBRARY_PATH:-}" \
  dbus-run-session -- bash -eu -c '
    root=$1 tests=$2
    printf %s synthetic-test-only | gnome-keyring-daemon --unlock --components=secrets >/dev/null
    timeout 30s "$tests" --ignored --exact storage::tests::seed_hidden_profile >/dev/null
    old="$root/.local/share/dev.applytrack.desktop/desktop"
    before=$(sha256sum "$old/jobs.db")
    "$root/app" & pid=$!
    for _ in $(seq 60); do [ -f "$root/Documents/ApplyTrack/Documents/CVs/Synthetic CV.pdf" ] && break; sleep 0.5; done
    sleep 1; kill -TERM "$pid"; wait "$pid" 2>/dev/null || true
    master="$root/Documents/ApplyTrack"
    head -c 15 "$master/Data/applytrack.db" | grep -q "SQLite format 3" && echo "PASS records are a plain SQLite file"
    python3 -I - "$master/Data/applytrack.db" <<PY
import sqlite3, sys
db = sqlite3.connect("file:" + sys.argv[1] + "?mode=ro", uri=True)
assert db.execute("select company from jobs").fetchall() == [("Synthetic Company",)]
assert db.execute("select count(*) from document_links").fetchone()[0] == 1
print("PASS python sqlite3 reads the migrated job and its file link")
PY
    grep -q "synthetic migration check" "$master/Documents/CVs/Synthetic CV.pdf" && echo "PASS CV is a normal file in Documents/CVs"
    ls "$master/Backups" | grep -q "^daily-" && echo "PASS earlier daily snapshot copied to Backups"
    [ -f "$master/README.txt" ] && echo "PASS README explains the folder"
    [ "$(sha256sum "$old/jobs.db")" = "$before" ] && echo "PASS old encrypted profile left untouched"
    [ -f "$old/MOVED.txt" ] && echo "PASS old folder explains where the records went"
  ' bash "$root" "$tests"
