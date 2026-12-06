"""T50 landmarks (P3-14). Run: heavy python3 -P tests/e2e/t50_landmarks.py [outdir]
Walk to a test landmark: the E prompt shows; E opens the card; Esc and walking away close it; found is recorded in memory for the visit and cleared on reload;
a requires chain unlocks the second landmark; far from town (test radius 70 m: well r 75, gate r 61) the compass and Back to town show; B returns to the gate under 1 s
and the button does the same; the Skip link and every place href still resolve. Screenshots at 1280x800: prompt and open card."""
import sys, os, json, math, threading, functools, http.server, socketserver, urllib.request
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp"
os.makedirs(OUT, exist_ok=True)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), functools.partial(Q, directory=ROOT))
port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
fails = []
DRY_WELL_TITLE = next(i["card"]["title"] for i in json.load(open(os.path.join(ROOT, "data", "landmarks.json")))["items"] if i["id"] == "dry-well")  # the card title now carries the episode
LM_IDS = [i["id"] for i in json.load(open(os.path.join(ROOT, "data", "landmarks.json")))["items"]]  # every id in the data file, in order (places get added over time)
def check(name, ok, extra=""):
    print(("PASS " if ok else "FAIL ") + name + (" " + str(extra) if extra != "" else ""), flush=True)
    if not ok: fails.append(name)

def boot(p, w=1280, h=800):
    b = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
    ctx = b.new_context(viewport={"width": w, "height": h})
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.goto(f"http://127.0.0.1:{port}/index.html?test=1&force3d=1&quality=high")
    pg.wait_for_function("window.__logan && window.__logan.ready === true", timeout=180000)
    pg.wait_for_function("!!__logan.ext('landmarks.state')", timeout=30000)
    return b, ctx, pg, errs

def to_walk(pg):
    if pg.evaluate("__logan.mode") == "LANDING": pg.click("#entry-card button:visible")
    for _ in range(60):
        if pg.evaluate("__logan.mode") == "WALK": return True
        pg.evaluate("__logan.step(0.1)")
    return pg.evaluate("__logan.mode") == "WALK"

def settle(pg):
    pg.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r())))")
    pg.wait_for_timeout(600)

with sync_playwright() as p:
    b, ctx, pg, errs = boot(p)
    steps = lambda n, dt=0.1: pg.evaluate("(a) => { for (let i = 0; i < a[0]; i++) __logan.step(a[1]); }", [n, dt])
    setpose = lambda x, z, yaw=0: pg.evaluate(f"__logan.setPose({{x:{x}, z:{z}, yaw:{yaw}, pitch:0}})")
    pose = lambda: pg.evaluate("__logan.pose()")
    st = lambda: pg.evaluate("__logan.ext('landmarks.state')()")
    found = lambda: st()["found"]
    vis = lambda sel: pg.evaluate("(s) => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(); return !e.hidden && r.width > 0 && r.height > 0 && getComputedStyle(e).display !== 'none'; }", sel)
    prompt = lambda: pg.evaluate("__logan.state().prompt")
    ptext = lambda: pg.evaluate("(document.getElementById('hud-prompt') || {}).textContent || ''")
    check("walk starts", to_walk(pg))
    pg.evaluate("document.getElementById('mode-fade') && (document.getElementById('mode-fade').style.display='none')")
    check("every landmark in data/landmarks.json loads with ?test=1", st()["items"] == LM_IDS and {"dry-well", "rail-bench"} <= set(LM_IDS), (st()["items"], LM_IDS))
    check("nothing found yet, card closed, compass and Back to town hidden in town",
          found() == [] and not st()["card"]["open"] and not vis("#compass") and not vis("#hud-back"))

    # ---- the prompt and the card ---------------------------------------------------------------------------------------------
    setpose(-40, -33, 0); steps(5)   # 7 m south of the well, facing north: outside radius 5
    check("7 m away: no prompt", prompt() is None, (prompt(), st()["found"]))
    setpose(-40, -37, 0); steps(5)
    check("3 m away: the landmark prompt shows with its verb", prompt() == "dry-well" and "Look at the dry well" in ptext(), (prompt(), ptext()))
    check("the prompt is a landmark, not a place (counter unchanged)", pg.evaluate("!!__logan.ext('landmarks.state')") and pg.evaluate("__logan.state().visited.length") == 0)
    settle(pg); pg.screenshot(path=f"{OUT}/t50-prompt-1280x800.png")
    pg.keyboard.press("KeyE"); steps(2)
    check("E opens the card", st()["card"]["open"] and st()["card"]["id"] == "dry-well" and vis("#lm-card"), st()["card"])
    check("the card has the title and the Spectral font", pg.evaluate("document.querySelector('#lm-card h2').textContent") == DRY_WELL_TITLE and "Spectral NT" in pg.evaluate("getComputedStyle(document.getElementById('lm-card')).fontFamily"))
    check("visit state holds the landmark", found() == ["dry-well"], found())
    settle(pg); pg.screenshot(path=f"{OUT}/t50-card-1280x800.png")
    pg.keyboard.press("Escape"); steps(1)
    check("Esc closes the card", not st()["card"]["open"] and not vis("#lm-card"))
    pg.keyboard.press("KeyE"); steps(2)
    check("E opens it again", st()["card"]["open"])
    setpose(-40, -20, 0); steps(5)
    check("walking away closes the card", not st()["card"]["open"] and not vis("#lm-card"), st()["card"])
    check("found is still recorded once for this visit", found() == ["dry-well"], found())

    # ---- requires chain -----------------------------------------------------------------------------------------------------
    setpose(45, -37, 0); steps(5)
    check("the bench prompts once the well is found (requires chain)", prompt() == "rail-bench" and "Sit at the rail bench" in ptext(), (prompt(), ptext()))
    pg.keyboard.press("KeyE"); steps(2)
    check("E on the bench opens its card and records it for this visit", st()["card"]["id"] == "rail-bench" and found() == ["dry-well", "rail-bench"], (st()["card"], found()))
    pg.keyboard.press("Escape"); steps(1)

    # ---- far from town: compass, Back to town, B ---------------------------------------------------------------------------
    pg.evaluate("__logan.ext('landmarks.fixture')({farR: 70})")
    setpose(-40, -37, math.atan2(-40, -60)); steps(5)  # facing the town
    check("far: the compass shows with a town tick", vis("#compass") and pg.evaluate("!!document.querySelector('#compass [data-mark=town]')"), st()["compass"])
    check("far: the Back to town button shows", vis("#hud-back"))
    pg.screenshot(path=f"{OUT}/t50-far-1280x800.png")
    pg.keyboard.press("KeyB"); steps(1)
    p1 = pose()
    check("B returns to the gate", math.hypot(p1["x"] - 0, p1["z"] - 84) < 1, (p1["x"], p1["z"]))
    steps(2)
    check("back in town the compass and button are gone", not vis("#compass") and not vis("#hud-back"))
    setpose(-40, -37, 0); steps(5)
    pg.click("#hud-back"); steps(1)
    p1 = pose()
    check("the Back to town button does the same", math.hypot(p1["x"], p1["z"] - 84) < 1, (p1["x"], p1["z"]))
    check("the help card lists B once you have been far out", pg.evaluate("!!__logan.ext('help.state')().rows.find(r => r.id === 'back')"))
    pg.evaluate("__logan.ext('landmarks.fixture')({farR: 150})")
    setpose(-40, -37, 0); steps(3)
    pg.keyboard.press("KeyB"); steps(1)
    check("B does nothing in town range (r < 150)", abs(pose()["z"] + 37) < 1)

    # ---- reload starts a fresh visit -------------------------------------------------------------------------------------------------
    pg.reload()
    pg.wait_for_function("window.__logan && window.__logan.ready === true", timeout=180000)
    pg.wait_for_function("!!__logan.ext('landmarks.state')", timeout=30000)
    check("found is empty again after a reload", found() == [] and st()["found"] == [], found())
    check("the Skip link and Back to town do not collide (skip exists)", pg.evaluate("!!document.getElementById('skip') || !!document.querySelector('a[href*=archive]')"))

    # ---- links still resolve ------------------------------------------------------------------------------------------------
    def ok(u):
        try: return urllib.request.urlopen(f"http://127.0.0.1:{port}/{u.lstrip('/')}", timeout=20).status == 200
        except Exception as e: return False
    skip = pg.evaluate("(document.getElementById('skip') || {}).getAttribute ? document.getElementById('skip').getAttribute('href') : null")
    check("the Skip link resolves", bool(skip) and ok(skip.split('#')[0].split('?')[0]), skip)
    hrefs = sorted({q["href"] for q in pg.evaluate("__logan.places()") if q.get("href")})
    bad = [h for h in hrefs if not ok(h.split('#')[0])]
    check("every place href resolves", len(hrefs) > 5 and not bad, bad or len(hrefs))
    check("no console errors", not errs, errs[:3])
    b.close()

print("FAILS:", fails if fails else "none")
srv.shutdown()
sys.exit(1 if fails else 0)
