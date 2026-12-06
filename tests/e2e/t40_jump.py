"""T40 jump (P3-01). Run: heavy python3 -P tests/e2e/t40_jump.py [outdir]
Serves this checkout, enters through the real Enter button of index.html?test=1&force3d=1, drives time only through __logan.step(1/60).
Space rises above 1.0 m within 0.3 s and lands in about 0.6 s; holding Space 2 s (with auto-repeat) gives one jump; Space on the entry card
(button focused), the map and the reader gives no jump and the entry button still starts the game; sprint-jumping at a building wall and
at the four perimeter edges never leaves the bounds or enters a building; a door opens when walking in but not at the arc top; a 30 m
click-walk with a mid-walk jump arrives within 0.3 s of the same walk without it; a reduced-motion run; apex and landing screenshots."""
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

DT = 1 / 60
YS = "(n) => { const o = []; for (let i = 0; i < n; i++) { __logan.step(1/60); const p = __logan.pose(); o.push([p.y || 0, p.x, p.z, p.height || 0]); } return o; }"

def boot(p, ctx_args=None):
    b = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
    ctx = b.new_context(viewport={"width": 1280, "height": 800}, **(ctx_args or {}))
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.goto(f"http://127.0.0.1:{port}/index.html?test=1&force3d=1")
    pg.wait_for_function("window.__logan && window.__logan.ready === true", timeout=180000)
    return b, pg, errs

def to_walk(pg):
    for _ in range(60):
        if pg.evaluate("__logan.mode") == "WALK": return True
        pg.evaluate("__logan.step(0.1)")
    return pg.evaluate("__logan.mode") == "WALK"

with sync_playwright() as p:
    b, pg, errs = boot(p)
    def steps(n): return pg.evaluate(YS, n)
    def pose(): return pg.evaluate("__logan.pose()")
    def state(): return pg.evaluate("__logan.state()")
    def setpose(x, z, yaw): pg.evaluate(f"__logan.setPose({{x: {x}, z: {z}, yaw: {yaw}, pitch: 0}})")
    def air(p_=None): return (p_ or pose()).get("airborne", False)

    # ---- entry card: Space on the focused Enter button starts the game and queues no jump -----------------------------
    check("starts on the landing view", pg.evaluate("__logan.mode") == "LANDING")
    pg.focus("#entry-card button:visible")
    pg.keyboard.press("Space")
    check("Space on the focused entry button starts the game", to_walk(pg), pg.evaluate("__logan.mode"))
    ys = steps(40)
    check("... and no jump was queued by that Space", max(y[0] for y in ys) == 0 and not air(), max(y[0] for y in ys))

    # ---- the basic hop ----------------------------------------------------------------------------------------------
    setpose(0, 70, 0); steps(2)
    pg.keyboard.down("Space")
    ys = steps(60)
    pg.keyboard.up("Space")
    h = [y[0] for y in ys]
    rise = next((i + 1 for i, y in enumerate(h) if y > 1.0), None)
    check("Space rises above 1.0 m within 0.3 s (18 steps)", rise is not None and rise <= 18, rise)
    apex = max(h)
    check("apex is 1.1 m +/- 0.05", abs(apex - 1.1) <= 0.05, round(apex, 3))
    land = next((i + 1 for i, y in enumerate(h) if i > 5 and y == 0), None)
    check("lands in about 0.6 s (0.5 to 0.7)", land is not None and 30 <= land <= 42, None if land is None else round(land * DT, 3))
    print("MEASURED apex %.3f m, airtime %.3f s" % (apex, (land or 0) * DT), flush=True)

    # apex and landing screenshots
    setpose(0, 70, 0); steps(2)
    pg.keyboard.down("Space"); steps(18)
    check("at the arc top the player is airborne above 1.0 m", pose().get("y", 0) > 1.0, pose().get("y"))
    pg.screenshot(path=f"{OUT}/t40-apex.png")
    pg.keyboard.up("Space")
    n = 0
    while air() and n < 60: steps(1); n += 1
    pg.screenshot(path=f"{OUT}/t40-landing.png")
    steps(30)
    check("back on the ground exactly", pose().get("y", 0) == 0 and not air())

    # hold 2 s with auto-repeat: one jump
    setpose(0, 70, 0); steps(2)
    jumps = 0; was = False
    pg.keyboard.down("Space")
    for i in range(8):
        pg.keyboard.down("Space")  # key already down: Playwright sends repeat=true
        for y in steps(15):
            a = y[0] > 0
            if a and not was: jumps += 1
            was = a
    pg.keyboard.up("Space")
    check("holding Space 2 s (with repeat events) gives exactly one jump", jumps == 1, jumps)
    steps(30)
    pg.keyboard.press("Space"); ys = steps(10)
    check("release and press again jumps again (a tap hops about 0.27 m)", 0.1 < max(y[0] for y in ys) < 0.6, round(max(y[0] for y in ys), 3))
    steps(60)

    # ---- map and reader: no jump -------------------------------------------------------------------------------------
    setpose(0, 70, 0); steps(2)
    pg.evaluate("__logan.requestMode('FLY_UP')")
    for _ in range(20): pg.evaluate("__logan.step(0.1)")
    check("in the map", pg.evaluate("__logan.mode") == "MAP", pg.evaluate("__logan.mode"))
    pg.keyboard.press("Space"); steps(20)
    pg.evaluate("__logan.requestMode('FLY_UP')")
    for _ in range(20): pg.evaluate("__logan.step(0.1)")
    check("back in WALK", pg.evaluate("__logan.mode") == "WALK", pg.evaluate("__logan.mode"))
    ys = steps(30)
    check("Space on the map gave no jump (none after returning)", max(y[0] for y in ys) == 0 and not air())
    pg.evaluate("__logan.teleport('build-2')"); steps(10)
    pg.keyboard.press("KeyE"); steps(2)
    check("reader open", state()["readerOpen"] and state()["mode"] == "READER")
    pg.keyboard.press("Space"); steps(10)
    pg.click("#reader .reader-close"); steps(2)
    ys = steps(30)
    check("Space in the reader gave no jump (stays on the deck, y 0.19)", max(y[0] for y in ys) <= 0.19 + 1e-6 and state()["mode"] == "WALK")

    # ---- sprint-jump at a building wall and at the perimeter ---------------------------------------------------------
    pl = {x["id"]: x for x in pg.evaluate("__logan.places()")}
    def run_jumping(x, z, yaw, secs, shift=True):
        setpose(x, z, yaw); steps(2)
        if shift: pg.keyboard.down("Shift")
        pg.keyboard.down("KeyW")
        track = []
        for k in range(int(secs / 0.5)):
            pg.keyboard.press("Space")
            track += steps(30)
        pg.keyboard.up("KeyW")
        if shift: pg.keyboard.up("Shift")
        steps(40)
        return track
    bd = pl["build-2"]
    nx, nz = math.sin(bd["rot"]), math.cos(bd["rot"]); tx, tz = math.cos(bd["rot"]), -math.sin(bd["rot"])
    u0 = bd["w"] / 2 - 0.8
    sx = bd["x"] + nx * (bd["d"] / 2 + 3.0) + tx * u0; sz = bd["z"] + nz * (bd["d"] / 2 + 3.0) + tz * u0
    track = run_jumping(sx, sz, bd["rot"], 4)
    inside = 0
    for _, x, z, _h in track:
        dx, dz = x - bd["x"], z - bd["z"]
        u = dx * tx + dz * tz; v = dx * nx + dz * nz
        if abs(u) < bd["w"] / 2 - 0.01 and abs(v) < bd["d"] / 2 - 0.01: inside += 1
    check("sprint-jumping into a building wall never enters its footprint", inside == 0 and not state()["readerOpen"], inside)
    check("... and never lands on the roof (stays at ground or deck height)", pose().get("y", 0) <= 0.19 + 1e-6, pose().get("y", 0))
    # east / west / north: the radial limit (r 905 from ORIGIN (0, 23), P3-10b), started 12 m inside it; south keeps its check
    for name, (x, z, yaw) in {"east": (893, 23, -math.pi / 2), "west": (-893, 23, math.pi / 2), "north": (0, -870, 0)}.items():
        track = run_jumping(x, z, yaw, 4)
        rs = [math.hypot(t[1], t[2] - 23) for t in track]
        check(f"sprint-jump into the {name} perimeter never leaves the bounds", all(r <= 905 + 1e-3 for r in rs), (round(min(rs), 2), round(max(rs), 2)))
        if state()["readerOpen"]: pg.click("#reader .reader-close"); steps(2)
    for name, (x, z, yaw, axis, lo, hi) in {"south": (30, 70, math.pi, "z", None, 95.6)}.items():
        track = run_jumping(x, z, yaw, 4)
        vals = [t[1] if axis == "x" else t[2] for t in track]
        okb = all((lo is None or v >= lo - 1e-3) and (hi is None or v <= hi + 1e-3) for v in vals)
        check(f"sprint-jump into the {name} perimeter never leaves the bounds", okb, (round(min(vals), 2), round(max(vals), 2)))
        if state()["readerOpen"]: pg.click("#reader .reader-close"); steps(2)

    # ---- door: opens when walking in, not at the arc top -------------------------------------------------------------
    def door_run(jump):
        pg.evaluate("__logan.teleport('build-1')"); steps(3)
        if state()["readerOpen"]: pg.click("#reader .reader-close"); steps(3)
        pg.keyboard.down("KeyW")
        if jump: pg.keyboard.down("Space")
        top = 0; opened_air = False
        for i in range(70):
            r = steps(1)[0]
            top = max(top, r[0])
            if state()["readerOpen"] and r[3] > 0.6: opened_air = True
            if state()["readerOpen"]: break
        if jump: pg.keyboard.up("Space")
        pg.keyboard.up("KeyW")
        opened = state()["readerOpen"]
        if opened: pg.click("#reader .reader-close"); steps(3)
        return opened, top, opened_air
    o_walk, _, _ = door_run(False)
    check("walking into build-1's door opens it", o_walk)
    steps(120)
    o_jump, top, oa = door_run(True)
    check("W + Space at the door: no open while airborne above 0.6 m", not oa, round(top, 2))
    check("... and the hop did reach the arc (above 0.6 m)", top > 0.6, round(top, 2))
    steps(120)

    # ---- click-walk of 30 m with a mid-walk jump ---------------------------------------------------------------------
    def click_walk(jump):
        pg.evaluate("__logan.setPose({x: 0, z: 90, yaw: 0, pitch: 0})"); steps(2)
        box = pg.evaluate("(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return {l: r.left, t: r.top, w: r.width, h: r.height}; })()")
        ny = -(1.65 / 30) / math.tan(math.radians(35))
        pg.mouse.click(box["l"] + box["w"] / 2, box["t"] + box["h"] / 2 * (1 - ny))
        t = 0.0; moved = False; still = 0; last = pose(); pressed = False
        for i in range(60 * 12):
            if jump and not pressed and t >= 1.0: pg.keyboard.press("Space"); pressed = True
            steps(1); t += DT
            cur = pose()
            d = math.hypot(cur["x"] - last["x"], cur["z"] - last["z"])
            if d > 1e-4: moved = True; still = 0
            elif moved: still += 1
            last = cur
            if moved and still >= 3 and not air(cur): break
        return t - 3 * DT, 90 - pose()["z"], pressed
    t0, d0, _ = click_walk(False); steps(60)
    t1, d1, pr = click_walk(True); steps(60)
    check("a 30 m click-walk arrives (control)", 24 <= d0 <= 34, round(d0, 2))
    check("with a Space hop in the middle it still arrives and the walk was not cancelled", 24 <= d1 <= 34 and pr, round(d1, 2))
    check("arrival time within 0.3 s of the control", abs(t1 - t0) <= 0.3, (round(t0, 2), round(t1, 2)))
    # ---- P3-04: stand on a deck (0.19) and on a trough (0.7), step off and fall -----------------------------------------
    pg.evaluate("__logan.teleport('build-3')"); steps(3)
    if state()["readerOpen"]: pg.click("#reader .reader-close"); steps(3)
    b3 = pl["build-3"]
    setpose(b3["x"] + math.sin(b3["rot"]) * (b3["d"] / 2 + 5.0), b3["z"] + math.cos(b3["rot"]) * (b3["d"] / 2 + 5.0), b3["rot"]); steps(2)
    pg.keyboard.down("KeyW")
    top = 0
    for _ in range(150):
        r = steps(1)[0]; top = max(top, r[0])
        if abs(r[0] - 0.19) < 0.005 or state()["readerOpen"]: break
    pg.keyboard.up("KeyW")
    check("walking onto the boardwalk puts the feet at y about 0.19", abs(pose().get("y", 0) - 0.19) < 0.02 or top >= 0.18, round(top, 3))
    if state()["readerOpen"]: pg.click("#reader .reader-close"); steps(2)
    steps(30)
    check("... and standing there keeps y at 0.19", abs(pose().get("y", 0) - 0.19) < 0.02, pose().get("y"))
    # the trough at (-7.2, 62): stand south of it, hop onto it
    setpose(-7.2, 63.3, 0); steps(2)
    pg.keyboard.down("KeyW"); steps(10)
    check("walking into the trough is blocked (feet stay at ground level)", pose().get("y", 0) < 0.05 and pose()["z"] > 62.7, (pose().get("y", 0), round(pose()["z"], 2)))
    pg.keyboard.up("KeyW"); steps(5)
    setpose(-7.2, 63.0, 0); steps(5)
    pg.keyboard.down("KeyW"); pg.keyboard.down("Space"); steps(8); pg.keyboard.up("KeyW"); steps(20); pg.keyboard.up("Space"); steps(60)
    pz = pose()
    check("jumping at the trough lands on it (y about 0.7)", abs(pz.get("y", 0) - 0.7) < 0.02 and not air(pz), (pz.get("y"), round(pz["z"], 2)))
    steps(120)
    check("standing on the trough for 2 s keeps y at 0.7", abs(pose().get("y", 0) - 0.7) < 0.02, pose().get("y"))
    pg.screenshot(path=f"{OUT}/t40-trough.png")
    pg.keyboard.down("KeyS"); mn = 9; ys = steps(75); pg.keyboard.up("KeyS")
    check("stepping off the trough falls (y leaves 0.7 and ends at the deck or ground)", min(y[0] for y in ys) < 0.3 and pose().get("y", 0) <= 0.19 + 0.02 and not air(), (round(min(y[0] for y in ys), 3), pose().get("y")))
    steps(30)
    check("no page errors", not errs, errs[:3])
    b.close()

    # ---- reduced motion ----------------------------------------------------------------------------------------------
    b, pg, errs = boot(p, {"reduced_motion": "reduce"})
    pg.click("#entry-card button:visible")
    check("reduced motion: reaches WALK", to_walk(pg))
    setpose(0, 70, 0); steps(2)
    pg.keyboard.down("Space"); ys = steps(60); pg.keyboard.up("Space")
    h = [y[0] for y in ys]
    check("reduced motion: jumping still works (apex 1.1 +/- 0.05, lands)", abs(max(h) - 1.1) <= 0.05 and h[-1] == 0, round(max(h), 3))
    check("reduced motion: no page errors", not errs, errs[:3])
    b.close()
srv.shutdown()
print("FAILED: " + ", ".join(fails) if fails else "ALL PASS")
sys.exit(1 if fails else 0)
