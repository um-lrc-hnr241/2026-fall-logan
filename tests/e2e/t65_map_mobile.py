"""T65 town map at phone width. Run: heavy python3 -P tests/e2e/t65_map_mobile.py [outdir]
At 390x844 open the town map (M). Markers are WebGL sprites, so their screen rects come from the
__logan.ext('map.markers') hook (marker centres, 30 px squares). Asserts: the YOU ARE HERE label rect
intersects no marker rect, and no marker rect intersects the Places panel (or its list when open).
Screenshot goes to outdir."""
import sys, os, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "progress", "map-badges")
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

def inter(a, b):
    return a[0] < b[2] and b[0] < a[2] and a[1] < b[3] and b[1] < a[3]

with sync_playwright() as p:
    b = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
    pg = b.new_context(viewport={"width": 390, "height": 844}).new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(f"http://127.0.0.1:{port}/index.html?test=1&force3d=1&quality=low")
    pg.wait_for_function("window.__logan && window.__logan.ready === true", timeout=180000)
    step = lambda dt=0.1: pg.evaluate(f"__logan.step({dt})")
    if pg.evaluate("__logan.mode") == "LANDING": pg.click("#entry-card button:visible")
    for _ in range(60):
        if pg.evaluate("__logan.mode") == "WALK": break
        step()
    pg.keyboard.press("m")
    for _ in range(40):
        step()
        if pg.evaluate("__logan.mode") == "MAP": break
    for _ in range(25): step()
    pg.wait_for_timeout(400)
    check("town map open", pg.evaluate("__logan.mode") == "MAP")
    data = pg.evaluate("""() => {
      const R = (e) => { if (!e || e.hidden || getComputedStyle(e).display === 'none') return null; const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; };
      const mk = __logan.ext('map.markers')().map((m) => [m.id, m.x - 15, m.y - 15, m.x + 15, m.y + 15]);
      return {mk, here: R(document.getElementById('map-here')), panel: R(document.getElementById('map-panel')), list: R(document.getElementById('map-list'))};
    }""")
    mk = [m for m in data["mk"] if m[3] > 0 and m[1] < 844 and m[4] > 0]
    check("markers found", len(mk) >= 5, len(mk))
    check("YOU ARE HERE label shown", data["here"] is not None)
    if data["here"]:
        bad = [m[0] for m in mk if inter(m[1:], data["here"])]
        check("label does not cover any marker", not bad, bad)
    for nm in ("panel", "list"):
        if data[nm]:
            bad = [m[0] for m in mk if inter(m[1:], data[nm])]
            check(f"no marker under the Places {nm}", not bad, bad)
    ins = [m[0] for m in mk if m[1] < 0 or m[2] < 0 or m[3] > 390 or m[4] > 844]
    check("all markers inside the viewport", not ins, ins)
    def ov(a, b):
        w = min(a[3], b[3]) - max(a[1], b[1]); h = min(a[4], b[4]) - max(a[2], b[2])
        return max(0, w) * max(0, h) / (30 * 30)
    stack = [(a[0], b[0], round(ov(a, b), 2)) for i, a in enumerate(mk) for b in mk[i + 1:] if ov(a, b) > 0.25]
    check("no two markers overlap by more than 25%", not stack, stack[:6])
    pg.screenshot(path=os.path.join(OUT, "t65-map-390x844.png"))
    check("no page errors", not errs, errs[:2])
    b.close()
print("FAILED" if fails else "ALL PASS", fails, flush=True)
sys.exit(1 if fails else 0)
