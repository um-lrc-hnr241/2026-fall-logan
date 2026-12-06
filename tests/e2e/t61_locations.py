"""T61 Locations menu. Run: heavy python3 -P tests/e2e/t61_locations.py [outdir]
The bottom-left Locations button shows on entering WALK (1280x800 and 390x844) with no "Loop" text; the hint toast appears once; F opens the panel
(search focused, lists every kind); typing "fort" + Enter travels to within 10 m of Fort Forlorn Hope; a train stop and a person are travelable;
Esc closes; arrow keys move the selection; zero console errors. Screenshots of the open panel at both sizes go to progress/loc-menu/."""
import sys, os, json, math, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp"
SHOTS = os.path.join(ROOT, "progress", "loc-menu")
os.makedirs(OUT, exist_ok=True); os.makedirs(SHOTS, exist_ok=True)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), functools.partial(Q, directory=ROOT))
port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
fails = []
def check(name, ok, extra=""):
    print(("PASS " if ok else "FAIL ") + name + (" " + str(extra) if extra != "" else ""), flush=True)
    if not ok: fails.append(name)

def boot(p, w, h):
    b = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
    pg = b.new_context(viewport={"width": w, "height": h}).new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.goto(f"http://127.0.0.1:{port}/index.html?test=1&force3d=1&quality=high")
    pg.wait_for_function("window.__logan && window.__logan.ready === true", timeout=180000)
    return b, pg, errs

def to_walk(pg):
    if pg.evaluate("__logan.mode") == "LANDING": pg.click("#entry-card button:visible")
    for _ in range(60):
        if pg.evaluate("__logan.mode") == "WALK": return True
        pg.evaluate("__logan.step(0.1)")
    return False

def settle(pg):
    pg.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r())))")
    pg.wait_for_timeout(600)

with sync_playwright() as p:
    b, pg, errs = boot(p, 1280, 800)
    pose = lambda: pg.evaluate("__logan.pose()")
    check("entered WALK", to_walk(pg))
    pg.evaluate("__logan.step(0.1)")
    pg.wait_for_function("!!document.querySelector('#locations') ", timeout=20000)
    vis = lambda s: pg.evaluate("(s) => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(); return !e.hidden && r.width > 0 && r.height > 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth; }", s)
    check("Locations button visible on entry", vis("#locations-btn"))
    check("button says Locations", pg.inner_text("#locations-btn").strip().startswith("Locations") or "Locations" in pg.inner_text("#locations-btn"))
    check("no 'Loop' text in the HUD", "loop" not in pg.evaluate("document.getElementById('hud').innerText").lower())
    check("hint toast shown", "Locations" in pg.inner_text("#hud-toast") and vis("#hud-toast"), pg.inner_text("#hud-toast"))
    bb = pg.evaluate("(() => { const r = document.getElementById('locations-btn').getBoundingClientRect(); return [r.left, r.bottom, r.width, r.height]; })()")
    check("button is bottom-left and large", bb[0] < 40 and bb[1] > 740 and bb[2] >= 130 and bb[3] >= 36, bb)
    # open with F
    pg.keyboard.press("f")
    pg.wait_for_function("!document.getElementById('locations').hidden", timeout=5000)
    pg.wait_for_function("document.querySelectorAll('#locations .loc-row').length > 50", timeout=10000)
    check("search input focused", pg.evaluate("document.activeElement.id") == "locations-search")
    n = pg.evaluate("document.querySelectorAll('#locations .loc-row').length")
    kinds = pg.evaluate("[...new Set([...document.querySelectorAll('#locations .loc-row')].map(r => r.dataset.kind))]")
    check("all four kinds listed", sorted(kinds) == ["halt", "landmark", "person", "town"], (n, kinds))
    n_lm = len(json.load(open(os.path.join(ROOT, "data", "landmarks.json")))["items"])
    n_people = pg.evaluate("__logan.ext('crowd.named')().length")
    check(f"17 town + 6 halts + {n_lm} landmarks + {n_people} people (counts from data / the live cast)", n_lm >= 11 and n_people >= 32 and n == 17 + 6 + n_lm + n_people, n)
    check("episode tags present", pg.evaluate("document.querySelectorAll('#locations .loc-ep').length") > 10)
    check("no Loop text in the panel", "loop" not in pg.inner_text("#locations").lower())
    settle(pg); pg.screenshot(path=os.path.join(SHOTS, "panel-1280x800.png"))
    pg.screenshot(path=os.path.join(OUT, "panel-1280x800.png"))
    # arrow keys + search
    pg.keyboard.type("fort")
    rows = pg.evaluate("[...document.querySelectorAll('#locations .loc-row')].map(r => r.dataset.loc)")
    check("search 'fort' filters", 0 < len(rows) < 8 and "landmark:fort-forlorn-hope" in rows and "halt:forlorn" in rows, rows)
    sel = pg.evaluate("document.querySelector('#locations [aria-selected=true]').dataset.loc")
    check("best match is selected", sel == "landmark:fort-forlorn-hope", sel)
    pg.keyboard.press("ArrowDown")
    sel2 = pg.evaluate("document.querySelector('#locations [aria-selected=true]').dataset.loc")
    check("arrow key moves the selection", sel2 != sel, sel2)
    pg.keyboard.press("ArrowUp")
    pg.keyboard.press("Enter")
    pg.wait_for_function("document.getElementById('locations').hidden", timeout=5000)
    pg.evaluate("__logan.step(0.1)")
    ps = pose(); d = math.hypot(ps["x"] - 604.5, ps["z"] + 479.4)
    check("Enter travels within 10 m of Fort Forlorn Hope", d < 10, (ps["x"], ps["z"], d))
    check("back in WALK", pg.evaluate("__logan.mode") == "WALK")
    # Esc closes
    pg.keyboard.press("f"); pg.wait_for_function("!document.getElementById('locations').hidden", timeout=5000)
    pg.keyboard.press("Escape")
    pg.wait_for_function("document.getElementById('locations').hidden", timeout=5000)
    check("Esc closes", True)
    check("W is not eaten after closing (mode WALK)", pg.evaluate("__logan.mode") == "WALK")
    # click: a train stop
    pg.click("#locations-btn")
    pg.wait_for_function("!document.getElementById('locations').hidden", timeout=5000)
    pg.fill("#locations-search", "pariah")
    pg.click("#locations [data-loc='halt:pariah']")
    pg.evaluate("__logan.step(0.1)")
    ps = pose(); d = math.hypot(ps["x"] - 413, ps["z"] - 305)
    check("click travels to the Pariah train stop", d < 25, d)
    # a person
    pg.keyboard.press("f"); pg.wait_for_function("!document.getElementById('locations').hidden", timeout=5000)
    pg.fill("#locations-search", "teddy")
    pg.keyboard.press("Enter")
    pg.evaluate("__logan.step(0.1)")
    ps = pose(); d = math.hypot(ps["x"] - 57.6, ps["z"] - 66)
    check("a person is travelable (Teddy)", d < 25, (ps["x"], ps["z"], d))
    # a town place and a nonsense query
    pg.keyboard.press("f"); pg.wait_for_function("!document.getElementById('locations').hidden", timeout=5000)
    pg.fill("#locations-search", "zzzzqq")
    check("empty state", "Nothing matches" in pg.inner_text("#locations"))
    pg.fill("#locations-search", "build 3")
    pg.keyboard.press("Enter")
    pg.evaluate("__logan.step(0.1)")
    ps = pose()
    check("a town building is travelable (Build 3 near the street)", abs(ps["x"]) < 40 and -50 < ps["z"] < 96, (ps["x"], ps["z"]))
    check("zero console errors (desktop)", not errs, errs[:3])
    b.close()

    # mobile
    b, pg, errs = boot(p, 390, 844)
    check("mobile entered WALK", to_walk(pg))
    pg.evaluate("__logan.step(0.1)")
    pg.wait_for_function("!!document.querySelector('#locations')", timeout=20000)
    bb = pg.evaluate("(() => { const r = document.getElementById('locations-btn').getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom, innerWidth, innerHeight, document.getElementById('locations-btn').hidden]; })()")
    check("mobile: Locations button on screen", (not bb[6]) and bb[0] >= 0 and bb[2] <= bb[4] and bb[3] <= bb[5], bb)
    settle(pg); pg.screenshot(path=os.path.join(SHOTS, "button-390x844.png"))
    pg.click("#locations-btn")
    pg.wait_for_function("!document.getElementById('locations').hidden && document.querySelectorAll('#locations .loc-row').length > 50", timeout=10000)
    cb = pg.evaluate("(() => { const r = document.querySelector('#locations .loc-card').getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom, innerWidth, innerHeight]; })()")
    check("mobile: panel fits the screen", cb[0] >= 0 and cb[2] <= cb[4] and cb[3] <= cb[5], cb)
    settle(pg); pg.screenshot(path=os.path.join(SHOTS, "panel-390x844.png"))
    check("zero console errors (mobile)", not errs, errs[:3])
    b.close()
srv.shutdown()
print("FAILED: " + ", ".join(fails) if fails else "ALL PASS", flush=True)
sys.exit(1 if fails else 0)
