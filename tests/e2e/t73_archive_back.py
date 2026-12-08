"""T73 Back to the town from a framed archive page (class gallery iframe) returns to where the visitor was walking.

The town runs inside an iframe (like um-lrc-hnr241.github.io/group-sites-gallery/), the player walks away from the start (Build 3),
the frame goes to an archive page, and "Back to the town" (top and bottom link) must land back in WALK at that spot, not on the
landing card. Also: the top link is visible in embed, the plain href stays ../index.html with no saved pose (JS-off / direct visit),
and the reader (?embed=1) still posts logan:close.

Run by tests/run.py or alone:  python3 -P tests/e2e/t73_archive_back.py [out_dir] [root]"""
import math
import sys
from pathlib import Path
from urllib.parse import urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import lib  # noqa: E402
from lib import Checks  # noqa: E402

ID, NAME = "T73", "Back to the town resumes the walk position"

PARENT = """<!doctype html><title>gallery</title><body style="margin:0"><script>
window.msgs = []; addEventListener('message', e => msgs.push(e.data));
const f = document.createElement('iframe'); f.id = 'f'; f.width = 1200; f.height = 760; f.style.border = 0; f.src = %r; document.body.appendChild(f);
</script></body>"""


def sub(pg, part):
    return next((f for f in pg.frames if f != pg.main_frame and part in f.url), None)


def wait_frame(pg, part, ready=None, tries=300):
    for _ in range(tries):
        f = sub(pg, part)
        if f:
            try:
                if ready is None and f.evaluate("document.readyState") == "complete":
                    return f
                if ready and f.evaluate(ready):
                    return f
            except Exception:
                pass
        pg.wait_for_timeout(100)
    return None


def step_until(f, mode, n=60):
    for _ in range(n):
        if f.evaluate("__logan.mode") == mode:
            return True
        f.evaluate("__logan.step(0.1)")
    return f.evaluate("__logan.mode") == mode


def run(ctx):
    c = Checks(ID, NAME)
    out = Path(getattr(ctx, "outdir", None) or Path(__file__).resolve().parent.parent / "out" / "t73")
    out.mkdir(parents=True, exist_ok=True)
    tag = getattr(ctx, "tag", "after")
    origin = "{0.scheme}://{0.netloc}".format(urlsplit(ctx.base))
    with ctx.playwright() as p:
        b = lib.launch(p, gl=True)
        pg, col = lib.new_page(b, viewport={"width": 1200, "height": 760})
        pg.route(origin + "/gallery.html", lambda r: r.fulfill(status=200, content_type="text/html", body=PARENT % (ctx.base + "index.html?test=1&force3d=1")))
        # headless SwiftShader is "software GL": the gate would bounce the town to the archive. A real browser has WebGL, so the
        # route adds the test flags to every town load, whatever link led there (the query the link carries is kept).
        def town(route):
            u = route.request.url
            if "force3d=1" in u:
                return route.fallback()
            route.fulfill(status=302, headers={"Location": u + ("&" if "?" in u else "?") + "test=1&force3d=1"})
        pg.route(origin + "/**/index.html*", lambda r: town(r) if "/archive/" not in r.request.url else r.fallback())
        pg.goto(origin + "/gallery.html")
        f = wait_frame(pg, "/index.html", "window.__logan && window.__logan.ready === true")
        c.ok(f is not None, "town loads in the gallery iframe")
        f.click("#entry-card button:visible")
        c.ok(step_until(f, "WALK"), "Enter reaches WALK")
        spawn = f.evaluate("__logan.pose()")
        f.evaluate("__logan.teleport('build-3')")
        f.evaluate("for (let i = 0; i < 12; i++) __logan.step(0.1)")
        left = f.evaluate("__logan.pose()")
        c.ok(math.hypot(left["x"] - spawn["x"], left["z"] - spawn["z"]) > 20, f"player is away from the start {left}")
        # leave the town for an archive page inside the same frame (what the skip link / the no-WebGL redirect does)
        f.evaluate("location.href = %r" % (ctx.base + "archive/index.html"))
        a = wait_frame(pg, "/archive/index.html")
        c.ok(a is not None, "archive page loads in the frame")
        c.ok(a.evaluate("document.documentElement.classList.contains('embed')"), "framed page is html.embed")
        top = a.evaluate("""() => { const l = document.querySelector('p.back-top a.back-town'); if (!l) return null;
            const r = l.getBoundingClientRect(), h = getComputedStyle(document.querySelector('.site-head')).display;
            return { top: r.top, shown: r.width > 0 && r.height > 0, head: h, href: l.getAttribute('href') }; }""")
        c.ok(top and top["shown"] and top["head"] == "none" and top["top"] < 120, f"Back to the town link at the top of the page {top}")
        pg.screenshot(path=str(out / f"{tag}-archive.png"))
        a.click("p.back-top a.back-town" if top else ".back-embed a.back-town")
        f = wait_frame(pg, "/index.html", "window.__logan && window.__logan.ready === true")
        c.ok(f is not None, "town reloads in the frame")
        if f:
            pg.wait_for_timeout(1500)  # the resume module loads right after ready; give it a moment to leave the landing
            if f.evaluate("__logan.mode") == "LANDING":
                c.ok(False, "town came back at the landing card (start of the town), not where the visitor was")
                pg.screenshot(path=str(out / f"{tag}-after-back.png"))
            else:
                step_until(f, "WALK")
                for _ in range(5):
                    f.evaluate("__logan.step(0.1)")
                back = f.evaluate("__logan.pose()")
                d = math.hypot(back["x"] - left["x"], back["z"] - left["z"])
                c.ok(f.evaluate("__logan.mode") == "WALK" and d < 3, f"back in WALK within 3 of where they left (off by {d:.1f})")
                pg.screenshot(path=str(out / f"{tag}-after-back.png"))
        # bottom link, same destination
        a2 = None
        f.evaluate("location.href = %r" % (ctx.base + "archive/index.html"))
        a2 = wait_frame(pg, "/archive/index.html")
        hrefs = a2.evaluate("[...document.querySelectorAll('a.back-town')].map(a => a.getAttribute('href'))")
        c.ok(len(hrefs) >= 3 and len({h for h in hrefs}) == 1, f"all Back to the town links share one destination {hrefs}")
        b.close()

        # JS-off / direct visit: no saved pose, plain href
        pg2, _ = lib.new_page(lib.launch(p, gl=False), viewport={"width": 1200, "height": 760})
        pg2.goto(ctx.base + "archive/index.html")
        hrefs = pg2.evaluate("[...document.querySelectorAll('a.back-town')].map(a => a.getAttribute('href'))")
        c.ok(hrefs and all(h == "../index.html" for h in hrefs), f"direct visit keeps plain ../index.html {hrefs}")
        c.ok(pg2.evaluate("(() => { const e = document.querySelector('p.back-top'); return e ? getComputedStyle(e).display : 'missing'; })()") == "none", "top link hidden outside embed (header shows it)")
        pg2.close()

        # reader contract unchanged
        b3 = lib.launch(p, gl=False)
        pg3, _ = lib.new_page(b3, viewport={"width": 1200, "height": 760})
        pg3.route(origin + "/gallery.html", lambda r: r.fulfill(status=200, content_type="text/html", body=PARENT % (ctx.base + "archive/index.html?embed=1")))
        pg3.goto(origin + "/gallery.html")
        r = wait_frame(pg3, "/archive/index.html")
        r.click("p.back-top a.back-town" if r.query_selector("p.back-top") else ".back-embed a.back-town")
        pg3.wait_for_timeout(400)
        c.ok(pg3.evaluate("msgs") == ["logan:close"], "reader top link posts logan:close")
        b3.close()
    return c


if __name__ == "__main__":
    from contextlib import contextmanager
    from types import SimpleNamespace

    @contextmanager
    def playwright():
        from playwright.sync_api import sync_playwright
        with sync_playwright() as p:
            yield p

    outdir = sys.argv[1] if len(sys.argv) > 1 else None
    root = sys.argv[2] if len(sys.argv) > 2 else str(lib.ROOT)
    tag = sys.argv[3] if len(sys.argv) > 3 else "after"
    with lib.Site(root) as site:
        res = run(SimpleNamespace(base=site.base, root=root, playwright=playwright, outdir=outdir, tag=tag))
    print(res.summary())
    sys.exit(0 if res.passed else 1)
