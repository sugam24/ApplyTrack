#!/usr/bin/env bash
# Check the contents and launch the exact executable shipped in a Debian package.
set -euo pipefail
package=${1:?Pass the path to the ApplyTrack .deb}
root=$(mktemp -d)
trap 'rm -rf -- "$root"' EXIT
dpkg-deb -x "$package" "$root"
dpkg-deb -f "$package" Package Version Architecture Depends
desktop="$root"/usr/share/applications
desktop-file-validate "$desktop"/*.desktop
grep -Eq '^Exec=(/usr/bin/)?applytrack( |$)' "$desktop"/*.desktop
grep -qx 'Icon=applytrack' "$desktop"/*.desktop
test -s "$root/usr/share/icons/hicolor/128x128/apps/applytrack.png"
binary="$root/usr/bin/applytrack"
test -x "$binary"
if ldd "$binary" | grep 'not found'; then
  exit 1
fi
export XDG_DATA_HOME="$root/data" XDG_CONFIG_HOME="$root/config" XDG_CACHE_HOME="$root/cache"
timeout 30s "$binary" --smoke-test | tee "$root/launch.log"
version=$(dpkg-deb -f "$package" Version)
grep -Fx "ApplyTrack ${version/~rc./-rc.} frontend ready" "$root/launch.log"
