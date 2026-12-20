#!/usr/bin/env bash
# Exercise notify-send and xdg-open with disposable local receivers.
set -euo pipefail
root=$(mktemp -d /tmp/applytrack-integrations.XXXXXXXX)
trap 'rm -rf -- "$root"' EXIT
mkdir -p "$root/data/applications" "$root/config" "$root/run"
chmod 700 "$root/run"
cat > "$root/data/applications/fixture.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=ApplyTrack Text Fixture
Exec=$root/viewer %f
MimeType=text/plain;
DESKTOP
printf '[Default Applications]\ntext/plain=fixture.desktop;\n' > "$root/config/mimeapps.list"
cat > "$root/viewer" <<'VIEWER'
#!/bin/sh
printf %s "$1" > "$HOME/opened"
VIEWER
chmod +x "$root/viewer"
cat > "$root/receiver.py" <<'PY'
import dbus, dbus.service, dbus.mainloop.glib
from gi.repository import GLib
from pathlib import Path
dbus.mainloop.glib.DBusGMainLoop(set_as_default=True)
interface="org.freedesktop.Notifications"
class Receiver(dbus.service.Object):
    @dbus.service.method(interface, in_signature="", out_signature="as")
    def GetCapabilities(self):
        return ["body"]
    @dbus.service.method(interface, in_signature="", out_signature="ssss")
    def GetServerInformation(self):
        return ("Fixture","Test","1","1.2")
    @dbus.service.method(interface, in_signature="susssasa{sv}i", out_signature="u")
    def Notify(self, app, replaces, icon, title, body, actions, hints, expiry):
        assert title=="ApplyTrack" and body=="You have reminders due. Open ApplyTrack to review."
        with (Path.home()/"received").open("a") as f:
            f.write("ok")
        return 1
name=dbus.service.BusName(interface,dbus.SessionBus())
receiver=Receiver(name,"/org/freedesktop/Notifications")
(Path.home()/"ready").touch()
GLib.MainLoop().run()
PY
env -i HOME="$root" APPLYTRACK_FIXTURE="$root" TMPDIR="$root" PATH=/usr/bin:/bin \
  XDG_CURRENT_DESKTOP=GNOME XDG_CONFIG_HOME="$root/config" XDG_DATA_HOME="$root/data" \
  XDG_CACHE_HOME="$root/cache" XDG_RUNTIME_DIR="$root/run" dbus-run-session -- bash -eu -c '
    python3 "$HOME/receiver.py" &
    pid=$!
    trap "kill $pid" EXIT
    for i in {1..50}; do [[ -f "$HOME/ready" ]] && break; sleep 0.1; done
    test -f "$HOME/ready"
    test "$(xdg-mime query default text/plain)" = fixture.desktop
    timeout 20s "$1" --ignored --exact organizer::desktop_checks::notification_and_viewer | tee "$HOME/result"
    grep -q "1 passed" "$HOME/result"
  ' bash "${1:?Supply the Rust test executable}"
