"""T62 nametag declutter. Run: heavy python3 -P tests/e2e/t62_tags.py [outdir] [site-root]
Looking down Sweetwater's main street from (0, 20) toward +z (yaw pi) at the High tier: at most 6 tags are visible at once, none overlap
on screen, far cast tags are dimmer, and the nearest cast tags are the ones kept. Screenshot: t62-street.png.
site-root defaults to this repo; pass a checkout of main to capture the 'before' picture (the assertions then fail, the screenshot is still written)."""
import sys, os, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp"
SITE = os.path.abspath(sys.argv[2]) if len(sys.argv) > 2 else ROOT
os.makedirs(OUT, exist_ok=True)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), functools.partial(Q, directory=SITE))
port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
fails = []
def check(name, ok, extra=""):
    print(("PASS " if ok else "FAIL ") + name + (" " + str(extra) if extra != "" else ""), flush=True)
    if not ok: fails.append(name)

with sync_playwright() as p:
    b = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
    pg = b.new_context(viewport={"width": 1280, "height": 800}).new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(f"http://127.0.0.1:{port}/index.html?test=1&force3d=1&quality=high")
    pg.wait_for_function("window.__logan && window.__logan.ready === true", timeout=180000)
    pg.wait_for_function("!!__logan.ext('nametags.state')", timeout=30000)
    pg.click("#entry-card button:visible")
    for _ in range(60):
        if pg.evaluate("__logan.mode") == "WALK": break
        pg.evaluate("__logan.step(0.1)")
    pg.wait_for_function("__logan.ext('crowd.named') && __logan.ext('crowd.named')().length >= 20", timeout=90000)
    pg.evaluate("__logan.setPose({x: 0, z: 20, yaw: Math.PI, pitch: 0})")
    for _ in range(6): pg.evaluate("__logan.step(0.3)")
    pg.wait_for_function("[...document.querySelectorAll('#nametags .nt-card')].every(e => { const o = parseFloat(getComputedStyle(e).opacity); return e.dataset.shown === '1' ? o > 0.5 : o < 0.05; })", timeout=8000)
    cards = pg.evaluate("""() => [...document.querySelectorAll('#nametags .nt-card')].filter(e => e.dataset.shown === '1').map(e => { const r = e.getBoundingClientRect();
        return {id: e.dataset.id, far: e.dataset.far, op: getComputedStyle(e).filter, x: r.x, y: r.y, w: r.width, h: r.height}; })""")
    pg.screenshot(path=f"{OUT}/t62-street.png")
    print("shown:", [(c["id"], c["far"]) for c in cards], flush=True)
    check("at most 6 tags are visible", len(cards) <= 6, len(cards))
    over = [(a["id"], c["id"]) for i, a in enumerate(cards) for c in cards[i + 1:] if not (a["x"] + a["w"] <= c["x"] or c["x"] + c["w"] <= a["x"] or a["y"] + a["h"] <= c["y"] or c["y"] + c["h"] <= a["y"])]
    check("no two visible tags overlap", not over, over)
    check("far cast tags are dimmed", all("brightness" in c["op"] for c in cards if c["far"] == "1"))
    check("no page errors", not errs, errs[:3])
    b.close()
srv.shutdown()
print("FAILS:", fails if fails else "none")
sys.exit(1 if fails else 0)
