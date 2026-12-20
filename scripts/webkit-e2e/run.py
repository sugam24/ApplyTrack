"""Run an async in-page test script in WebKitGTK. Usage: run.py SCRIPT.js OUTDIR [W H]"""
import json, sys, gi, os
gi.require_version("Gtk", "3.0"); gi.require_version("WebKit2", "4.1")
from gi.repository import Gtk, WebKit2, GLib, Gdk
script, out = open(sys.argv[1]).read(), sys.argv[2]
w, h = (int(sys.argv[3]), int(sys.argv[4])) if len(sys.argv) > 4 else (1846, 1006)
os.makedirs(out, exist_ok=True)
win = Gtk.OffscreenWindow(); win.set_default_size(w, h)
view = WebKit2.WebView(); view.set_size_request(w, h); win.add(view); win.show_all()
st = {"n": 0}
def shot(name):
    def done(v, res):
        v.get_snapshot_finish(res).write_to_png(f"{out}/{name}.png")
    view.get_snapshot(WebKit2.SnapshotRegion.VISIBLE, WebKit2.SnapshotOptions.NONE, None, done)
def poll():
    def cb(v, res):
        try:
            r = v.evaluate_javascript_finish(res).to_string()
        except Exception as e:
            r = json.dumps({"state": "err", "e": str(e)})
        d = json.loads(r) if r and r != "undefined" else {"state": "none"}
        for s in d.get("shots", []): shot(s)
        if d.get("state") == "done":
            print(json.dumps(d.get("result"), indent=1)); GLib.timeout_add(1500, Gtk.main_quit); return
        st["n"] += 1
        GLib.timeout_add(1000, poll)
    view.evaluate_javascript("JSON.stringify({state: window.__e2e ? window.__e2e.state : 'none', result: window.__e2e && window.__e2e.result, shots: (window.__e2e && window.__e2e.shots || []).splice(0)})", -1, None, None, None, cb)
    return False
def loaded(v, ev):
    if ev == WebKit2.LoadEvent.FINISHED and not st.get("go"):
        st["go"] = 1
        view.grab_focus()
        e = Gdk.Event.new(Gdk.EventType.FOCUS_CHANGE); e.focus_change.in_ = 1; e.focus_change.window = win.get_window(); view.send_focus_change(e)
        def start():
            view.evaluate_javascript(script, -1, None, None, None, None); GLib.timeout_add(1000, poll); return False
        GLib.timeout_add(2500, start)
view.connect("load-changed", loaded)
view.load_uri("http://localhost:5173/?bridge=5199")
GLib.timeout_add(900000, Gtk.main_quit)
Gtk.main()
