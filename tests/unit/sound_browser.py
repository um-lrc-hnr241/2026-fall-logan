#!/usr/bin/env python3 -P
"""WP10 browser checks: T14s (stub audio, ?test=1&force3d=1), T14r (real audio, ?obs=1&force3d=1, default autoplay
policy, fresh contexts, real mouse click on Enter), entry card, Tab order, mute persistence, archive resume, embed silence.
Run: python3 -P tests/unit/sound_browser.py [--shot /tmp/wp10-entry.png]
Audio never reaches the speakers (--mute-audio); the autoplay policy flag is NOT overridden. Exit 0 = all passed."""
import functools, http.server, os, socketserver, sys, threading, time
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SHOT = sys.argv[sys.argv.index("--shot") + 1] if "--shot" in sys.argv else "/tmp/wp10-entry.png"
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--mute-audio"]

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=ROOT))
srv.daemon_threads = True
base = f"http://127.0.0.1:{srv.server_address[1]}"
threading.Thread(target=srv.serve_forever, daemon=True).start()

fails = []
def check(ok, msg):
    print(("PASS " if ok else "FAIL ") + msg, flush=True)
    if not ok: fails.append(msg)

def watch(pg, mp3):
    errs = []
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("request", lambda r: mp3.append(r.url) if r.url.endswith("main-title.mp3") else None)
    return errs

def wait_until(pg, expr, timeout=8000):
    try:
        pg.wait_for_function(expr, timeout=timeout)
        return True
    except Exception:
        return False

def music(pg): return pg.evaluate("window.__music && window.__music()")
def center(pg, sel):
    b = pg.locator(sel).bounding_box()
    return b["x"] + b["width"] / 2, b["y"] + b["height"] / 2

with sync_playwright() as p:
    b = p.chromium.launch(args=ARGS)

    # ---------- T14s: stub audio ----------
    ctx = b.new_context(viewport={"width": 1440, "height": 900})
    pg = ctx.new_page(); mp3 = []; errs = watch(pg, mp3)
    pg.goto(base + "/index.html?test=1&force3d=1")
    pg.wait_for_function("window.__logan && window.__logan.ready === true", timeout=120000)
    check(not errs, f"T14s: ready, zero console errors {errs[:3]}")
    m = music(pg)
    check(m and m["playing"] is False and m["loaded"] is False and m["state"] == "none" and m["stub"] is True, f"T14s: silent before any gesture {m}")
    check(pg.locator(".entry-card").is_visible() and pg.locator(".entry-card button").inner_text() == "Enter the town", "entry card visible with Enter the town")
    check(pg.locator(".entry-card h2").inner_text().strip() == "Team Logan", "card title is the team name from town.json")
    check(pg.locator(".entry-card p").inner_text().startswith("Sound on"), "card note says Sound on")
    check(pg.evaluate("document.activeElement === document.body"), "nothing autofocused on landing")
    pg.screenshot(path=SHOT)
    # tab order: Skip, Enter, dock
    order = []
    for _ in range(3):
        pg.keyboard.press("Tab")
        order.append(pg.evaluate("document.activeElement.id || document.activeElement.textContent.trim()"))
    check(order == ["skip", "Enter the town", "Mute"], f"Tab order Skip, Enter, Mute: {order}")
    check(music(pg)["state"] == "none", "Tab keys alone do not start music")
    # Skip click must not start music (stop the navigation itself)
    pg.evaluate("document.getElementById('skip').addEventListener('click', e => e.preventDefault())")
    pg.click("#skip")
    pg.wait_for_timeout(300)
    check(music(pg)["state"] == "none" and not mp3, "Skip click does not start music or fetch the mp3")
    pg.click(".sound-dock button")  # Mute from the dock (a dock click is not a music gesture)
    m = music(pg)
    check(m["muted"] is True and m["state"] == "none" and not mp3, f"dock Mute before any gesture: muted, no audio {m}")
    pg.click(".sound-dock button")  # Unmute: explicit ask, starts
    check(wait_until(pg, "window.__music().playing === true"), "dock Unmute starts (stub)")
    pg.click(".sound-dock button")
    check(pg.evaluate("localStorage.getItem('logan3d.music')") == '"off"' and music(pg)["playing"] is False, "mute stored in logan3d.music, stopped")
    check(pg.locator(".entry-card p").inner_text() == "Sound off", "card note flips to Sound off")
    pg.reload()
    pg.wait_for_function("window.__logan && window.__logan.ready === true", timeout=120000)
    check(music(pg)["muted"] is True and pg.locator(".entry-card p").inner_text() == "Sound off", "mute survives reload; card says Sound off")
    pg.mouse.click(700, 300)
    pg.wait_for_timeout(300)
    check(music(pg)["state"] == "none", "muted: a click does not start music")
    ctx.close()

    ctx = b.new_context(viewport={"width": 1440, "height": 900})
    pg = ctx.new_page(); mp3 = []; errs = watch(pg, mp3)
    pg.goto(base + "/index.html?test=1&force3d=1")
    pg.wait_for_function("window.__logan && window.__logan.ready === true", timeout=120000)
    pg.mouse.click(700, 300)
    check(wait_until(pg, "window.__music().playing === true && window.__music().loaded === true"), "T14s: first canvas click starts (stub)")
    p1 = music(pg)["position"]; pg.wait_for_timeout(700); p2 = music(pg)["position"]
    check(p2 > p1, f"T14s: stub position advances {p1} -> {p2}")
    check(not mp3, "T14s: stub never fetches the mp3")
    check(pg.evaluate("sessionStorage.getItem('logan3d.music.playing')") == "1", "session playing flag set")
    pg.click(".entry-card button")
    check(wait_until(pg, "window.__logan.mode === 'FLY_IN'"), "Enter requests FLY_IN")
    check(pg.locator(".entry-card").is_hidden(), "card hidden after Enter")
    check(pg.locator("#skip").is_visible() and pg.locator(".sound-dock button").is_visible(), "Skip and dock still visible after Enter")
    check(not errs, f"T14s: no console errors {errs[:3]}")
    ctx.close()

    # ---------- T14r: real audio ----------
    ctx = b.new_context(viewport={"width": 1440, "height": 900})
    pg = ctx.new_page(); mp3 = []; errs = watch(pg, mp3)
    pg.goto(base + "/index.html?obs=1&force3d=1")
    pg.wait_for_function("window.__logan && window.__logan.ready === true", timeout=120000)
    pg.wait_for_timeout(1500)
    m = music(pg)
    check(not mp3 and m["state"] == "none" and m["stub"] is False, f"T14r: no mp3 request and no audio context before a gesture {m}")
    x, y = center(pg, ".entry-card button")
    pg.mouse.move(x, y); pg.mouse.down(); pg.mouse.up()  # real click on Enter
    ok = wait_until(pg, "window.__music().playing === true", 15000)
    check(ok, f"T14r: __music().playing true within 15 s of a real click on Enter {music(pg)}")
    a = music(pg)["position"]; pg.wait_for_timeout(1500); c = music(pg)["position"]
    check(c > a, f"T14r: position advances {a} -> {c}")
    check(len(mp3) == 1, f"T14r: mp3 fetched once, only after the gesture {len(mp3)}")
    check(pg.evaluate("window.__logan.mode") in ("FLY_IN", "WALK"), "T14r: Enter left LANDING (FLY_IN, or WALK once the real-time fade is done)")
    pos_before = music(pg)["position"]
    pg.click(".sound-dock button")
    check(music(pg)["muted"] is True and pg.evaluate("localStorage.getItem('logan3d.music')") == '"off"', "T14r: mute click persists logan3d.music")
    pg.reload()
    pg.wait_for_function("window.__logan && window.__logan.ready === true", timeout=120000)
    m = music(pg)
    check(m["muted"] is True and m["playing"] is False and pg.locator(".entry-card p").inner_text() == "Sound off", f"T14r: mute persists across reload {m}")
    # unmute from dock, then archive resume
    pg.click(".sound-dock button")
    check(wait_until(pg, "window.__music().playing === true", 15000), "T14r: Unmute restarts music")
    pg.wait_for_timeout(1200)
    saved = music(pg)["position"]
    pg.goto(base + "/archive/index.html?obs=1")
    pg.wait_for_timeout(800)
    m = music(pg)
    check(m is not None and m["playing"] is False, f"archive: silent until the first click {m}")
    pg.mouse.click(300, 300)
    ok = wait_until(pg, "window.__music().playing === true", 15000)
    m = music(pg)
    check(ok and m["position"] >= saved - 0.5, f"archive: first click resumes at the saved position ({saved} -> {m['position']})")
    a = m["position"]; pg.wait_for_timeout(1200)
    check(music(pg)["position"] > a, "archive: position advances")
    pg.click(".sound-dock button")
    check(music(pg)["muted"] is True and music(pg)["playing"] is False and pg.evaluate("localStorage.getItem('logan3d.music')") == '"off"', "archive: dock mutes and persists")
    pg.goto(base + "/archive/team.html?obs=1")
    pg.mouse.click(300, 300); pg.wait_for_timeout(800)
    check(music(pg)["muted"] is True and music(pg)["playing"] is False, "archive: muted stays silent on the next page")
    check(not errs, f"T14r: no console errors {errs[:3]}")
    ctx.close()

    # archive: Skip-visitor (never played) stays silent; embed never plays
    ctx = b.new_context(viewport={"width": 1280, "height": 800})
    pg = ctx.new_page(); mp3 = []; errs = watch(pg, mp3)
    pg.goto(base + "/archive/index.html?obs=1")
    pg.mouse.click(300, 300); pg.wait_for_timeout(800)
    check(music(pg)["playing"] is False and not mp3, "archive: a Skip visitor (not playing) gets silence on click")
    pg.goto(base + "/archive/index.html?embed=1&obs=1")
    pg.evaluate("sessionStorage.setItem('logan3d.music.playing','1')")
    pg.reload(); pg.mouse.click(300, 300); pg.wait_for_timeout(800)
    check(pg.evaluate("window.__music === undefined") and not mp3 and pg.locator(".sound-dock").count() == 0, "archive embed: no audio, no dock, no mp3 request")
    ctx.close()
    b.close()

print("FAILED: " + "; ".join(fails) if fails else "ALL PASSED")
sys.exit(1 if fails else 0)
