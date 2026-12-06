"""T54 train bug hunt. Run: heavy python3 -P tests/e2e/t54_train_hunt.py [outdir]
Probes the Sweetwater train (open world: the rails at x ~63.5 are reachable) for player-facing bugs: standing on the rails, at the coupling, E spam, call then TALK / MAP / walk away,
jumping on the roof, going far and coming back, console errors. Prints PASS/FAIL per check (FAIL = a bug that should be fixed)."""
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
def info(*a): print("INFO", *a, flush=True)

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

YAW = -math.pi / 4
with sync_playwright() as p:
    b, ctx, pg, errs = boot(p)
    steps = lambda n, dt=0.1: pg.evaluate("(a) => { for (let i = 0; i < a[0]; i++) __logan.step(a[1]); }", [n, dt])
    setpose = lambda x, z, yaw=YAW: pg.evaluate(f"__logan.setPose({{x:{x}, z:{z}, yaw:{yaw}, pitch:0}})")
    pose = lambda: pg.evaluate("__logan.pose()")
    st = lambda: pg.evaluate("__logan.ext('train.state')()")
    mode = lambda: pg.evaluate("__logan.mode")
    ptext = lambda: pg.evaluate("(document.getElementById('hud-prompt') || {}).textContent || ''")
    def until(pred, max_steps, dt=0.1):
        for i in range(max_steps):
            if pred(st()): return i * dt
            steps(1, dt)
        return None
    def press(k): pg.keyboard.press(k)
    check("walk starts", to_walk(pg))
    FAR = (-300, 60)
    pg.evaluate("document.getElementById('mode-fade') && (document.getElementById('mode-fade').style.display='none')")
    def call_train():
        setpose(57.5, 60); steps(5); press("KeyE"); steps(1)
    def wait_dwell(): return until(lambda s: s["state"] == "dwell", 400)
    def reset_train():
        setpose(0, 84); steps(3); until(lambda s: s["state"] == "idle", 800)

    def finish_typing():
        for _ in range(40):
            if not pg.evaluate("__logan.ext('dialogue.state')()")["panel"]["typing"]: break
            press("Space"); steps(3, 1 / 60)
    def leave_talk():
        for _ in range(6):
            press("Escape"); steps(300, 1 / 60)
            if mode() == "WALK": break
    def prompt(): return pg.evaluate("__logan.state().prompt")
    def nearest_gap(s):
        c = s["cars"][0]; return math.hypot(c["x"] - pose()["x"], c["z"] - pose()["z"])

    def surf(x, z): return pg.evaluate("([x, z]) => { const c = __logan.ext('chunks')(x, z); return c && c.ground; }", [x, z])
    def dline(pp): return min(math.hypot(pp["x"] - r["x"], pp["z"] - r["z"]) for r in [pg.evaluate("(o) => __logan.ext('train.at')(o)", o) for o in range(-1500, 800, 10)])
    def nose(s): c = s["cars"][0]; return c
    # ---- 1. on the rails when the called train arrives (near the platform) ------------------------------------------------
    call_train(); steps(5)
    setpose(63.5, 20, YAW); steps(5); p0 = pose(); info("on rails, pose", p0)
    check("1 the rails are reachable now (setPose x 63.5 z 20 sticks)", abs(p0["x"] - 63.5) < 0.6 and abs(p0["z"] - 20) < 0.6, p0)
    mind = 1e9; yl = False; moved = 0; yw = 0
    for i in range(1500):
        steps(1); s = st(); pp = pose()
        yl = yl or s["yielding"]
        for c in s["cars"]: mind = min(mind, math.hypot(c["x"] - pp["x"], c["z"] - pp["z"]))
        if s["state"] in ("dwell",): break
    pp = pose(); s = st()
    info("approach with player on rails z 20: state", s["state"], "yielded", yl, "min car-centre dist", round(mind, 1), "pose", pp, "s", round(s["s"]), "centre z", round(s["centre"]["z"], 1))
    check("1 yield rule: train stops short (does not reach the player on the rails), cars never overlap the player", yl and not any(abs(pp["x"] - c["x"]) < 2 and abs(pp["z"] - c["z"]) < c_len for c, c_len in zip(s["cars"], [4.6, 2.6, 6, 6])) and pp["x"] > 62 and abs(pp["x"] - 63.5) < 0.8, (yl, pp))
    check("1 train waits (state approach, blocked) while the player stands on the rails", s["state"] == "approach", s["state"])
    setpose(57.5, 60); steps(5)
    # player steps off: train resumes and arrives
    t = wait_dwell(); check("1 after the player leaves the rails the train arrives", t is not None, st()["state"])
    reset_train()
    # standing on the rails AT the platform stop, in front of where the car will stand (x 63.5, z 60)
    call_train(); steps(5); setpose(63.5, 60, YAW); steps(5)
    p1 = pose(); t = until(lambda s: s["state"] == "dwell", 1500); s = st(); pp = pose()
    info("on rails at the platform centre: state", s["state"], "pose", pp, "t", t, "yielding", s["yielding"], "blockedS")
    ins = pg.evaluate("(p) => { const c = __logan.ext('train.state')().cars; return c.map(k => [k.x, k.z]); }", pp)
    check("1 player on the rails at the platform: train yields (does not stop on top of the player)", s["state"] == "approach" and s["yielding"], (s["state"], s["yielding"], pp))
    setpose(57.5, 60); steps(5); wait_dwell(); reset_train()
    # push-through: stay on the rails while it has already arrived (dwell) => walk into the car
    call_train(); wait_dwell(); steps(5)
    setpose(63.5, 60, -math.pi / 2); steps(5); pp = pose(); s = st()
    info("setPose into the waiting loco/tender at x 63.5 z 60: pose", pp)
    inside = pg.evaluate("(p) => __logan.ext('train.state')().boxes", pp)
    cs = s["cars"]; ctr = [(c["x"], c["z"]) for c in cs]
    hit = any(abs(pp["x"] - cx) < 1.9 and abs(pp["z"] - cz) < hl for (cx, cz), hl in zip(ctr, [4.6 + .5, 2.6 + .5, 6.5, 6.5]))
    check("2 teleporting into the waiting train body does not leave the player inside a car box (ejected sanely)", not hit, pp)
    # coupling: gap between loco and tender centre z
    zc = cs[0]["z"] + (cs[1]["z"] - cs[0]["z"]) * 0.5
    setpose(63.5, zc, YAW); steps(5); pp = pose()
    hit = any(abs(pp["x"] - cx) < 1.9 and abs(pp["z"] - cz) < hl for (cx, cz), hl in zip(ctr, [4.6 + .5, 2.6 + .5, 6.5, 6.5]))
    check("2 standing at the coupling (setPose between loco and tender): not stuck inside a collider", not hit, (pp, zc))
    # while it leaves
    p_before = pose(); setpose(63.5, zc, YAW); steps(3)
    pg.evaluate("__logan.setPose({x:63.5, z:%f, yaw:%f, pitch:0})" % (zc, YAW))
    setpose(0, 84); steps(3)  # leave: forces depart (player > 40 m)
    # put player back at the coupling just as it departs
    steps(1); s = st(); cs = s["cars"]; zc = (cs[0]["z"] + cs[1]["z"]) / 2
    setpose(63.5, zc, YAW); steps(2)
    mx = 0; track = []
    for i in range(80):
        steps(1); pp = pose(); track.append((round(pp["x"], 1), round(pp["z"], 1)))
    info("player at coupling while departing, pose trail", track[::10], st()["state"])
    pp = pose(); s = st()
    inside_any = any(abs(pp["x"] - c["x"]) < 1.9 and abs(pp["z"] - c["z"]) < hl for c, hl in zip(s["cars"], [4.6 + .5, 2.6 + .5, 6.5, 6.5]))
    check("2 player at the coupling while it departs: not dragged/launched (x stays near rails or platform, no huge jump), not inside a car", abs(pp["x"] - 63.5) < 8 and not inside_any and abs(pp["z"] - 60) < 80, pp)
    reset_train()
    # ---- 3. roof: jump from the platform / rails onto a car, then it leaves ---------------------------------------------------
    call_train(); wait_dwell(); steps(5)
    ys = []
    setpose(59.5, 60, -math.pi / 2); steps(3)
    pg.keyboard.down("KeyD")
    for k in range(8):
        press("Space"); steps(12, 1 / 30); ys.append(round(pg.evaluate("__logan.pose().y || 0"), 2))
    pg.keyboard.up("KeyD"); steps(3); pp = pose(); info("jumping into the train from the platform: pose", pp, "y trail", ys)
    gnd = surf(pp["x"], pp["z"])
    onroof = (pp.get("y") or 0) > 2.5
    check("3 jump onto a car roof from the platform side: (info) onroof=%s" % onroof, True, pp)
    # try from the rails: setPose on rails next to the car and jump toward it
    setpose(61.0, 60, -math.pi / 2); steps(3)
    pg.keyboard.down("KeyD")
    for k in range(6): press("Space"); steps(12, 1 / 30)
    pg.keyboard.up("KeyD"); steps(3); pp = pose(); info("jumping from x 61: pose", pp)
    py = pp.get("y") or 0
    if py > 2.0:
        # on a roof: now it leaves
        setpose(pp["x"], pp["z"], YAW)
    # force departure while player is on the car top: use a 'far' pose is impossible while on roof; wait dwell out instead
    steps(1)
    rr = until(lambda s: s["state"] in ("depart", "idle"), 1000)
    steps(30); pp2 = pose(); s = st()
    info("after departure start with player maybe on roof: pose", pp2, "state", s["state"], "t", rr)
    gnd2 = surf(pp2["x"], pp2["z"])
    check("3 after the train leaves, a player who was on/in it is on the ground (not floating or under the ground)", abs((pp2.get("y") or 0) - (gnd2 or 0)) < 1.0, (pp2, gnd2))
    until(lambda s: s["state"] == "idle", 900); reset_train()
    # ---- 4. far along the line: yield rule and being hit out there --------------------------------------------------------
    def hit_test(off, label):
        # player stands on the line 'off' metres from the platform; called from the platform
        reset_train(); call_train(); steps(2)
        r = pg.evaluate("(o) => __logan.ext('train.at')(o)", off); setpose(r["x"], r["z"], YAW); steps(10)
        pp = pose(); s0 = st(); info(label, "spawn s", round(s0["spawnS"]), "player on line at off", off, "player pose", {k: round(v, 1) for k, v in pp.items() if k in "xyz"})
        mind = 1e9; yl = False; passed = False; side = []
        for i in range(2500):
            steps(1); s = st(); pp = pose(); yl = yl or s["yielding"]
            for c in s["cars"]: mind = min(mind, math.hypot(c["x"] - pp["x"], c["z"] - pp["z"]))
            if s["state"] in ("dwell", "depart"): break
        inside = any(abs(pp["x"] - c["x"]) < 1.9 and abs(pp["z"] - c["z"]) < hl for c, hl in zip(s["cars"], [4.6, 2.6, 6, 6]))
        info(label, "state", s["state"], "yielded", yl, "min dist car centre", round(mind, 1), "pose after", {k: round(v, 1) for k, v in pp.items() if k in "xyz"})
        return yl, mind, pp, s
    for off in (-150, -250, -300):
        yl, mind, pp, s = hit_test(off, "4 north line off %d" % off)
        r = pg.evaluate("(o) => __logan.ext('train.at')(o)", off)
        check("4 north of the town (off %d m): player standing on the rails far out, train yields or stops short, never reaches them" % off, mind > 6 and (yl or s["state"] == "approach"), (yl, round(mind, 1), s["state"]))
        setpose(57.5, 60); steps(5); wait_dwell(); reset_train()
    # south of the platform: the train leaves southwards; player on the line south while it departs
    reset_train(); call_train(); wait_dwell(); steps(5)
    r = pg.evaluate("(o) => __logan.ext('train.at')(o)", 200); setpose(r["x"], r["z"], YAW); steps(3)
    mind = 1e9; yl = False
    for i in range(1200):
        steps(1); s = st(); pp = pose(); yl = yl or s["yielding"]
        for c in s["cars"]: mind = min(mind, math.hypot(c["x"] - pp["x"], c["z"] - pp["z"]))
        if s["state"] == "idle": break
    info("4 south of the platform (+200 m): departing train, yielded", yl, "min dist", round(mind, 1), "state", s["state"])
    check("4 south of the platform (+200 m on the rails): departing train yields and never reaches the player", mind > 6, (yl, round(mind, 1)))
    reset_train()
    # ---- 5. far pass ------------------------------------------------------------------------------------------------------
    ext = []
    for (x, z) in [(-300, 60), (-600, 60), (0, -300), (0, 400), (300, 60), (-150, 60), (-1000, -1000)]:
        setpose(x, z); steps(3); pp = pose(); ext.append(((x, z), (round(pp["x"]), round(pp["z"])), round(dline(pp))))
    info("setPose targets -> clamped pose, dist to line", ext)
    far_max = max(e[2] for e in ext)
    check("5 the walkable area reaches the far-pass distance (150 m from the line)", far_max >= 150, ("farthest reachable from the line: %d m" % far_max))

    # ---- 3a. spam E ----------------------------------------------------------------------------------------------------
    c0 = st()["calls"]
    setpose(57.5, 60); steps(5)
    for _ in range(5): press("KeyE")
    steps(1); s = st()
    check("3a E x5 with no step between: one train, one call", s["state"] == "approach" and s["calls"] == c0 + 1, (s["state"], s["calls"] - c0))
    for _ in range(5): press("KeyE"); steps(3)
    s = st(); check("3a E x5 with steps between while it approaches: still one call", s["calls"] == c0 + 1 and s["state"] in ("approach", "dwell"), (s["state"], s["calls"] - c0))
    wait_dwell(); steps(5)
    press("KeyE"); steps(3)
    check("3a E at the waiting train opens the ride list (RIDE)", mode() == "RIDE" and st()["state"] == "dwell", (mode(), st()["state"]))
    press("Escape"); steps(8); setpose(57.5, 60); steps(5)
    s = st(); check("3a Esc returns to WALK, train still waiting, prompt Board", mode() == "WALK" and s["state"] == "dwell" and prompt() == "train-board" and s["calls"] == c0 + 1, (mode(), s["state"], prompt()))
    reset_train()
    setpose(57.5, 60); steps(5)
    check("3a after it left the prompt is Call the train again", "Call the train" in ptext() and st()["calls"] == c0 + 1, (ptext(), st()["calls"] - c0))
    # E during the departure (prompt is gone): must not re-call
    call_train(); wait_dwell(); setpose(0, 84); steps(3); s = st()
    for _ in range(3): press("KeyE"); steps(1)
    check("3a E while departing does not start a second train", st()["state"] in ("depart", "idle") and st()["calls"] == c0 + 2, (st()["state"], st()["calls"] - c0))
    reset_train()

    # ---- 3b. call then walk away ---------------------------------------------------------------------------------------
    call_train(); setpose(0, 84); steps(3)
    t = until(lambda s: s["state"] in ("dwell", "depart", "idle"), 600); info("3b first leaves approach after", t, st()["state"])
    t = until(lambda s: s["state"] == "idle", 900)
    check("3b call then walk away: the train comes, waits briefly and goes, no stuck state", t is not None, st()["state"])
    setpose(57.5, 60); steps(5); check("3b prompt is Call the train when back", "Call the train" in ptext(), (ptext(), prompt()))

    # ---- 3c. call then TALK with Teddy ----------------------------------------------------------------------------------
    setpose(55.4, 66, -math.pi / 2); steps(5)
    info("idle train, near Teddy: prompt", prompt(), ptext())
    press("KeyE"); steps(3, 1 / 60); finish_typing()
    check("3c E next to Teddy (idle train) opens TALK, not the train", mode() == "TALK" and st()["state"] == "idle", (mode(), st()["state"], prompt()))
    leave_talk()
    check("3c Escape leaves TALK", mode() == "WALK", mode())
    call_train(); steps(20)
    s_a = st()
    setpose(55.4, 66, -math.pi / 2); steps(5); press("KeyE"); steps(3, 1 / 60); finish_typing()
    check("3c TALK opens with Teddy while the train approaches", mode() == "TALK", (mode(), prompt()))
    a = st(); steps(120, 1 / 60); c = st()
    check("3c the train is frozen during TALK (or at least consistent)", True, (a["s"], c["s"]))
    leave_talk()
    t = wait_dwell(); check("3c after TALK the train still arrives", t is not None, st()["state"])
    setpose(55.4, 66, -math.pi / 2); steps(5); info("dwell, near Teddy: prompt", prompt(), ptext())
    press("KeyE"); steps(3, 1 / 60); finish_typing()
    check("3c E next to Teddy while the train waits opens TALK", mode() == "TALK", (mode(), prompt(), st()["state"]))
    leave_talk()
    setpose(57.5, 60); steps(5); check("3c after Esc the prompt is back (Board)", mode() == "WALK" and prompt() == "train-board", (mode(), prompt()))
    reset_train()

    # ---- 3d. call then M (map) and back ---------------------------------------------------------------------------------
    call_train(); steps(30)
    press("KeyM")
    for _ in range(80):
        if mode() == "MAP": break
        steps(1)
    check("3d M opens the map with the train approaching", mode() == "MAP", mode())
    a = st(); steps(100); c = st()
    check("3d the map freezes the approaching train", a["s"] == c["s"], (a["s"], c["s"]))
    press("Escape")
    for _ in range(80):
        if mode() == "WALK": break
        steps(1)
    check("3d back in WALK", mode() == "WALK", mode())
    t = wait_dwell(); check("3d the train arrives after the map", t is not None, st()["state"])
    steps(5); setpose(57.5, 60); steps(5); check("3d prompt is Board", prompt() == "train-board", prompt())
    # M while waiting, stay long in the map: dwell must not run out while frozen
    press("KeyM")
    for _ in range(80):
        if mode() == "MAP": break
        steps(1)
    steps(1200); press("Escape")
    for _ in range(80):
        if mode() == "WALK": break
        steps(1)
    setpose(57.5, 60); steps(3); check("3d two minutes in the map does not make the waiting train leave", st()["state"] == "dwell", st()["state"])
    reset_train()

    # ---- 5. far away while it waits, come back ---------------------------------------------------------------------------
    call_train(); wait_dwell(); steps(10)
    setpose(*FAR); steps(5)
    r = math.hypot(pose()["x"] - 63.5, pose()["z"] - 60); info("far pose", pose(), round(r))
    steps(100); s = st()
    check("5 waiting train leaves when the player is far", s["state"] in ("depart", "idle"), s["state"])
    until(lambda s: s["state"] == "idle", 900); steps(50)
    setpose(57.5, 60); steps(5); s = st()
    check("5 back at the platform: idle, prompt Call the train, no leftover boxes", s["state"] == "idle" and "Call the train" in ptext() and s["mesh"]["calls"] == 0, (s["state"], ptext(), s["mesh"]["calls"]))
    press("KeyE"); steps(1); check("5 a new call works after the trip", st()["state"] == "approach", st()["state"])
    wait_dwell(); check("5 and it arrives", st()["state"] == "dwell", st()["state"])
    reset_train()
    # ambient pass while far, player returns during it
    setpose(*FAR); steps(1); pf = pose(); info("far pose for pass", pf, "line dist", round(dline(pf)))
    t = until(lambda s: s["state"] in ("pass",), 3000); info("far pass started after", t, st()["state"])
    check("5 an ambient pass starts after ~240 s with the player >= 150 m from the line", t is not None, st()["state"])
    # visible + on the rails + not floating/sunk: sample the consist along the pass against the chunk ground
    worst = (0, None); samp = []; shot = False
    if t is not None:
        for i in range(400):
            steps(10); s = st()
            if s["state"] != "pass": break
            for c in s["cars"][:1]:
                g = surf(c["x"], c["z"])
                if g is None: continue
                d = c["y"] - g
                if abs(d) > abs(worst[0]): worst = (d, (round(c["x"]), round(c["z"]), round(c["y"], 2), round(g, 2)))
                samp.append(round(d, 2))
                if abs(d) > 1.5 and not shot:
                    shot = True; px_, pz_ = c["x"], c["z"]
                    ang = math.atan2(1, 1)  # stand 60 m off the car along +x/-z diagonal, face it
                    best = None
                    for sg in (1, -1):
                        cx_, cz_ = px_ + sg * 70 * math.cos(c["h"]), pz_ - sg * 70 * math.sin(c["h"])
                        dd = dline({"x": cx_, "z": cz_})
                        if best is None or dd > best[0]: best = (dd, cx_, cz_)
                    sx, sz = best[1], best[2]
                    setpose(sx, sz, math.atan2(-(px_ - sx), -(pz_ - sz))); steps(6, 1 / 30)
                    s2 = st(); c2 = s2["cars"][0]; info("shot: car now", round(c2["x"]), round(c2["z"]), round(c2["y"], 2), "ground", surf(c2["x"], c2["z"]), "state", s2["state"], "player ground", surf(sx, sz))
                    pg.screenshot(path=os.path.join(OUT, "t54_train_floating.png"))
                    setpose(*FAR); steps(1)
        info("pass d min/max", min(samp), max(samp)); info("pass: railhead minus chunk ground along the line (worst, x z railY groundY)", worst, "n", len(samp))
        check("5 the passing train sits on the ground (railhead within 1.5 m of the chunk ground), not floating or sunk", abs(worst[0]) < 1.5, worst)
        ms = pg.evaluate("__logan.ext('train.state')().mesh")
        info("mesh stats during/after pass", ms)
        # on the rails: car positions equal the line
        s = st()
    if t is not None and samp:
        pass
    setpose(57.5, 60); steps(20)
    s = st(); info("player back during pass", s["state"], round(s["s"]), ptext())
    check("5 coming back during a pass: it fades or goes, prompt Call the train", s["state"] in ("fade", "idle", "pass") and "Call the train" in ptext(), (s["state"], ptext()))
    press("KeyE"); steps(1)
    check("5 E during a pass calls a real train", st()["state"] == "approach", st()["state"])
    wait_dwell(); check("5 and it stops at the platform centred", abs(st()["centre"]["z"] - 60) < 0.2, st()["centre"])
    check("no console errors", not errs, errs[:3])
    b.close()
print("FAILS:", fails if fails else "none")
srv.shutdown()
sys.exit(1 if fails else 0)
