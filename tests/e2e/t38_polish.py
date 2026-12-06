"""T38 polish round (playtest run1/run2 findings). Runs under ?test=1 for the town (time moves through __logan.step).

  1. The LOGAN wordmark has >= 4.5:1 against the worst backdrop in the landing, the map and the night street.
  2. While the reader is open the top strip (wordmark + Skip) is hidden and the reader bar sits at y = 0; after close the
     strip and the Skip link are back and reachable (T02 covers the link itself).
  3. Close after a click-to-walk arrival, E and the map's Read it leaves the player at the approach point facing the street.
  4. Build page at 1440 px: the paper column is centred (left and right gaps within 40 px) and a line is 60-95 characters.
  5. Phone (390x844): the archive index never squeezes a name to one word per line (no horizontal overflow, names <= 2 lines).
  6. Phone: the sound button is compact and no text sits under it at the bottom of an archive page.
Screenshots: <outdir>/t38-*.png (outdir = argv[1] or $T38_OUT, default tests/out/t38; T38_ROOT serves another checkout).

Run alone: python3 -P tests/e2e/t38_polish.py [outdir]     (in the runner: module run(ctx))."""
import math
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import lib  # noqa: E402
from lib import Checks  # noqa: E402

ID, NAME = "T38", "polish: wordmark, reader owns the viewport, push-back, build column, phone table and dock"

CONTRAST = """() => {
  const h = document.querySelector('#landing h1'), cs = getComputedStyle(h);
  const rgb = (s) => s.match(/[\\d.]+/g).map(Number);
  const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const L = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  const fg = rgb(cs.color), bg = rgb(cs.backgroundColor), a = bg.length > 3 ? bg[3] : 1;
  const ratios = [[255, 255, 255], [232, 168, 96], [11, 16, 32], [43, 29, 38]].map((back) => {
    const m = [0, 1, 2].map((i) => bg[i] * a + back[i] * (1 - a));
    const x = L(fg), y = L(m);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  });
  const r = h.getBoundingClientRect();
  return {min: Math.min(...ratios), view: document.documentElement.dataset.view || null, shown: r.width > 0 && cs.visibility === 'visible', color: cs.color, bg: cs.backgroundColor};
}"""


def steps(pg, n, dt=0.1):
    for _ in range(n):
        pg.evaluate(f"__logan.step({dt})")


def step_until(pg, expr, limit=100, dt=0.1):
    for _ in range(limit):
        if pg.evaluate(expr):
            return True
        pg.evaluate(f"__logan.step({dt})")
    return bool(pg.evaluate(expr))


def angdiff(a, b):
    return abs(math.atan2(math.sin(a - b), math.cos(a - b)))


def at_approach(pg, ap):
    p = pg.evaluate("__logan.pose()")
    return math.hypot(p["x"] - ap["x"], p["z"] - ap["z"]) <= 0.3 and angdiff(p["yaw"], ap["yaw"] + math.pi) <= 0.1, p


def town(c, b, base, out):
    pg, col = lib.new_page(b, viewport={"width": 1440, "height": 900})
    pg.goto(base + "index.html?test=1&force3d=1")
    lib.wait_ready(pg)
    pg.wait_for_timeout(300)
    r = pg.evaluate(CONTRAST)
    c.ok(r["shown"] and r["min"] >= 4.5, f"landing wordmark contrast {r['min']:.2f}:1 (>= 4.5) on its plate ({r['color']} on {r['bg']})")
    pg.screenshot(path=str(out / "t38-landing.png"))
    pg.click("#entry-card button:visible")
    c.ok(step_until(pg, "__logan.mode === 'WALK'", 60), "Enter reaches WALK")
    r = pg.evaluate(CONTRAST)
    c.ok(r["shown"] and r["min"] >= 4.5, f"street wordmark contrast {r['min']:.2f}:1")
    places = {p["id"]: p for p in pg.evaluate("__logan.places()")}

    # 3a. E
    ap = places["build-3"]["approach"]
    pg.evaluate("__logan.teleport('build-3')")
    steps(pg, 2)
    pg.wait_for_selector("#hud-prompt:not([hidden])", timeout=5000)
    pg.keyboard.press("e")
    pg.wait_for_selector("#reader iframe", timeout=5000)
    pg.wait_for_timeout(500)
    # 2. strip hidden, reader at the very top
    st = pg.evaluate("""() => { const l = document.getElementById('landing'); const rb = document.querySelector('#reader .reader-bar').getBoundingClientRect();
      const rd = document.getElementById('reader').getBoundingClientRect();
      return {landing: getComputedStyle(l).display, barTop: rb.top, readerTop: rd.top, flag: document.documentElement.getAttribute('data-reader-open')}; }""")
    c.ok(st["landing"] == "none", f"top strip hidden while the reader is open ({st['landing']})")
    c.ok(st["readerTop"] == 0 and st["barTop"] == 0, f"reader bar at y = 0 (reader {st['readerTop']}, bar {st['barTop']})")
    pg.screenshot(path=str(out / "t38-reader.png"))
    pg.keyboard.press("Escape")
    pg.wait_for_function("!document.getElementById('reader')", timeout=5000)
    steps(pg, 3)
    ok, p = at_approach(pg, ap)
    c.ok(ok, f"E: close leaves you at the approach facing the street ({p} vs {ap})")
    sk = pg.evaluate("""() => { const a = document.getElementById('skip'); const r = a.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return {display: getComputedStyle(document.getElementById('landing')).display, hit: t === a, w: r.width}; }""")
    c.ok(sk["display"] != "none" and sk["hit"] and sk["w"] > 20, f"after close the strip and the Skip link are back and reachable ({sk})")
    pg.screenshot(path=str(out / "t38-after-close.png"))

    # 3b. click-to-walk arrival, then close
    pg.evaluate("__logan.teleport('build-5')")
    steps(pg, 15)  # clear of the door, no reader
    pg.evaluate("__logan.setPose({x: %f, z: %f, yaw: %f, pitch: 0})" % (ap["x"], ap["z"] + 12, 0))
    steps(pg, 2)
    try:
        sp = pg.evaluate("__logan.screenPos('build-3')")
        pg.mouse.click(sp["x"], sp["y"])
        opened = step_until(pg, "document.getElementById('reader') !== null", 120)
    except Exception as e:  # noqa: BLE001
        opened = False
        c.note(f"click route: {e}")
    c.ok(opened, "click on build-3 walks there and opens the reader")
    if opened:
        pg.wait_for_timeout(300)
        pg.keyboard.press("Escape")
        pg.wait_for_function("!document.getElementById('reader')", timeout=5000)
        steps(pg, 3)
        ok, p = at_approach(pg, ap)
        c.ok(ok, f"click-walk: close leaves you at the approach facing the street ({p} vs {ap})")
        pg.screenshot(path=str(out / "t38-click-after-close.png"))

    # 3c. map "Read it"
    pg.keyboard.press("m")
    steps(pg, 12)
    pg.click("#map-panel button[data-place='build-3']")
    pg.click("#map-card button[data-act='read']")
    pg.wait_for_selector("#reader iframe", timeout=5000)
    pg.wait_for_timeout(800)  # let the frame load and take focus, as in the E route above
    pg.keyboard.press("Escape")
    pg.wait_for_function("!document.getElementById('reader')", timeout=5000)
    steps(pg, 3)
    c.ok(pg.evaluate("__logan.mode") == "MAP", "map Read it: close returns to the map")
    ok, p = at_approach(pg, ap)
    c.ok(ok, f"map Read it: close leaves the pose at the approach facing the street ({p})")
    r = pg.evaluate(CONTRAST)
    c.ok(r["shown"] and r["min"] >= 4.5, f"map wordmark contrast {r['min']:.2f}:1")
    pg.screenshot(path=str(out / "t38-map.png"))
    pg.context.close()


def build_page(c, b, base, out):
    pg, col = lib.new_page(b, viewport={"width": 1440, "height": 900})
    pg.goto(base + "archive/builds/build-3.html")
    pg.wait_for_selector(".paper")
    pg.wait_for_function("document.fonts.status === 'loaded'")
    m = pg.evaluate("""() => { const r = document.querySelector('.bp-list .paper').getBoundingClientRect();
      const p = document.querySelector('.build-text p'); const cs = getComputedStyle(p);
      const cv = document.createElement('canvas').getContext('2d'); cv.font = cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
      const avg = cv.measureText('the quick brown fox jumps over a lazy dog and'.repeat(4)).width / 176;
      const hr = document.querySelector('.page-head h1').getBoundingClientRect();
      return {left: r.left, right: innerWidth - r.right, w: r.width, chars: p.getBoundingClientRect().width / avg, h1: hr.left}; }""")
    c.ok(abs(m["left"] - m["right"]) <= 40, f"build-3 paper column centred at 1440 (left {m['left']:.0f}, right {m['right']:.0f})")
    c.ok(60 <= m["chars"] <= 95, f"line length about {m['chars']:.0f} characters")
    c.ok(abs(m["h1"] - m["left"]) <= 40, f"header block lines up with the cards (h1 {m['h1']:.0f}, cards {m['left']:.0f})")
    pg.screenshot(path=str(out / "t38-build-1440.png"))
    pg.context.close()


def phone(c, b, base, out):
    pg, col = lib.new_page(b, viewport={"width": 390, "height": 844}, device_scale_factor=2)
    pg.goto(base + "archive/index.html")
    pg.wait_for_selector(".build-card")
    pg.wait_for_function("document.fonts.status === 'loaded'")
    m = pg.evaluate("""() => { const names = [...document.querySelectorAll('.build-card ul.inline a')];
      const lh = (e) => parseFloat(getComputedStyle(e).lineHeight) || 20;
      const worst = Math.max(...names.map((a) => Math.round(a.getBoundingClientRect().height / lh(a))));
      return {overflow: document.documentElement.scrollWidth - innerWidth, worst, n: names.length, tables: document.querySelectorAll('table').length}; }""")
    c.ok(m["n"] > 0 and m["overflow"] <= 1, f"no horizontal overflow at 390 ({m['overflow']}px)")
    c.ok(m["worst"] <= 2, f"names never break to more than 2 lines ({m['worst']})")
    pg.evaluate("window.scrollTo(0, 600)")
    pg.screenshot(path=str(out / "t38-phone-index.png"))
    # dock: compact, and at the bottom of every kind of page no text sits under it
    for path in ("archive/index.html", "archive/builds/build-3.html", "archive/team.html"):
        pg.goto(base + path)
        pg.wait_for_selector(".sound-dock button")
        pg.evaluate("window.scrollTo(0, document.body.scrollHeight)")
        pg.wait_for_timeout(200)
        d = pg.evaluate("""() => { const b = document.querySelector('.sound-dock button').getBoundingClientRect();
          const hits = [...document.querySelectorAll('main p, main li, main a, main h1, main h2, main h3, main span, footer p, footer a')].filter((e) => {
            if (![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) return false;
            const r = e.getBoundingClientRect();
            return r.width > 0 && r.height > 0 && r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top; }).map((e) => e.tagName + ':' + e.textContent.trim().slice(0, 24));
          return {w: b.width, h: b.height, hits}; }""")
        c.ok(d["w"] <= 56 and d["h"] <= 56, f"{path}: sound button compact ({d['w']:.0f}x{d['h']:.0f})")
        c.ok(not d["hits"], f"{path}: no text under the sound button at the end of the page ({d['hits']})")
        if path == "archive/builds/build-3.html":
            pg.screenshot(path=str(out / "t38-phone-dock.png"))
    pg.context.close()


def run(ctx):
    c = Checks(ID, NAME)
    out = Path(os.environ["T38_OUT"]) if os.environ.get("T38_OUT") else Path(__file__).resolve().parent.parent / "out" / "t38"
    out.mkdir(parents=True, exist_ok=True)
    with ctx.playwright() as p:
        b = lib.launch(p, gl=True)
        try:
            for part in (town, build_page, phone):
                try:
                    part(c, b, ctx.base, out)
                except Exception as e:  # report, do not hide
                    c.ok(False, f"{part.__name__}: exception {type(e).__name__}: {str(e)[:300]}")
        finally:
            b.close()
    return c


if __name__ == "__main__":
    from playwright.sync_api import sync_playwright

    class _Ctx:
        def __init__(self, base):
            self.base = base

        def playwright(self):
            return sync_playwright()

    if len(sys.argv) > 1:
        os.environ["T38_OUT"] = sys.argv[1]
    root = os.environ.get("T38_ROOT")  # serve another checkout (an export of main for the fail-before run)
    with (lib.Site(root) if root else lib.Site()) as site:
        c = run(_Ctx(site.base))
    for ok, m in c.rows:
        print(("PASS " if ok else "FAIL ") + m)
    for n in c.notes:
        print("note " + n)
    print(c.summary().splitlines()[0])
    sys.exit(0 if c.passed else 1)
