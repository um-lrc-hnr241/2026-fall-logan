"""T42 teammate name labels (P3-09a). Run: heavy python3 -P tests/e2e/t42_names.py [outdir]
From the gate every host in line of sight shows its name (any distance, smaller type far away); a host behind a building is hidden;
labels hide in MAP, READER and on the landing, come back in WALK; names match the town; no pointer events and no clicks stolen;
reduced motion has no transition; update() cost is measured. Screenshots: gate, mid-street, one host occluded.
P3-09b: the approved quote shows under the name within 12 m in line of sight (hidden far away and behind a building), its text is an approved
quote and verbatim in the host's own source file, the source line reads Build N / Journal, the card never overlaps the prompt, one polite
announcement per approach. Screenshots at night near three hosts: t42-quote-<stem>.png."""
import sys, os, re, json, threading, functools, http.server, socketserver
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

NAMES = {"host-ian": "Ian Schwartz", "host-kaylee": "Kaylee Schmid", "host-neve": "Neve Healy", "host-aaron": "Aaron Mendoza", "host-noah": "Noah Lowenthal", "host-jonah": "Jonah Herman"}

def boot(p, ctx_args=None):
    b = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
    ctx = b.new_context(viewport={"width": 1280, "height": 800}, **(ctx_args or {}))
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.goto(f"http://127.0.0.1:{port}/index.html?test=1&force3d=1")
    pg.wait_for_function("window.__logan && window.__logan.ready === true", timeout=180000)
    pg.wait_for_function("!!__logan.ext('nametags.state')", timeout=30000)
    return b, pg, errs

def to_walk(pg):
    pg.click("#entry-card button:visible")
    for _ in range(60):
        if pg.evaluate("__logan.mode") == "WALK": return True
        pg.evaluate("__logan.step(0.1)")
    return pg.evaluate("__logan.mode") == "WALK"

with sync_playwright() as p:
    b, pg, errs = boot(p)
    S = lambda: {l["id"]: l for l in pg.evaluate("__logan.ext('nametags.state')().labels")}
    walking = lambda: pg.evaluate("__logan.ext('nametags.state')().walking")
    step = lambda dt=0.3: pg.evaluate(f"__logan.step({dt})")
    setpose = lambda x, z, yaw, pitch=0: pg.evaluate(f"__logan.setPose({{x:{x}, z:{z}, yaw:{yaw}, pitch:{pitch}}})")
    def settle(timeout=6000):
        """Wait until every card's computed opacity matches its data-shown (>0.95 shown, <0.05 hidden)."""
        pg.wait_for_function("[...document.querySelectorAll('#nametags .nt-card')].every(e => { const o = parseFloat(getComputedStyle(e).opacity); return e.dataset.shown === '1' ? o > 0.95 : o < 0.05; })", timeout=timeout)
    dom = lambda: pg.evaluate("""() => [...document.querySelectorAll('#nametags .nt-card')].map(e => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e);
        return {id: e.dataset.id, text: e.querySelector('.nt-name').textContent, shown: e.dataset.shown, op: cs.opacity, pe: cs.pointerEvents, tr: cs.transitionDuration, x: r.x, y: r.y, w: r.width, h: r.height, font: cs.fontFamily}; })""")

    check("labels are not shown on the landing", len(dom()) == 6 and all(d["shown"] == "0" for d in dom()) and not walking())
    check("the layer is mounted as overhead (z 45)", pg.evaluate("document.getElementById('nametags').dataset.layer + ':' + document.getElementById('nametags').style.zIndex") == "overhead:45")
    check("walk starts", to_walk(pg))

    # ---- gate: every host in line of sight shows its name ----------------------------------------------------------
    setpose(0, 85.5, 0); step(); step(0.5)
    settle()  # the CSS fade runs in real time (the virtual clock does not drive it): poll, never sleep
    s = S(); d = {x["id"]: x for x in dom()}
    check("from the gate all six hosts are shown, any distance", all(s[i]["shown"] for i in NAMES), {i: round(s[i]["dist"]) for i in s})
    check("names match the town", all(d[i]["text"] == n for i, n in NAMES.items()))
    check("the DOM cards are visible (opacity 1)", all(float(d[i]["op"]) > 0.9 for i in NAMES), [d[i]["op"] for i in NAMES])
    check("type shrinks with distance but stays readable (>= 13px)", s["host-ian"]["fontPx"] > s["host-jonah"]["fontPx"] >= 13, (s["host-ian"]["fontPx"], s["host-jonah"]["fontPx"]))
    check("labels do not steal clicks (pointer-events none)", all(d[i]["pe"] == "none" for i in NAMES))
    check("labels are inside the viewport", all(0 <= d[i]["x"] and d[i]["x"] + d[i]["w"] <= 1280 and 0 <= d[i]["y"] < 800 for i in NAMES))
    over = [(a, c) for a in NAMES for c in NAMES if a < c and not (d[a]["x"] + d[a]["w"] <= d[c]["x"] or d[c]["x"] + d[c]["w"] <= d[a]["x"] or d[a]["y"] + d[a]["h"] <= d[c]["y"] or d[c]["y"] + d[c]["h"] <= d[a]["y"])]
    check("no two labels overlap on screen", not over, over)
    check("font is the self-hosted Spectral (fallback Georgia)", "Spectral NT" in d["host-ian"]["font"], d["host-ian"]["font"])
    pg.screenshot(path=f"{OUT}/t42-gate.png")

    # ---- mid-street ----------------------------------------------------------------------------------------------------
    setpose(0, 45, 0); step(); step(0.5)
    s = S()
    check("mid-street: hosts ahead are shown, the ones behind are not on screen", s["host-aaron"]["shown"] and s["host-jonah"]["shown"] and not s["host-ian"]["shown"], {i: (x["shown"], round(x["dist"])) for i, x in s.items()})
    settle()
    d = {x["id"]: x for x in dom() if x["shown"] == "1"}
    ov = [(a, c) for a in d for c in d if a < c and not (d[a]["x"] + d[a]["w"] <= d[c]["x"] or d[c]["x"] + d[c]["w"] <= d[a]["x"] or d[a]["y"] + d[a]["h"] <= d[c]["y"] or d[c]["y"] + d[c]["h"] <= d[a]["y"])]
    check("mid-street: no two shown labels overlap", not ov, ov)
    pg.screenshot(path=f"{OUT}/t42-mid.png")

    # ---- a host behind a building -----------------------------------------------------------------------------------
    # west lot looking east: Build 1 (x -21..-9, z 64..76) is between the camera and Kaylee (-3.5, 66)
    setpose(-30, 70, -1.5707963, 0); step(); step(0.5)
    s = S()
    check("host behind Build 1 is hidden (occluded)", s["host-kaylee"]["occluded"] and not s["host-kaylee"]["shown"], s["host-kaylee"])
    d = {x["id"]: x for x in dom()}
    check("... and its DOM card faded out", d["host-kaylee"]["shown"] == "0")
    settle()
    pg.screenshot(path=f"{OUT}/t42-occluded.png")
    setpose(0, 85.5, 0); step(); step(0.5)
    check("back on the street she shows again", S()["host-kaylee"]["shown"])

    # ---- P3-09b quotes ------------------------------------------------------------------------------------------------------
    APPROVED = json.load(open(os.path.join(ROOT, "data", "quotes.json"), encoding="utf-8"))
    squash = lambda t: re.sub(r"\s+", " ", t.replace("*", "").translate(str.maketrans({"\u2018": "'", "\u2019": "'", "\u201c": '"', "\u201d": '"'}))).strip()
    cards = lambda: pg.evaluate("""() => [...document.querySelectorAll('#nametags .nt-card')].map(e => { const r = e.getBoundingClientRect(); const q = e.querySelector('.nt-quote'), s = e.querySelector('.nt-src');
        return {id: e.dataset.id, shown: e.dataset.shown, qshown: !q.hidden, q: q.textContent, src: s.textContent, x: r.x, y: r.y, w: r.width, h: r.height, op: getComputedStyle(e).opacity}; })""")
    HOSTS = {i: i.replace("host-", "") for i in NAMES}
    live = lambda: pg.evaluate("document.getElementById('nametags-live').textContent")
    def verbatim(stem, text):
        d = os.path.join(ROOT, "content")
        src = squash(" ".join(open(os.path.join(d, k, stem + ".md"), encoding="utf-8").read() for k in ("builds", "journals") if os.path.exists(os.path.join(d, k, stem + ".md"))))
        return squash(text) in src
    shots = {}
    def announced(name, limit=14):
        for _ in range(limit):
            if live().startswith(name + ". Quote: "): return True
            step(1)
        return False
    for hid in ("host-ian", "host-neve", "host-jonah", "host-aaron"):
        h = pg.evaluate(f"__logan.places().find(p => p.id === '{hid}')")
        hx, hz = h["x"], h["z"]
        setpose(0, 160, 0)
        for _ in range(14): step(5)   # far from everyone: every quote off, the 60 s per-host announcement throttle cleared
        pg.evaluate("document.getElementById('nametags-live').textContent = ''")
        setpose(hx, hz + 7, 0); step(); step(0.5)
        try: pg.wait_for_function(f"getComputedStyle(document.querySelector('#nametags .nt-card[data-id={hid}]')).opacity > 0.95", timeout=6000)
        except Exception: pass
        c = {x["id"]: x for x in cards()}[hid]
        stem = HOSTS[hid]
        check(f"{stem}: quote visible 7 m away", c["shown"] == "1" and c["qshown"] and float(c["op"]) > 0.9, c)
        text = c["q"].strip("\u201c\u201d")
        check(f"{stem}: quote is one of the approved quotes", any(text == a["text"] for a in APPROVED.get(stem, [])), text)
        check(f"{stem}: quote is verbatim in the member's own file", verbatim(stem, text))
        want = "Journal" if any(a["text"] == text and a["file"].startswith("journals/") for a in APPROVED[stem]) else "Build"
        check(f"{stem}: source line reads {want}", c["src"].startswith(want), c["src"])
        check(f"{stem}: card inside the viewport", c["x"] >= 0 and c["x"] + c["w"] <= 1280 and c["y"] >= 0, (c["x"], c["y"], c["w"], c["h"]))
        pg.screenshot(path=f"{OUT}/t42-quote-{stem}.png")
        ok = announced(NAMES[hid])
        s1 = live()
        check(f"{stem}: one polite announcement on approach (name, quote, source)", ok and text in s1 and s1.endswith("."), s1)
        for _ in range(6): step(0.3)
        check(f"{stem}: quote text unchanged while visible", {x["id"]: x for x in cards()}[hid]["q"] == c["q"])
        step(5); setpose(hx, hz + 40, 0); step(); step(0.5)
        pg.evaluate("document.getElementById('nametags-live').textContent = ''")
        setpose(hx, hz + 7, 0)
        for _ in range(8): step(1)
        check(f"{stem}: coming back within 60 s is not announced again", not live().startswith(NAMES[hid] + "."), live())
    live_el = pg.evaluate("(() => { const e = document.getElementById('nametags-live'); return [e.getAttribute('aria-live'), e.getAttribute('role')]; })()")
    check("announcements go to a polite status region", live_el == ["polite", "status"], live_el)
    check("the visual cards stay aria-hidden", pg.evaluate("document.getElementById('nametags').getAttribute('aria-hidden')") == "true")

    # far away: name only
    setpose(0, 85.5, 0); step(); step(0.5)
    far = {x["id"]: x for x in cards()}
    check("far from Jonah (70 m+) his card has no quote", far["host-jonah"]["shown"] == "1" and not far["host-jonah"]["qshown"], far["host-jonah"])
    # hysteresis, in the browser: 13 m still shows after coming in, 15 m hides
    h = pg.evaluate("__logan.places().find(p => p.id === 'host-neve')")
    setpose(h["x"], h["z"] + 8, 0); step(); step(0.3)
    setpose(h["x"], h["z"] + 13, 0); step(); step(0.3)
    check("13 m after approaching: quote still shown (hysteresis)", {x["id"]: x for x in cards()}["host-neve"]["qshown"])
    setpose(h["x"], h["z"] + 15.5, 0); step(); step(0.3)
    check("15.5 m: quote hidden, name stays", (lambda c: c["shown"] == "1" and not c["qshown"])({x["id"]: x for x in cards()}["host-neve"]))

    # behind a building: Kaylee 11.9 m away (inside quote range), Build 1's NE corner in between; the pose is outside the
    # building (inside it, the crowd's dynamic colliders turn on the controller's escape and push the camera out)
    setpose(-15, 63, -1.5707963, 0); step(); step(0.5)
    kc = {x["id"]: x for x in cards()}["host-kaylee"]
    check("quote hidden behind Build 1", not kc["qshown"] and kc["shown"] == "0", kc)
    pg.screenshot(path=f"{OUT}/t42-quote-occluded.png")

    # the quote card never covers the prompt: stand next to two hosts' range and at a host
    for hid in ("host-ian", "host-noah", "host-kaylee"):
        pg.evaluate(f"__logan.teleport('{hid}')"); step(); step(0.5)
        pc = pg.evaluate("(() => { const e = document.getElementById('hud-prompt'); if (e.hidden) return null; const r = e.getBoundingClientRect(); return [r.x, r.y, r.right, r.bottom]; })()")
        shown = [x for x in cards() if x["shown"] == "1"]
        cov = [x["id"] for x in shown if pc and not (x["x"] + x["w"] <= pc[0] or x["x"] >= pc[2] or x["y"] + x["h"] <= pc[1] or x["y"] >= pc[3])]
        check(f"at {hid}: prompt up, no card (quote or name) overlaps it", pc is not None and not cov, (pc, cov))
        check(f"at {hid}: its own card gives way to the prompt (no quote shown for it)", not {x["id"]: x for x in cards()}[hid]["qshown"])
    pg.screenshot(path=f"{OUT}/t42-quote-prompt.png")
    setpose(0, 85.5, 0); step(0.5)

    # ---- modes ------------------------------------------------------------------------------------------------------------
    ok = pg.evaluate("__logan.requestMode('FLY_UP')"); 
    for _ in range(80):
        if pg.evaluate("__logan.mode") == "MAP": break
        step(0.1)
    check("MAP reached", pg.evaluate("__logan.mode") == "MAP")
    d = {x["id"]: x for x in dom()}
    check("hidden in MAP", not walking() and all(d[i]["shown"] == "0" for i in NAMES) and pg.evaluate("document.getElementById('nametags').hidden"))
    pg.screenshot(path=f"{OUT}/t42-map.png")
    pg.evaluate("__logan.requestMode('FLY_UP')"); pg.evaluate("__logan.requestMode('WALK')")
    for _ in range(80):
        if pg.evaluate("__logan.mode") == "WALK": break
        step(0.1)
    step(0.5)
    check("back in WALK the labels return", walking() and S()["host-ian"]["shown"], pg.evaluate("__logan.mode"))
    pg.evaluate("__logan.requestMode('READER', {returnMode: 'WALK'})")
    check("hidden in READER", pg.evaluate("__logan.mode") == "READER" and not walking())
    pg.evaluate("__logan.requestMode('WALK')"); step(0.5)

    # ---- never covers the prompt card; prompted host not double-labelled ---------------------------------------------------
    pg.evaluate("__logan.teleport('host-ian')"); step(); step(0.5)
    st = pg.evaluate("__logan.state()")
    check("at Ian the prompt is his and his label gives way", st["prompt"] == "host-ian" and not S()["host-ian"]["shown"], st["prompt"])
    pc = pg.evaluate("(() => { const r = document.getElementById('hud-prompt').getBoundingClientRect(); return [r.x, r.y, r.right, r.bottom]; })()")
    cov = [i for i, x in {x["id"]: x for x in dom()}.items() if x["shown"] == "1" and not (x["x"] + x["w"] <= pc[0] or x["x"] >= pc[2] or x["y"] + x["h"] <= pc[1] or x["y"] >= pc[3])]
    check("no shown label overlaps the prompt card", not cov, cov)
    pg.screenshot(path=f"{OUT}/t42-prompt.png")

    # ---- cost -----------------------------------------------------------------------------------------------------------------
    setpose(0, 85.5, 0); step(0.5)
    bench = pg.evaluate("__logan.ext('nametags.bench')(2000)")
    print("update() cost per call: %.4f ms (2000 calls, 6 labels, SwiftShader build)" % bench["perCall"], flush=True)
    check("update() under 0.1 ms per frame", bench["perCall"] < 0.1, bench)
    check("no page errors", not errs, errs[:3])
    b.close()

    # ---- reduced motion: no fade ---------------------------------------------------------------------------------------------
    b, pg, errs = boot(p, {"reduced_motion": "reduce"})
    pg.click("#entry-card button:visible")
    for _ in range(60):
        if pg.evaluate("__logan.mode") == "WALK": break
        pg.evaluate("__logan.step(0.1)")
    tr = pg.evaluate("getComputedStyle(document.querySelector('#nametags .nt-card')).transitionDuration")
    check("reduced motion: no fade animation", tr in ("0s", "0s, 0s"), tr)
    pg.evaluate("__logan.teleport('host-ian')"); pg.evaluate("__logan.step(0.5)")
    b.close()

srv.shutdown()
print("T42", "FAIL" if fails else "PASS", fails)
sys.exit(1 if fails else 0)
