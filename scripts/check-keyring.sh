#!/usr/bin/env bash
# Run a compiled Rust test binary with a private D-Bus and disposable keyring.
set -euo pipefail
root=$(mktemp -d)
trap 'rm -rf -- "$root"' EXIT
mkdir -m700 "$root/run"
env -i APPLYTRACK_TEST_KEYRING=isolated PATH=/usr/bin:/bin HOME="$root" XDG_RUNTIME_DIR="$root/run" \
  XDG_DATA_HOME="$root/data" XDG_CONFIG_HOME="$root/config" XDG_CACHE_HOME="$root/cache" \
  dbus-run-session -- bash -eu -c '
    printf %s synthetic-test-only | gnome-keyring-daemon --unlock --components=secrets >/dev/null
    timeout 30s "$1" --ignored --exact storage::tests::keyring_restart
    timeout 30s "$1" --ignored --exact gmail::oauth::isolated_signin
  ' bash "${1:?Specify the compiled test executable}"
