"""T47 the ten show characters in town (P3-07, P3-11). Run: heavy python3 -P tests/e2e/t47_cast.py [outdir]
Dolores and the Man in Black walk their routes, the other eight stand at their anchors. Walking up shows "Talk to <Name>", E opens the panel
with that character's real opening line, hold stops the figure and release resumes it, the crowd adds at most 2 draw calls over ?crowd=0,
the Low tier keeps eight (William and Logan are Medium and High only), a 120 s parked soak opens no place by accident. Screenshots of each of the ten at night."""
import sys, os, math, json, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp"
os.makedirs(OUT, exist_ok=True)
TEN = "dolores teddy mib maeve clementine hector armistice lawrence william logan".split()
ALL = json.load(open(os.path.join(ROOT, "data", "cast.json")))["figures"]  # cast32: 32 figures (27 + 5 scene figures); this test drives the original ten in town
CAST = [c for c in ALL if c["id"] in TEN]
LOW = [c for c in CAST if "low" in c.get("tiers", ["low", "medium", "high"])]
ALL_LOW = [c for c in ALL if "low" in c.get("tiers", ["low", "medium", "high"])]
assert len(CAST) == 10 and len(LOW) == 8 and len(ALL) == 32 and sorted(c["id"] for c in CAST) == sorted(TEN)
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
    if extra != "&crowd=0": pg.wait_for_function("(__logan.ext('crowd.named') ? __logan.ext('crowd.named')().length : 0) === %d" % (len(ALL_LOW) if quality == "low" else len(ALL)), timeout=60000)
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
    pg.evaluate("__logan.setPose({x: 0, z: 90, yaw: 0, pitch: 0})"); steps(pg, 4)  # clear the picker's hysteresis (William and Logan stand 1.2 m apart)
    if "route" in c: px, pz = f["x"], f["z"] + d
    else: s = -1 if f["x"] > 0 else 1; px, pz = f["x"] + s * d, f["z"]
    pg.evaluate("([x, z, yaw]) => __logan.setPose({x, z, yaw, pitch: 0})", [px, pz, math.atan2(-(f["x"] - px), -(f["z"] - pz))])
    steps(pg, 8)
def hide_fade(pg): pg.evaluate("document.getElementById('mode-fade') && (document.getElementById('mode-fade').style.display='none')")
def settle(pg):
    pg.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r())))")
    pg.wait_for_timeout(600)
STATS = """async () => { __logan.step(0); for (let i = 0; i < 2; i++) await new Promise((r) => requestAnimationFrame(() => r())); return __logan.stats(); }"""

with sync_playwright() as p:
    b, pg, errs = boot(p, "high")
    check("walk starts", mode(pg) == "WALK")
    check("all 32 named figures are in the crowd", sorted(f["id"] for f in named(pg)) == sorted(c["id"] for c in ALL))
    steps(pg, 600)  # 10 s
    for c in CAST:
        f = fig(pg, c["id"])
        check(f"1. {c['id']} is " + ("on its route" if "route" in c else "at its anchor"), f and (on_route(f, c) if "route" in c else on_post(f, c)), (f["x"], f["z"]) if f else None)

    # ---- 2/3. prompt and the real opening line ----
    for c in CAST:
        place(pg, c["id"])
        st = pg.evaluate("__logan.state()"); card = pg.evaluate("document.getElementById('hud-prompt').textContent")
        check(f"2. {c['id']}: prompt reads Talk to {c['name']}", st["promptKind"] == "talk" and f"Talk to {c['name']}" in card, (st["promptKind"], card))
        hide_fade(pg); settle(pg); pg.screenshot(path=f"{OUT}/t47-{c['id']}-night.png")
        before = fig(pg, c["id"])
        pg.keyboard.press("KeyE"); steps(pg, 2)
        ds = pg.evaluate("__logan.ext('dialogue.state')()")
        data = json.load(open(os.path.join(ROOT, "data", "dialogue", f"{c['id']}.json")))
        says = [bt["text"] for bt in data["nodes"]["start"]["beats"] if bt["kind"] == "say"]
        for _ in range(40):
            if not pg.evaluate("__logan.ext('dialogue.state')()")["panel"]["typing"]: break
            pg.keyboard.press("Space"); steps(pg, 3)
        panel = pg.evaluate("document.getElementById('dialogue').innerText")
        check(f"3. {c['id']}: E opens TALK with {c['name']}'s panel", mode(pg) == "TALK" and ds["open"] and ds["id"] == c["id"], (mode(pg), ds["id"]))
        check(f"3. {c['id']}: the real opening line is on screen", bool(says) and says[0] in panel, panel[:120])

        # ---- 4. hold stops, release resumes (the sim only runs in WALK, so also check by stepping after the panel closes) ----
        steps(pg, 120); held = fig(pg, c["id"])
        check(f"4. {c['id']}: held, it stands still for 2 s", math.hypot(held["x"] - before["x"], held["z"] - before["z"]) < 0.05, (before["x"], before["z"], held["x"], held["z"]))
        pg.keyboard.press("Escape"); steps(pg, 300)
        check(f"4. {c['id']}: panel closed, WALK again", mode(pg) == "WALK", mode(pg))
        if "route" in c:
            a = fig(pg, c["id"]); steps(pg, 180); z = fig(pg, c["id"])
            check(f"4. {c['id']}: released, it walks on", math.hypot(a["x"] - z["x"], a["z"] - z["z"]) > 0.8, (a["z"], z["z"]))
        else:
            a = fig(pg, c["id"])
            check(f"4. {c['id']}: released, it stays at its anchor", on_post(a, c))
    # ---- 4b. a mode change during TALK that bypasses end() releases the figure (M is ignored in TALK; requestMode("WALK") is the forced exit) ----
    HELD = "__logan.ext('crowd.held')().length"
    for cid in ("dolores", "maeve"):
        place(pg, cid); pg.keyboard.press("KeyE"); steps(pg, 5)
        in_talk = mode(pg) == "TALK" and pg.evaluate(HELD) == 1
        pg.keyboard.press("KeyM"); steps(pg, 10)
        check(f"4b. {cid}: M in TALK is ignored (still talking, still held)", in_talk and mode(pg) == "TALK" and pg.evaluate(HELD) == 1, (mode(pg), pg.evaluate(HELD)))
        pg.evaluate("__logan.requestMode('WALK')"); steps(pg, 10)
        check(f"4b. {cid}: forced mode change out of TALK releases the figure and closes the panel", mode(pg) == "WALK" and pg.evaluate(HELD) == 0 and not pg.evaluate("__logan.ext('dialogue.state')()")["open"], (mode(pg), pg.evaluate(HELD)))
        steps(pg, 300)
    check("no console errors", not errs, errs[:3])
    b.close()

# ---- 5. draw calls vs ?crowd=0 ----
with sync_playwright() as p:
    b0, pg0, _ = boot(p, "high", "&crowd=0")
    pg0.evaluate("__logan.setPose({x: 0, z: 58, yaw: 0, pitch: 0}); __logan.step(0)"); steps(pg0, 30)
    base = pg0.evaluate(STATS); b0.close()
    b, pg, errs = boot(p, "high")
    pg.evaluate("__logan.setPose({x: 0, z: 58, yaw: 0, pitch: 0}); __logan.step(0)"); steps(pg, 30)
    s = pg.evaluate(STATS)
    check("5. draw calls rise by at most 2 over ?crowd=0 (High)", 0 < s["calls"] - base["calls"] <= 2, (s["calls"], base["calls"]))
    b.close()

# ---- 6. Low tier keeps all four ----
with sync_playwright() as p:
    b, pg, errs = boot(p, "low")
    nm = named(pg)
    check("6. Low tier lists the 30 Low figures (the eight Low talkers and the placeholders)", sorted(f["id"] for f in nm) == sorted(c["id"] for c in ALL_LOW), [f["id"] for f in nm])
    check("6. the crowd renders in Low", pg.evaluate("__logan.stats().calls") > 0)
    for c in LOW:
        place(pg, c["id"])
        check(f"6. Low: {c['id']} is talkable", pg.evaluate("__logan.state().promptKind") == "talk")
    hide_fade(pg); place(pg, "mib", 3.0); settle(pg); pg.screenshot(path=f"{OUT}/t47-low-mib.png")
    # ---- 7. 120 s parked soak next to Maeve and on the MiB's street: no place opens ----
    v0 = pg.evaluate("__logan.state().visited.length"); opened = False
    pg.evaluate("__logan.setPose({x: -4.0, z: 51.5, yaw: 0, pitch: 0})")
    for _ in range(12):
        steps(pg, 100, 0.1)
        if mode(pg) != "WALK" or pg.evaluate("__logan.state().readerOpen"): opened = True; break
    check("7. 120 s parked: no place opened, mode stays WALK", not opened and mode(pg) == "WALK")
    check("7. nothing was visited", pg.evaluate("__logan.state().visited.length") == v0)
    check("7. every Low figure is still on its post or route", all((on_route(fig(pg, c["id"]), c) if "route" in c else on_post(fig(pg, c["id"]), c)) for c in LOW))
    check("no console errors (Low)", not errs, errs[:3])
    b.close()

print("FAILS:", fails if fails else "none")
srv.shutdown()
sys.exit(1 if fails else 0)
