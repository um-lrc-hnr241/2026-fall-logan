#!/usr/bin/env python3 -P
"""WP1 browser check (T01-ish boot + T11 routing), mocked archive.
Run: python3 -P tests/contract/t11_boot.py [--shot /tmp/wp1-graybox.png]
Serves a temp site made of symlinks to the worktree plus a throwaway archive/ placeholder (archive/ is WP2's),
so nothing is written into the worktree. Exit 0 = all checks passed."""
import functools, http.server, os, socketserver, sys, tempfile, threading
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SHOT = sys.argv[sys.argv.index("--shot") + 1] if "--shot" in sys.argv else "/tmp/wp1-graybox.png"
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]

site = tempfile.mkdtemp(prefix="wp1-site-")
for name in ("index.html", "js", "data", "vendor", "assets"):
    os.symlink(os.path.join(ROOT, name), os.path.join(site, name))
os.makedirs(os.path.join(site, "archive"))
open(os.path.join(site, "archive", "index.html"), "w").write("<!doctype html><title>archive placeholder</title><h1>archive</h1>")
open(os.path.join(site, "archive", "manifest.json"), "w").write("[]")

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
H = functools.partial(Quiet, directory=site)
srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), H)
srv.daemon_threads = True
base = f"http://127.0.0.1:{srv.server_address[1]}"
threading.Thread(target=srv.serve_forever, daemon=True).start()

fails = []
def check(ok, msg):
    print(("PASS " if ok else "FAIL ") + msg, flush=True)
    if not ok: fails.append(msg)

def watch(pg):
    errs = []
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("requestfailed", lambda r: errs.append("requestfailed " + r.url))
    return errs

with sync_playwright() as p:
    b = p.chromium.launch(args=ARGS)

    # 1. desktop, force3d: ready with zero console errors; screenshots
    pg = b.new_page(viewport={"width": 1440, "height": 900})
    errs = watch(pg)
    pg.goto(base + "/index.html?test=1&force3d=1")
    pg.wait_for_function("window.__logan && window.__logan.ready === true", timeout=120000)
    check(not errs, f"force3d desktop: ready with zero console errors {errs[:3]}")
    check(pg.url.startswith(base + "/index.html"), "force3d desktop stays on index.html")
    skip = pg.locator("a#skip")
    check(skip.is_visible() and skip.get_attribute("href") == "archive/index.html" and "Skip to the archive" in skip.inner_text(), "a#skip visible with right href/text")
    pg.wait_for_timeout(300)
    pg.screenshot(path=SHOT)
    lg = pg.evaluate("({n: __logan.places().length, mode: __logan.mode, pose: __logan.pose(), st: __logan.state(), stats: __logan.stats(), keys: Object.keys(__logan).sort(), music: typeof window.__music})")
    check(lg["n"] == 17 and lg["mode"] == "LANDING", f"__logan.places()=17, mode LANDING ({lg['n']}, {lg['mode']})")
    check(lg["pose"]["z"] == 84 and lg["pose"]["x"] == 0, f"pose() is the spawn {lg['pose']}")
    check(lg["stats"]["calls"] > 0, f"stats().calls > 0 {lg['stats']}")
    check({"ready", "mode", "places", "pose", "state", "screenPos", "stats", "step", "setPose", "teleport"} <= set(lg["keys"]), f"test hooks present {lg['keys']}")
    pg.evaluate("__logan.teleport('build-1')")
    po = pg.evaluate("__logan.pose()")
    check(abs(po["x"] + 6.5) < 1e-6 and abs(po["z"] - 70) < 1e-6, f"teleport(build-1) -> approach {po}")
    sp = pg.evaluate("__logan.screenPos('build-8')")
    check(sp["visible"], f"screenPos(build-8) visible in overview {sp}")
    check(pg.evaluate("(() => { try { __logan.ready = false; } catch (e) {} return __logan.ready; })()") is True, "__logan is read-only")
    pg.goto(base + "/index.html?test=1&force3d=1&view=top")
    pg.wait_for_function("window.__logan && window.__logan.ready === true", timeout=120000)
    pg.wait_for_timeout(300)
    pg.screenshot(path=SHOT.replace(".png", "-top.png"))
    pg.goto(base + "/index.html?test=1&force3d=1&view=fp")
    pg.wait_for_function("window.__logan && window.__logan.ready === true", timeout=120000)
    pg.wait_for_timeout(300)
    pg.screenshot(path=SHOT.replace(".png", "-fp.png"))
    pg.close()

    # obs=1: read-only, no mutators
    pg = b.new_page(); errs = watch(pg)
    pg.goto(base + "/index.html?obs=1&force3d=1")
    pg.wait_for_function("window.__logan && window.__logan.ready === true", timeout=120000)
    keys = pg.evaluate("Object.keys(__logan)")
    check("step" not in keys and "setPose" not in keys and "teleport" not in keys, f"obs=1 has no mutators {keys}")
    check(pg.evaluate("typeof window.__music") == "function" and not errs, f"obs=1 exposes __music, no errors {errs[:2]}")
    pg.close()

    # no hooks without flags
    pg = b.new_page(); errs = watch(pg)
    pg.goto(base + "/index.html?force3d=1")
    pg.wait_for_function("document.documentElement.classList.contains('ready')", timeout=120000)
    check(pg.evaluate("typeof window.__logan") == "undefined" and not errs, f"no flags: no window.__logan, no errors {errs[:2]}")
    pg.close()

    # 2. T11 routing: SwiftShader without force3d -> software
    pg = b.new_page(viewport={"width": 1440, "height": 900})
    pg.goto(base + "/index.html")
    pg.wait_for_url("**/archive/index.html?why=*", timeout=15000)
    check("why=software" in pg.url or "why=nowebgl" in pg.url, f"SwiftShader without force3d routes to archive ({pg.url})")
    pg.close()

    # 3. phone profile
    ctx = b.new_context(**p.devices["iPhone 13"])
    pg = ctx.new_page()
    pg.goto(base + "/index.html?force3d=0")
    pg.wait_for_url("**/archive/index.html?why=*", timeout=15000)
    check("why=mobile" in pg.url, f"phone profile lands on archive ({pg.url})")
    ctx.close()

    # 4. WebGL null
    ctx = b.new_context(viewport={"width": 1440, "height": 900})
    pg = ctx.new_page()
    pg.add_init_script("const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return /webgl/i.test(t) ? null : g.call(this, t, ...a); };")
    pg.goto(base + "/index.html")
    pg.wait_for_url("**/archive/index.html?why=*", timeout=15000)
    check("why=nowebgl" in pg.url, f"WebGL null lands on archive ({pg.url})")
    ctx.close()

    # 5. ?archive=1 and stored mode
    pg = b.new_page(viewport={"width": 1440, "height": 900})
    pg.goto(base + "/index.html?archive=1&force3d=0")
    pg.wait_for_url("**/archive/index.html?why=*", timeout=15000)
    check("why=archive" in pg.url or "why=software" in pg.url, f"?archive=1 routes ({pg.url})")
    pg.close()

    # 6. no JS: static title + skip link visible
    ctx = b.new_context(java_script_enabled=False, viewport={"width": 1440, "height": 900})
    pg = ctx.new_page()
    pg.goto(base + "/index.html")
    check(pg.locator("a#skip").is_visible() and pg.locator("noscript").count() == 1, "no JS: Skip link visible, noscript link present")
    ctx.close()
    b.close()

srv.shutdown()
print("RESULT:", "FAIL" if fails else "ALL PASS")
sys.exit(1 if fails else 0)
