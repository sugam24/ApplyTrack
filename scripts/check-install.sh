#!/usr/bin/env bash
# Install a trusted local deb into a scratch filesystem using the host dependency inventory.
set -euo pipefail
deb=$(realpath "${1:?Supply an ApplyTrack deb}")
test "$(dpkg-deb -f "$deb" Package)" = apply-track
root=$(mktemp -d /tmp/applytrack-install.XXXXXXXX)
trap 'rm -rf -- "$root"' EXIT
system="$root/system"
admin="$system/var/lib/dpkg"
mkdir -p "$admin"/{info,updates,triggers} "$root/run"
chmod 700 "$root/run"
awk 'BEGIN { RS=""; ORS="\n\n" } !/^Package: apply-track\n/' /var/lib/dpkg/status > "$admin/status"
cp /var/lib/dpkg/info/*.list "$admin/info/"
dpkg --log="$root/dpkg.log" --root="$system" --force-not-root --no-triggers --install "$deb"
test "$(dpkg-query --admindir="$admin" -W -f='${Status}' apply-track)" = "install ok installed"
desktop="$system/usr/share/applications/ApplyTrack.desktop"
desktop-file-validate "$desktop"
display=${WAYLAND_DISPLAY:-wayland-0}
if [[ $display != /* ]]; then display="$XDG_RUNTIME_DIR/$display"; fi
env -i HOME="$root" PATH="$system/usr/bin:/usr/bin:/bin" XDG_RUNTIME_DIR="$root/run" \
  WAYLAND_DISPLAY="$display" GDK_BACKEND=wayland XDG_DATA_HOME="$root/data" \
  XDG_CONFIG_HOME="$root/config" XDG_CACHE_HOME="$root/cache" XDG_STATE_HOME="$root/state" \
  XDG_DATA_DIRS="$system/usr/share:/usr/share" dbus-run-session -- bash -euo pipefail -c '
    printf %s disposable-only | gnome-keyring-daemon --unlock --components=secrets >/dev/null
    gtk-launch ApplyTrack >"$HOME/launch.log" 2>&1
    for attempt in {1..100}; do
      if [[ -s "$XDG_DATA_HOME/dev.applytrack.desktop/desktop/jobs.db" ]]; then
        sleep 1
        for pid in $(pgrep -x applytrack); do
          if [[ "$(readlink "/proc/$pid/exe")" == "$HOME/system/usr/bin/applytrack" ]]; then
            kill -TERM "$pid"
            echo "Clean desktop entry launch and first profile creation passed"
            exit 0
          fi
        done
      fi
      sleep 0.2
    done
    exit 1
  '
dpkg --log="$root/dpkg.log" --root="$system" --force-not-root --no-triggers --purge apply-track
test ! -e "$desktop"
test -s "$root/data/dev.applytrack.desktop/desktop/jobs.db"
