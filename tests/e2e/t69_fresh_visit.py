"""T69 every visit is a fresh visit. Run: heavy python3 -P tests/e2e/t69_fresh_visit.py [outdir]
Talk to a character (first-visit greeting), close, talk again (return line), reload, enter, talk again: the first-visit greeting again.
After the reload localStorage holds no logan3d.talk / visited / found / loop (old values are removed), while logan3d.music and
logan3d.quality survive. Exit 1 on any FAIL."""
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

def boot(p, ctx=None, page=None, w=1280, h=800, args=None):
    b = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
    c = b.new_context(viewport={"width": w, "height": h}, **(args or {}))
    pg = c.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.goto(f"http://127.0.0.1:{port}/index.html?test=1&force3d=1&quality=high")
    ready(pg)
    return b, pg, errs

def ready(pg):
    pg.wait_for_function("window.__logan && window.__logan.ready === true", timeout=180000)
    pg.wait_for_function("!!__logan.ext('dialogue.fixture')", timeout=60000)

def to_walk(pg):
    if pg.evaluate("__logan.mode") == "LANDING": pg.click("#entry-card button:visible")
    for _ in range(60):
        if pg.evaluate("__logan.mode") == "WALK": return True
        pg.evaluate("__logan.step(0.1)")
    return pg.evaluate("__logan.mode") == "WALK"

def settle(pg):
    pg.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r())))")
    pg.wait_for_timeout(600)

class T:
    def __init__(s, pg): s.pg = pg
    def steps(s, n, dt=1/60): s.pg.evaluate("([n, dt]) => { for (let i = 0; i < n; i++) __logan.step(dt); }", [n, dt])
    def mode(s): return s.pg.evaluate("__logan.mode")
    def crowd(s): return s.pg.evaluate("__logan.crowd().map(f => [f.id, f.x, f.z])")
    def ds(s): return s.pg.evaluate("__logan.ext('dialogue.state')()")
    def node(s): return (s.pg.evaluate("__logan.state().talk") or {}).get("node")
    def fig(s, id): return next((f for f in s.pg.evaluate("__logan.crowd()") if f["id"] == id), None)
    def walker(s):
        for f in s.pg.evaluate("__logan.crowd()"):
            if f["kind"] == "folk" and f["action"] == "walk" and f["visible"] and abs(f["x"]) < 30 and 20 < f["z"] < 90: return f["id"]
    def near(s, id, d=2.2):
        f = s.fig(id)
        s.pg.evaluate("({x, z}) => __logan.setPose({x, z, yaw: 0, pitch: 0})", {"x": f["x"], "z": f["z"] + d})
        s.steps(8)
    def finish(s):  # any key finishes the line
        if s.ds()["panel"]["typing"]: s.pg.keyboard.press("Space")

def talk_to(t, id):
    t.near(id)
    t.pg.keyboard.press("KeyE")
    t.steps(2)
    return t.mode() == "TALK"

with sync_playwright() as p:
    b, pg, errs = boot(p)
    t = T(pg)
    check("walk starts", to_walk(pg))
    t.steps(30)
    wid = t.walker()
    check("a walking figure was found", wid is not None, wid)
    pg.evaluate("([id]) => __logan.ext('dialogue.fixture')(id, 'dolores')", [wid])
    check("first talk opens", talk_to(t, wid))
    n1 = t.node(); text1 = t.ds()["panel"]["text"]
    check("first talk is the first-visit greeting (start)", n1 == "start", n1)
    t.finish(); pg.keyboard.press("Escape"); t.steps(2); t.finish()
    pg.keyboard.press("Escape")
    for _ in range(30):
        if t.mode() == "WALK": break
        t.steps(1, 0.1)
    check("dialogue closed", t.mode() == "WALK", t.mode())
    check("second talk opens", talk_to(t, wid))
    n2 = t.node()
    check("second talk in the same visit is a return line", n2 in ("return_visit", "thanks", "loop_back"), n2)
    t.finish(); pg.keyboard.press("Escape"); t.steps(2)
    # settings that must survive, and values an earlier version would have left behind
    pg.evaluate("""() => { localStorage.setItem('logan3d.music', 'false'); localStorage.setItem('logan3d.quality', 'low');
      localStorage.setItem('logan3d.talk', JSON.stringify({dolores: {n: 4, flags: ['dolores.first'], last: 'start', t: 1}}));
      localStorage.setItem('logan3d.visited', '["build-3"]'); localStorage.setItem('logan3d.found', '["a"]'); localStorage.setItem('logan3d.loop', '7');
      sessionStorage.setItem('logan3d.session', '1'); sessionStorage.setItem('logan3d.talk.session', '{"greeted":["dolores"]}'); }""")
    pg.reload(); ready(pg)
    t = T(pg); to_walk(pg); t.steps(30)
    ls = pg.evaluate("Object.fromEntries(Object.keys(localStorage).map(k => [k, localStorage.getItem(k)]))")
    ss = pg.evaluate("Object.fromEntries(Object.keys(sessionStorage).map(k => [k, sessionStorage.getItem(k)]))")
    print("localStorage after reload", ls, "sessionStorage", ss, flush=True)
    for k in ("logan3d.talk", "logan3d.visited", "logan3d.found", "logan3d.loop"):
        check("after reload localStorage has no " + k, k not in ls, ls.get(k))
    check("after reload sessionStorage has no logan3d.session / logan3d.talk.session", "logan3d.session" not in ss and "logan3d.talk.session" not in ss, list(ss))
    check("logan3d.music survives the reload", ls.get("logan3d.music") == "false", ls.get("logan3d.music"))
    check("logan3d.quality survives the reload", ls.get("logan3d.quality") == "low", ls.get("logan3d.quality"))
    wid = t.walker()
    pg.evaluate("([id]) => __logan.ext('dialogue.fixture')(id, 'dolores')", [wid])
    check("talk after the reload opens", talk_to(t, wid))
    n3 = t.node(); text3 = t.ds()["panel"]["text"]
    check("after the reload the first-visit greeting again", n3 == "start" and text3 == text1, (n3, text3[:50]))
    t.finish(); pg.keyboard.press("Escape"); t.steps(2)
    ls2 = pg.evaluate("Object.keys(localStorage)")
    check("talking wrote no memory keys to localStorage", not [k for k in ls2 if k.split(".")[1:2] and k in ("logan3d.talk", "logan3d.visited", "logan3d.found", "logan3d.loop")], ls2)
    bad = [e for e in errs if "favicon" not in e]
    check("no console errors", not bad, bad[:2])
    b.close()

print("FAILS:", fails if fails else "none", flush=True)
sys.exit(1 if fails else 0)
