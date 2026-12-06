"""T60 the Mesa (Delos lab). Run: heavy python3 -P tests/e2e/t60_mesa.py [outdir]
Walks in through the glass entrance to each of the four areas (Ford office, Programming, Repair lab, Operations), E card at the entrance, a wall blocks,
zero console errors. Screenshots: outside at night, ground floor inside, Ford office (1280x800)."""
import sys, os, json, math, threading, functools, http.server, socketserver, urllib.request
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
    # Walking out is enabled by another package (P3-10b); here the player limit is switched on in the served file only, so a teleport sticks.
    def lift(route):
        r = route.fetch(); route.fulfill(response=r, body=r.text().replace("radialLimit: false", "radialLimit: true"))
    pg.route("**/js/world/biome-data.js*", lift)
    def area(route):
        r = route.fetch(); route.fulfill(response=r, body=r.text().replace("env.area || layout.bounds", "env.area || layout.playerArea()"))
    pg.route("**/js/controls/controller.js*", area)
    pg.goto(f"http://127.0.0.1:{port}/index.html?test=1&force3d=1&quality=high")
    pg.wait_for_function("window.__logan && window.__logan.ready === true", timeout=180000)
    pg.wait_for_function("!!__logan.ext('landmarks.state')", timeout=30000)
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


import json as _j
data = json.load(open(os.path.join(ROOT, "data", "landmarks.json")))
e = next(i for i in data["items"] if i["id"] == "mesa")
SP = {s["id"]: s for s in e["spots"]}
MX, MZ = e["pos"][0], e["pos"][1] - 11.5  # building centre
W = lambda u, v: (MX + u, MZ + v)
AREAS = [("ford office", "ford", [W(-10.5, 6), W(-10.5, -2.5), W(-10.5, -8)]), ("programming", "bernard", [W(8.2, -3.1)]),
         ("repair lab", "felix", [W(-9.5, 2.9)]), ("operations", "hale", [W(9, 5.6)])]
with sync_playwright() as p:
    b, ctx, pg, errs = boot(p)
    steps = lambda n, dt=0.1: pg.evaluate("(a) => { for (let i = 0; i < a[0]; i++) __logan.step(a[1]); }", [n, dt])
    setpose = lambda x, z, yaw=0, pitch=0: pg.evaluate(f"__logan.setPose({{x:{x}, z:{z}, yaw:{yaw}, pitch:{pitch}}})")
    pose = lambda: pg.evaluate("(() => { const p = __logan.pose(); return {x: p.x, z: p.z}; })()")
    check("walk starts", to_walk(pg))
    pg.evaluate("document.getElementById('mode-fade') && (document.getElementById('mode-fade').style.display='none')")
    pl = pg.evaluate("__logan.ext('places.state')()")
    check("mesa place registered", any(x["name"] == "mesa" for x in pl), pl)
    # the E card at the entrance
    setpose(MX, MZ + 13.5, 0); steps(80); pg.wait_for_timeout(300); steps(5)
    pr = pg.evaluate("__logan.state().prompt"); txt = pg.evaluate("(document.getElementById('hud-prompt') || {}).textContent || ''")
    check("entrance: the prompt shows", pr == "mesa" and "Look at the Mesa" in txt, (pr, txt))
    pg.keyboard.press("KeyE"); steps(2)
    st = pg.evaluate("__logan.ext('landmarks.state')()")
    title = pg.evaluate("(document.querySelector('#lm-card h2') || {}).textContent")
    body = pg.evaluate("Array.from(document.querySelectorAll('#lm-card p')).map(p => p.textContent).join('\\n\\n')")
    check("entrance: E opens the card", st["card"]["open"] and st["card"]["id"] == "mesa", st["card"])
    check("entrance: card text equals the data", title == e["card"]["title"] and " ".join(body.split()) == " ".join(e["card"]["body"].split()), (title, body[:60]))
    pg.keyboard.press("Escape"); steps(1)
    # screenshot 1: outside at night
    setpose(MX, MZ + 34, 0, 0.05); steps(60); settle(pg)
    pg.screenshot(path=f"{OUT}/t60-mesa-outside-1280x800.png")
    # walk in: from outside, forward (yaw 0 = north) through the entrance, then to each area by real movement (key held), stopping near the spot
    def walk_to(tx, tz, maxsteps=400):
        for _ in range(maxsteps):
            q = pose(); x, z = q["x"], q["z"]; d = math.hypot(tx - x, tz - z)
            if d < 0.7: return True
            yaw = math.atan2(-(tx - x), -(tz - z))
            setpose(x, z, yaw)
            pg.keyboard.down("KeyW"); steps(2, 0.05); pg.keyboard.up("KeyW")
        return False
    for label, sid, via in AREAS:
        setpose(MX, MZ + 26, 0); steps(5)
        ok = walk_to(*W(0, 16)) and walk_to(*W(0, 8))  # through the glass entrance and into the lobby
        pts = [W(0, 8)]
        for v in via: pts.append(v)
        pts.append(tuple(SP[sid]["pos"]))
        # office: through its door (door gap 2 m wide in its south wall): go via the door point
        if label == "ford office": pts = [W(0, 6), W(-8.5, 3), W(-8.5, -2.4), W(-7.5, -6.6), tuple(SP[sid]["pos"])]
        for (tx, tz) in pts: ok = ok and walk_to(tx, tz)
        q = pose(); d = math.hypot(q["x"] - SP[sid]["pos"][0], q["z"] - SP[sid]["pos"][1])
        check(f"walks in through the entrance to {label}", ok and d < 1.0, (round(q["x"], 1), round(q["z"], 1), round(d, 2)))
        if label == "repair lab":
            pass
        if label == "ford office":
            setpose(*W(-8.2, -3.4), 1.0, 0.0); steps(5); settle(pg)
            pg.screenshot(path=f"{OUT}/t60-mesa-ford-1280x800.png")
    # screenshot: ground floor from the entrance looking in
    setpose(MX, MZ + 9.5, 0, -0.05); steps(10); settle(pg)
    pg.screenshot(path=f"{OUT}/t60-mesa-inside-1280x800.png")
    # a wall stops the player
    setpose(MX, MZ + 26, 0); steps(5); setpose(MX - 12, MZ + 13, 0); steps(3)
    pg.keyboard.down("KeyW"); steps(40, 0.05); pg.keyboard.up("KeyW")
    q = pose()
    check("south wall blocks the player", q["z"] > MZ + 10.0, (q["x"], q["z"]))
    check("no console errors", not errs, errs[:3])
    b.close()

print("FAILS:", fails if fails else "none")
srv.shutdown()
sys.exit(1 if fails else 0)
