"""T02 skip link: 'Skip to the archive' is visible, inside the viewport, unobstructed (elementFromPoint at its centre
hits it), the FIRST Tab stop, resolves to archive/index.html (HTTP 200) and activating it really navigates there.
Checked at desktop and a narrow viewport, with JS on and JS off, on the LANDING; other modes (town, map, reader) are
visited only if they can be entered (they cannot yet: reported as gap)."""
import sys
from pathlib import Path
from urllib.parse import urljoin

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import lib  # noqa: E402
from lib import Checks  # noqa: E402

ID, NAME = "T02", "skip link visible in every mode"

PROBE = """() => {
  const a = document.querySelector('a[data-skip], a#skip');
  if (!a) return {found: false};
  const r = a.getBoundingClientRect(), cs = getComputedStyle(a);
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const top = document.elementFromPoint(cx, cy);
  return {found: true, text: a.textContent.trim(), href: a.getAttribute('href'), abs: a.href,
    w: r.width, h: r.height, inView: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
    vis: cs.visibility === 'visible' && cs.display !== 'none' && parseFloat(cs.opacity) > 0.5,
    hit: !!top && (top === a || a.contains(top)), hitTag: top ? top.tagName + '#' + top.id : null};
}"""


def check_state(c, pg, ctx, label):
    s = pg.evaluate(PROBE)
    if not c.ok(s.get("found"), f"{label}: a skip link exists"):
        return
    c.ok("skip to the archive" in s["text"].lower(), f"{label}: text is 'Skip to the archive' ({s['text']!r})")
    c.ok(s["vis"] and s["w"] > 20 and s["h"] > 10, f"{label}: visible (not display:none/hidden/transparent), size {s['w']:.0f}x{s['h']:.0f}")
    c.ok(s["inView"], f"{label}: fully inside the viewport")
    c.ok(s["hit"], f"{label}: unobstructed, elementFromPoint at its centre hits it (hit {s['hitTag']})")
    c.ok(s["abs"].split("?")[0].split("#")[0] == ctx.base + "archive/index.html", f"{label}: href resolves to archive/index.html ({s['abs']})")


def nav(c, pg, action, msg, want):
    """Run action() expecting a top-level navigation to `want` (URL without query); a timeout is a failed check."""
    try:
        with pg.expect_navigation(timeout=8000):
            action()
    except Exception:
        return c.ok(False, f"{msg}: no navigation happened")
    return c.ok(pg.url.split("?")[0].split("#")[0] == want, f"{msg} ({pg.url})")


def run(ctx):
    c = Checks(ID, NAME)
    st, _, _ = lib.fetch(ctx.base + "archive/index.html")
    c.ok(st == 200, f"archive/index.html is HTTP {st}")
    with ctx.playwright() as p:
        b = lib.launch(p, gl=True)
        for label, vp in (("landing 1280x720", {"width": 1280, "height": 720}), ("landing 390x844", {"width": 390, "height": 844}), ("landing 1920x1080", {"width": 1920, "height": 1080})):
            pg, col = lib.new_page(b, viewport=vp)
            pg.goto(ctx.base + "index.html?obs=1&force3d=1")
            lib.wait_ready(pg, timeout=40000)
            check_state(c, pg, ctx, label)
            first = pg.evaluate("(() => { const a = document.activeElement; return a && a !== document.body ? (a.id || a.tagName) : null })()")
            pg.keyboard.press("Tab")
            act = pg.evaluate("(() => { const a = document.activeElement; return a ? {id: a.id, skip: a.hasAttribute('data-skip') || a.id === 'skip', text: a.textContent.trim()} : null })()")
            c.ok(first is None, f"{label}: nothing focused before Tab (no autofocus) (found {first})")
            c.ok(bool(act and act["skip"]), f"{label}: the first Tab stop is the skip link ({act})")
            if label.startswith("landing 1280"):
                nav(c, pg, lambda: pg.keyboard.press("Enter"), f"{label}: Enter on the focused link lands on archive/index.html", ctx.base + "archive/index.html")
                c.ok(pg.locator("h1").count() >= 1, "archive/index.html shows an h1 after Skip")
                # real mouse click too
                pg.goto(ctx.base + "index.html?obs=1&force3d=1")
                lib.wait_ready(pg)
                loc0 = pg.locator("a[data-skip], a#skip")
                box = loc0.bounding_box() if loc0.count() else None
                if box:
                    nav(c, pg, lambda: pg.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2), f"{label}: a real mouse click on it reaches the archive", ctx.base + "archive/index.html")
                else:
                    c.ok(False, f"{label}: no skip link to click")
            pg.context.close()
        # JS off: the skip link must still be there and working (static HTML)
        pg, _ = lib.new_page(b, viewport={"width": 1280, "height": 720}, java_script_enabled=False)
        pg.goto(ctx.base + "index.html?force3d=1")
        loc = pg.locator("a[data-skip], a#skip")
        c.ok(loc.count() == 1 and loc.is_visible(), "JS off: skip link present and visible")
        c.ok(loc.count() == 1 and urljoin(pg.url, loc.get_attribute("href")).split("?")[0] == ctx.base + "archive/index.html", "JS off: href resolves to archive/index.html")
        nav(c, pg, lambda: loc.click(timeout=5000), "JS off: clicking it reaches the archive", ctx.base + "archive/index.html")
        # other modes, only if they can be entered
        pg, _ = lib.new_page(b, viewport={"width": 1280, "height": 720})
        pg.goto(ctx.base + "index.html?obs=1&force3d=1")
        lib.wait_ready(pg)
        covered = ["LANDING"]
        pg.keyboard.press("m")
        pg.wait_for_timeout(300)
        mode = pg.evaluate("__logan.mode")
        if mode != "LANDING":
            covered.append(mode)
            check_state(c, pg, ctx, f"mode {mode}")
        c.note("modes covered: " + ", ".join(covered))
        missing = [m for m in ("FLY_IN/WALK (town)", "MAP", "READER") if m.split()[0].split("/")[0] not in covered and m.split()[0] not in covered]
        if missing:
            c.gap("modes not reachable yet, so not tested: " + ", ".join(missing))
        b.close()
    return c
