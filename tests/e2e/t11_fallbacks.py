"""T11 fallbacks: phones, no-WebGL and low-memory machines each end on archive/ with no error; ?force3d=1 overrides;
plain SwiftShader (software GL) is routed to the archive too; prefers-reduced-motion is detected.
Not testable yet (feature absent): no camera bob / instant transitions, pointer-lock-throws click-to-walk fallback."""
import sys
import time
from pathlib import Path
from urllib.parse import urlsplit, parse_qs

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import lib  # noqa: E402
from lib import Checks  # noqa: E402

ID, NAME = "T11", "phone/no-WebGL fallbacks"

NO_WEBGL = """(() => { const g = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (t, ...r) { if (/webgl/i.test(t)) return null; return g.call(this, t, ...r); }; })();"""
LOW_MEM = "Object.defineProperty(navigator, 'deviceMemory', {get: () => 1});"


def lands_on_archive(c, ctx, pg, col, label, why):
    try:
        pg.wait_for_url(lambda u: "/archive/" in u, timeout=10000)
        pg.wait_for_load_state("load")
    except Exception:
        return c.ok(False, f"{label}: was not routed to the archive (stayed on {urlsplit(pg.url).path})")
    u = urlsplit(pg.url)
    c.ok(u.path == urlsplit(ctx.base).path + "archive/index.html", f"{label}: ends on archive/index.html ({u.path})")
    c.ok(parse_qs(u.query).get("why") == [why], f"{label}: reason is why={why} ({u.query})")
    c.ok(pg.locator("h1").count() >= 1 and pg.locator("a[href]").count() > 5, f"{label}: archive page is usable (h1, links)")
    c.ok(not col.problems(), f"{label}: no console/page errors, failed requests or 4xx ({col.problems()[:2]})")


def _state(pg):
    try:
        return pg.evaluate("JSON.stringify({ready: window.__logan && window.__logan.ready, keys: window.__logan ? Object.keys(window.__logan).slice(0, 12) : null, cls: document.documentElement.className})")
    except Exception as e:
        return f"eval failed: {e}"


def ready(c, pg, label, col=None):
    t0 = time.time()
    try:
        lib.wait_ready(pg, timeout=90000)  # was 20 s: SwiftShader boots take 20-40 s on a shared, loaded machine
        c.note(f"{label}: ready after {time.time() - t0:.1f}s")
        return True
    except Exception:
        return c.ok(False, f"{label}: landing did not reach __logan.ready (page at {urlsplit(pg.url).path}; problems={(col.problems()[:5] if col else None)}; state={_state(pg)})") and False


def run(ctx):
    c = Checks(ID, NAME)
    with ctx.playwright() as p:
        b = lib.launch(p, gl=True)
        # iPhone 13 profile (touch, small, mobile UA), real SwiftShader GL
        pg, col = lib.new_page(b, **p.devices["iPhone 13"])
        pg.goto(ctx.base + "index.html")
        lands_on_archive(c, ctx, pg, col, "iPhone 13", "mobile")
        # WebGL stubbed out on a desktop viewport
        pg, col = lib.new_page(b, viewport={"width": 1280, "height": 720})
        pg.add_init_script(NO_WEBGL)
        pg.goto(ctx.base + "index.html")
        lands_on_archive(c, ctx, pg, col, "WebGL stubbed (getContext -> null)", "nowebgl")
        # navigator.deviceMemory = 1
        pg, col = lib.new_page(b, viewport={"width": 1280, "height": 720})
        pg.add_init_script(LOW_MEM)
        pg.goto(ctx.base + "index.html")
        lands_on_archive(c, ctx, pg, col, "deviceMemory=1", "lowmem")
        # plain desktop SwiftShader (software GL) without force3d -> archive
        pg, col = lib.new_page(b, viewport={"width": 1280, "height": 720})
        pg.goto(ctx.base + "index.html")
        lands_on_archive(c, ctx, pg, col, "desktop SwiftShader without force3d", "software")
        # ?archive=1 explicit
        pg, col = lib.new_page(b, viewport={"width": 1280, "height": 720})
        pg.goto(ctx.base + "index.html?archive=1&force3d=0")
        lands_on_archive(c, ctx, pg, col, "?archive=1", "archive")
        # force3d overrides: low memory + force3d stays on the landing and boots
        pg, col = lib.new_page(b, viewport={"width": 1280, "height": 720})
        pg.add_init_script(LOW_MEM)
        pg.goto(ctx.base + "index.html?obs=1&force3d=1")
        ready(c, pg, "force3d + low memory", col)
        c.ok("/archive/" not in pg.url, f"force3d=1 overrides deviceMemory=1 (stays on {urlsplit(pg.url).path})")
        c.ok(not col.problems(), f"force3d + low memory boots clean {col.problems()[:2]}")
        # force3d on the phone profile stays too
        pg, col = lib.new_page(b, **p.devices["iPhone 13"])
        pg.goto(ctx.base + "index.html?obs=1&force3d=1")
        ready(c, pg, "force3d + iPhone 13", col)
        c.ok("/archive/" not in pg.url, "force3d=1 overrides the iPhone 13 routing")
        # prefers-reduced-motion is seen by the gate
        pg, col = lib.new_page(b, viewport={"width": 1280, "height": 720}, reduced_motion="reduce")
        pg.goto(ctx.base + "index.html?obs=1&force3d=1")
        ready(c, pg, "reduced motion", col)
        c.ok(pg.evaluate("window.LOGAN_CAPS && window.LOGAN_CAPS.reducedMotion === true"), "prefers-reduced-motion: reduce is detected (LOGAN_CAPS.reducedMotion)")
        # the skip link and static title exist even when WebGL is stubbed and force3d is on (boot fails softly)
        pg, col = lib.new_page(b, viewport={"width": 1280, "height": 720})
        pg.add_init_script(NO_WEBGL)
        pg.goto(ctx.base + "index.html?force3d=1")
        # the boot guard (BUG-3) retries once with ?_b=, then keeps boot-failed and shows its message; poll through the reload
        failed = False
        for _ in range(40):
            try:
                failed = pg.evaluate("document.documentElement.classList.contains('boot-failed') && /[?&]_b=/.test(location.search)")
            except Exception:  # context torn down by the reload
                failed = False
            if failed:
                break
            pg.wait_for_timeout(250)
        c.ok(pg.locator("a#skip").is_visible(), "WebGL stubbed + force3d: Skip link still visible, page not blank")
        c.ok(failed, "WebGL stubbed + force3d: boot-failed class shows the archive link (after the guard's one retry)")
        c.gap("reduced-motion camera bob / instant transitions and pointer-lock-throws click-to-walk: features not built yet")
        b.close()
    return c
