"""T36 M map (WP11 + WP12b): the daytime diorama map, its Places panel, "you are here", the place card and the flights.
Runs under ?test=1 (time moves only through __logan.step), so every timing check is in simulated seconds.

  a. Esc closes the map (the bug hunter's case: on main MAP ignores Esc). Entered through the test hook so the check
     does not depend on the M key: requestMode FLY_UP (+ MAP if the flight does not continue there by itself).
  b. M in WALK opens the map: FLY_UP then MAP, the camera move done within 0.9 s; Places panel lists every place;
     visited ids from this visit show as visited; the "you are here" marker sits on the pose (0.5 m, yaw 0.05 rad).
  c. M again closes it: back in WALK within 0.9 s at the same pose (0.1 m).
  d. Places panel -> card -> "Walk there" flies you to layout.approach(id) and ends in WALK.
  e. A click on a building in the 3D map opens that building's card (raycast through the footprint proxies).
  f. "Read it" opens the reader from the map; Esc returns to MAP; Esc again returns to WALK.
  g. M does nothing on the landing; reduced motion: MAP within 0.2 s, no camera move.
Screenshot of the open map: progress/p2-map.png (when the progress dir exists) or argv[1]/p2-map.png.

Run alone: python3 -P tests/e2e/t36_map.py [outdir]     (in the runner: module run(ctx))."""
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import lib  # noqa: E402
from lib import Checks  # noqa: E402

ID, NAME = "T36", "M map: panel, you are here, card, flights, Esc and M close"
PROGRESS = Path("/Users/jonahherman/Desktop/Michigan/Honors 241 - Westworld/Assignments/Course-wide/Team Portfolio/Logan-3D/progress")
VISITED = ["build-3", "host-ian"]


def steps(pg, n, dt=0.1):
    """n fixed steps; returns the list of distinct modes seen (in order) and the step index each one first appeared."""
    seen = []
    for i in range(n):
        pg.evaluate(f"__logan.step({dt})")
        m = pg.evaluate("__logan.mode")
        if not seen or seen[-1][0] != m:
            seen.append((m, round((i + 1) * dt, 3)))
    return seen


def step_until(pg, mode, limit=30, dt=0.1):
    for i in range(limit):
        if pg.evaluate("__logan.mode") == mode:
            return round(i * dt, 3)
        pg.evaluate(f"__logan.step({dt})")
    return None if pg.evaluate("__logan.mode") != mode else round(limit * dt, 3)


def enter(pg):
    pg.click("#entry-card button:visible")
    return step_until(pg, "WALK", 40) is not None


def map_info(pg):
    return pg.evaluate("""() => {
      const m = document.getElementById('map');
      const panel = document.getElementById('map-panel');
      const btns = panel ? [...panel.querySelectorAll('button[data-place]')] : [];
      return {
        exists: !!m, state: m && m.dataset.state, flight: m && m.dataset.flight,
        here: m ? {x: +m.dataset.hereX, z: +m.dataset.hereZ, yaw: +m.dataset.hereYaw, shown: m.dataset.hereShown === '1'} : null,
        panelVisible: !!panel && !panel.hidden && panel.getBoundingClientRect().width > 0,
        buttons: btns.map(b => ({id: b.dataset.place, visited: b.dataset.visited === '1'})),
      };
    }""")


def card_info(pg):
    return pg.evaluate("""() => {
      const c = document.getElementById('map-card');
      if (!c || c.hidden) return {open: false};
      return {open: true, id: c.dataset.place, title: (c.querySelector('h3') || {}).textContent || '',
              buttons: [...c.querySelectorAll('button')].map(b => b.textContent.trim())};
    }""")


def core(c, b, base, outdir):
    pg, col = lib.new_page(b, viewport={"width": 1280, "height": 800})
    pg.goto(base + "index.html?test=1&force3d=1")
    lib.wait_ready(pg)
    places = pg.evaluate("__logan.places()")
    ids = [p["id"] for p in places]

    pg.wait_for_timeout(300)
    pg.screenshot(path=str(Path(outdir) / "p2-map-landing.png"))
    # g1. M on the landing does nothing
    pg.keyboard.press("m")
    steps(pg, 3)
    c.ok(pg.evaluate("__logan.mode") == "LANDING", "M on the landing keeps LANDING")
    c.ok(enter(pg), "Enter reaches WALK")

    # a. Esc closes the map (fails on main: MAP ignores Esc)
    c.ok(pg.evaluate("__logan.requestMode('FLY_UP')") is True, "WALK -> FLY_UP is legal")
    steps(pg, 12)
    if pg.evaluate("__logan.mode") == "FLY_UP":
        pg.evaluate("__logan.requestMode('MAP')")
    c.ok(pg.evaluate("__logan.mode") == "MAP", f"in MAP before the Esc check ({pg.evaluate('__logan.mode')})")
    pg.keyboard.press("Escape")
    t = step_until(pg, "WALK", 12)
    c.ok(t is not None, f"Esc in MAP returns to WALK (mode now {pg.evaluate('__logan.mode')})")
    if pg.evaluate("__logan.mode") != "WALK":  # main: get back to WALK so the rest still runs
        pg.evaluate("__logan.requestMode('FLY_UP')"); pg.evaluate("__logan.requestMode('WALK')")

    # Record visits through the readers; visit memory is fresh on each page load.
    for pid in VISITED:
        pg.keyboard.press("m"); steps(pg, 9)
        pg.click(f"#map-panel button[data-place='{pid}']")
        pg.click("#map-card button[data-act='read']")
        pg.wait_for_function("__logan.state().readerOpen")
        pg.wait_for_selector("#reader iframe")
        pg.wait_for_function("document.querySelector('#reader iframe').contentDocument.readyState === 'complete'")
        pg.wait_for_timeout(500)
        pg.keyboard.press("Escape")
        pg.wait_for_function("__logan.mode === 'MAP'")
        pg.keyboard.press("Escape"); step_until(pg, "WALK", 12)

    # b. M opens the map
    pose = {"x": 4.0, "z": 60.0, "yaw": 0.6, "pitch": 0}
    pg.evaluate(f"__logan.setPose({{x:{pose['x']}, z:{pose['z']}, yaw:{pose['yaw']}, pitch:0}})")
    steps(pg, 1)
    pg.keyboard.press("m")
    seen = steps(pg, 9)  # 0.9 s
    modes = [m for m, _ in seen]
    c.ok("FLY_UP" in [pg.evaluate("__logan.mode")] + modes or modes[:1] == ["MAP"], f"M leaves WALK through FLY_UP ({seen})")
    c.ok(modes[-1:] == ["MAP"], f"M in WALK reaches MAP within 0.9 s ({seen})")
    info = map_info(pg)
    c.ok(info["exists"] and info["flight"] == "0", f"camera move finished within 0.9 s (flight={info.get('flight')})")
    c.ok(info["panelVisible"], "Places panel visible in MAP")
    got = [x["id"] for x in info["buttons"]]
    c.ok(sorted(got) == sorted(ids), f"Places panel has one button per place ({len(got)} of {len(ids)})")
    vis = {x["id"] for x in info["buttons"] if x["visited"]}
    c.ok(vis == set(pg.evaluate("__logan.state().visited")) == set(VISITED), f"visited ids from this visit marked in the panel ({sorted(vis)})")
    h = info["here"] or {}
    c.ok(h.get("shown") and abs(h.get("x", 1e9) - pose["x"]) <= 0.5 and abs(h.get("z", 1e9) - pose["z"]) <= 0.5
         and abs(h.get("yaw", 1e9) - pose["yaw"]) <= 0.05, f"you-are-here marker on the pose ({h})")
    lbl = pg.evaluate("(() => { const e = document.getElementById('map-here'); if (!e || e.hidden) return null; const r = e.getBoundingClientRect(); return {x: r.left + r.width / 2, y: r.bottom, t: e.textContent}; })()")
    c.ok(lbl is not None and "You are here" in lbl["t"], f"'You are here' label shown ({lbl})")
    pg.wait_for_timeout(400)
    shot_dir = Path(os.environ["T36_SHOT_DIR"]) if os.environ.get("T36_SHOT_DIR") else PROGRESS if PROGRESS.is_dir() else Path(outdir)
    pg.screenshot(path=str(shot_dir / "p2-map.png"))
    c.note(f"screenshot {shot_dir / 'p2-map.png'}")

    # c. closes it, same pose (P3-19: M inside the map now opens the region view, so Esc closes; Esc is the other documented way)
    pg.keyboard.press("Escape")
    seen = steps(pg, 9)
    c.ok(pg.evaluate("__logan.mode") == "WALK", f"Esc in MAP returns to WALK within 0.9 s ({seen})")
    p2 = pg.evaluate("__logan.pose()")
    c.ok(abs(p2["x"] - pose["x"]) <= 0.1 and abs(p2["z"] - pose["z"]) <= 0.1, f"back at the same pose ({p2})")
    c.ok(not map_info(pg)["panelVisible"], "Places panel hidden in WALK")

    # d. panel -> card -> Walk there flies you there
    pg.keyboard.press("m"); steps(pg, 9)
    pg.click("#map-panel button[data-place='build-5']")
    card = card_info(pg)
    c.ok(card["open"] and card.get("id") == "build-5" and "Build 5" in card["title"], f"panel button opens the build-5 card ({card})")
    c.ok("Walk there" in card.get("buttons", []) and "Read it" in card.get("buttons", []), f"card offers Walk there and Read it ({card.get('buttons')})")
    pg.click("#map-card button[data-act='walk']")
    seen = steps(pg, 10)
    ap = next(p["approach"] for p in places if p["id"] == "build-5")
    p3 = pg.evaluate("__logan.pose()")
    c.ok(pg.evaluate("__logan.mode") == "WALK", f"Walk there ends in WALK ({seen})")
    c.ok(abs(p3["x"] - ap["x"]) <= 0.5 and abs(p3["z"] - ap["z"]) <= 0.5, f"Walk there lands at the build-5 approach ({p3} vs {ap})")

    # e. click a building in the 3D map
    pg.keyboard.press("m"); steps(pg, 9)
    pg.evaluate("__logan.step(0)")
    sp = pg.evaluate("__logan.screenPos('build-2')")
    pg.mouse.click(sp["x"], sp["y"])
    card = card_info(pg)
    c.ok(card["open"] and card.get("id") == "build-2", f"clicking build-2 in the 3D map opens its card ({sp}, {card})")
    pg.keyboard.press("Escape")
    c.ok(not card_info(pg)["open"] and pg.evaluate("__logan.mode") == "MAP", "Esc closes the card first, map stays")

    # e2. keyboard: Enter on a panel button opens the card, Esc closes it and focus returns to that button
    pg.focus("#map-panel button[data-place='build-3']")
    pg.keyboard.press("Enter")
    c.ok(card_info(pg)["open"], "Enter on a panel button opens its card")
    pg.keyboard.press("Escape")
    foc = pg.evaluate("(document.activeElement && document.activeElement.dataset && document.activeElement.dataset.place) || (document.activeElement && document.activeElement.id) || document.activeElement.tagName")
    c.ok(not card_info(pg)["open"] and foc == "build-3", f"Esc closes the card and focus returns to the panel button ({foc})")

    # e3. panel text needs >= 4.5:1: a coming place if the town has one (dimmest style), else any place
    ratio = pg.evaluate("""(() => {
      const b = document.querySelector("#map-list button[data-status='coming']") || document.querySelector("#map-list button[data-status]"); if (!b) return null;
      const rgb = (s) => s.match(/[\\d.]+/g).slice(0, 3).map(Number);
      const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
      const L = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
      let bg = null, e = b;
      while (e && !bg) { const m = getComputedStyle(e).backgroundColor; const a = m.match(/[\\d.]+/g); if (a && (a.length < 4 || Number(a[3]) > 0.5)) bg = rgb(m); e = e.parentElement; }
      const f = L(rgb(getComputedStyle(b).color)), g = L(bg || [255, 255, 255]);
      return (Math.max(f, g) + 0.05) / (Math.min(f, g) + 0.05);
    })()""")
    c.ok(ratio is not None and ratio >= 4.5, f"panel place text contrast (coming if any) >= 4.5:1 ({ratio})")

    # f. Read it from the map, Esc back to MAP, Esc to WALK
    pg.click("#map-panel button[data-place='build-1']")
    pg.click("#map-card button[data-act='read']")
    try:  # the reader's Esc lives in the framed page's script, so wait for it to load (as mode_browser.py does)
        pg.wait_for_selector("#reader iframe", timeout=5000)
        pg.wait_for_function("(() => { const f = document.querySelector('#reader iframe'); return !!f && !!f.contentDocument && f.contentDocument.readyState === 'complete' && !!f.contentDocument.querySelector('h1'); })()", timeout=10000)
        pg.wait_for_timeout(500)
    except Exception:
        pass
    c.ok(pg.evaluate("__logan.mode") == "READER", f"Read it opens the reader from MAP ({pg.evaluate('__logan.mode')})")
    pg.keyboard.press("Escape")
    pg.wait_for_timeout(300)
    c.ok(pg.evaluate("__logan.mode") == "MAP", f"Esc in the reader returns to MAP ({pg.evaluate('__logan.mode')})")
    foc = pg.evaluate("document.activeElement && document.activeElement.id")
    c.ok(foc == "map-heading", f"returning from the reader to MAP focuses the Places heading ({foc})")
    pg.keyboard.press("Escape")
    c.ok(step_until(pg, "WALK", 12) is not None, "Esc then returns to WALK")
    c.ok(not col.problems(), f"no console errors ({col.problems()[:3]})")
    pg.context.close()

    # g2. reduced motion
    ctx2 = b.new_context(viewport={"width": 1280, "height": 800}, reduced_motion="reduce")
    pg = ctx2.new_page()
    pg.goto(base + "index.html?test=1&force3d=1")
    lib.wait_ready(pg)
    enter(pg)
    pg.keyboard.press("m")
    seen = steps(pg, 2)
    c.ok(pg.evaluate("__logan.mode") == "MAP" and map_info(pg)["flight"] == "0", f"reduced motion: MAP within 0.2 s, no camera move ({seen})")
    pg.keyboard.press("Escape")
    seen = steps(pg, 2)
    c.ok(pg.evaluate("__logan.mode") == "WALK", f"reduced motion: Esc back to WALK within 0.2 s ({seen})")
    ctx2.close()


def run(ctx):
    c = Checks(ID, NAME)
    with ctx.playwright() as p:
        b = lib.launch(p, gl=True)
        try:
            core(c, b, ctx.base, os.environ.get("TMPDIR", "/tmp"))
        finally:
            b.close()
    return c


if __name__ == "__main__":
    from playwright.sync_api import sync_playwright
    out = sys.argv[1] if len(sys.argv) > 1 else "/tmp"
    c = Checks(ID, NAME)
    root = os.environ.get("T36_ROOT")  # serve another checkout (e.g. an export of main for the fail-before run)
    with (lib.Site(root) if root else lib.Site()) as site, sync_playwright() as p:
        b = lib.launch(p, gl=True)
        try:
            core(c, b, site.base, out)
        except Exception as e:  # report, do not hide
            c.ok(False, f"exception: {type(e).__name__}: {str(e)[:300]}")
        finally:
            b.close()
    for ok, m in c.rows:
        print(("PASS " if ok else "FAIL ") + m)
    for n in c.notes:
        print("note " + n)
    print(c.summary().splitlines()[0])
    sys.exit(0 if c.passed else 1)
