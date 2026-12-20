#!/usr/bin/env bash
# Tauri uses SemVer. Debian needs a tilde for an upgradeable prerelease.
set -euo pipefail
deb=${1:?Supply the Tauri-generated release candidate deb}
version=$(dpkg-deb -f "$deb" Version)
test "$(dpkg-deb -f "$deb" Package)" = apply-track
[[ "$version" =~ ^([0-9]+\.[0-9]+\.[0-9]+)-rc\.([0-9]+)$ ]]
stable=${BASH_REMATCH[1]}
candidate="$stable~rc.${BASH_REMATCH[2]}"
dpkg --compare-versions "$candidate" lt "$stable"
root=$(mktemp -d)
trap 'rm -rf -- "$root"' EXIT
dpkg-deb -R "$deb" "$root/tree"
sed -i "s/^Version: .*/Version: $candidate/" "$root/tree/DEBIAN/control"
dpkg-deb --root-owner-group -b "$root/tree" "$root/package.deb"
test "$(dpkg-deb -f "$root/package.deb" Version)" = "$candidate"
mv "$root/package.deb" "$deb"
