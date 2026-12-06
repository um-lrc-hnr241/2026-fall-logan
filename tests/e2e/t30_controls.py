"""T30 controls (P2-01, features T-R1 speed + T-R6 door trigger). Run: heavy python3 -P tests/e2e/t30_controls.py [outdir]
Serves this checkout over local http, enters through the real Enter button of index.html?test=1&force3d=1, drives time only through
__logan.step(1/60). Speed half: hold W 2 s walks 7 m/s +/-10 percent, Shift 13 m/s, a click on the ground 30 m away arrives in 3.5 s +/- 0.7
(the old 5 m/s flat walk took 6 s; old walk/run took 9 and 16 m). Door half: walking into build-1's doorway opens its reader, closing it
leaves the player at the approach facing the street, cooldown and re-arm, a run along the street opens nothing, E still opens."""
import sys, os, math, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp"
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
with sync_playwright() as p:
    b = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
    pg = b.new_context(viewport={"width": 1280, "height": 800}).new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.goto(f"http://127.0.0.1:{port}/index.html?test=1&force3d=1")
    pg.wait_for_function("window.__logan && window.__logan.ready === true", timeout=180000)
    pg.click("#entry-card button:visible")
    for _ in range(60):
        if pg.evaluate("__logan.mode") == "WALK": break
        pg.evaluate("__logan.step(0.1)")
    check("Enter reaches WALK", pg.evaluate("__logan.mode") == "WALK")

    def pose(): return pg.evaluate("__logan.pose()")
    def steps(n): pg.evaluate(f"for (let i = 0; i < {n}; i++) __logan.step({DT})")
    def state(): return pg.evaluate("__logan.state()")
    def dist(a, b): return math.hypot(a["x"] - b["x"], a["z"] - b["z"])

    # ---- speed half -----------------------------------------------------------------------------------------------
    pg.evaluate("__logan.setPose({x: 0, z: 90, yaw: 0, pitch: 0})")
    pg.keyboard.down("KeyW"); steps(120); pg.keyboard.up("KeyW"); steps(2)
    d = 90 - pose()["z"]
    check("hold W 2 s covers 7 m/s +/- 10 percent (12.6..15.4 m; old 4.5 m/s gave 9)", 12.6 <= d <= 15.4, round(d, 2))
    pg.evaluate("__logan.setPose({x: 0, z: 90, yaw: 0, pitch: 0})")
    pg.keyboard.down("Shift"); pg.keyboard.down("KeyW"); steps(120); pg.keyboard.up("KeyW"); pg.keyboard.up("Shift"); steps(2)
    d = 90 - pose()["z"]
    check("Shift+W 2 s covers 13 m/s +/- 10 percent (23.4..28.6 m; old 8 m/s gave 16)", 23.4 <= d <= 28.6, round(d, 2))

    # click on the ground 30 m ahead: camera eye 1.65, fov 70 deg, pitch 0 -> screen y below the horizon line
    # the Man in Black walks the street centre (x = 0, z 60..16) and a click on him means "talk", not "walk": let him walk on
    # past the 30 m mark (about 25 s) before clicking there; hosts line x = +/-1.7, so no other lane is clear
    pg.evaluate("__logan.setPose({x: 0, z: 90, yaw: 0, pitch: 0})")
    steps(1500)
    steps(2)
    box = pg.evaluate("(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return {l: r.left, t: r.top, w: r.width, h: r.height}; })()")
    fov = pg.evaluate("(() => { try { return 70; } catch (e) { return 70; } })()")
    ny = -(1.65 / 30) / math.tan(math.radians(fov / 2))
    cx, cy = box["l"] + box["w"] / 2, box["t"] + box["h"] / 2 * (1 - ny)
    pg.mouse.click(cx, cy)
    t = 0.0; still = 0; last = pose()
    moved = False
    for i in range(60 * 12):
        steps(1); t += DT
        cur = pose()
        if dist(cur, last) > 1e-4: moved = True; still = 0
        elif moved: still += 1
        last = cur
        if moved and still >= 3: break
    p1 = pose(); walked = 90 - p1["z"]
    t -= 3 * DT
    check("ground click starts a walk of about 30 m", 24 <= walked <= 34, round(walked, 2))
    check("click-walk of about 30 m takes 3.5 s +/- 0.7 (old flat 5 m/s: 6 s)", 2.8 <= t <= 4.2, round(t, 2))

    # ---- door half ------------------------------------------------------------------------------------------------
    def hold_w(n):
        pg.keyboard.down("KeyW"); steps(n); pg.keyboard.up("KeyW")
    pl = {x["id"]: x for x in pg.evaluate("__logan.places()")}
    b1 = pl["build-1"]
    pg.evaluate("__logan.teleport('build-1')"); steps(2)
    check("at the approach: reader closed, in WALK", state()["mode"] == "WALK" and not state()["readerOpen"])
    hold_w(90)
    s = state()
    check("walking into build-1's door: mode READER, reader open", s["mode"] == "READER" and s["readerOpen"], s["mode"])
    src = pg.get_attribute("#reader iframe", "src") or ""
    check("iframe shows the build-1 page", "build-1" in src, src)
    pg.screenshot(path=f"{OUT}/t30-door-open.png")
    pg.click("#reader .reader-close"); steps(2)
    s = state()
    check("close: back in WALK, reader gone", s["mode"] == "WALK" and not s["readerOpen"], s["mode"])
    a = b1["approach"]; q = pose()
    check("pushed back to the approach point (within 0.2 m)", dist(q, a) < 0.2, round(dist(q, a), 3))
    yaw_diff = abs(((q["yaw"] - (a["yaw"] + math.pi)) + math.pi) % (2 * math.pi) - math.pi)
    check("facing the street (approach yaw + pi)", yaw_diff < 0.05, round(yaw_diff, 3))
    pg.screenshot(path=f"{OUT}/t30-door-pushed-back.png")
    hold_w(90)  # W walks away from the door now
    check("holding W after the close does not re-open anything", not state()["readerOpen"] and state()["mode"] == "WALK")

    # cooldown: close, turn straight back to the door and run in within 1.5 s: no open; back out and in again: opens
    pg.evaluate("__logan.teleport('build-1')"); steps(2)
    hold_w(90)
    check("re-entering the door (after setPose) opens again", state()["readerOpen"])
    pg.click("#reader .reader-close"); steps(1)
    pg.evaluate(f"__logan.setPose({{x: {a['x']}, z: {a['z']}, yaw: {a['yaw']}, pitch: 0}})")
    hold_w(60)  # 1 s, well inside the 1.5 s cooldown: pinned at the wall
    check("no re-open inside the 1.5 s cooldown", not state()["readerOpen"])
    pg.evaluate(f"__logan.setPose({{x: {a['x']}, z: {a['z']}, yaw: {a['yaw']}, pitch: 0}})"); steps(60)
    hold_w(60)
    check("after leaving the band and the cooldown, walking in opens it once", state()["readerOpen"])
    pg.click("#reader .reader-close"); steps(2)

    # a run along the street past every door at x = -6 and x = 6: zero opens
    opened = []
    for x in (-6, 6):
        pg.evaluate(f"__logan.setPose({{x: {x}, z: 92, yaw: 0, pitch: 0}})"); steps(2)
        pg.keyboard.down("Shift"); pg.keyboard.down("KeyW")
        for i in range(600):
            steps(1)
            if state()["readerOpen"]: opened.append((x, pose()["z"])); break
            if pose()["z"] < -45: break
        pg.keyboard.up("KeyW"); pg.keyboard.up("Shift")
        if state()["readerOpen"]: pg.click("#reader .reader-close"); steps(2)
    check("running the whole street at x = -6 and 6 opens nothing", not opened, opened)

    # E still works
    pg.evaluate("__logan.teleport('build-2')"); steps(10)
    pg.keyboard.press("KeyE"); steps(2)
    check("E at the approach still opens the reader", state()["readerOpen"] and state()["mode"] == "READER")
    pg.click("#reader .reader-close"); steps(2)
    # a coming building: toast, no reader
    pg.evaluate("__logan.teleport('build-7')"); steps(2)
    hold_w(90)
    check("build-7 (coming) door opens no reader", not state()["readerOpen"] and state()["mode"] == "WALK")
    check("no page errors", not errs, errs[:3])
    b.close()
srv.shutdown()
print("FAILED: " + ", ".join(fails) if fails else "ALL PASS")
sys.exit(1 if fails else 0)
