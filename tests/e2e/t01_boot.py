"""T01 boot: landing reaches window.__logan.ready on SwiftShader (force3d=1, obs=1) with zero console errors, page
errors, failed requests or responses >= 400; hooks are read-only under obs=1; the archive pages boot clean too.
(The 'town' half - WALK after Enter - is not buildable to test yet: there is no mode request hook; reported as a gap.)"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import lib  # noqa: E402
from lib import Checks  # noqa: E402

ID, NAME = "T01", "boot"


def run(ctx):
    c = Checks(ID, NAME)
    with ctx.playwright() as p:
        b = lib.launch(p, gl=True)
        pg, col = lib.new_page(b, viewport={"width": 1280, "height": 720})
        pg.goto(ctx.base + "index.html?obs=1&force3d=1")
        try:
            lib.wait_ready(pg, timeout=40000)
            c.ok(True, "landing reaches __logan.ready")
        except Exception as e:
            c.ok(False, f"landing never reached __logan.ready: {str(e)[:120]}")
            c.ok(False, f"problems at timeout: {col.problems()[:3]}")
            b.close()
            return c
        pg.wait_for_timeout(500)
        c.ok(pg.url.split("?")[0].endswith("index.html") or pg.url.split("?")[0].endswith("/"), f"stayed on the landing page ({pg.url})")
        c.ok(not col.problems(), f"zero console errors / page errors / failed requests / 4xx-5xx on landing {col.problems()[:3]}")
        info = pg.evaluate("""() => ({mode: __logan.mode, places: __logan.places().length,
            canvas: !!document.getElementById('view') && document.getElementById('view').width > 0,
            ro: (() => { try { __logan.ready = false; } catch (e) {} return __logan.ready; })(),
            mut: ['step','setPose','teleport'].filter(k => k in __logan)})""")
        c.ok(info["mode"] == "LANDING", f"mode is LANDING ({info['mode']})")
        c.ok(info["places"] >= 17, f"__logan.places() lists the town ({info['places']})")
        c.ok(info["canvas"], "canvas has a size")
        c.ok(info["ro"] is True and info["mut"] == [], f"obs=1 hooks are read-only, no mutators ({info['mut']})")
        c.ok(pg.evaluate("document.documentElement.classList.contains('ready') && !document.documentElement.classList.contains('boot-failed')"), "html.ready set, boot-failed not set")
        # test=1 hooks exist and ready too
        pg2, col2 = lib.new_page(b, viewport={"width": 1280, "height": 720})
        pg2.goto(ctx.base + "index.html?test=1&force3d=1")
        lib.wait_ready(pg2, timeout=40000)
        c.ok(pg2.evaluate("['step','setPose','teleport'].every(k => typeof __logan[k] === 'function')"), "test=1 exposes step/setPose/teleport")
        c.ok(not col2.problems(), f"zero errors with test=1 {col2.problems()[:3]}")
        # the archive boots clean
        pg3, col3 = lib.new_page(b)
        for rel in ("archive/index.html", "archive/team.html", "archive/members/ian.html", "archive/builds/build-1.html", "archive/cornerstone.html", "archive/dreams.html"):
            pg3.goto(ctx.base + rel)
            pg3.wait_for_load_state("load")
            c.ok(pg3.locator("h1").count() >= 1, f"{rel} renders an h1")
        c.ok(not col3.problems(), f"zero errors across archive pages {col3.problems()[:3]}")
        c.gap("town half of T01 (Enter -> WALK ready) not testable yet: no mode transition exists")
        b.close()
    return c
