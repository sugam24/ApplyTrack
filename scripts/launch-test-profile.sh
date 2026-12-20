#!/usr/bin/env bash
# Keep test records in a separate persistent directory. Uses the login keyring.
set -euo pipefail
umask 077
export XDG_DATA_HOME="$HOME/.local/share/applytrack-test"
export XDG_CONFIG_HOME="$HOME/.config/applytrack-test"
export XDG_CACHE_HOME="$HOME/.cache/applytrack-test"
exec "$(dirname "$0")/../src-tauri/target/release/applytrack"
