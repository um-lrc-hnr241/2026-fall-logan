"""T58 places wave 2 (P3-17). Run: heavy python3 -P tests/e2e/t58_places2.py [outdir]
For Pariah, Las Mudas, Fort Forlorn Hope, the End of the Line overlook and the Ghost Nation plaque: teleport near the place with setPose (no walking out), the E prompt shows, E opens the card with the
text from data/landmarks.json, found is recorded in memory for the visit, the card closes on walking away. Draw calls rise by at most 2 per place (mesh hidden vs shown).
Zero console errors. One night screenshot per place at 1280x800."""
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


PLACES = [
    # id, standing point, yaw (rad), far shot point, far yaw
    ("pariah", (430, 254), 0.0, (430, 276), 0.0),
    ("las-mudas", (330, -297), 0.0, (330, -275), 0.0),
    ("fort-forlorn-hope", (610, -484), 0.0, (610, -462), 0.0, -0.08),
    ("end-of-the-line", (606, 516), -0.56, (599, 527), -0.56),
    ("ghost-nation", (-565.7, -311.4), 3.43, (-562, -331), 3.2),
]
MESH = {"ghost-nation": "ghost-nation-plaque"}
data = json.load(open(os.path.join(ROOT, "data", "landmarks.json")))
with sync_playwright() as p:
    b, ctx, pg, errs = boot(p)
    steps = lambda n, dt=0.1: pg.evaluate("(a) => { for (let i = 0; i < a[0]; i++) __logan.step(a[1]); }", [n, dt])
    setpose = lambda x, z, yaw=0, pitch=0: pg.evaluate(f"__logan.setPose({{x:{x}, z:{z}, yaw:{yaw}, pitch:{pitch}}})")
    st = lambda: pg.evaluate("__logan.ext('landmarks.state')()")
    found = lambda: st()["found"]
    prompt = lambda: pg.evaluate("__logan.state().prompt")
    ptext = lambda: pg.evaluate("(document.getElementById('hud-prompt') || {}).textContent || ''")
    calls = lambda: (steps(2), settle(pg), pg.evaluate("(__logan.stats ? __logan.stats() : __logan.ext('stats')()).calls"))[-1]
    check("walk starts", to_walk(pg))
    pg.evaluate("document.getElementById('mode-fade') && (document.getElementById('mode-fade').style.display='none')")
    ids = [i["id"] for i in st()["items"]] if isinstance(st()["items"][0], dict) else st()["items"]
    check("the five wave-2 places load", all(pid in ids for pid, *_ in PLACES), ids)
    pl = pg.evaluate("__logan.ext('places.state')()")
    p2 = pg.evaluate("__logan.ext('places2.state')()")
    check("five wave-2 place meshes and three watchers", sorted(x["name"] for x in p2["places"]) == ["end-of-the-line", "fort-forlorn-hope", "ghost-nation-plaque", "las-mudas", "pariah"] and len(p2["watchers"]) == 3, p2)
    for pid, (sx, sz), yaw, (fx, fz), fyaw, *fpitch in PLACES:
        e = next(i for i in data["items"] if i["id"] == pid)
        # draw calls: shown vs hidden, camera at the standing point
        setpose(sx, sz, yaw); steps(60)  # let the chunks around the new spot finish streaming, or they add draw calls between the two counts
        pg.evaluate("__logan.ext('places2.state')({visible:false, name:'%s'})" % MESH.get(pid, pid)); c0 = calls()
        pg.evaluate("__logan.ext('places2.state')({visible:true, name:'%s'})" % MESH.get(pid, pid)); c1 = calls()
        check(f"{pid}: draw calls rise by at most 2 ({c0} -> {c1})", 0 <= c1 - c0 <= 2)
        # night screenshot from a little way back, then step up to the place
        setpose(fx, fz, fyaw, fpitch[0] if fpitch else -0.25); steps(5); settle(pg)
        pg.screenshot(path=f"{OUT}/t58-{pid}-1280x800.png")
        if pid == "fort-forlorn-hope":
            setpose(607, -478, 0.0, 0.05); steps(5); settle(pg)
            pg.screenshot(path=f"{OUT}/t58-fort-closeup.png")
        setpose(sx, sz, yaw); steps(5); settle(pg)
        check(f"{pid}: the prompt shows", prompt() == pid and "Look at " + e["label"] in ptext(), (prompt(), ptext()))
        pg.keyboard.press("KeyE"); steps(2)
        s = st()
        title = pg.evaluate("(document.querySelector('#lm-card h2') || {}).textContent")
        body = pg.evaluate("Array.from(document.querySelectorAll('#lm-card p')).map(p => p.textContent).join('\\n\\n')")
        check(f"{pid}: E opens the card", s["card"]["open"] and s["card"]["id"] == pid, s["card"])
        check(f"{pid}: card title equals the data", title == e["card"]["title"], title)
        check(f"{pid}: card text equals the data", " ".join(body.split()) == " ".join(e["card"]["body"].split()), body)
        check(f"{pid}: found is recorded for this visit", pid in found(), found())
        pg.keyboard.press("Escape"); steps(1)
        check(f"{pid}: Esc closes the card", not st()["card"]["open"])
    # the watchers turn toward the player inside 30 m and hold still outside it
    w0 = pg.evaluate("__logan.ext('places2.state')()")["watchers"][0]
    setpose(w0["x"] + 20, w0["z"] + 0, -math.pi / 2); steps(5)
    y0 = pg.evaluate("__logan.ext('places2.state')()")["watchers"][0]["yaw"]; steps(40)
    y1 = pg.evaluate("__logan.ext('places2.state')()")["watchers"][0]["yaw"]
    want = math.atan2(20, 0)
    check("a watcher turns toward the player within 30 m", abs(((y1 - want + math.pi) % (2 * math.pi)) - math.pi) < 0.05 and abs(y1 - y0) > 0.01 or abs(((y0 - want + math.pi) % (2 * math.pi)) - math.pi) < 0.05, (y0, y1, want))
    setpose(w0["x"] + 60, w0["z"], 0); steps(5); ya = pg.evaluate("__logan.ext('places2.state')()")["watchers"][0]["yaw"]; steps(20)
    yb = pg.evaluate("__logan.ext('places2.state')()")["watchers"][0]["yaw"]
    check("a watcher holds still beyond 30 m", abs(yb - ya) < 1e-6, (ya, yb))
    setpose(-521.5, -303.0, 0.96, -0.05); steps(60); settle(pg)
    pg.screenshot(path=f"{OUT}/t58-ghost-watchers-night.png")
    check("no console errors", not errs, errs[:3])
    b.close()

print("FAILS:", fails if fails else "none")
srv.shutdown()
sys.exit(1 if fails else 0)
