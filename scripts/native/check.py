"""Drives the real program on a private headless desktop. See scripts/check-native.sh."""
import uuid, datetime, json, os, re, sqlite3, subprocess, sys, time, glob
import gi
gi.require_version("Atspi", "2.0")
from gi.repository import Atspi

root = sys.argv[1]
env = dict(os.environ, WAYLAND_DISPLAY="applytrack-test", GDK_BACKEND="wayland")
failed = []

def check(name, ok, info=""):
    print(("PASS " if ok else "FAIL ") + name + ("" if ok else f" :: {info}"), flush=True)
    if not ok:
        failed.append(name)

def until(fn, seconds=30):
    end = time.time() + seconds
    while time.time() < end:
        try:
            v = fn()
            if v:
                return v
        except Exception:
            pass
        time.sleep(0.5)
    return None

log = open(f"{root}/shell.log", "w")
shell = subprocess.Popen(["gnome-shell", "--headless", "--no-x11", "--virtual-monitor", "1400x900", "--wayland-display", "applytrack-test"], env=os.environ, stdout=log, stderr=log)
assert until(lambda: os.path.exists(f"{root}/run/applytrack-test")), "headless desktop did not start"
subprocess.run(["gsettings", "set", "org.gnome.desktop.interface", "toolkit-accessibility", "true"], check=False)
heard = open(f"{root}/bus.log", "w+")
bus = subprocess.Popen(["dbus-monitor", "--session", "interface='org.freedesktop.Notifications',member='Notify'"], stdout=heard)
applog = open(f"{root}/app.log", "w")

def start(*args):
    return subprocess.Popen([f"{root}/app", *args], env=env, cwd=root, stdout=applog, stderr=applog)

def database():
    found = [p for p in glob.glob(f"{root}/Documents/ApplyTrack/Data/applytrack.db")]
    return found[0] if found else None

# 1. A first start makes an empty store.
app = start()
db = until(database, 40)
check("first start makes the store", db)
time.sleep(4)
app.terminate(); app.wait()

# 2. Synthetic settings: the weekly summary was due earlier today, a task a minute ago.
now = datetime.datetime.now().astimezone()
utc = datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(minutes=1)
con = sqlite3.connect(db)
row = con.execute("SELECT body FROM planner WHERE id=1").fetchone()
plan = json.loads(row[0]) if row else {"marks": {}, "rules": {}, "notified": []}
plan["enabled"] = True
plan["tasks"] = [{"id": str(uuid.uuid4()), "kind": "Task", "title": "Synthetic reminder", "due": utc.strftime("%Y-%m-%dT%H:%M:%SZ"), "zone": "Asia/Kathmandu", "target": ""}]
plan["weekly"] = {"notify": True, "day": (now.weekday() + 1) % 7, "time": "00:00", "quiet": 14, "last": ""}
con.execute("INSERT OR REPLACE INTO planner(id,body) VALUES(1,?)", (json.dumps(plan),))
con.commit(); con.close()
os.makedirs(f"{root}/config/autostart", exist_ok=True)
with open(f"{root}/config/autostart/applytrack.desktop", "w") as f:
    f.write(f"[Desktop Entry]\nType=Application\nName=ApplyTrack\nExec={root}/app --background\n")

# 3. Hidden start: both notifications arrive without a window.
app = start("--background")
said = lambda text: text in open(f"{root}/bus.log").read()
def sent(text):
    # The desktop passes each notification on once more, to itself: count only what notify-send sent.
    calls = re.split(r"(?m)^method call ", open(f"{root}/bus.log").read())[1:]
    return len({re.search(r"time=(\d+)", c).group(1) for c in calls if text in c})
check("weekly notification while hidden", until(lambda: said("your week"), 90), open(f"{root}/bus.log").read()[-300:])
check("due reminder while hidden", until(lambda: said("You have reminders due"), 60))
time.sleep(35)
check("weekly notification only once", sent("your week") == 1, sent("your week"))
con = sqlite3.connect(f"file:{db}?mode=ro", uri=True)
kept = json.loads(con.execute("SELECT body FROM planner").fetchone()[0])["weekly"]["last"]
con.close()
check("the week is remembered", re.fullmatch(r"\d{4}-\d\d-\d\d", kept), kept)

# 4. Show the window, open the weekly summary and print it to a PDF.
start().wait(timeout=20)
Atspi.init()

def walk(node, depth=0):
    if node is None or depth > 40:
        return
    yield node
    for i in range(min(node.get_child_count(), 400)):
        try:
            yield from walk(node.get_child_at_index(i), depth + 1)
        except Exception:
            continue

def nodes():
    desk = Atspi.get_desktop(0)
    for i in range(desk.get_child_count()):
        a = desk.get_child_at_index(i)
        if a and (a.get_name() or "").lower() not in ("gnome-shell", ""):
            yield from walk(a)

def find(name, *roles):
    for n in nodes():
        if re.fullmatch(name, (n.get_name() or "").strip()) and (not roles or n.get_role_name() in roles):
            return n

def press(n):
    n.get_action_iface().do_action(0)

BUTTON = ("button", "push button")
entry = until(lambda: find(r"Weekly summary.*", *BUTTON), 40)
check("the window shows again", entry, [n.get_name() for n in nodes()][:40])
if entry:
    press(entry)
    pdf = until(lambda: find(r"Print or PDF", *BUTTON), 15)
    check("weekly page opens", pdf, [n.get_name() for n in nodes() if n.get_name()][:60])
    if pdf:
        press(pdf)
        choice = until(lambda: next((n for n in nodes() if (n.get_name() or "") == "Print to File"), None), 25)
        check("print window offers Print to File", choice, sorted({n.get_role_name() for n in nodes()}))
        if choice:
            acts = choice.get_action_iface()
            table = choice.get_parent()
            if table and table.get_table_iface(): table.get_table_iface().add_row_selection(0)
            if acts: acts.do_action(0)
            time.sleep(1)
        go = until(lambda: find(r"_?Print", *BUTTON), 10)
        if go:
            time.sleep(1); press(go)
            again = until(lambda: find(r"_?Replace", *BUTTON), 2)
            if again: press(again)
        made = until(lambda: next((p for p in glob.glob(f"{root}/**/*.pdf", recursive=True) if os.path.getsize(p) > 800), None), 30)
        check("a PDF is written", made)
        if made:
            time.sleep(1)
            text = subprocess.run(["pdftotext", "-layout", made, "-"], capture_output=True, text=True).stdout
            info = subprocess.run(["pdfinfo", made], capture_output=True, text=True).stdout
            check("the PDF holds the report and no app menu", "Weekly summary" in text and "Company watch" not in text and "Settings" not in text, text[:300])
            check("the PDF is a normal page", re.search(r"Pages:\s+[1-3]\b", info), info)
            if os.environ.get("OUT"):
                subprocess.run(["cp", made, os.path.join(os.environ["OUT"], "native.pdf")])
app.terminate()
try: app.wait(10)
except Exception: app.kill()
bus.terminate(); shell.terminate()
print("native:", "all passed" if not failed else f"{len(failed)} failed")
sys.exit(1 if failed else 0)
