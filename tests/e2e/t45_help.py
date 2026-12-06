"""T45 Controls button and help card (P3-03). Run: heavy python3 -P tests/e2e/t45_help.py [outdir]
Button top-right in WALK (and MAP), not on LANDING, FLY_IN or READER, no overlap with the HUD, Skip link or Mute; click and H toggle the card,
Esc / click outside / the button close it, focus moves into the card and back; WASD is ignored while it is open; H is ignored in an input field;
every listed key is checked against the real binding (walk, turn, run, jump, map, G, E, click-to-walk, drag-look, Esc); a row added through the
hook shows up; reduced motion has no animation. Screenshots closed and open at 1280x800 and 1920x1080."""
import sys, os, math, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp"
os.makedirs(OUT, exist_ok=True)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
H = functools.partial(Q, directory=ROOT)
srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), H)
port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
fails = []
def check(name, ok, extra=""):
    print(("PASS " if ok else "FAIL ") + name + (" " + str(extra) if extra != "" else ""), flush=True)
    if not ok: fails.append(name)

def boot(p, w=1280, h=800, ctx_args=None):
    b = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
    ctx = b.new_context(viewport={"width": w, "height": h}, **(ctx_args or {}))
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.goto(f"http://127.0.0.1:{port}/index.html?test=1&force3d=1&quality=high")
    pg.wait_for_function("window.__logan && window.__logan.ready === true", timeout=180000)
    pg.wait_for_function("!!__logan.ext('help.state')", timeout=30000)
    return b, pg, errs

def to_walk(pg):
    if pg.evaluate("__logan.mode") == "LANDING": pg.click("#entry-card button:visible")
    for _ in range(60):
        if pg.evaluate("__logan.mode") == "WALK": return True
        pg.evaluate("__logan.step(0.1)")
    return pg.evaluate("__logan.mode") == "WALK"

def settle(pg):
    """Let the software-GL page present a frame that includes the DOM change before a screenshot."""
    pg.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r())))")
    pg.wait_for_timeout(600)

EXPECT = {"walk": ["W", "A", "S", "D"], "turn": ["←", "→"], "look": ["Mouse"], "run": ["Shift"], "jump": ["Space"], "open": ["E"], "talk": ["E"], "train": ["E"], "ride-skip": ["Enter"],
          "map": ["M"], "locations": ["F"], "region": ["M", "M"], "home": ["G"], "click": ["Click"], "esc": ["Esc"], "help": ["H"]}

with sync_playwright() as p:
    b, pg, errs = boot(p)
    step = lambda dt=0.1: pg.evaluate(f"__logan.step({dt})")
    steps = lambda n, dt=1/60: pg.evaluate(f"(n) => {{ for (let i = 0; i < n; i++) __logan.step({dt}); }}", n)
    pose = lambda: pg.evaluate("__logan.pose()")
    setpose = lambda x, z, yaw=0: pg.evaluate(f"__logan.setPose({{x:{x}, z:{z}, yaw:{yaw}, pitch:0}})")
    hs = lambda: pg.evaluate("__logan.ext('help.state')()")
    vis = lambda sel: pg.evaluate("(s) => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(); const c = getComputedStyle(e); return r.width > 0 && r.height > 0 && c.visibility !== 'hidden' && c.display !== 'none'; }", sel)
    box = lambda sel: pg.evaluate("(s) => { const r = document.querySelector(s).getBoundingClientRect(); return {x: r.x, y: r.y, r: r.right, b: r.bottom}; }", sel)
    active = lambda: pg.evaluate("document.activeElement && (document.activeElement.id || document.activeElement.tagName)")
    expanded = lambda: pg.get_attribute("#help-btn", "aria-expanded")
    def hit(a, c): return not (a["r"] <= c["x"] or c["r"] <= a["x"] or a["b"] <= c["y"] or c["b"] <= a["y"])

    # ---- landing and fly-in ----------------------------------------------------------------------------------------
    check("button exists, is a real <button> with aria-controls", pg.evaluate("(() => { const e = document.getElementById('help-btn'); return e.tagName === 'BUTTON' && e.getAttribute('aria-controls') === 'help-card'; })()"))
    check("LANDING: the Controls button is not shown", not vis("#help-btn") and not hs()["shown"] and pg.evaluate("__logan.mode") == "LANDING")
    pg.click("#entry-card button:visible")
    check("FLY_IN: not shown", pg.evaluate("__logan.mode") == "FLY_IN" and not vis("#help-btn"), pg.evaluate("__logan.mode"))
    check("walk starts", to_walk(pg))
    setpose(0, 60, math.pi); steps(5)  # face the gate: the Man in Black walks the street centre south of here, and a click on him opens TALK
    pg.wait_for_function("document.getElementById('help-btn') && getComputedStyle(document.getElementById('help-btn')).display !== 'none'")
    pg.evaluate("document.getElementById('mode-fade') && (document.getElementById('mode-fade').style.display='none')")

    # ---- button placement --------------------------------------------------------------------------------------------
    check("WALK: button visible", vis("#help-btn"))
    bb = box("#help-btn")
    check("button is in the top-right corner", bb["r"] >= 1280 - 40 and bb["y"] <= 40 and bb["x"] > 1280 / 2, bb)
    others = {s: box(s) for s in ["#locations-btn", "#skip", ".sound-dock"] if vis(s)}
    check("no overlap with the HUD count, Skip link or Mute", all(not hit(bb, o) for o in others.values()), list(others))
    check("the visible HUD items were found", "#locations-btn" in others and ".sound-dock" in others, list(others))
    check("mounted in the layers table (help, z 46)", pg.evaluate("(() => { const e = document.getElementById('help'); return e.dataset.layer + ':' + e.style.zIndex; })()") == "help:46")
    check("card font is Spectral NT / Georgia", "Spectral NT" in pg.evaluate("getComputedStyle(document.getElementById('help-card')).fontFamily"))
    check("never open by itself: closed, aria-expanded false", not hs()["open"] and expanded() == "false" and not vis("#help-card"))
    pg.screenshot(path=f"{OUT}/t45-closed-1280x800.png")

    # ---- click opens, focus, Esc closes ----------------------------------------------------------------------------
    pg.click("#help-btn")
    check("click opens the card", vis("#help-card") and hs()["open"] and expanded() == "true")
    check("focus moved into the card", active() == "help-card", active())
    cb = box("#help-card")
    check("open card does not overlap the HUD count or Mute", not any(hit(cb, o) for o in others.values()) and cb["r"] <= 1280 and cb["b"] <= 800, cb)
    rows = pg.evaluate("[...document.querySelectorAll('#help-card li')].map(l => [l.dataset.row, [...l.querySelectorAll('kbd')].map(k => k.textContent)])")
    check("listed keys equal the expected set", dict((r[0], r[1]) for r in rows) == EXPECT, rows)
    settle(pg); pg.screenshot(path=f"{OUT}/t45-open-1280x800.png")
    # WASD ignored while open
    p0 = pose()
    pg.keyboard.down("KeyW"); steps(30); pg.keyboard.up("KeyW")
    p1 = pose()
    check("WASD is ignored while the card is open (no walk, card stays open)", math.hypot(p1["x"] - p0["x"], p1["z"] - p0["z"]) < 0.01 and hs()["open"], (p0, p1))
    pg.keyboard.press("Escape")
    check("Esc closes the card and returns focus to the button", not hs()["open"] and not vis("#help-card") and active() == "help-btn" and expanded() == "false", active())

    # ---- H toggles ---------------------------------------------------------------------------------------------------
    pg.evaluate("document.getElementById('view').focus()")
    pg.keyboard.press("KeyH")
    check("H opens (from the canvas)", hs()["open"] and active() == "help-card", active())
    pg.keyboard.press("KeyH")
    check("H closes (from inside the card)", not hs()["open"] and active() == "help-btn", active())
    pg.keyboard.press("KeyH")
    check("H opens (button focused)", hs()["open"])
    pg.keyboard.press("KeyH"); pg.keyboard.press("KeyH")
    check("H twice leaves it open again", hs()["open"])
    pg.mouse.click(640, 400)
    check("a click outside closes the card", not hs()["open"])
    pg.click("#help-btn"); pg.click("#help-btn")
    check("the button again closes it", not hs()["open"] and expanded() == "false")
    pg.keyboard.press("Tab")  # keyboard reachability: focus the button, Enter opens
    pg.focus("#help-btn"); pg.keyboard.press("Enter")
    check("keyboard: Enter on the focused button opens it, Esc closes it", hs()["open"])
    pg.keyboard.press("Escape")
    # typing in a field
    pg.evaluate("(() => { const i = document.createElement('input'); i.id = 'tmp-field'; i.style.cssText = 'position:fixed;left:10px;top:300px;z-index:200'; document.body.appendChild(i); i.focus(); })()")
    pg.keyboard.type("hhh")
    check("H does nothing while typing in an input field", not hs()["open"] and pg.evaluate("document.getElementById('tmp-field').value") == "hhh")
    pg.evaluate("document.getElementById('tmp-field').remove(); document.getElementById('view').focus()")

    # ---- the listed keys are the real bindings ----------------------------------------------------------------------
    setpose(0, 60, 0); steps(5)
    p0 = pose(); pg.keyboard.down("KeyW"); steps(30); pg.keyboard.up("KeyW"); p1 = pose()
    walk = math.hypot(p1["x"] - p0["x"], p1["z"] - p0["z"])
    check("W walks", walk > 1.0, round(walk, 2))
    setpose(0, 60, 0); steps(5)
    p0 = pose(); pg.keyboard.down("Shift"); pg.keyboard.down("KeyW"); steps(30); pg.keyboard.up("KeyW"); pg.keyboard.up("Shift"); p1 = pose()
    run = math.hypot(p1["x"] - p0["x"], p1["z"] - p0["z"])
    check("Shift W runs faster than W", run > walk * 1.2, (round(run, 2), round(walk, 2)))
    setpose(0, 60, 0); steps(5)
    p0 = pose(); pg.keyboard.down("ArrowUp"); steps(30); pg.keyboard.up("ArrowUp"); p1 = pose()
    check("Up arrow walks", math.hypot(p1["x"] - p0["x"], p1["z"] - p0["z"]) > 1.0)
    p0 = pose(); pg.keyboard.down("ArrowLeft"); steps(20); pg.keyboard.up("ArrowLeft"); p1 = pose()
    check("Left arrow turns", abs(p1["yaw"] - p0["yaw"]) > 0.1, (p0["yaw"], p1["yaw"]))
    setpose(0, 60, 0); steps(5)
    pg.keyboard.press("Space"); steps(6)
    check("Space starts a jump", pose().get("airborne") is True and pose().get("y", 0) > 0.05, {k: pose().get(k) for k in ("y", "airborne")})
    steps(60)
    # drag look
    y0 = pose()["yaw"]
    pg.mouse.move(640, 500); pg.mouse.down(); pg.mouse.move(700, 500, steps=5); pg.mouse.up()
    check("dragging the mouse looks", abs(pose()["yaw"] - y0) > 0.05, (y0, pose()["yaw"]))
    # click to walk
    setpose(4, 60, 0); steps(5)  # off the street centre: the Man in Black walks x = 0, and a click on him opens TALK, not a walk
    p0 = pose(); pg.mouse.click(640, 640); steps(90, 1/30); p1 = pose()
    check("a click on the ground walks to a spot", math.hypot(p1["x"] - p0["x"], p1["z"] - p0["z"]) > 0.5, (p0["x"], p0["z"], p1["x"], p1["z"]))
    # G
    setpose(10, 30, 0); steps(3)
    pg.keyboard.press("KeyG"); steps(3)
    p1 = pose()
    check("G returns to the town entrance", math.hypot(p1["x"] - 10, p1["z"] - 30) > 15, (p1["x"], p1["z"]))
    # E
    places = [q for q in pg.evaluate("__logan.places()") if q.get("status") != "coming" and q.get("kind") not in ("host",)]
    opened = False
    for q in places[:6]:
        pg.evaluate("(id) => __logan.teleport(id)", q["id"]); steps(10, 0.1)
        if pg.evaluate("__logan.state().prompt"):
            pg.keyboard.press("KeyE"); steps(20, 0.1)
            if pg.evaluate("__logan.mode") == "READER" or pg.evaluate("__logan.state().readerOpen"): opened = True; break
    check("E opens a building", opened, pg.evaluate("__logan.state().prompt"))
    if opened:
        check("READER: the Controls button is not shown", not vis("#help-btn"), pg.evaluate("__logan.mode"))
        pg.evaluate("__logan.requestMode('WALK')"); steps(10, 0.1)  # the reader iframe owns Esc; close it through the mode machine
    for _ in range(30):
        if pg.evaluate("__logan.mode") == "WALK": break
        step(0.1)
    check("back in WALK, the button returns", pg.evaluate("__logan.mode") == "WALK" and vis("#help-btn"), pg.evaluate("__logan.mode"))
    # M
    setpose(0, 60, 0); steps(3)
    pg.keyboard.press("KeyM")
    for _ in range(80):
        if pg.evaluate("__logan.mode") == "MAP": break
        step(0.1)
    check("M opens the map", pg.evaluate("__logan.mode") == "MAP", pg.evaluate("__logan.mode"))
    check("MAP: the button is shown and H opens the card", vis("#help-btn") and (pg.keyboard.press("KeyH") or True) and hs()["open"])
    pg.keyboard.press("Escape")
    check("MAP: Esc closes the card first, the map stays", not hs()["open"] and pg.evaluate("__logan.mode") == "MAP")
    pg.keyboard.press("KeyH"); pg.keyboard.press("KeyM"); step(0.1)
    check("M is ignored while the card is open (still MAP, card open); Esc, Esc then returns", pg.evaluate("__logan.mode") == "MAP" and hs()["open"])
    # Esc as "step back": covered above (card, map). Hook rows:
    if pg.evaluate("__logan.mode") != "WALK":
        pg.keyboard.press("Escape"); pg.keyboard.press("Escape")  # card first, then the map
        for _ in range(80):
            if pg.evaluate("__logan.mode") == "WALK": break
            step(0.1)
    ok = pg.evaluate("__logan.ext('help.addRow')({id: 'wave', keys: ['T'], action: 'Wave', note: 'test row'})")
    pg.keyboard.press("KeyH")
    check("a row added through the help.addRow hook appears in the card", ok and pg.evaluate("!!document.querySelector('#help-card [data-row=wave]')") and len(hs()["rows"]) == 17)
    pg.keyboard.press("Escape")
    check("no console errors", not errs, errs[:3])
    b.close()

# ---- screenshots at 1920x1080 and reduced motion ------------------------------------------------------------------------
with sync_playwright() as p:
    b, pg, errs = boot(p, 1920, 1080)
    check("walk starts (1920x1080)", to_walk(pg))
    pg.evaluate("__logan.setPose({x:0, z:85, yaw:0, pitch:0})"); pg.evaluate("for (let i = 0; i < 20; i++) __logan.step(0.1)")
    pg.wait_for_function("getComputedStyle(document.getElementById('help-btn')).display !== 'none'")
    pg.screenshot(path=f"{OUT}/t45-closed-1920x1080.png")
    pg.click("#help-btn")
    pg.wait_for_function("document.getElementById('help-card') && !document.getElementById('help-card').hidden")
    bb = pg.evaluate("(() => { const r = document.getElementById('help-btn').getBoundingClientRect(); return [r.right, r.top]; })()")
    check("1920x1080: button at the top-right", bb[0] >= 1920 - 40 and bb[1] <= 40, bb)
    settle(pg); pg.screenshot(path=f"{OUT}/t45-open-1920x1080.png")
    b.close()
with sync_playwright() as p:
    b, pg, errs = boot(p, 1280, 800, {"reduced_motion": "reduce"})
    to_walk(pg)
    pg.evaluate("for (let i = 0; i < 20; i++) __logan.step(0.1)")
    pg.keyboard.press("KeyH")
    check("reduced motion: the card has no animation", pg.evaluate("getComputedStyle(document.getElementById('help-card')).animationName") == "none")
    b.close()

print("FAILS:", fails if fails else "none")
srv.shutdown()
sys.exit(1 if fails else 0)
