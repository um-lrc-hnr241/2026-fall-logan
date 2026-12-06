"""T56 solids (P3-13a). Run: heavy python3 -P tests/e2e/t56_solids.py [outdir]
Serves this checkout, enters through the real Enter button, drives time only through __logan.step. Running (Shift+W) straight at a
butte (F1) and a near mesa (N1) stops the player at the rock face (not inside it); A / D slide along the face; jumping against it
never gets the player on top; the ranch house stops a walker too. Zero console errors."""
import sys, os, math, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp"
os.makedirs(OUT, exist_ok=True)
H = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
H.log_message = lambda *a: None
srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), H)
port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
fails = []
def check(name, ok, extra=""):
    print(("PASS " if ok else "FAIL ") + name + (" " + str(extra) if extra != "" else ""), flush=True)
    if not ok: fails.append(name)

BUTTE = dict(id="F1", x=-180, z=-560, r=55)
MESA = dict(id="N1", x=-100, z=-250, r=60)
INSET = 0.84   # js/world/solids.js collider radius = r * 0.84
STEPS = "(n) => { let m = 0; for (let i = 0; i < n; i++) { __logan.step(1/60); const p = __logan.pose(); m = Math.max(m, p.y || 0); } const p = __logan.pose(); return {x: p.x, z: p.z, y: p.y || 0, maxy: m}; }"

with sync_playwright() as p:
    b = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
    pg = b.new_context(viewport={"width": 1280, "height": 800}).new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.goto(f"http://127.0.0.1:{port}/index.html?test=1&force3d=1")
    pg.wait_for_function("window.__logan && window.__logan.ready === true", timeout=180000)
    pg.focus("#entry-card button:visible"); pg.keyboard.press("Enter")
    for _ in range(80):
        if pg.evaluate("__logan.mode") == "WALK": break
        pg.evaluate("__logan.step(0.1)")
    check("enters WALK", pg.evaluate("__logan.mode") == "WALK")
    pg.wait_for_function("__logan.ext('chunks') !== null", timeout=60000)
    steps = lambda n: pg.evaluate(STEPS, n)
    def place(x, z, yaw=0):
        pg.evaluate(f"__logan.setPose({{x: {x}, z: {z}, yaw: {yaw}, pitch: 0}})")
        for _ in range(40): pg.evaluate("__logan.step(0.05)")
    dist = lambda q, o: math.hypot(q["x"] - o["x"], q["z"] - o["z"])

    for o in (BUTTE, MESA):
        face = o["r"] * INSET
        place(o["x"], o["z"] + o["r"] + 45)                      # south of the rock, looking north (yaw 0 = -z)
        cols = pg.evaluate("__logan.ext('chunks')()")["colliders"]
        check(f"{o['id']}: solids registered ({cols} colliders in loaded chunks)", cols >= 1, cols)
        pg.keyboard.down("ShiftLeft"); pg.keyboard.down("KeyW")
        q = steps(60 * 12)
        d = dist(q, o)
        check(f"{o['id']}: running straight at it stops at the face (d {d:.2f}, face {face:.2f})", face + 0.2 < d < face + 1.2, round(d, 2))
        q2 = steps(120)
        check(f"{o['id']}: keeps holding after 2 more seconds of W", abs(dist(q2, o) - d) < 0.05, round(dist(q2, o), 3))
        pg.screenshot(path=f"{OUT}/t56-{o['id']}-face.png")
        # slide: W held plus A, then D
        pg.keyboard.down("KeyA")
        s1 = steps(120)
        moved = math.hypot(s1["x"] - q2["x"], s1["z"] - q2["z"])
        check(f"{o['id']}: A slides along the face ({moved:.1f} m, d {dist(s1, o):.2f})", moved > 4 and face + 0.1 < dist(s1, o) < face + 1.4, round(moved, 1))
        pg.keyboard.up("KeyA"); pg.keyboard.down("KeyD")
        s2 = steps(240)
        moved2 = math.hypot(s2["x"] - s1["x"], s2["z"] - s1["z"])
        check(f"{o['id']}: D slides back the other way ({moved2:.1f} m, d {dist(s2, o):.2f})", moved2 > 6 and face + 0.1 < dist(s2, o) < face + 1.4, round(moved2, 1))
        pg.keyboard.up("KeyD")
        # jump against it: tap Space every 40 steps for 6 s while pushing W
        top = 0
        for _ in range(9):
            pg.keyboard.press("Space")
            q3 = steps(40); top = max(top, q3["maxy"])
        base = pg.evaluate("__logan.ext('chunks')(%f, %f)" % (q3["x"], q3["z"]))["ground"]
        check(f"{o['id']}: jumping against it never gets on top (max rise {top - base:.2f} m, d {dist(q3, o):.2f})", top - base < 2.5 and dist(q3, o) > face + 0.1, round(top - base, 2))
        pg.keyboard.up("KeyW"); pg.keyboard.up("ShiftLeft")

    # the ranch house (doorless, east porch side): walking west from the porch ends at the wall, not inside it
    place(-120, 150, math.pi / 2)                                # yaw +90deg looks -x (west)
    pg.keyboard.down("ShiftLeft"); pg.keyboard.down("KeyW")
    q = steps(60 * 6)
    pg.keyboard.up("KeyW"); pg.keyboard.up("ShiftLeft")
    check(f"ranch house: running west stops at the east wall (x {q['x']:.2f}, wall at -144)", -144 + 0.2 < q["x"] < -143 + 1.2 + 2.6, round(q["x"], 2))

    check("zero console errors", not errs, errs[:3])
    b.close()
srv.shutdown()
print("FAILS:", fails if fails else "none")
sys.exit(1 if fails else 0)
