"""WP8 browser check (headless Chromium + SwiftShader). Run: python3 -P tests/unit/interact_browser.py [outdir]
Serves the worktree over http, enters through the real Enter button of index.html?test=1&force3d=1, and proves: prompt at build-3's approach, a real E
press opens the reader (archive/builds/build-3.html in embed mode), member -> team build -> bibliography inside the reader,
Esc closes with the pose unchanged and no extra history, reload keeps build-3 visited, build-7 (coming) does not open."""
import sys, os, json, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp"
H = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
H.log_message = lambda *a: None
srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), H)
port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
fails = []
def check(name, ok, extra=""):
    print(("PASS " if ok else "FAIL ") + name + (" " + str(extra) if extra != "" else ""), flush=True)
    if not ok: fails.append(name)

with sync_playwright() as p:
    b = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
    ctx = b.new_context(viewport={"width": 1280, "height": 800})
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    url = f"http://127.0.0.1:{port}/index.html?test=1&force3d=1"
    pg.goto(url)
    pg.wait_for_function("window.__logan && window.__logan.ready === true", timeout=180000)
    pg.click("#entry-card button:visible")
    for _ in range(40):
        if pg.evaluate("__logan.mode") == "WALK": break
        pg.evaluate("__logan.step(0.1)")
    check("Enter reaches WALK", pg.evaluate("__logan.mode") == "WALK")
    pg.evaluate("__logan.teleport('build-3')")
    pg.evaluate("__logan.step(0.2)")
    pg.wait_for_selector("#hud-prompt:not([hidden])", timeout=5000)
    check("prompt names build-3", pg.get_attribute("#hud-prompt", "data-place-id") == "build-3", pg.inner_text("#hud-prompt").replace("\n", " | "))
    check("prompt text", pg.inner_text("#hud-prompt").startswith("E · Read BUILD 3"))
    pg.screenshot(path=f"{OUT}/wp8-prompt.png")
    pose0 = pg.evaluate("__logan.pose()")
    hist0 = pg.evaluate("history.length")
    pg.keyboard.press("e")
    pg.wait_for_selector("#reader iframe", timeout=5000)
    src = pg.get_attribute("#reader iframe", "src")
    check("reader iframe src", src == "archive/builds/build-3.html?embed=1", src)
    check("reader attrs", pg.evaluate("(()=>{const r=document.getElementById('reader');return r.hasAttribute('data-reader')&&r.getAttribute('aria-modal')==='true'&&r.hasAttribute('data-no-game-keys')})()"))
    check("one history entry", pg.evaluate("history.length") == hist0 + 1)
    fr = pg.frame_locator("#reader iframe")
    fr.locator("h1").first.wait_for(timeout=10000)
    check("frame is embed mode", pg.evaluate("document.querySelector('#reader iframe').contentDocument.documentElement.classList.contains('embed')"))
    pg.wait_for_timeout(500)
    pg.screenshot(path=f"{OUT}/wp8-reader.png")
    # follow member -> team build -> bibliography inside the reader (frame links use location.replace)
    def frame_path():
        return pg.evaluate("document.querySelector('#reader iframe').contentWindow.location.pathname + document.querySelector('#reader iframe').contentWindow.location.hash")
    def click_link(sel_js):
        pg.evaluate("(()=>{const d=document.querySelector('#reader iframe').contentDocument;const a=" + sel_js + ";if(!a)throw new Error('no link');a.click()})()")
        pg.wait_for_timeout(800)
    click_link("[...d.querySelectorAll('a[href]')].find(a=>/members\\/[a-z]+\\.html/.test(a.getAttribute('href')))")
    check("member page in frame", "/archive/members/" in frame_path(), frame_path())
    click_link("[...d.querySelectorAll('a[href]')].find(a=>/team\\.html/.test(a.getAttribute('href')))")
    check("team build in frame", "/archive/team.html" in frame_path(), frame_path())
    click_link("[...d.querySelectorAll('a[href]')].find(a=>/cornerstone\\.html/.test(a.getAttribute('href')))")
    check("bibliography in frame", "/archive/cornerstone.html" in frame_path(), frame_path())
    check("frame navigation added no history", pg.evaluate("history.length") == hist0 + 1)
    check("still open, same top URL", pg.evaluate("location.href") == url)
    pg.keyboard.press("Escape")
    pg.wait_for_selector("#reader", state="detached", timeout=5000)
    check("pose unchanged after Esc", pg.evaluate("__logan.pose()") == pose0)
    check("mode back to WALK", pg.evaluate("__logan.mode") == "WALK")
    vis = pg.evaluate("JSON.parse(localStorage.getItem('logan3d.visited')||'[]')")
    check("visited has build-3", "build-3" in vis, vis)
    # Esc from inside the frame (focus in the iframe document) closes too
    pg.keyboard.press("e")
    pg.wait_for_selector("#reader iframe")
    pg.wait_for_timeout(800)
    pg.evaluate("document.querySelector('#reader iframe').contentWindow.focus()")
    pg.keyboard.press("Escape")
    try:
        pg.wait_for_selector("#reader", state="detached", timeout=4000); closed = True
    except Exception: closed = False
    check("Esc with focus inside the frame closes", closed)
    # Back button closes
    pg.keyboard.press("e"); pg.wait_for_selector("#reader iframe")
    pg.go_back(); 
    try:
        pg.wait_for_selector("#reader", state="detached", timeout=4000); closed = True
    except Exception: closed = False
    check("Back closes the reader", closed)
    # reload keeps build-3 lit/visited
    pg.reload()
    pg.wait_for_function("window.__logan && window.__logan.ready === true", timeout=180000)
    pg.click("#entry-card button:visible")
    for _ in range(40):
        if pg.evaluate("__logan.mode") == "WALK": break
        pg.evaluate("__logan.step(0.1)")
    check("visited survives reload", "build-3" in pg.evaluate("JSON.parse(localStorage.getItem('logan3d.visited')||'[]')"))
    check("Locations button after reload", pg.inner_text("#locations-btn").startswith("") and pg.evaluate("!!document.getElementById('locations-btn')"))
    # coming place does not open
    pg.evaluate("__logan.teleport('build-7'); __logan.step(0.2)")
    pg.wait_for_selector("#hud-prompt:not([hidden])", timeout=5000)
    check("build-7 prompt says opens when posted", "Opens when it is posted" in pg.inner_text("#hud-prompt"), pg.inner_text("#hud-prompt").replace("\n", " | "))
    pg.keyboard.press("e")
    pg.wait_for_timeout(500)
    check("build-7 does not open", pg.query_selector("#reader") is None)
    check("toast shown", "Opens when it is posted" in pg.inner_text("#hud-toast"))
    # Skip link visible and unobstructed with the reader open
    pg.evaluate("__logan.teleport('build-3')"); pg.wait_for_timeout(300); pg.keyboard.press("e"); pg.wait_for_selector("#reader iframe")
    top = pg.evaluate("(()=>{const r=document.getElementById('skip').getBoundingClientRect();const e=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return e&&e.id})()")
    check("skip link unobstructed with the reader open", top == "skip", top)
    check("no page errors", not errs, errs[:3])
    b.close()
srv.shutdown()
print("FAILED: " + ", ".join(fails) if fails else "ALL PASS")
sys.exit(1 if fails else 0)
