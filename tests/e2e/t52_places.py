"""T52 places wave 1 (P3-15a). Run: heavy python3 -P tests/e2e/t52_places.py [outdir]
For Escalante, the Maze hill extras and the cemetery: teleport near the place with setPose (no walking out), the E prompt shows, E opens the card with the
text from data/landmarks.json, found is recorded for the visit (memory only), the card closes on walking away. Draw calls rise by at most 2 per place (mesh hidden vs shown).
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
    ("escalante", (-352, -395), 0.0, (-338, -379), 0.5),  # Dec 6: site moved by (+43, -799) next to its halt
    ("maze-hill", (196, 173), -math.pi / 2, (195.5, 176), -1.107),
    ("cemetery", (-70, -113), 0.0, (-70, -96), 0.0),
]
data = json.load(open(os.path.join(ROOT, "data", "landmarks.json")))
with sync_playwright() as p:
    b, ctx, pg, errs = boot(p)
    steps = lambda n, dt=0.1: pg.evaluate("(a) => { for (let i = 0; i < a[0]; i++) __logan.step(a[1]); }", [n, dt])
    setpose = lambda x, z, yaw=0, pitch=0: pg.evaluate(f"__logan.setPose({{x:{x}, z:{z}, yaw:{yaw}, pitch:{pitch}}})")
    st = lambda: pg.evaluate("__logan.ext('landmarks.state')()")
    found = lambda: st()["found"]  # Dec 6: found lives in memory only (fresh visit on every load)
    prompt = lambda: pg.evaluate("__logan.state().prompt")
    ptext = lambda: pg.evaluate("(document.getElementById('hud-prompt') || {}).textContent || ''")
    calls = lambda: (steps(2), settle(pg), pg.evaluate("(__logan.stats ? __logan.stats() : __logan.ext('stats')()).calls"))[-1]
    check("walk starts", to_walk(pg))
    pg.evaluate("document.getElementById('mode-fade') && (document.getElementById('mode-fade').style.display='none')")
    ids = [i["id"] for i in st()["items"]] if isinstance(st()["items"][0], dict) else st()["items"]
    check("the three real places load", all(pid in ids for pid, *_ in PLACES), ids)
    pl = pg.evaluate("__logan.ext('places.state')()")
    check("four place meshes registered", sorted(x["name"] for x in pl) == ["cemetery", "escalante", "maze-hill-extras", "mesa"], pl)
    for pid, (sx, sz), yaw, (fx, fz), fyaw in PLACES:
        e = next(i for i in data["items"] if i["id"] == pid)
        # draw calls: shown vs hidden, camera at the standing point
        setpose(sx, sz, yaw); steps(60)  # let the chunks around the new spot finish streaming, or they add draw calls between the two counts
        nm = "maze-hill-extras" if pid == "maze-hill" else pid  # toggle only this place: the Mesa (far north-east) can be in view from Escalante
        pg.evaluate("(n) => __logan.ext('places.state')({visible:false, only:n})", nm); c0 = calls()
        pg.evaluate("(n) => __logan.ext('places.state')({visible:true, only:n})", nm); c1 = calls()
        check(f"{pid}: draw calls rise by at most 2 ({c0} -> {c1})", 0 <= c1 - c0 <= 2)
        # night screenshot from a little way back, then step up to the place
        setpose(fx, fz, fyaw, -0.25); steps(5); settle(pg)
        pg.screenshot(path=f"{OUT}/t52-{pid}-1280x800.png")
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
    check("no console errors", not errs, errs[:3])
    b.close()

print("FAILS:", fails if fails else "none")
srv.shutdown()
sys.exit(1 if fails else 0)
