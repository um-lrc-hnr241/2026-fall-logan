"""T57 region map + fast travel (P3-19). Runs under ?test=1 (time moves only through __logan.step).
Run alone: python3 -P tests/e2e/t57_region_map.py [outdir]    (screenshots t57-region.png, t57-arrival.png go to outdir)

  a. M opens the town map; a second M opens the region view (pins for every place and halt, you-are-here); M again returns to the town map.
  b. The Region button does the same.
  c. Unfound pins read "?" and clicking one does nothing; found pins show their name (Sweetwater always).
  d. Clicking a found place pin: fade, WALK, standing at the approach point facing the place, with no camera flight (mode never FLY_UP at the end).
  e. A found halt pin (halt:pariah recorded for this visit) lands on the platform; Esc from the region leaves to WALK at the same pose.
  f. Reduced motion: travel ends in WALK with no map flight, fade only.
  g. Back to town (B) still works after a trip; zero console errors."""
import math
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import lib  # noqa: E402
from lib import Checks  # noqa: E402

ID, NAME = "T57", "Region map: pins, found rule, fast travel, Esc, reduced motion"


def steps(pg, n, dt=0.1):
    for _ in range(n):
        pg.evaluate(f"__logan.step({dt})")


def step_until(pg, fn, limit=40, dt=0.1):
    for _ in range(limit):
        if fn():
            return True
        pg.evaluate(f"__logan.step({dt})")
    return fn()


def mode(pg):
    return pg.evaluate("__logan.mode")


def rs(pg):
    return pg.evaluate("__logan.ext('region.state')()")


def enter_walk(pg):
    pg.click("#entry-card button:visible")
    return step_until(pg, lambda: mode(pg) == "WALK", 40)


def open_map(pg):
    pg.keyboard.press("m")
    return step_until(pg, lambda: mode(pg) == "MAP", 30)


def region_shown(pg):
    return pg.evaluate("(() => { const r = document.getElementById('region'); return !!r && !r.hidden && getComputedStyle(r).display !== 'none'; })()")


def pin(pg, pid):
    return pg.evaluate("(id) => { const b = document.querySelector(`#region [data-pin='${id}']`); return b ? {text: b.textContent, found: b.dataset.found} : null; }", pid)


def find_places(pg):
    """Discover the cemetery and stand on Pariah's platform during this visit."""
    pg.wait_for_function("!!__logan.ext('landmarks.state') && !!__logan.ext('region.state')")
    pg.evaluate("__logan.setPose({x: -70, z: -120, yaw: 0, pitch: 0})")
    steps(pg, 3)
    open_map(pg); pg.keyboard.press("m"); steps(pg, 2)
    stand = next(p["arrive"] for p in rs(pg)["pins"] if p["id"] == "halt:pariah")
    pg.keyboard.press("Escape"); step_until(pg, lambda: mode(pg) == "WALK")
    pg.evaluate("p => __logan.setPose(p)", {**stand, "pitch": 0})
    steps(pg, 3)
    pg.evaluate("__logan.setPose({x: 0, z: 84, yaw: 0, pitch: 0})")
    steps(pg, 3)


def core(c, b, base, outdir, reduced=False):
    ctx = b.new_context(viewport={"width": 1280, "height": 800}, reduced_motion="reduce" if reduced else "no-preference")
    pg = ctx.new_page()
    col = lib.Collector(pg)
    pg.goto(base + "index.html?test=1&force3d=1")
    lib.wait_ready(pg)
    c.ok(enter_walk(pg), "Enter reaches WALK")
    pg.wait_for_function("window.__logan && __logan.ext('region.state')")
    pg.wait_for_function("document.querySelector('#help-btn')")
    find_places(pg)
    steps(pg, 3)
    tag = "reduced: " if reduced else ""

    pg.evaluate("__logan.setPose({x: 20, z: 80, yaw: 0.4, pitch: 0})")
    steps(pg, 2)
    c.ok(open_map(pg), tag + "M opens the town map")
    c.ok(not region_shown(pg), tag + "region view is not shown on the first M")
    pg.keyboard.press("m")
    steps(pg, 1)
    c.ok(region_shown(pg) and mode(pg) == "MAP", tag + "second M opens the region view")
    st = rs(pg)
    ids = [p["id"] for p in st["pins"]]
    c.ok("halt:sweetwater" in ids and "halt:forlorn" in ids and "place:cemetery" in ids and "place:maze-hill" in ids, f"{tag}pins for places and halts ({len(ids)})")
    c.ok(pg.evaluate("document.querySelectorAll('#region [data-pin]').length") == len(ids), tag + "one button per pin")
    c.ok(pg.evaluate("!!document.getElementById('region-here')"), tag + "you-are-here marker present")
    c.ok(pg.evaluate("document.getElementById('region-backdrop').width") == 1024, tag + "one backdrop canvas, no chunk meshes needed")
    c.ok(pin(pg, "place:maze-hill")["text"] == "?" and pin(pg, "place:maze-hill")["found"] == "0", tag + "unfound place shows ?")
    c.ok(pin(pg, "place:cemetery")["found"] == "1" and pin(pg, "place:cemetery")["text"] != "?", tag + "found place shows its name")
    c.ok(pin(pg, "halt:sweetwater")["text"] == "Sweetwater" and pin(pg, "halt:pariah")["found"] == "1" and pin(pg, "halt:mudas")["text"] == "?", tag + "halts: Sweetwater and a stood halt found, others ?")
    steps(pg, 10)  # let the day-rig fade finish before the picture
    c.ok(pg.evaluate("parseFloat(document.getElementById('mode-fade').style.opacity || '0')") < 0.05, tag + "no mode fade left over the region view")
    if not reduced:
        pg.screenshot(path=str(Path(outdir) / "t57-region.png"))
    # unfound pin does nothing
    pg.click("#region [data-pin='place:maze-hill']", force=True)
    steps(pg, 12)
    c.ok(mode(pg) == "MAP" and region_shown(pg) and rs(pg)["travelling"] is None, tag + "clicking an unfound pin does nothing")
    # M returns to the town map, button reopens
    pg.keyboard.press("m")
    steps(pg, 1)
    c.ok(not region_shown(pg) and mode(pg) == "MAP", tag + "M in the region returns to the town map")
    pg.click("#region-btn")
    c.ok(region_shown(pg), tag + "the Region button opens the region view")

    # travel to a found place
    modes = set()
    pg.click("#region [data-pin='place:cemetery']")
    for _ in range(30):
        modes.add(mode(pg))
        pg.evaluate("__logan.step(0.05)")
        if mode(pg) == "WALK" and rs(pg)["travelling"] is None:
            break
    c.ok(mode(pg) == "WALK", f"{tag}found place pin travels, ends in WALK ({sorted(modes)})")
    c.ok(not region_shown(pg), tag + "region view closed after travel")
    steps(pg, 15)
    arr = next(p for p in rs(pg)["pins"] if p["id"] == "place:cemetery")["arrive"]
    pose = pg.evaluate("__logan.pose()")
    c.ok(abs(pose["x"] - arr["x"]) < 0.6 and abs(pose["z"] - arr["z"]) < 0.6, f"{tag}landed at the cemetery approach ({pose['x']:.1f},{pose['z']:.1f} vs {arr['x']:.1f},{arr['z']:.1f})")
    dyaw = math.atan2(math.sin(pose["yaw"] - arr["yaw"]), math.cos(pose["yaw"] - arr["yaw"]))
    c.ok(abs(dyaw) < 0.1, f"{tag}facing the place (yaw off by {dyaw:.3f})")
    c.ok(mode(pg) == "WALK" and pg.evaluate("document.getElementById('region-fade').style.opacity") in ("0", ""), tag + "standing in WALK with the fade gone")
    pg.wait_for_timeout(500)
    if not reduced:
        pg.screenshot(path=str(Path(outdir) / "t57-arrival.png"))
    # halt travel
    open_map(pg); pg.keyboard.press("m"); steps(pg, 1)
    pg.click("#region [data-pin='halt:pariah']")
    step_until(pg, lambda: mode(pg) == "WALK" and rs(pg)["travelling"] is None, 40, 0.05)
    steps(pg, 10)
    arr = next(p for p in rs(pg)["pins"] if p["id"] == "halt:pariah")["arrive"]
    pose = pg.evaluate("__logan.pose()")
    c.ok(mode(pg) == "WALK" and abs(pose["x"] - arr["x"]) < 0.6 and abs(pose["z"] - arr["z"]) < 0.6, f"{tag}halt pin lands on the Pariah platform ({pose['x']:.1f},{pose['z']:.1f})")
    if reduced:
        c.ok("FLY_UP" not in modes, tag + "fade only, no camera flight")

    # Esc from the region leaves to WALK at the same pose
    before = pg.evaluate("__logan.pose()")
    open_map(pg); pg.keyboard.press("m"); steps(pg, 1)
    c.ok(region_shown(pg), tag + "region open for the Esc check")
    pg.keyboard.press("Escape")
    c.ok(step_until(pg, lambda: mode(pg) == "WALK", 30), tag + "Esc in the region returns to WALK")
    after = pg.evaluate("__logan.pose()")
    c.ok(math.hypot(after["x"] - before["x"], after["z"] - before["z"]) < 0.2 and not region_shown(pg), tag + "same pose after Esc")
    # back to town
    pg.keyboard.press("b")
    steps(pg, 2)
    p = pg.evaluate("__logan.pose()")
    c.ok(math.hypot(p["x"] - 0, p["z"] - 23) < 120, tag + f"B back to town still works ({p['x']:.0f},{p['z']:.0f})")
    c.ok(not col.problems(), f"{tag}no console errors ({col.problems()[:3]})")
    ctx.close()


def badge_list(c, b, base, outdir):
    """Narrow phone: a cluster badge opens a list that clears the plate's place pins, shows >= 6 rows, and travels."""
    ctx = b.new_context(viewport={"width": 390, "height": 844})
    pg = ctx.new_page()
    pg.goto(base + "index.html?test=1&force3d=1")
    lib.wait_ready(pg)
    enter_walk(pg)
    find_places(pg)
    pg.wait_for_function("window.__logan && __logan.ext('region.state')")
    steps(pg, 3)
    open_map(pg); pg.keyboard.press("m"); steps(pg, 2)
    badges = pg.evaluate("[...document.querySelectorAll('#region [data-cluster][data-count]')].filter(e => +e.dataset.count >= 6).sort((a, b) => +b.dataset.count - +a.dataset.count).map(e => e.dataset.cluster)")
    c.ok(len(badges) > 0, f"390px: a cluster badge with 6+ people exists ({badges})")
    if not badges:
        ctx.close(); return
    sel = "#region [data-cluster='%s']" % badges[0]
    pg.click(sel); steps(pg, 1)
    pg.screenshot(path=str(Path(outdir) / "t57-badge-list.png"))
    info = pg.evaluate("""() => {
      const l = document.getElementById('region-cluster-list'); if (!l) return null;
      const r = l.getBoundingClientRect(), vh = innerHeight;
      const rows = [...l.querySelectorAll('[data-person]')], pr = l.getBoundingClientRect();
      const vis = rows.filter(e => { const q = e.getBoundingClientRect(); return q.top >= pr.top - 1 && q.bottom <= pr.bottom + 1; }).length;
      const pins = [...document.querySelectorAll('#region [data-pin]')].filter(e => e.dataset.kind !== 'person' && getComputedStyle(e).display !== 'none').map(e => e.getBoundingClientRect());
      const over = pins.filter(q => q.left < r.right && q.right > r.left && q.top < r.bottom && q.bottom > r.top).length;
      const minH = Math.min(...[...l.querySelectorAll('button')].map(e => e.getBoundingClientRect().height));
      const d = document.querySelector('.sound-dock'), dr = d && d.getBoundingClientRect();
      const mute = dr ? (dr.left < r.right && dr.right > r.left && dr.top < r.bottom && dr.bottom > r.top) : null;
      const hx = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      const h = document.getElementById('region-hint'), hr = h && h.getBoundingClientRect(), hs = h ? getComputedStyle(h) : null, hshown = !!h && hs.display !== 'none' && hr.height > 1;
      const g = 6, grow = (q) => ({left: q.left - g, right: q.right + g, top: q.top - g, bottom: q.bottom + g});
      const hint = hshown ? (hx(hr, grow(r)) || (dr ? hx(hr, grow(dr)) : false)) : false;
      const cut = rows.filter(e => { const q = e.getBoundingClientRect(); return q.bottom > pr.top && q.top < pr.bottom && !(q.top >= pr.top - 1 && q.bottom <= pr.bottom + 1); }).length;
      const hd = document.getElementById('region-head'), pl = document.getElementById('region-plate'), more = l.querySelector('[data-more]');
      const gap = (hd && pl) ? pl.getBoundingClientRect().top - hd.getBoundingClientRect().bottom : 999;
      const cue = !!more && getComputedStyle(more).visibility !== 'hidden' && /more/.test(more.textContent);
      return {n: rows.length, vis, over, minH, bottom: r.bottom, vh, mute, hint, cut, gap, cue};
    }""")
    c.ok(info is not None, "390px: tapping the badge opens the list")
    if info:
        c.ok(info["gap"] <= 24, f"390px: plate sits directly under the header while the sheet is open (gap {info['gap']:.0f}px)")
        c.ok(info["vis"] >= 8 or info["cue"] or info["vis"] >= info["n"], f"390px: 8+ rows visible or a visible more cue ({info['vis']} of {info['n']}, cue={info['cue']})")
        c.ok(info["over"] == 0, f"390px: list does not overlap the plate's place pins ({info['over']} overlap)")
        c.ok(info["vis"] >= min(6, info["n"]), f"390px: at least 6 rows visible without scrolling ({info['vis']} of {info['n']})")
        c.ok(info["minH"] >= 40 and info["bottom"] <= info["vh"], f"390px: every button >= 40px tall ({info['minH']:.0f}) and the list is on screen")
        c.ok(info["hint"] is False, f"390px: help text keeps a 6px gap from the sheet and Mute (hint overlap={info['hint']})")
        c.ok(info["cut"] == 0, f"390px: no person row is cut by the sheet edge ({info['cut']} cut)")
        c.ok(info["mute"] is False, f"390px: list does not intersect the Mute button (overlap={info['mute']})")
    pg.click(sel); steps(pg, 1)
    c.ok(pg.evaluate("document.getElementById('region-plate').style.marginTop") == "", "390px: closing the sheet restores the plate's normal layout")
    c.ok(pg.evaluate("!document.getElementById('region-cluster-list')"), "390px: tapping the same badge again closes the list")
    pg.click(sel); steps(pg, 1)
    pg.keyboard.press("Escape"); steps(pg, 1)
    c.ok(pg.evaluate("!document.getElementById('region-cluster-list')") and region_shown(pg), "390px: Esc closes the list and stays on the region map")
    pg.click(sel); steps(pg, 1)
    pg.click("#region-cluster-list [data-person]")
    c.ok(step_until(pg, lambda: mode(pg) == "WALK" and rs(pg)["travelling"] is None, 60, 0.05), "390px: tapping a row travels (mode back to WALK)")
    ctx.close()


def run(ctx):
    c = Checks(ID, NAME)
    with ctx.playwright() as p:
        b = lib.launch(p, gl=True)
        try:
            core(c, b, ctx.base, os.environ.get("TMPDIR", "/tmp"))
            core(c, b, ctx.base, os.environ.get("TMPDIR", "/tmp"), reduced=True)
            badge_list(c, b, ctx.base, os.environ.get("TMPDIR", "/tmp"))
        finally:
            b.close()
    return c


if __name__ == "__main__":
    from playwright.sync_api import sync_playwright
    out = sys.argv[1] if len(sys.argv) > 1 else "/tmp"
    os.makedirs(out, exist_ok=True)
    c = Checks(ID, NAME)
    with lib.Site() as site, sync_playwright() as p:
        b = lib.launch(p, gl=True)
        try:
            core(c, b, site.base, out)
            core(c, b, site.base, out, reduced=True)
            badge_list(c, b, site.base, out)
        except Exception as e:
            c.ok(False, f"exception: {type(e).__name__}: {str(e)[:300]}")
        finally:
            b.close()
    for ok, m in c.rows:
        print(("PASS " if ok else "FAIL ") + m)
    print(c.summary().splitlines()[0])
    sys.exit(0 if c.passed else 1)
