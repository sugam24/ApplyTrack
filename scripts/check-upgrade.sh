#!/usr/bin/env bash
# Exercise packaged builds against one disposable Linux profile and private Secret Service.
set -euo pipefail
root=$(mktemp -d /tmp/applytrack-upgrade.XXXXXXXX)
tests=$(realpath "${3:?Provide the compiled Rust test executable}")
# Optional fourth argument: previous (from the last storage format, such as
# 1.5.2 to 1.6.0) or same-schema (for example 1.0.0-rc.1 to 1.0.0).
current=12
mode=${4:-schema-5}
case $mode in
  schema-5) from=5 marker="before-v$current-*.db" ;;
  previous) from=$((current - 1)) marker="before-v$current-*.db" ;;
  same-schema) from=$current marker="jobs.db" ;;
  *) echo "Unknown mode $mode" >&2; exit 2 ;;
esac
trap 'rm -rf -- "$root"' EXIT
mkdir -m700 "$root/run"
dpkg-deb -x "${1:?Provide the previous deb}" "$root/old"
dpkg-deb -x "${2:?Provide the new deb}" "$root/new"
display=${WAYLAND_DISPLAY:-wayland-0}
if [[ $display != /* ]]; then display="$XDG_RUNTIME_DIR/$display"; fi
env -i HOME="$root" PATH=/usr/bin:/bin XDG_RUNTIME_DIR="$root/run" \
  WAYLAND_DISPLAY="$display" GDK_BACKEND=wayland XDG_DATA_HOME="$root/data" \
  XDG_CONFIG_HOME="$root/config" XDG_CACHE_HOME="$root/cache" XDG_STATE_HOME="$root/state" \
  APPLYTRACK_UPGRADE_FROM="$from" APPLYTRACK_UPGRADE_MARKER="$marker" APPLYTRACK_CURRENT="$current" \
  dbus-run-session -- bash -euo pipefail -c '
    printf %s disposable-only | gnome-keyring-daemon --unlock --components=secrets >/dev/null
    profile="$XDG_DATA_HOME/dev.applytrack.desktop/desktop"
    launch() {
      "$HOME/$1/usr/bin/applytrack" >"$HOME/$2.log" 2>&1 &
      pid=$!
      for attempt in {1..100}; do
        kill -0 "$pid" || return 1
        if [[ -s "$profile/jobs.db" ]] && compgen -G "$profile/$3" >/dev/null; then
          sleep 2
          kill -TERM "$pid"
          wait "$pid" || [[ $? == 143 ]]
          echo "$2 passed"
          return
        fi
        sleep 0.2
      done
      kill -TERM "$pid" || true
      echo "$2 timed out" >&2
      return 1
    }
    export APPLYTRACK_UPGRADE_ROOT="$HOME"
    launch old initial jobs.db
    APPLYTRACK_UPGRADE_STEP=seed "$1" --ignored --exact storage::tests::packaged_upgrade | tee /dev/stderr | grep "1 passed"
    launch new upgrade "$APPLYTRACK_UPGRADE_MARKER"
    APPLYTRACK_UPGRADE_STEP=verify "$1" --ignored --exact storage::tests::packaged_upgrade | tee /dev/stderr | grep "1 passed"
    launch new restart jobs.db
    APPLYTRACK_UPGRADE_STEP=verify "$1" --ignored --exact storage::tests::packaged_upgrade | tee /dev/stderr | grep "1 passed"
    test -s "$profile/jobs.db"
    if [[ $APPLYTRACK_UPGRADE_FROM == "$APPLYTRACK_CURRENT" ]]; then
      if compgen -G "$profile/before-v$APPLYTRACK_CURRENT-*.db" >/dev/null; then
        echo "Unexpected migration snapshot for a same-schema upgrade" >&2
        exit 1
      fi
    else
      test -s "$profile"/before-v"$APPLYTRACK_CURRENT"-*.db
    fi
    test ! -e "$profile/jobs.db-journal"
    if grep -aiEq "Synthetic Company|TEST-42|access_token|refresh_token|client_secret|@example.test|@campus.test" "$HOME"/*.log; then
      echo "Unexpected sensitive marker in startup logs" >&2
      exit 1
    fi
  ' bash "$tests"
