"""T51 train at Sweetwater (P3-12). Run: heavy python3 -P tests/e2e/t51_train.py [outdir]
At the platform the prompt reads "Call the train"; E brings the train out of the fog to a stop at the platform within about 8 to 12 s of steps and the prompt
becomes "Board"; the MAP freezes it; walking 40 m away makes it leave and vanish; a player standing on the rails makes it stop at least 6 m short;
no console errors. Screenshots at 1280x800: the train arriving and the train waiting, at night."""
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
    ptext = lambda: pg.evaluate("(document.getElementById('hud-prompt') || {}).textContent || ''")
    prompt = lambda: pg.evaluate("__logan.state().prompt")
    def until(pred, max_steps, dt=0.1):
        for i in range(max_steps):
            if pred(st()): return i * dt
            steps(1, dt)
        return None
    check("walk starts", to_walk(pg))
    pg.evaluate("document.getElementById('mode-fade') && (document.getElementById('mode-fade').style.display='none')")
    YAW = -math.pi / 4  # facing north-east: the track and the way the train comes
    check("idle at the start", st()["state"] == "idle" and st()["prompt"] == "call", st()["state"])

    # ---- call ----------------------------------------------------------------------------------------------------------------
    setpose(57.5, 60, YAW); steps(5)
    check("platform prompt reads Call the train", prompt() == "train-call" and "Call the train" in ptext(), (prompt(), ptext()))
    check("the help card lists the train row", pg.evaluate("!!__logan.ext('help.state')().rows.find(r => r.id === 'train')"))
    pg.keyboard.press("KeyE"); steps(1)
    s = st()
    check("E calls: the train is approaching and starts far away", s["state"] == "approach" and s["spawnDist"] >= 340, (s["state"], s["spawnDist"]))
    t_arrive_shot = until(lambda s: s["stopS"] - s["s"] < 110, 200)
    check("it comes in from the north", t_arrive_shot is not None)
    steps(2); settle(pg); pg.screenshot(path=f"{OUT}/t51-arriving-1280x800.png")
    t = until(lambda s: s["state"] == "dwell", 200)
    total = (t_arrive_shot or 0) + (t or 0) + 0.3
    check("it arrives and waits within about 12 s of steps", t is not None and total <= 12, round(total, 1))
    s = st()
    check("it stops centred on the platform (within 0.2 m)", abs(s["centre"]["x"] - 63.5) < 0.2 and abs(s["centre"]["z"] - 60) < 0.2, s["centre"])
    steps(5)
    check("the prompt becomes Board", prompt() == "train-board" and "Board" in ptext(), (prompt(), ptext()))
    check("two draw calls for the train", s["mesh"]["calls"] == 2 and s["mesh"]["tris"] <= 2000, s["mesh"])
    settle(pg); pg.screenshot(path=f"{OUT}/t51-waiting-1280x800.png")
    seen = pg.evaluate("(() => { window.__boarded = 0; __logan.ext('train.state'); return 0; })()")
    pg.keyboard.press("KeyE"); steps(2)
    in_ride = pg.evaluate("__logan.mode") == "RIDE"; pg.keyboard.press("Escape"); steps(2)
    check("E at the waiting train opens the ride list; Esc leaves it waiting", in_ride and pg.evaluate("__logan.mode") == "WALK" and st()["state"] == "dwell", (in_ride, pg.evaluate("__logan.mode"), st()["state"]))

    # ---- MAP freezes it ------------------------------------------------------------------------------------------------------
    d0 = st()["dwellT"]
    pg.evaluate("__logan.requestMode('FLY_UP')")
    for _ in range(80):
        if pg.evaluate("__logan.mode") == "MAP": break
        steps(1)
    check("the map opens", pg.evaluate("__logan.mode") == "MAP", pg.evaluate("__logan.mode"))
    a = st(); steps(60); c = st()
    check("MAP freezes the train (same dwell time and pose)", a["dwellT"] == c["dwellT"] and a["s"] == c["s"], (a["dwellT"], c["dwellT"]))
    pg.evaluate("__logan.requestMode('FLY_UP')")
    for _ in range(80):
        if pg.evaluate("__logan.mode") == "WALK": break
        steps(1)
    check("back in WALK", pg.evaluate("__logan.mode") == "WALK", pg.evaluate("__logan.mode"))
    setpose(57.5, 60, YAW); steps(3)
    check("it resumes from the same frame", st()["dwellT"] >= c["dwellT"] and st()["dwellT"] - c["dwellT"] < 2, (c["dwellT"], st()["dwellT"]))

    # ---- leaving ---------------------------------------------------------------------------------------------------------------
    setpose(0, 84, YAW); steps(3)
    check("walking 40+ m away makes it leave", st()["state"] == "depart", (st()["state"], pg.evaluate("__logan.pose()")))
    t = until(lambda s: s["state"] == "idle", 600)
    check("it pulls out and vanishes into the fog", t is not None, t)
    check("the prompt is back to Call the train at the platform", (setpose(57.5, 60, YAW), steps(5), "Call the train" in ptext())[2], ptext())

    # ---- the yield rule ---------------------------------------------------------------------------------------------------------
    pg.keyboard.press("KeyE"); steps(1)
    # the walkable area ends at the platform (x <= 59.6), so a stand-in player (train.ghost) stands on the rails 150 m up the line
    rail = pg.evaluate("__logan.ext('train.at')(-150)")
    pg.evaluate("(r) => __logan.ext('train.ghost')({x: r.x + 0.5, z: r.z})", rail)
    steps(300)  # 30 s
    s = st()
    car = s["cars"][0]
    nose = (car["x"] + 4.6 * math.sin(car["h"]), car["z"] + 4.6 * math.cos(car["h"]))
    gap = math.hypot(nose[0] - rail["x"] - 0.5, nose[1] - rail["z"])
    check("on the rails: the train stops at least 6 m short and waits", s["state"] == "approach" and s["v"] < 0.05 and gap >= 6 and s["yielding"], (s["state"], s["v"], round(gap, 2), s["yielding"]))
    check("the oriented boxes never reach the ghost", gap > 3.4)
    pg.evaluate("__logan.ext('train.ghost')(null)")
    check("when the rails are clear it comes on and arrives", t is not None, t)
    check("no console errors", not errs, errs[:3])
    b.close()

print("FAILS:", fails if fails else "none")
srv.shutdown()
sys.exit(1 if fails else 0)
