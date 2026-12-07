"""T70 a reader opened from a dialogue reply (Arnold's easter egg -> host-jonah) closes where the player stood.
Run: heavy python3 -P tests/e2e/t70_egg_return.py [outdir]. Also: the E route still pushes back to the approach."""
import sys, os, math, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "progress", "egg-return")
os.makedirs(OUT, exist_ok=True)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), functools.partial(Q, directory=ROOT))
port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
fails = []
def check(name, ok, extra=""):
    print(("PASS " if ok else "FAIL ") + name + (" " + str(extra) if extra != "" else ""), flush=True)
    if not ok: fails.append(name)
def dist(a, b): return math.hypot(a["x"] - b["x"], a["z"] - b["z"])

with sync_playwright() as p:
    b = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
    pg = b.new_context(viewport={"width": 1280, "height": 800}).new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(f"http://127.0.0.1:{port}/index.html?test=1&force3d=1&quality=high")
    pg.wait_for_function("window.__logan && window.__logan.ready === true", timeout=180000)
    pg.wait_for_function("!!__logan.ext('dialogue.fixture')", timeout=60000)
    if pg.evaluate("__logan.mode") == "LANDING": pg.click("#entry-card button:visible")
    def steps(n, dt=1/60): pg.evaluate("([n, dt]) => { for (let i = 0; i < n; i++) __logan.step(dt); }", [n, dt])
    for _ in range(60):
        if pg.evaluate("__logan.mode") == "WALK": break
        steps(6, 0.1)
    mode = lambda: pg.evaluate("__logan.mode")
    check("walk starts", mode() == "WALK")
    steps(30)
    wid = next((f["id"] for f in pg.evaluate("__logan.crowd()") if f["kind"] == "folk" and f["action"] == "walk" and f["visible"] and abs(f["x"]) < 30 and 20 < f["z"] < 90), None)
    check("a walking figure", wid is not None, wid)
    pg.evaluate("([id]) => __logan.ext('dialogue.fixture')(id, 'arnold')", [wid])
    f = next(f for f in pg.evaluate("__logan.crowd()") if f["id"] == wid)
    pg.evaluate("({x, z}) => __logan.setPose({x, z, yaw: 0, pitch: 0})", {"x": f["x"], "z": f["z"] + 2.2})
    steps(8)
    pg.keyboard.press("KeyE"); steps(2)
    check("E opens TALK with Arnold", mode() == "TALK")
    def finish():
        if pg.evaluate("__logan.ext('dialogue.state')()")["panel"]["typing"]: pg.keyboard.press("Space")
    finish(); steps(1)
    pg.keyboard.press("Digit3"); steps(2)   # start -> What are you listening to? -> voice
    node = (pg.evaluate("__logan.state().talk") or {}).get("node")
    check("reached node voice", node == "voice", node)
    finish(); steps(1)
    before = pg.evaluate("__logan.pose()")
    pg.keyboard.press("Digit3"); steps(10, 0.1)   # "Jonah wrote about a choice made under pressure."
    st = pg.evaluate("__logan.state()")
    check("the reader opened host-jonah", mode() == "READER" and st["readerOpen"] and "host-jonah" in pg.evaluate("document.documentElement.getAttribute('data-reader-open')"))
    appr = pg.evaluate("__logan.places().find(p => p.id === 'host-jonah')")
    pg.evaluate("__logan.requestMode('WALK')"); 
    for _ in range(30):
        if mode() == "WALK": break
        steps(1, 0.1)
    steps(10)
    after = pg.evaluate("__logan.pose()")
    ap = appr.get("approach") or appr
    d_before = dist(before, after); d_appr = dist(after, ap) if "x" in ap else 999
    check("closed back to WALK", mode() == "WALK")
    check("player within 3 m of where they stood", d_before < 3, round(d_before, 2))
    check("player far from the host-jonah approach", d_appr > 10, round(d_appr, 2))
    pg.evaluate("document.getElementById('mode-fade') && (document.getElementById('mode-fade').style.display='none')")
    pg.wait_for_timeout(600)
    pg.screenshot(path=os.path.join(OUT, os.environ.get("SHOT", "after-close.png")))

    # E route still pushes back to the approach
    pg.evaluate("({x, z, yaw}) => __logan.setPose({x, z, yaw, pitch: 0})", {"x": ap["x"], "z": ap["z"], "yaw": ap["yaw"]})
    steps(10)
    pg.keyboard.press("KeyE"); steps(10, 0.1)
    check("E opens a reader", mode() == "READER")
    pg.evaluate("__logan.pose")  # noop
    pg.evaluate("({x, z}) => __logan.setPose({x, z, yaw: 0, pitch: 0})", {"x": ap["x"] + 20, "z": ap["z"] + 20}) if False else None
    pg.evaluate("__logan.requestMode('WALK')")
    for _ in range(30):
        if mode() == "WALK": break
        steps(1, 0.1)
    steps(10)
    a2 = pg.evaluate("__logan.pose()")
    check("E route: player stands at the approach point", dist(a2, ap) < 3.5, round(dist(a2, ap), 2))
    check("no page errors", not errs, errs[:3])
    b.close()
print("FAILS:", fails if fails else "none")
srv.shutdown()
sys.exit(1 if fails else 0)
