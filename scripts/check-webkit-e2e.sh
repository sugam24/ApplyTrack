#!/bin/bash
# Walks every form and flow like a person would, in WebKitGTK (the engine the
# installed app uses), against the real Rust storage in a throwaway /tmp folder.
# Needs: python3-gi with WebKit2 4.1, Node, and the Rust toolchain from .native/env.
# Usage: scripts/check-webkit-e2e.sh            (all walks, three window sizes)
#        scripts/check-webkit-e2e.sh outreach   (only walks whose name starts so)
set -u
cd "$(dirname "$0")/.." || exit 1
source .native/env
here=scripts/webkit-e2e
root=$(mktemp -d /tmp/applytrack-e2e.XXXXXXXX)
log=$(mktemp /tmp/applytrack-e2e-log.XXXXXXXX)
out=$(mktemp -d /tmp/applytrack-e2e-shots.XXXXXXXX)
APPLYTRACK_BRIDGE_ROOT="$root" bash scripts/ui-bridge.sh >"$log" 2>&1 &
bridge=$!
npx vite --port 5173 --strictPort >/dev/null 2>&1 &
vite=$!
cleanup() { kill "$vite" 2>/dev/null; pkill -P "$bridge" 2>/dev/null; kill "$bridge" 2>/dev/null; pkill -f "bridge::ui_bridge" 2>/dev/null; }
trap cleanup EXIT
for _ in $(seq 1 200); do grep -q "bridge ready" "$log" && break; sleep 3; done
grep -q "bridge ready" "$log" || { echo "bridge did not start"; tail "$log"; exit 1; }
status=0
only=${1:-}
run() { # name script width height
  [ -n "$only" ] && [[ $1 != $only* ]] && return
  cat "$here/lib.js" "$here/$2" >"$out/$1.js"
  WEBKIT_DISABLE_COMPOSITING_MODE=1 timeout 900 python3 "$here/run.py" "$out/$1.js" "$out/$1" "$3" "$4" 2>/dev/null |
    python3 -c "import json,sys; d=json.load(sys.stdin); print('$1:', d['ok'], 'passed,', len(d['fails']), 'failed'); [print('  -', f) for f in d['fails']]; [print('  !', e) for e in d['errors']]; sys.exit(1 if d['fails'] or d['errors'] else 0)" || status=1
}
run forms walk.js 1846 1006
run flows walk2.js 1846 1006
run outreach walk3.js 1846 1006
run cvs walk4.js 1846 1006
run watch walk5.js 1846 1006
run letters walk6.js 1846 1006
run localtime walk7.js 1846 1006
run light walk8.js 1000 640
for size in "1846 1006" "1280 720" "1000 640"; do run "sizes-${size// /x}" narrow.js $size; done
echo "screenshots of any failure: $out"
exit $status
