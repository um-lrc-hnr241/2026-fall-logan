"""T66 the music keeps playing between the town and the archive. Run: heavy python3 -P tests/e2e/t66_music_archive.py [outdir]
Real audio (no ?test=1), Chromium with --autoplay-policy=no-user-gesture-required. Unmuted: enter the town, wait for the music, click
"Skip to the archive": the archive page must be playing at (about) the position it left; another archive page: still playing, not
restarted; "Back to the town": playing, not restarted. Muted: skipping to the archive stays muted and silent. Prints PASS/FAIL per check
and a line of numbers (positions in seconds) per step; exit 1 on any FAIL."""
import sys, os, json
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import lib
from playwright.sync_api import sync_playwright

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(lib.ROOT, "out", "t66")
os.makedirs(OUT, exist_ok=True)
fails = []
def check(name, ok, extra=""):
    print(("PASS " if ok else "FAIL ") + name + (" " + str(extra) if extra != "" else ""), flush=True)
    if not ok: fails.append(name)

TOL = 1.5  # a navigation may cut the audio for a moment; the track must resume within this many seconds of where it left
def mus(pg):
    try: return pg.evaluate("window.__music ? window.__music() : null")
    except Exception: return None
def wait_playing(pg, ms=15000):
    for _ in range(ms // 250):
        m = mus(pg)
        if m and m["playing"]: return m
        pg.wait_for_timeout(250)
    return mus(pg)
def pos_ok(before, after):
    # looped track: compare modulo nothing special; the after position must not be earlier than before (minus tolerance) unless it wrapped
    return after is not None and after["position"] >= before["position"] - 0.2 and after["position"] - before["position"] < 20

with lib.Site() as site, sync_playwright() as p:
    b = p.chromium.launch(args=lib.GL_ARGS + ["--autoplay-policy=no-user-gesture-required"])
    def start(muted):
        pg, col = lib.new_page(b, viewport={"width": 1280, "height": 800})
        pg.goto(site.base + "index.html?force3d=1&quality=low&obs=1")
        lib.wait_ready(pg)
        if pg.evaluate("__logan.mode") == "LANDING": pg.click("#entry-card button:visible")
        return pg
    # ---- unmuted
    pg = start(False)
    m0 = wait_playing(pg)
    check("town: music playing after entering", bool(m0 and m0["playing"]), m0)
    pg.wait_for_timeout(2500)
    before = mus(pg)
    pg.click("#skip")
    pg.wait_for_url("**/archive/index.html**")
    a1 = wait_playing(pg)
    print("numbers town->archive", json.dumps({"before": before, "after": a1}), flush=True)
    check("archive: playing after Skip", bool(a1 and a1["playing"]), a1)
    check("archive: position not restarted (>= position left, within tolerance)", bool(a1 and before and pos_ok(before, a1) and a1["position"] - before["position"] <= TOL + 6), (before or {}).get("position"))
    check("archive: Mute button shows Mute", pg.inner_text(".sound-dock button").strip() == "Mute")
    pg.screenshot(path=os.path.join(OUT, "archive.png"))
    pg.wait_for_timeout(1500)
    before = mus(pg)
    pg.click("a.path-card[href='dreams.html']")
    pg.wait_for_url("**/archive/dreams.html**")
    a2 = wait_playing(pg)
    print("numbers archive->dreams", json.dumps({"before": before, "after": a2}), flush=True)
    check("second archive page: still playing, not restarted", bool(a2 and a2["playing"] and pos_ok(before, a2)), a2)
    pg.wait_for_timeout(1500)
    before = mus(pg)
    pg.click("a.back-town >> nth=0")
    pg.wait_for_url("**/team-logan-3d/index.html**")
    pg.wait_for_function("window.__music && window.__music()", timeout=60000)
    t1 = wait_playing(pg)
    print("numbers archive->town", json.dumps({"before": before, "after": t1}), flush=True)
    check("back in the town: still playing, not restarted", bool(t1 and t1["playing"] and pos_ok(before, t1)), t1)
    # ---- muted (a visitor whose Mute choice is remembered: set it with the dock, reload, press Skip on the landing)
    pg.click(".sound-dock button")
    pg.wait_for_timeout(500)
    check("town: muted by the dock", bool(mus(pg)["muted"]) and not mus(pg)["playing"], mus(pg))
    pg.goto(site.base + "index.html?force3d=1&quality=low&obs=1"); lib.wait_ready(pg)
    check("town after reload: still muted and silent", bool(mus(pg)["muted"]) and not mus(pg)["playing"], mus(pg))
    pg.click("#skip")
    pg.wait_for_url("**/archive/index.html**")
    pg.wait_for_timeout(2500)
    a3 = mus(pg)
    print("numbers muted town->archive", json.dumps(a3), flush=True)
    check("archive after mute: still muted and silent", bool(a3 and a3["muted"] and not a3["playing"]), a3)
    check("archive after mute: button shows Unmute", pg.inner_text(".sound-dock button").strip() == "Unmute")
    pg.click("a.path-card[href='dreams.html']")
    pg.wait_for_url("**/archive/dreams.html**")
    pg.wait_for_timeout(1500)
    a4 = mus(pg)
    check("next archive page after mute: still muted and silent", bool(a4 and a4["muted"] and not a4["playing"]), a4)
    # ---- fresh visit: no sound before any interaction
    pg2, _ = lib.new_page(b, viewport={"width": 1280, "height": 800})
    pg2.goto(site.base + "index.html?force3d=1&quality=low&obs=1"); lib.wait_ready(pg2); pg2.wait_for_timeout(2500)
    f = mus(pg2)
    check("fresh visit: nothing plays before the first interaction", bool(f) and not f["playing"], f)
    b.close()

print("FAILS: " + (", ".join(fails) if fails else "none"), flush=True)
sys.exit(1 if fails else 0)
