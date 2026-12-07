"""T31 (P2-04/05/06) Maze Build page inside the real reader: enter the town through the Enter button, walk to build-3, open
it with E, and check the iframe: html.embed, body[data-place=build-3], header hidden, h1 in Alfa Slab One (self-hosted:
no request leaves the site), six chips with the dashed ones last, first card above the fold. Saves a screenshot, then
Escape closes the reader with the mode back to WALK and history.length restored (one history entry).
Also the live no-external-assets check: every archive page and CSS the reader can load stays on this origin.

Run by tests/run.py (ctx.base) or alone:  python3 -P tests/e2e/t31_reader_maze.py [screenshot.png]"""
import sys
from pathlib import Path
from urllib.parse import urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import lib  # noqa: E402
from lib import Checks  # noqa: E402

ID, NAME = "T31", "Maze build page in the reader"
FONT_FILES = 7


def run(ctx):
    c = Checks(ID, NAME)
    out = getattr(ctx, "screenshot", None)
    if out is None:
        d = Path(__file__).resolve().parent.parent / "out" / "t31"
        d.mkdir(parents=True, exist_ok=True)
        out = d / "t31-build-3.png"
    origin = "{0.scheme}://{0.netloc}".format(urlsplit(ctx.base))
    with ctx.playwright() as p:
        b = lib.launch(p, gl=True)
        pg, col = lib.new_page(b, viewport={"width": 1280, "height": 800})
        off = []
        pg.on("request", lambda r: off.append(r.url) if not r.url.startswith(origin) and not r.url.startswith(("data:", "blob:")) else None)
        pg.goto(ctx.base + "index.html?test=1&force3d=1")
        lib.wait_ready(pg)
        pg.click("#entry-card button:visible")
        for _ in range(60):
            if pg.evaluate("__logan.mode") == "WALK":
                break
            pg.evaluate("__logan.step(0.1)")
        c.ok(pg.evaluate("__logan.mode") == "WALK", "Enter reaches WALK")
        pg.evaluate("__logan.teleport('build-3')")
        pg.evaluate("__logan.step(0.2)")
        pg.wait_for_selector("#hud-prompt:not([hidden])", timeout=5000)
        hist0 = pg.evaluate("history.length")
        pg.keyboard.press("e")
        pg.wait_for_selector("#reader iframe", timeout=5000)
        fl = pg.frame_locator("#reader iframe")
        fl.locator("h1").first.wait_for(timeout=15000)
        pg.wait_for_function("""() => { const d = document.querySelector('#reader iframe').contentDocument;
            return d.readyState === 'complete' && d.fonts.status === 'loaded'; }""", timeout=15000)
        pg.wait_for_timeout(400)
        info = pg.evaluate("""() => { const w = document.querySelector('#reader iframe').contentWindow, d = w.document;
            const q = s => d.querySelector(s);
            return { embed: d.documentElement.classList.contains('embed'), place: d.body.dataset.place,
              head: w.getComputedStyle(q('.site-head')).display, font: w.getComputedStyle(q('h1')).fontFamily,
              fontOk: d.fonts.check('1em "Alfa Slab One"'), chips: [...d.querySelectorAll('.contents li')].map(l => l.classList.contains('missing')),
              top: q('.paper').getBoundingClientRect().top, headH: q('.page-head').getBoundingClientRect().height,
              h1: q('h1').textContent, first: q('.paper').id, url: w.location.pathname + w.location.search,
              back: w.getComputedStyle(q('.back-embed')).display }; }""")
        c.ok(info["embed"], "iframe html.embed")
        c.ok(info["place"] == "build-3", f"body[data-place=build-3] ({info['place']})")
        c.ok(info["head"] == "none", ".site-head hidden in the reader")
        c.ok(info["font"].startswith('"Alfa Slab One"') and info["fontOk"], f"h1 in Alfa Slab One, loaded ({info['font'][:40]})")
        c.ok(info["h1"].strip() == "Build 3", "h1 reads Build 3")
        chips = info["chips"]
        c.ok(len(chips) == 6 and chips == sorted(chips) and chips[0] is False, f"6 chips, dashed ones last (none left once every member posted) {chips}")
        c.ok(info["first"] in ("aaron", "ian"), f"first card is a posted paper ({info['first']})")
        # 46rem centred Build column wraps the six name chips onto three rows (was 300 at 72rem); matches test_embed.
        c.ok(info["top"] <= 360 and info["headH"] <= 330, f"first paper top {info['top']:.0f}px, head band {info['headH']:.0f}px")
        c.ok(info["back"] != "none", "embed-only 'Back to the town' link shows")
        c.ok(pg.evaluate("history.length") == hist0 + 1, "reader added exactly one history entry")
        c.ok(not off, f"nothing left the site origin {off[:3]}")
        c.ok(len({u for u in col.urls if u.endswith(".woff2")}) <= FONT_FILES, "at most 7 font files fetched")
        Path(out).parent.mkdir(parents=True, exist_ok=True)
        pg.screenshot(path=str(out))
        c.note(f"screenshot {out}")
        pg.keyboard.press("Escape")
        try:
            pg.wait_for_selector("#reader", state="detached", timeout=5000)
            closed = True
        except Exception:
            closed = False
        c.ok(closed, "Escape closes the reader")
        c.ok(pg.evaluate("__logan.mode") == "WALK", "mode back to WALK")
        c.ok(pg.evaluate("history.length") == hist0 + 1 or pg.evaluate("history.length") == hist0,
             "history entry count settled (one entry from the reader, none from the frame)")
        c.ok(not col.problems(), f"zero console errors / failed requests {col.problems()[:3]}")
        b.close()
    return c


if __name__ == "__main__":
    from contextlib import contextmanager
    from types import SimpleNamespace

    @contextmanager
    def playwright():
        from playwright.sync_api import sync_playwright
        with sync_playwright() as p:
            yield p

    with lib.Site() as site:
        res = run(SimpleNamespace(base=site.base, root=str(lib.ROOT), playwright=playwright,
                                  screenshot=sys.argv[1] if len(sys.argv) > 1 else None))
    print(res.summary())
    sys.exit(0 if res.passed else 1)
