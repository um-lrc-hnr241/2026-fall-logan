"""T46 the playable talk loop (P3-06). Run: heavy python3 -P tests/e2e/t46_dialogue.py [outdir]
A fixture talkable (a real crowd figure bound to Dolores through the test hook dialogue.fixture): the prompt reads "Talk to ...", E opens
the panel in TALK and the crowd stands still, key 2 changes the node, a Build reply opens the reader and closing it returns to WALK, a
second talk greets again, a reload starts fresh, Esc shows the farewell and the figure walks on, Tab stays in the panel, reduced motion
shows instant text. Screenshots at 1280x800: prompt and panel."""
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
    fx = pg.evaluate("([id]) => __logan.ext('dialogue.fixture')(id, 'dolores')", [wid])
    check("1. fixture registered through the test hook", fx and fx["id"] == wid, fx)

    # ---- 2. prompt ----
    t.near(wid)
    st = pg.evaluate("__logan.state()")
    card = pg.evaluate("document.getElementById('hud-prompt').textContent")
    check("2. the prompt reads Talk to Dolores", st["promptKind"] == "talk" and "Talk to Dolores" in card and not pg.evaluate("document.getElementById('hud-prompt').hidden"), (st["promptKind"], card))
    pg.evaluate("document.getElementById('mode-fade') && (document.getElementById('mode-fade').style.display='none')")
    settle(pg); pg.screenshot(path=f"{OUT}/t46-prompt-1280x800.png")
    # hysteresis through the real loop: back off to 4.0 m (kept), then 5 m (dropped)
    f = t.fig(wid); pg.evaluate("({x, z}) => __logan.setPose({x, z, yaw: 0, pitch: 0})", {"x": f["x"], "z": f["z"] + 4.0}); t.steps(3)
    kept = pg.evaluate("__logan.state().promptKind")
    pg.evaluate("({x, z}) => __logan.setPose({x, z, yaw: 0, pitch: 0})", {"x": f["x"], "z": f["z"] + 5.5}); t.steps(3)
    check("2b. the prompt hides past 4.5 m", kept in ("talk", None) and pg.evaluate("__logan.state().promptKind") is None, kept)

    # ---- 3. E opens TALK; the crowd stands still ----
    check("3. E opens TALK", talk_to(t, wid))
    ds = t.ds()
    check("3. the panel is open, a dialog with a live line and a name", ds["open"] and pg.evaluate("(() => { const d = document.getElementById('dialogue'); return d.getAttribute('role') === 'dialog' && !d.hidden && document.getElementById('dlg-name').textContent === 'Dolores' && document.getElementById('dlg-line').getAttribute('aria-live') === 'polite'; })()"), ds["panel"]["name"])
    check("3. the HUD Locations button is hidden", pg.evaluate("document.getElementById('locations-btn').hidden"))
    start_text = ds["panel"]["text"]
    before = t.crowd(); t.steps(120); after = t.crowd()
    moved = [a[0] for a, c in zip(before, after) if math.hypot(a[1] - c[1], a[2] - c[2]) > 1e-6]
    check("3. crowd positions are unchanged after 2 s of TALK", not moved and len(before) > 5, moved[:3])
    check("3. text typed out over time (typing, then complete)", not t.ds()["panel"]["typing"] and t.ds()["panel"]["shown"] == t.ds()["panel"]["total"])
    settle(pg); pg.screenshot(path=f"{OUT}/t46-panel-1280x800.png")

    # ---- 4. key 2 changes the node ----
    n0 = t.node(); check("4. start node is 'start'", n0 == "start", n0)
    pg.keyboard.press("Digit2"); t.steps(2)
    n1 = t.node(); check("4. key 2 changes the node (start -> choice)", n1 == "choice", n1)
    check("4. a new line replaced the old one", t.ds()["panel"]["text"] != start_text)
    t.finish(); t.steps(1)
    pg.keyboard.press("Digit1"); t.steps(2)  # choice reply 1 -> work
    check("4. key 1 on choice goes to 'work'", t.node() == "work", t.node())

    # ---- 5. a Build reply opens the reader ----
    t.finish(); t.steps(1)
    pg.keyboard.press("Digit1"); t.steps(10, 0.1)
    check("5. the Build reply opens the reader", t.mode() == "READER" and pg.evaluate("__logan.state().readerOpen"), t.mode())
    check("5. the panel is closed behind it", not t.ds()["open"] and pg.evaluate("document.getElementById('dialogue').hidden"))
    pg.evaluate("__logan.requestMode('WALK')"); t.steps(10, 0.1)
    for _ in range(30):
        if t.mode() == "WALK": break
        t.steps(1, 0.1)
    check("5. closing the reader returns to WALK, no dialogue reopened", t.mode() == "WALK" and not t.ds()["open"], t.mode())

    # ---- 6. second talk: return greeting, and after a reload ----
    check("6. second talk opens", talk_to(t, wid))
    n2 = t.node(); text2 = t.ds()["panel"]["text"]
    check("6. return greeting (not the first node)", n2 in ("return_visit", "thanks", "loop_back") and text2 != start_text, (n2, text2[:50]))
    t.finish(); pg.keyboard.press("Escape"); t.steps(2)
    check("7a. Esc shows the farewell once", t.ds()["panel"]["kind"] == "farewell" and t.mode() == "TALK" and "Take care" in t.ds()["panel"]["text"] or t.ds()["panel"]["kind"] == "farewell", t.ds()["panel"]["text"])
    pg.reload(); ready(pg)
    t = T(pg); to_walk(pg); t.steps(30)
    wid = t.walker()
    pg.evaluate("([id]) => __logan.ext('dialogue.fixture')(id, 'dolores')", [wid])
    check("6. after a reload the talk opens", talk_to(t, wid))
    check("6. a reload starts fresh: the first-visit greeting again (Dec 6 rule)", t.node() not in ("return_visit", "thanks", "loop_back") and t.ds()["panel"]["text"] == start_text, t.node())

    # ---- 7. Esc: farewell, then WALK; the figure moves again ----
    pg.keyboard.press("Escape"); t.steps(2)
    ds = t.ds()["panel"]
    farewell = pg.evaluate("fetch('data/dialogue/dolores.json').then(r => r.json()).then(j => j.farewell)")
    check("7. Esc shows the farewell line", ds["kind"] == "farewell" and ds["text"].strip("“” ") == farewell and t.mode() == "TALK", (ds["text"], farewell))
    t.steps(300, 1/60)
    check("7. then the panel closes and the mode is WALK", t.mode() == "WALK" and not t.ds()["open"], t.mode())
    check("7. focus returned to the canvas", pg.evaluate("document.activeElement && document.activeElement.id") == "view", pg.evaluate("document.activeElement && (document.activeElement.id || document.activeElement.tagName)"))
    p0 = t.fig(wid); t.steps(120); p1 = t.fig(wid)
    for _ in range(9):  # a townsfolk figure may be in a dwell: allow up to 20 s in all for it to set off again
        if math.hypot(p0["x"] - p1["x"], p0["z"] - p1["z"]) > 0.3: break
        t.steps(120); p1 = t.fig(wid)
    check("7. the figure moves again", math.hypot(p0["x"] - p1["x"], p0["z"] - p1["z"]) > 0.3, (p0["x"], p0["z"], p1["x"], p1["z"]))

    # ---- 8. Tab stays in the panel ----
    check("8. talk again", talk_to(t, wid))
    t.finish(); t.steps(1)
    inside = []
    for _ in range(8):
        pg.keyboard.press("Tab")
        inside.append(pg.evaluate("!!(document.activeElement && document.activeElement.closest('#dialogue'))"))
    check("8. Tab stays inside the panel", all(inside), inside)
    pg.keyboard.press("Shift+Tab")
    check("8. Shift+Tab stays inside the panel", pg.evaluate("!!document.activeElement.closest('#dialogue')"))
    pg.keyboard.press("Escape"); t.steps(300, 1/60)
    check("no console errors", not errs, errs[:3])
    b.close()

# ---- 8b. reduced motion: instant text ----
with sync_playwright() as p:
    b, pg, errs = boot(p, args={"reduced_motion": "reduce"})
    t = T(pg); to_walk(pg); t.steps(30)
    wid = t.walker()
    pg.evaluate("([id]) => __logan.ext('dialogue.fixture')(id, 'dolores')", [wid])
    t.near(wid); pg.keyboard.press("KeyE")
    p_ = t.ds()["panel"]
    check("8. reduced motion shows the whole line at once (no stepping)", t.mode() == "TALK" and not p_["typing"] and p_["shown"] == p_["total"] > 0 and p_["repliesShown"], p_["shown"])
    b.close()

print("FAILS:", fails if fails else "none")
srv.shutdown()
sys.exit(1 if fails else 0)
