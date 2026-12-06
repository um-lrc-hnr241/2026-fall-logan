"""T68 landing entry card. Run: heavy python3 -P tests/e2e/t68_entry.py [outdir]
Desktop: click on empty scene / press Space enters; Mute and Skip do not enter. Phone (390x844 touch): notice visible, 'Enter anyway' enters."""
import sys, os, threading, functools, http.server, socketserver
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
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
URL = f"http://127.0.0.1:{port}/index.html?test=1&force3d=1&quality=low"

def load(p, **ctx):
    b = p.chromium.launch(args=ARGS)
    pg = b.new_context(**ctx).new_page()
    pg.goto(URL)
    pg.wait_for_function("window.__logan && window.__logan.ready === true", timeout=180000)
    pg.evaluate("__logan.step(0.1)")
    return b, pg
def mode(pg):
    pg.evaluate("__logan.step(0.05)")
    return pg.evaluate("__logan.mode")

with sync_playwright() as p:
    D = dict(viewport={"width": 1280, "height": 800})
    b, pg = load(p, **D)
    check("desktop starts on LANDING", mode(pg) == "LANDING")
    check("note text", "click anywhere or press Enter" in pg.inner_text("#entry-card"), pg.inner_text("#entry-card").replace("\n", " | "))
    check("phone notice hidden on desktop", not pg.locator(".entry-phone").is_visible())
    pg.screenshot(path=f"{OUT}/desktop-card.png")
    pg.mouse.click(640, 250)
    check("click on empty scene leaves LANDING", mode(pg) in ("FLY_IN", "WALK"), mode(pg))
    b.close()

    b, pg = load(p, **D)
    pg.keyboard.press("a")
    check("other key does nothing", mode(pg) == "LANDING")
    pg.keyboard.press("Space")
    check("Space enters", mode(pg) in ("FLY_IN", "WALK"), mode(pg))
    b.close()

    b, pg = load(p, **D)
    pg.keyboard.press("Enter")
    check("Enter enters", mode(pg) in ("FLY_IN", "WALK"), mode(pg))
    b.close()

    b, pg = load(p, **D)
    pg.locator(".sound-dock button").first.click()
    check("Mute click stays on LANDING", mode(pg) == "LANDING", mode(pg))
    b.close()

    b, pg = load(p, **D)
    pg.click("#skip")
    pg.wait_for_url("**/archive/**", timeout=30000)
    check("Skip goes to the archive", "/archive/" in pg.url, pg.url)
    b.close()

    b, pg = load(p, viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True)
    check("phone notice visible", pg.locator(".entry-phone").is_visible() and "Built for computers. Please visit on a laptop or desktop." in pg.inner_text("#entry-card"))
    check("Skip visible on phone", pg.locator("#skip").is_visible())
    pg.screenshot(path=f"{OUT}/phone-notice.png")
    pg.touchscreen.tap(195, 300)
    check("tap on scene does not enter on phone", mode(pg) == "LANDING", mode(pg))
    pg.locator(".entry-anyway").tap()
    check("Enter anyway enters", mode(pg) in ("FLY_IN", "WALK"), mode(pg))
    b.close()
print("FAILS:", fails if fails else "none")
sys.exit(1 if fails else 0)
