"""T67 station building + halt facing. Run: HEAVY_BACKGROUND=1 heavy python3 -P tests/e2e/t67_station.py <outdir>
E in front of the Sweetwater station calls the train and hops the player onto the platform; walking into the door does the same; a second
press while the train comes does not call again; alighting at Fort Forlorn Hope faces the stockade, not the rails."""
import sys, os, math, threading, functools, http.server, socketserver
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
    pg.wait_for_function("!!__logan.ext('train.state')", timeout=30000)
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
    st = lambda: pg.evaluate("__logan.ext('train.state')()")
    pose = lambda: pg.evaluate("__logan.pose()") if pg.evaluate("typeof __logan.pose === 'function'") else pg.evaluate("__logan.state().pose")
    ptext = lambda: pg.evaluate("(document.getElementById('hud-prompt') || {}).textContent || ''")
    on_plat = lambda q: 55.5 <= q["x"] <= 59.6 and 42 <= q["z"] <= 78
    check("walk starts", to_walk(pg))
    pg.evaluate("document.getElementById('mode-fade') && (document.getElementById('mode-fade').style.display='none')")
    WEST_FRONT = (45.5, 60)  # 3 m out from the front door (west face at x 48.5)
    # ---- E in front of the building ----
    setpose(*WEST_FRONT, -math.pi / 2); steps(5)
    check("prompt reads Call the train at the station door", "Call the train" in ptext(), ptext())
    check("idle before", st()["state"] == "idle", st()["state"])
    pg.keyboard.press("KeyE"); steps(1); pg.wait_for_timeout(700); steps(2)
    q = pose()
    check("E: player is on the platform", on_plat(q), q)
    check("E: train state approach", st()["state"] == "approach" and st()["calls"] == 1, (st()["state"], st()["calls"]))
    check("E: facing north along the track", math.cos(q["yaw"]) > 0.95, q["yaw"])
    steps(30); settle(pg); pg.screenshot(path=f"{OUT}/t67-after-hop-1280x800.png")
    # second press from the street while it approaches: moves, never calls again
    setpose(*WEST_FRONT, -math.pi / 2); steps(5)
    pg.keyboard.press("KeyE"); steps(1); pg.wait_for_timeout(700); steps(2)
    check("second E: on the platform, still one call", on_plat(pose()) and st()["calls"] == 1 and st()["state"] == "approach", (st()["state"], st()["calls"]))
    # ---- reset, then walk into the door ----
    pg.evaluate("__logan.ext('train.state')"); 
    for _ in range(400):
        if st()["state"] in ("dwell", "depart", "idle"): break
        steps(1)
    setpose(300, 300, 0); steps(1)  # far away: it departs
    for _ in range(600):
        if st()["state"] == "idle": break
        steps(1)
    check("train idle again", st()["state"] == "idle", st()["state"])
    setpose(44, 60, -math.pi / 2); steps(5)
    pg.keyboard.down("KeyW")
    for _ in range(40):
        steps(1)
        if on_plat(pose()) or st()["state"] != "idle": break
    pg.keyboard.up("KeyW"); pg.wait_for_timeout(700); steps(2)
    q = pose()
    check("door: player is on the platform", on_plat(q), q)
    check("door: train state approach", st()["state"] == "approach" and st()["calls"] == 2, (st()["state"], st()["calls"]))
    # ---- alight at Fort Forlorn Hope: face the stockade ----
    setpose(57.5, 60, 0); steps(3)
    pg.evaluate("document.getElementById('station-fade') && (document.getElementById('station-fade').style.display='none')")
    for _ in range(400):
        if st()["state"] == "dwell": break
        steps(1)
    pg.keyboard.press("KeyE"); steps(2)
    pg.keyboard.press("Digit1"); steps(2)
    for _ in range(80): steps(10)
    pg.keyboard.press("Enter")
    for _ in range(300):
        steps(5)
        if pg.evaluate("__logan.mode") == "WALK": break
    steps(10); q = pose()
    fx, fz = -math.sin(q["yaw"]), -math.cos(q["yaw"]); dx, dz = 610 - q["x"], -484 - q["z"]; d = math.hypot(dx, dz)
    ang = math.degrees(math.acos(min(1, (fx * dx + fz * dz) / d)))
    check("alight at Forlorn Hope: stockade within 30 degrees of straight ahead", ang <= 30, (round(ang), q))
    settle(pg); pg.screenshot(path=f"{OUT}/t67-alight-forlorn-1280x800.png")
    check("no console errors", not errs, errs[:3])
    b.close()
srv.shutdown()
print("FAILS:", fails) if fails else print("ALL PASS")
sys.exit(1 if fails else 0)
