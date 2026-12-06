"""T53 keys pressed during TALK (M, H, B, Space, W) do nothing but talk; Escape leaves. Run: heavy python3 -P tests/e2e/t53_talk_keys.py [outdir]
With TALK open, M, H, B, Space and W must not open the map, help or back-to-town, move or jump the player, or raise a console error; Escape closes TALK and E reopens it."""
import sys, os, math, json, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp"
os.makedirs(OUT, exist_ok=True)
CAST = json.load(open(os.path.join(ROOT, "data", "cast.json")))["figures"]
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), functools.partial(Q, directory=ROOT))
port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
fails = []
def check(name, ok, extra=""):
    print(("PASS " if ok else "FAIL ") + name + (" " + str(extra) if extra != "" else ""), flush=True)
    if not ok: fails.append(name)

ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
def boot(p, quality="high", extra=""):
    b = p.chromium.launch(args=ARGS)
    pg = b.new_context(viewport={"width": 1280, "height": 800}).new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.goto(f"http://127.0.0.1:{port}/index.html?test=1&force3d=1&quality={quality}{extra}")
    pg.wait_for_function("window.__logan && window.__logan.ready === true", timeout=180000)
    if pg.evaluate("__logan.mode") == "LANDING": pg.click("#entry-card button:visible")
    for _ in range(60):
        if pg.evaluate("__logan.mode") == "WALK": break
        pg.evaluate("__logan.step(0.1)")
    if extra != "&crowd=0": pg.wait_for_function("(__logan.ext('crowd.named') ? __logan.ext('crowd.named')().length : 0) === 32", timeout=60000)
    return b, pg, errs

def steps(pg, n, dt=1/60): pg.evaluate("([n, dt]) => { for (let i = 0; i < n; i++) __logan.step(dt); }", [n, dt])
def named(pg): return pg.evaluate("__logan.ext('crowd.named')()")
def fig(pg, id): return next((f for f in named(pg) + pg.evaluate("__logan.crowd()") if f["id"] == id), None)
def mode(pg): return pg.evaluate("__logan.mode")
def on_post(f, c): return math.hypot(f["x"] - c["anchor"][0], f["z"] - c["anchor"][1]) < 1.2
def on_route(f, c):
    (ax, az), (bx, bz) = c["route"]; dx, dz = bx - ax, bz - az
    t = max(0, min(1, ((f["x"] - ax) * dx + (f["z"] - az) * dz) / (dx * dx + dz * dz)))
    return math.hypot(f["x"] - (ax + t * dx), f["z"] - (az + t * dz)) < 0.8
def place(pg, id, d=2.2):
    """Stand d metres from the figure on the street side, looking at it."""
    f = fig(pg, id); c = next(c for c in CAST if c["id"] == id)
    if "route" in c: px, pz = f["x"], f["z"] + d
    else: s = -1 if f["x"] > 0 else 1; px, pz = f["x"] + s * d, f["z"]
    pg.evaluate("([x, z, yaw]) => __logan.setPose({x, z, yaw, pitch: 0})", [px, pz, math.atan2(-(f["x"] - px), -(f["z"] - pz))])
    steps(pg, 8)
def hide_fade(pg): pg.evaluate("document.getElementById('mode-fade') && (document.getElementById('mode-fade').style.display='none')")
def settle(pg):
    pg.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r())))")
    pg.wait_for_timeout(600)
STATS = """async () => { __logan.step(0); for (let i = 0; i < 2; i++) await new Promise((r) => requestAnimationFrame(() => r())); return __logan.stats(); }"""


def panel_open(pg): return pg.evaluate("__logan.ext('dialogue.state')()")["open"]
def vis(pg, sel): return pg.evaluate("(s) => { const e = document.querySelector(s); return !!e && !e.hidden && getComputedStyle(e).display !== 'none'; }", sel)
def finish_typing(pg):
    for _ in range(40):
        if not pg.evaluate("__logan.ext('dialogue.state')()")["panel"]["typing"]: break
        pg.keyboard.press("Space"); steps(pg, 3)

with sync_playwright() as p:
    b, pg, errs = boot(p, "high")
    place(pg, "teddy"); pg.keyboard.press("KeyE"); steps(pg, 2); finish_typing(pg); steps(pg, 5)
    check("0. E opens TALK with Teddy", mode(pg) == "TALK" and panel_open(pg))
    for key in ("KeyM", "KeyH", "KeyB", "Space", "KeyW"):
        pose0 = pg.evaluate("__logan.pose()")
        e0 = len(errs); pose1j = False
        if key == "KeyW":
            pg.keyboard.down(key); steps(pg, 30); pg.keyboard.up(key); steps(pg, 5)
        else:
            pg.keyboard.press(key); steps(pg, 6)
            if pg.evaluate("__logan.pose().airborne === true"): pose1j = True
            steps(pg, 24)
        pose1 = pg.evaluate("__logan.pose()")
        v = pg.evaluate("__logan.ext('dialogue.state')()")
        ok = {
            "mode stays TALK": mode(pg) == "TALK",
            "panel open": panel_open(pg),
            "map not open": not vis(pg, "#map-card"),
            "help card closed": not vis(pg, "#help-card"),
            "no movement": (abs(pose0["x"] - pose1["x"]) < 1e-6 and abs(pose0["z"] - pose1["z"]) < 1e-6),
            "no jump": not pose1j and not pose1.get("airborne") and abs(pose1.get("y", 0)) < 1e-6,
            "no console error": len(errs) == e0,
        }
        check(f"{key} in TALK: " + ", ".join(ok), all(ok.values()), {k: v for k, v in ok.items() if not v} or "")
    pg.keyboard.press("Escape"); steps(pg, 400)
    for _ in range(5):
        if mode(pg) == "WALK": break
        pg.keyboard.press("Escape"); steps(pg, 200)
    check("Escape: TALK closed, mode WALK", mode(pg) == "WALK" and not panel_open(pg), (mode(pg), panel_open(pg)))
    place(pg, "teddy"); pg.keyboard.press("KeyE"); steps(pg, 3)
    check("E reopens TALK", mode(pg) == "TALK" and panel_open(pg))
    check("no console errors", not errs, errs[:3])
    b.close()

print("FAILS:", fails if fails else "none")
srv.shutdown()
sys.exit(1 if fails else 0)
