"""T55 the ride (P3-16b). Run: heavy python3 -P tests/e2e/t55_ride.py [outdir]
Call the train at Sweetwater, board (E), pick Pariah Halt from the list, check the camera moves along the route with the train under it,
skip with Enter, arrive standing on the Pariah platform (>= 3.5 m from the track) with controls back; call the train at the halt, board, ride
back to Sweetwater without skipping; Esc cancels the list and leaves the train waiting; no console errors. Screenshots: seat view mid-ride, a halt."""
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

GLOW_JS = """async (b64) => {
  const bm = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob());
  const c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height;
  const g = c.getContext('2d'); g.drawImage(bm, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data;
  let n = 0, tot = 0; const cells = new Array(64).fill(0);
  for (let y = 0; y < c.height; y += 2) for (let x = 0; x < c.width; x += 2) {
    const i = (y * c.width + x) * 4, r = d[i], gg = d[i + 1], b = d[i + 2]; tot++;
    if (r > 215 && gg > 150 && gg < 225 && b > 60 && b < 150 && r - b > 90) { n++; cells[Math.floor(x * 8 / c.width) + 8 * Math.floor(y * 8 / c.height)]++; }
  }
  return [n / tot, Math.max(...cells) / (tot / 64)];
}"""
def glow_frac(pg, path):
    """Fraction of pixels in near-pure window-glow orange (0xffc46b, unlit), and the biggest 8x8-grid cell's fill."""
    import base64
    return pg.evaluate(GLOW_JS, base64.b64encode(open(path, "rb").read()).decode())

def settle(pg):
    pg.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r())))")
    pg.wait_for_timeout(600)


with sync_playwright() as p:
    b, ctx, pg, errs = boot(p)
    pg.wait_for_function("!!__logan.ext('ride.state')", timeout=30000)
    steps = lambda n, dt=0.1: pg.evaluate("(a) => { for (let i = 0; i < a[0]; i++) __logan.step(a[1]); }", [n, dt])
    setpose = lambda x, z, yaw=0: pg.evaluate(f"__logan.setPose({{x:{x}, z:{z}, yaw:{yaw}, pitch:0}})")
    st = lambda: pg.evaluate("__logan.ext('train.state')()")
    rs = lambda: pg.evaluate("__logan.ext('ride.state')()")
    mode = lambda: pg.evaluate("__logan.mode")
    ptext = lambda: pg.evaluate("(document.getElementById('hud-prompt') || {}).textContent || ''")
    def until(pred, max_steps, dt=0.1):
        for i in range(max_steps):
            if pred(): return i * dt
            steps(1, dt)
        return None
    check("walk starts", to_walk(pg))
    pg.evaluate("document.getElementById('mode-fade') && (document.getElementById('mode-fade').style.display='none')")
    YAW = -math.pi / 4

    # ---- call and board at Sweetwater ----
    setpose(57.5, 60, YAW); steps(5)
    check("Call the train at Sweetwater", "Call the train" in ptext(), ptext())
    pg.keyboard.press("KeyE"); steps(1)
    t = until(lambda: st()["state"] == "dwell", 400)
    check("the train arrives and waits", t is not None, t)
    steps(5)
    check("prompt is Board", "Board" in ptext(), ptext())
    pg.keyboard.press("KeyE"); steps(2)
    r = rs()
    check("E boards: RIDE mode, destination list open with 5 stops", mode() == "RIDE" and r["list"]["listOpen"] and len(r["list"]["items"]) == 5, (mode(), r["list"]["items"]))
    labels = [i["label"] for i in r["list"]["items"]]
    check("the list names the stops", "Pariah Halt" in labels and "End of the Line" in labels and "Escalante Halt" in labels, labels)
    settle(pg); pg.screenshot(path=os.path.join(OUT, "t55_list.png"))
    f, c = glow_frac(pg, os.path.join(OUT, "t55_list.png"))
    check("list shot: no window-glow slab (orange < 2.5% of the frame, no cell > 45%)", f < 0.025 and c < 0.45, (round(f, 4), round(c, 3)))
    pg.keyboard.press("Digit3"); steps(1)   # numbers 1-5: forlorn, mudas, pariah, endline, escalante
    r = rs()
    check("Digit3 picks Pariah Halt", r["phase"] == "departing" and r["dest"] == 3, (r["phase"], r["dest"]))
    check("the ambient train is gone, one train only", st()["state"] == "idle", st()["state"])
    # ---- the ride: the camera moves along the route ----
    steps(20)  # hold 1.5 s, then riding
    r = rs(); pts = [(r["cam"]["x"], r["cam"]["z"], r["cam"]["yaw"])]
    check("riding", r["phase"] == "riding" and mode() == "RIDE", (r["phase"], mode()))
    for _ in range(8):
        steps(10)
        r = rs(); pts.append((r["cam"]["x"], r["cam"]["z"], r["cam"]["yaw"]))
    moved = sum(math.hypot(pts[k+1][0]-pts[k][0], pts[k+1][1]-pts[k][1]) for k in range(len(pts)-1))
    check("camera travels ~30 m/s along the line", 100 < moved < 400, round(moved))
    fwd_ok = 0
    for k in range(len(pts)-1):
        dx, dz = pts[k+1][0]-pts[k][0], pts[k+1][1]-pts[k][1]; n = math.hypot(dx, dz) or 1
        fx, fz = -math.sin(pts[k][2]), -math.cos(pts[k][2])
        if abs(dx*fx + dz*fz) / n < 0.3: fwd_ok += 1   # window seat: the view is sideways to the travel
    check("the camera looks out of the window (sideways to the travel)", fwd_ok >= len(pts) - 2, (fwd_ok, len(pts)))
    car = r["cars"][1]
    check("the train is posed under the seat", math.hypot(car["x"] - r["x"], car["z"] - r["z"]) < 25 and math.hypot(r["cam"]["x"] - r["x"], r["cam"]["z"] - r["z"]) < 3)
    check("player walk is frozen (jump does nothing)", (pg.keyboard.press("Space"), steps(3), rs()["mode"] == "RIDE")[2])
    # free mouse look
    pg.mouse.move(640, 400); pg.mouse.down(); pg.mouse.move(520, 380, steps=4); pg.mouse.up(); steps(1)
    r = rs()
    check("drag looks around (yaw offset)", abs(r["look"]["yaw"]) > 0.2, r["look"])
    pg.keyboard.press("ArrowLeft"); pg.keyboard.press("ArrowLeft"); steps(1); settle(pg)
    pg.screenshot(path=os.path.join(OUT, "t55_seat.png"))
    f, c = glow_frac(pg, os.path.join(OUT, "t55_seat.png"))
    check("seat shot: no window-glow slab (orange < 3% of the frame, no cell > 30%)", f < 0.03 and c < 0.30, (round(f, 4), round(c, 3)))
    check("camera sits inside the coach (within 1.3 m of the car centreline)", abs((r["cam"]["x"] - r["cars"][2]["x"]) * math.cos(r["cars"][2]["h"]) - (r["cam"]["z"] - r["cars"][2]["z"]) * math.sin(r["cars"][2]["h"])) < 1.3)
    check("panel shows Next: Pariah Halt", "Next: Pariah Halt" in pg.evaluate("document.getElementById('ride-panel').textContent"), pg.evaluate("document.getElementById('ride-panel').textContent"))
    # ---- skip ----
    pg.keyboard.press("Enter"); steps(1)
    check("Enter skips to the arrival", rs()["phase"] == "arrived", rs()["phase"])
    t = until(lambda: mode() == "WALK", 40)
    check("then you step off into WALK", t is not None, (mode(), t))
    steps(3)
    pose = pg.evaluate("__logan.pose()")
    check("standing (not airborne), controls are back", not pose.get("airborne") and mode() == "WALK", pose)
    steps(5); settle(pg)
    pg.screenshot(path=os.path.join(OUT, "t55_halt.png"))
    # pariah stop is at (413, 305); platform centre is 4.6 m from the line
    dd = math.hypot(pose["x"] - 413, pose["z"] - 305)
    check("on the Pariah platform, at least 3.5 m from the centreline", 3.5 <= dd <= 6.5, round(dd, 2))
    check("the train lingers then goes (one train)", rs()["linger"] is True)
    # ---- call at the halt ----
    t = ptext()
    check("halt prompt: Call the train", "Call the train" in t, t)
    pg.keyboard.press("KeyE"); steps(2)
    check("the train rolls in", rs()["halts"]["phase"] in ("approach",), rs()["halts"])
    t = until(lambda: rs()["halts"]["phase"] == "wait", 120)
    check("it arrives and waits at the halt", t is not None, rs()["halts"])
    steps(6)
    check("prompt is Board at the halt", "Board" in ptext(), ptext())
    pg.keyboard.press("KeyE"); steps(2)
    r = rs()
    check("board at the halt: RIDE with 5 destinations", mode() == "RIDE" and len(r["list"]["items"]) == 5, (mode(), len(r["list"]["items"])))
    sw = [i for i in r["list"]["items"] if i["label"] == "Sweetwater"]
    check("Sweetwater is in the list", len(sw) == 1)
    pg.click(f"#ride-list button[data-dest='{sw[0]['index']}']"); steps(1)
    check("click picks it", rs()["phase"] == "departing", rs()["phase"])
    t = until(lambda: mode() == "WALK", 400)
    check("the full ride arrives by itself (no skip) and you are in WALK", t is not None, t)
    steps(3)
    pose = pg.evaluate("__logan.pose()")
    check("on the Sweetwater platform", 55 <= pose["x"] <= 60 and 40 <= pose["z"] <= 80, pose)
    # ---- Esc path ----
    steps(5)
    check("Call the train again", "Call the train" in ptext(), ptext())
    pg.keyboard.press("KeyE"); steps(1)
    t = until(lambda: st()["state"] == "dwell", 400)
    check("train waits again", t is not None, t)
    steps(5)
    pg.keyboard.press("KeyE"); steps(2)
    check("list open", rs()["list"]["listOpen"] and mode() == "RIDE")
    pg.keyboard.press("Escape"); steps(2)
    r = rs()
    check("Esc cancels: back in WALK, train still waiting", mode() == "WALK" and r["phase"] == "idle" and not r["list"]["listOpen"] and st()["state"] == "dwell", (mode(), r["phase"], st()["state"]))
    check("help card has the Skip ride row", pg.evaluate("__logan.ext('help.state')().rows.some(r => r.id === 'ride-skip')"))
    check("no console errors", not errs, errs[:3])
    b.close()

print("FAILS:", fails if fails else "none")
srv.shutdown()
sys.exit(1 if fails else 0)
