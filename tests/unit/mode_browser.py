"""WP12a end-to-end (headless Chromium + SwiftShader). Run: python3 -P tests/unit/mode_browser.py [outdir]
landing -> real click on "Enter the town" -> FLY_IN -> WALK -> hold W (pose moves) -> teleport build-3 -> prompt -> E -> reader
-> Esc -> WALK. Screenshots: wp12a-landing / -entered / -prompt / -reader (.png) in outdir (default /tmp)."""
import sys, os, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp"
H = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
H.log_message = lambda *a: None
srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), H)
srv.daemon_threads = True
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
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.goto(f"http://127.0.0.1:{port}/index.html?test=1&force3d=1")
    pg.wait_for_function("window.__logan && window.__logan.ready === true", timeout=180000)
    check("starts in LANDING", pg.evaluate("__logan.mode") == "LANDING")
    # walking and opening need WALK: keys and E do nothing in LANDING
    pose0 = pg.evaluate("__logan.pose()")
    pg.keyboard.down("w"); pg.evaluate("__logan.step(0.1)"); pg.evaluate("__logan.step(0.1)"); pg.keyboard.up("w")
    check("W does nothing in LANDING", pg.evaluate("__logan.pose()") == pose0)
    pg.evaluate("__logan.teleport('build-3')"); pg.keyboard.press("e")
    pg.wait_for_timeout(300)
    check("E does not open in LANDING", pg.evaluate("__logan.state().readerOpen") is False and pg.query_selector("#reader") is None)
    pg.evaluate("__logan.setPose(%s)" % str({"x": pose0["x"], "z": pose0["z"], "yaw": pose0["yaw"], "pitch": 0}).replace("'", '"'))
    pg.wait_for_timeout(200)
    pg.screenshot(path=f"{OUT}/wp12a-landing.png")
    pg.click("#entry-card button:visible")
    check("Enter -> FLY_IN", pg.evaluate("__logan.mode") == "FLY_IN")
    modes = []
    for _ in range(40):
        pg.evaluate("__logan.step(0.1)")
        m = pg.evaluate("__logan.mode")
        if not modes or modes[-1] != m: modes.append(m)
        if m == "WALK": break
    check("FLY_IN continues to WALK", modes == ["FLY_IN", "WALK"], modes)
    check("card hidden in WALK", pg.locator("#entry-card").is_hidden())
    pg.wait_for_timeout(200)
    pg.screenshot(path=f"{OUT}/wp12a-entered.png")
    pose1 = pg.evaluate("__logan.pose()")
    pg.keyboard.down("w")
    for _ in range(10): pg.evaluate("__logan.step(0.1)")
    pg.keyboard.up("w")
    pose2 = pg.evaluate("__logan.pose()")
    check("holding W walks", abs(pose2["z"] - pose1["z"]) + abs(pose2["x"] - pose1["x"]) > 1.0, f"{pose1} -> {pose2}")
    pg.evaluate("__logan.teleport('build-3'); __logan.step(0.2)")
    pg.wait_for_selector("#hud-prompt:not([hidden])", timeout=5000)
    st = pg.evaluate("__logan.state()")
    check("state has prompt/readerOpen/visited/loop/mode", st["prompt"] == "build-3" and st["readerOpen"] is False and st["mode"] == "WALK" and "visited" in st and "loop" in st, st)
    pg.wait_for_timeout(200)
    pg.screenshot(path=f"{OUT}/wp12a-prompt.png")
    pg.keyboard.press("e")
    pg.wait_for_selector("#reader iframe", timeout=5000)
    check("reader opens, mode READER", pg.evaluate("__logan.mode") == "READER" and pg.evaluate("__logan.state().readerOpen") is True)
    pg.evaluate("document.querySelector('#reader iframe').contentDocument.querySelector('h1') || 1")
    pg.wait_for_timeout(1500)
    pg.screenshot(path=f"{OUT}/wp12a-reader.png")
    pg.keyboard.press("Escape")
    pg.wait_for_selector("#reader", state="detached", timeout=5000)
    check("Esc closes, mode back to WALK", pg.evaluate("__logan.mode") == "WALK")
    check("illegal request refused", pg.evaluate("__logan.requestMode('LANDING')") is False)
    check("build-3 visited", "build-3" in pg.evaluate("__logan.state().visited"))
    check("no page errors", not errs, errs[:3])
    b.close()
srv.shutdown()
print("FAILED: " + ", ".join(fails) if fails else "ALL PASS")
sys.exit(1 if fails else 0)
