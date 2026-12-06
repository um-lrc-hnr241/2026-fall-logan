"""T48 open world (P3-10b). Run alone: heavy python3 -P tests/e2e/t48_openworld.py [outdir] [tiers]   (tiers: default high,medium,low)
Serves this checkout, enters through the real Enter button of index.html?test=1&force3d=1&quality=<tier>, time moves only through
__logan.step(). Per tier: walks (running) from the town gate straight out into the land and checks
  a. feet y equals the chunk ground (chunks.groundAt) within 0.01 every 10 steps; standing still, the camera is ground + 1.65 +- 0.01
  b. the player stops at r 880-905 from ORIGIN (0, 23) and holds there for 200 more steps of pushing outward
  c. no NaN in the pose and zero console errors
  d. chunk count and meshes flat, renderer geometries not growing, over 3 laps (out to the edge and teleport back to the gate)
  e. the farthest butte is inside the far plane from the farthest place, and its top is on screen when faced from the edge
Prints draw calls and triangles in town and out in the land. Screenshots (high only): t48-gate, t48-land, t48-back, t48-edge."""
import sys, os, math, threading, functools, http.server, socketserver, json
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp"
TIERS = (sys.argv[2] if len(sys.argv) > 2 else "high,medium,low").split(",")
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

ORIGIN = (0, 23)
DT = 0.05
# Straight south from the gate crosses the river (blocked at r ~300, no ford on that line), so the walk leaves the gate toward
# the edge point at bearing 60 deg from south (ESE): (771, 468). Scanned with height.js walkable: clear all the way.
GATE = (0, 92)
EDGE = (ORIGIN[0] + 890 * math.sin(math.radians(60)), ORIGIN[1] + 890 * math.cos(math.radians(60)))
HEADING = math.atan2(-(EDGE[0] - GATE[0]), -(EDGE[1] - GATE[1]))  # forward = (-sin yaw, -cos yaw)
BACK = HEADING + math.pi
# run n steps; every 10th sample feet y vs chunk ground. Returns (max |dy|, samples, last pose, bad list)
WALK = """(a) => {
  const ext = __logan.ext('chunks'); let maxdy = 0, n = 0, nan = false, last = null, rmax = 0, rmin = 1e9;
  for (let i = 0; i < a.n; i++) {
    __logan.step(a.dt);
    const p = __logan.pose(); last = p;
    if (![p.x, p.z, p.yaw, p.y ?? 0].every(Number.isFinite)) { nan = true; break; }
    const r = Math.hypot(p.x - 0, p.z - 23); rmax = Math.max(rmax, r); rmin = Math.min(rmin, r);
    if (i % 10 === 0) { const g = ext(p.x, p.z).ground; maxdy = Math.max(maxdy, Math.abs((p.y ?? 0) - g)); n++; }
    if (a.stopAt && r >= a.stopAt) break;
  }
  return { maxdy, n, nan, last, rmax, rmin };
}"""
FRAME = "() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res(true))))"

def boot(p, tier):
    b = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
    ctx = b.new_context(viewport={"width": 1280, "height": 800})
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.goto(f"http://127.0.0.1:{port}/index.html?test=1&force3d=1&quality={tier}")
    pg.wait_for_function("window.__logan && window.__logan.ready === true", timeout=180000)
    return b, pg, errs

def to_walk(pg):
    pg.focus("#entry-card button:visible"); pg.keyboard.press("Enter")
    for _ in range(80):
        if pg.evaluate("__logan.mode") == "WALK": return True
        pg.evaluate("__logan.step(0.1)")
    return pg.evaluate("__logan.mode") == "WALK"

with sync_playwright() as p:
    for tier in TIERS:
        print(f"=== tier {tier}", flush=True)
        b, pg, errs = boot(p, tier)
        pose = lambda: pg.evaluate("__logan.pose()")
        ext = lambda x=None, z=None: pg.evaluate("([x, z]) => __logan.ext('chunks')(x, z)", [x, z])
        def setpose(x, z, yaw): pg.evaluate(f"__logan.setPose({{x: {x}, z: {z}, yaw: {yaw}, pitch: 0}})")
        def shot(name):
            pg.evaluate("__logan.step(0)"); pg.evaluate(FRAME)
            pg.screenshot(path=f"{OUT}/t48-{name}-{tier}.png")
        def perf(label):
            pg.evaluate("__logan.step(0)"); pg.evaluate(FRAME)
            s = pg.evaluate("__logan.stats()")
            print(f"PERF [{tier}] {label}: calls {s['calls']} triangles {s['triangles']} geometries {s['geometries']}", flush=True)
            return s
        def rr(pz): return math.hypot(pz["x"] - ORIGIN[0], pz["z"] - ORIGIN[1])
        check(f"[{tier}] enters WALK", to_walk(pg))
        pg.wait_for_function("__logan.ext('chunks') !== null", timeout=60000)
        setpose(GATE[0], GATE[1], HEADING)
        for _ in range(40): pg.evaluate("__logan.step(0.05)")   # chunks load (12 builds per step)
        c0 = ext(0, 92)
        check(f"[{tier}] chunks loaded around the gate", c0["loaded"] > 20, c0)
        perf("town (gate, looking out)")
        if tier == "high": shot("gate")

        # ---- lap 1: walk out, run into the edge, keep pushing --------------------------------------------------------
        setpose(GATE[0], GATE[1], HEADING)
        pg.keyboard.down("ShiftLeft"); pg.keyboard.down("KeyW")
        maxdy = 0; samples = 0; nan = False; shot_land = False; r = 0
        for chunk in range(400):
            w = pg.evaluate(WALK, {"n": 60, "dt": DT, "stopAt": 0})
            maxdy = max(maxdy, w["maxdy"]); samples += w["n"]; nan = nan or w["nan"]
            r = rr(w["last"])
            if tier == "high" and not shot_land and r > 450: shot("land"); perf("land r~450"); shot_land = True
            if tier != "high" and r > 450 and not shot_land: perf("land r~450"); shot_land = True
            if chunk > 6 and r > 870 and w["rmax"] - w["rmin"] < 0.05: break
        w = pg.evaluate(WALK, {"n": 200, "dt": DT, "stopAt": 0})  # keep pushing outward
        r = rr(w["last"]); maxdy = max(maxdy, w["maxdy"]); nan = nan or w["nan"]
        check(f"[{tier}] walked out and stopped at r 880-905 and held 200 more steps", 880 <= r <= 905 and w["rmax"] <= 905 + 1e-6, f"r={r:.2f} rmax={w['rmax']:.2f} at {w['last']['x']:.0f},{w['last']['z']:.0f}")
        check(f"[{tier}] feet y == chunk ground within 0.01 every 10 steps ({samples} samples)", maxdy <= 0.01, round(maxdy, 5))
        check(f"[{tier}] no NaN in the pose", not nan)
        edge = pose()
        pg.keyboard.up("KeyW"); pg.keyboard.up("ShiftLeft")
        for _ in range(60): pg.evaluate("__logan.step(0.05)")
        e = pg.evaluate("(() => { const p = __logan.pose(), g = __logan.ext('chunks')(p.x, p.z); return {y: p.y ?? 0, ground: g.ground, cam: g.camY}; })()")
        check(f"[{tier}] standing at the edge: camera = ground + 1.65 within 0.01", abs(e["cam"] - (e["ground"] + 1.65)) <= 0.01, e)
        # farthest butte (F10 at 150,1100 or F9 at -480,1000, whichever is farther from the player) from the edge
        far = ext(edge["x"], edge["z"])["far"]
        worst = max(math.hypot(bx - px, bz - pz) + 0 for (bx, bz) in [(-480, 1000), (150, 1100), (870, 330), (-950, -150), (-720, 140)] for (px, pz) in [(ORIGIN[0] + 905 * math.cos(a / 8 * math.pi), ORIGIN[1] + 905 * math.sin(a / 8 * math.pi)) for a in range(16)])
        check(f"[{tier}] camera far {far} covers the farthest butte from the farthest place ({worst:.0f} m)", far > worst + 120, far)
        # face the butte farthest from the edge point: look at the butte from the opposite side of the world
        px, pz = ORIGIN[0] - 905 * 0.98 * 0.6, ORIGIN[1] - 905 * 0.98 * 0.8   # r ~ 886, NW side
        yaw = math.atan2(-(150 - px), -(1100 - pz))   # yaw 0 looks -z; forward = (-sin yaw, -cos yaw)
        setpose(px, pz, yaw)
        for _ in range(60): pg.evaluate("__logan.step(0.05)")
        sp = pg.evaluate("__logan.biome().screenPos('F10')")
        d = math.hypot(150 - pose()["x"], 1100 - pose()["z"])
        check(f"[{tier}] far butte F10 ({d:.0f} m away) top is on screen and inside the far plane", sp is not None and sp["top"]["visible"] and d < far, sp and sp["top"])
        if tier == "high": shot("edge")

        # ---- laps 2 and 3: flat counts ---------------------------------------------------------------------------
        def counts():
            c = ext(0, 92)
            pg.evaluate("__logan.step(0)"); pg.evaluate(FRAME); pg.evaluate(FRAME)   # draw the gate view so uploads settle
            g = pg.evaluate("__logan.stats()")["geometries"]
            print("LAPCOUNT", c["loaded"], c["meshes"], g, flush=True); return (c["loaded"], c["meshes"], g)
        setpose(GATE[0], GATE[1], HEADING)
        for _ in range(60): pg.evaluate("__logan.step(0.05)")
        counts()   # warm-up reading (the first draws upload a few geometries that a later ring change disposes)
        laps = []
        pg.keyboard.down("ShiftLeft"); pg.keyboard.down("KeyW")
        WARM = 5   # warm-up laps: main (train, crowd tiers) lazily builds 2-4 geometries and the count wobbles by up to 4 for the first 4 laps, then is flat (measured over 8-10 laps: high 111,95,95,97 x5; low 72,65,67,66,69,67,66 x5)
        for lap in range(0, WARM + int(os.environ.get("T48_LAPS", "3"))):
            for chunk in range(400):
                w = pg.evaluate(WALK, {"n": 60, "dt": DT, "stopAt": 0})
                if chunk > 6 and rr(w["last"]) > 870 and w["rmax"] - w["rmin"] < 0.05: break
            nan = nan or w["nan"]
            setpose(GATE[0], GATE[1], HEADING)
            for _ in range(60): pg.evaluate("__logan.step(0.05)")
            (laps.append if lap >= WARM else (lambda c: None))(counts())
        pg.keyboard.up("KeyW"); pg.keyboard.up("ShiftLeft")
                # chunks and chunk meshes must be exactly equal; renderer.info geometries also holds other scene meshes that upload lazily
        # when first drawn (crowd LODs), so it wobbles by a few under machine load: last - first <= 4, spread <= 4 (a chunk leak adds dozens per lap).
        gs = [l[2] for l in laps]
        check(f"[{tier}] chunk count, chunk meshes flat and geometries not growing over {len(laps)} laps", len({l[:2] for l in laps}) == 1 and gs[-1] - gs[0] <= 4 and max(gs) - min(gs) <= 4, laps)  # lazy crowd LOD uploads wobble by up to 4 under load; a chunk leak adds dozens per lap

        # ---- looking back at town from the land, perf out in the land ------------------------------------------------
        L = math.hypot(EDGE[0] - GATE[0], EDGE[1] - GATE[1])
        if tier == "high":   # 200 m out (250 m is hidden behind the fog and a crest): the town is inside the night fog (far 320 m) and readable; the ground has no colour band
            setpose(GATE[0] + (EDGE[0] - GATE[0]) / L * 200, GATE[1] + (EDGE[1] - GATE[1]) / L * 200, BACK)
            for _ in range(80): pg.evaluate("__logan.step(0.05)")
            shot("back")
        bx, bz = GATE[0] + (EDGE[0] - GATE[0]) / L * 420, GATE[1] + (EDGE[1] - GATE[1]) / L * 420
        setpose(bx, bz, BACK)   # 420 m out along the walk, facing the town
        for _ in range(80): pg.evaluate("__logan.step(0.05)")
        perf("land r~440 looking back at town")
        c = ext(bx, bz)
        print(f"MEASURED [{tier}] chunks loaded {c['loaded']} chunk tris {c['tris']}", flush=True)
        if tier == "high": check("[high] chunk triangles under 260k", c["tris"] < 260000, c["tris"])
        # ---- river: straight south from the gate (x 0) is stopped at the bank (river centre crosses x 0 at z ~ 334, bank ~ 326, no ford there) ----
        setpose(0, 92, math.pi)   # yaw pi: forward = +z (south)
        pg.keyboard.down("ShiftLeft"); pg.keyboard.down("KeyW")
        w = pg.evaluate(WALK, {"n": 1500, "dt": DT, "stopAt": 0})
        w2 = pg.evaluate(WALK, {"n": 200, "dt": DT, "stopAt": 0})
        pg.keyboard.up("KeyW"); pg.keyboard.up("ShiftLeft")
        zs = w2["last"]["z"]
        check(f"[{tier}] walking south from the gate is stopped at the river bank (z {zs:.1f}, x {w2['last']['x']:.1f}) and holds", 318 < zs < 327 and abs(w2["last"]["x"]) < 1 and abs(w2["last"]["z"] - w["last"]["z"]) < 0.05, (w["last"]["z"], zs))

        check(f"[{tier}] zero console errors", not errs, errs[:5])
        b.close()

srv.shutdown()
print("FAILED: " + ", ".join(fails) if fails else "ALL PASS", flush=True)
sys.exit(1 if fails else 0)
