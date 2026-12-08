"""T37 landing glitches and the wordmark over the moon (p2-glitch). Runs under ?test=1 (time moves through __logan.step).

  1. Landing (day rig, diorama camera): in each of two ground rows of equal depth, the ground inside r 150 m of the town
     centre is as light as the desert beyond r 210 m (median luminance ratio >= 0.9). Main drew a dark disc there.
     Pixels are read from the WebGL canvas in the rAF task right after the frame drawn for the landing camera, at the
     screen points of world positions projected through that same camera (__logan.project).
  4. The entry card title reads "Team Logan".
  6. Walking near the station with the moon behind the top-left wordmark (precondition: the moon's screen centre is inside
     the wordmark plate and the canvas there is moon-bright): every page pixel in a 3 px band just outside the plate, and
     every plate pixel outside the text line box, has >= 4.5:1 contrast with the wordmark colour. Main's translucent
     plate let the cream moon show right against the letters (about 1:1 in the band).
Issues 2 (sign cap) and 3 (plaza disc) are geometry/state checks in tests/unit/glitch.test.mjs.
Screenshots: <outdir>/t37-*.png (outdir = argv[1] or $T37_OUT, default tests/out/t37; T37_ROOT serves another checkout).

Run alone: python3 -P tests/e2e/t37_glitch.py [outdir]     (in the runner: module run(ctx))."""
import math
import os
import struct
import sys
import zlib
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import lib  # noqa: E402
from lib import Checks  # noqa: E402

ID, NAME = "T37", "landing glitches: no dark disc, team title, wordmark readable over the moon"
# Ground rows at equal depth (the day fog lightens the ground by distance, so compare within a row): inner points sit
# inside main's dark disc (r < 150 m), outer ones in the desert beyond it (r > 210 m).
# (the far row z -160 is hidden behind the street's buildings from the cover camera, so only z -110 is sampled)
ROWS = [(-110, [-70, -50, 45], [-185, -170, 170, 185])]
# A walk pose by the Sweetwater depot (station at x 52, z 60) looking north-east: the moon lands on the top-left wordmark.
MOON_POSE = {"x": 44, "z": 60, "yaw": math.radians(-52), "pitch": 0}

SAMPLE = """async (pts) => {
  __logan.step(0);
  return await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => {
    const c = document.querySelector('canvas'), r = c.getBoundingClientRect(), sx = c.width / r.width, sy = c.height / r.height;
    const t = document.createElement('canvas'); t.width = c.width; t.height = c.height;
    const x = t.getContext('2d'); x.drawImage(c, 0, 0);
    res(pts.map(([px, py]) => {
      if (!Number.isFinite(px) || !Number.isFinite(py)) return null;
      const cx = Math.round((px - r.left) * sx), cy = Math.round((py - r.top) * sy);
      if (cx < 2 || cy < 2 || cx >= c.width - 2 || cy >= c.height - 2) return null;
      const d = x.getImageData(cx - 2, cy - 2, 5, 5).data, l = [];
      for (let i = 0; i < d.length; i += 4) l.push([d[i], d[i + 1], d[i + 2]]);
      return l;
    }));
  })));
}"""


def lum(c):
    lin = [(v / 255) / 12.92 if v / 255 <= 0.03928 else (((v / 255) + 0.055) / 1.055) ** 2.4 for v in c[:3]]
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]


def contrast(a, b):
    x, y = lum(a), lum(b)
    return (max(x, y) + 0.05) / (min(x, y) + 0.05)


def median(v):
    v = sorted(v)
    return v[len(v) // 2] if v else None


def png_pixels(data):
    """Minimal PNG decoder (8-bit RGB/RGBA, non-interlaced: what Chromium screenshots are) -> (w, h, rows of (r,g,b))."""
    assert data[:8] == b"\x89PNG\r\n\x1a\n"
    i, idat, w = 8, b"", 0
    while i < len(data):
        n, typ = struct.unpack(">I4s", data[i:i + 8])
        body = data[i + 8:i + 8 + n]
        if typ == b"IHDR":
            w, h, depth, ctype, _, _, interlace = struct.unpack(">IIBBBBB", body)
            assert depth == 8 and ctype in (2, 6) and interlace == 0, (depth, ctype, interlace)
            bpp = 3 if ctype == 2 else 4
        elif typ == b"IDAT":
            idat += body
        i += 12 + n
    raw, stride, rows, prev = zlib.decompress(idat), w * bpp, [], bytearray(w * bpp)
    for y in range(h):
        f, line = raw[y * (stride + 1)], bytearray(raw[y * (stride + 1) + 1:(y + 1) * (stride + 1)])
        for x in range(stride):
            a = line[x - bpp] if x >= bpp else 0
            b, c = prev[x], prev[x - bpp] if x >= bpp else 0
            if f == 1:
                line[x] = (line[x] + a) & 255
            elif f == 2:
                line[x] = (line[x] + b) & 255
            elif f == 3:
                line[x] = (line[x] + (a + b) // 2) & 255
            elif f == 4:
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                line[x] = (line[x] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)) & 255
        rows.append([tuple(line[k:k + 3]) for k in range(0, stride, bpp)])
        prev = line
    return w, h, rows


def step_until(pg, expr, limit=100, dt=0.1):
    for _ in range(limit):
        if pg.evaluate(expr):
            return True
        pg.evaluate(f"__logan.step({dt})")
    return bool(pg.evaluate(expr))


def landing(c, pg, out):
    c.ok(pg.evaluate("__logan.mode") == "LANDING" and pg.evaluate("document.documentElement.dataset.view") == "diorama", "landing overview (diorama view)")
    title = pg.inner_text("#entry-card h2").strip()
    c.ok(title.lower() == "team logan", f"4. entry card title reads 'Team Logan' ({title!r})")
    pg.screenshot(path=str(out / "t37-landing.png"))
    # The landing is night now (Dec 6); the dark-disc and street z-fight glitches are day-ground bugs, so check them on the day rig.
    look = pg.evaluate("""() => __logan.ext("rig.set")("day")""")
    pg.evaluate("__logan.step(0.1)")
    c.ok(look == "day", f"day rig forced for the ground glitch checks (look {look!r})")
    pg.screenshot(path=str(out / "t37-landing-day.png"))

    worst = 9.0
    for z, inner, outer in ROWS:
        pts = [(x, 0, z) for x in inner + outer]
        sc = [pg.evaluate("([x, y, z]) => __logan.project(x, y, z)", list(q)) for q in pts]
        # the cover camera stands in Main Street and sees only part of these far rows: check the points that are on screen, skip a row with too few
        keep = [i for i, v in enumerate(sc) if v["visible"]]
        if sum(1 for i in keep if i < len(inner)) < 2 or sum(1 for i in keep if i >= len(inner)) < 2:
            c.note(f"row z {z}: not in the cover frame, skipped")
            continue
        ni = len(inner)
        inner, outer = [inner[i] for i in keep if i < ni], [outer[i - ni] for i in keep if i >= ni]
        sc = [sc[i] for i in keep]
        px = pg.evaluate(SAMPLE, [[v["x"], v["y"]] for v in sc])
        lums = [median([lum(q) for q in patch]) if patch else None for patch in px]
        a = median([v for v in lums[:len(inner)] if v is not None])
        b = median([v for v in lums[len(inner):] if v is not None])
        ratio = a / b if a is not None and b else 0
        worst = min(worst, ratio)
        c.note(f"row z {z}: inner {a:.4f} outer {b:.4f} ratio {ratio:.2f}")
    street_flat(c, pg)
    pg.evaluate("""() => __logan.ext("rig.set")("landing")""")
    c.ok(worst >= 0.9, f"1. no dark disc: ground inside r 150 is as light as the desert beyond, row by row (worst ratio {worst:.2f}, >= 0.9)")


STREET_PTS = [(x, 0.0, z) for z in (20, 30, 40, 50, 60, 70, 80, 84) for x in (1.5, 2.5, 3.5)]  # east half: no building shadow falls here at the landing sun


def street_flat(c, pg):
    """1b. the street on the day rig is one flat colour: z-fighting with the terrain shows as ragged horizontal stripes."""
    sc = [pg.evaluate("([x, y, z]) => __logan.project(x, y, z)", list(q)) for q in STREET_PTS]
    sc = [v for v in sc if v["visible"]]
    c.ok(len(sc) >= 6, f"street points on screen ({len(sc)})")
    px = pg.evaluate(SAMPLE, [[v["x"], v["y"]] for v in sc])
    cols = [q for patch in px if patch for q in patch]
    lit = sorted(q[0] + q[1] + q[2] for q in cols)[int(len(cols) * 0.8)]  # the lit street is the brighter cluster
    ref = max((q for q in cols if q[0] + q[1] + q[2] <= lit), key=lambda q: q[0] + q[1] + q[2])
    # street pixels are the lit colour or its shade (a building shadow, or the z-fight stripes); roofs, townsfolk and the
    # gate are neither. The shaded share of street pixels is what the stripes inflate (about a third before the fix).
    street = [q for q in cols if all(0.5 * ref[k] <= q[k] <= 1.06 * ref[k] for k in range(3))]
    shade = [q for q in street if any(q[k] < 0.93 * ref[k] for k in range(3))]
    frac = len(shade) / max(1, len(street))
    c.ok(len(street) >= 40 and frac <= 0.15, f"1b. street is a flat colour on the landing ({frac:.1%} of {len(street)} street pixels are shaded/striped, lit median {ref}; <= 15%)")


def moon(c, pg, out):
    pg.click("#entry-card button:visible")
    c.ok(step_until(pg, "__logan.mode === 'WALK'", 60), "Enter reaches WALK")
    pg.evaluate("(p) => __logan.setPose(p)", MOON_POSE)
    pg.evaluate("__logan.step(0.02)")
    m = pg.evaluate("__logan.moonScreenPos()")
    plate = pg.evaluate("""() => { const h = document.querySelector('#landing h1'), r = h.getBoundingClientRect();
      const rg = document.createRange(); rg.selectNodeContents(h); const t = rg.getBoundingClientRect();
      return {l: r.left, t: r.top, r: r.right, b: r.bottom, tl: t.left, tt: t.top, tr: t.right, tb: t.bottom, color: getComputedStyle(h).color}; }""")
    inside = m and m["shown"] and plate["l"] <= m["x"] <= plate["r"] and plate["t"] <= m["y"] <= plate["b"]
    c.ok(bool(inside), f"precondition: the moon's centre is behind the wordmark plate ({m} in {plate})")
    under = pg.evaluate(SAMPLE, [[m["x"], m["y"]]])[0] if m else None
    bright = median([lum(q) for q in under]) if under else 0
    c.ok(bright > 0.5, f"precondition: the drawn frame has the moon under the plate (canvas luminance {bright:.2f})")
    pg.wait_for_timeout(100)
    pad = 6
    clip = {"x": max(0, plate["l"] - pad), "y": max(0, plate["t"] - pad), "width": plate["r"] - plate["l"] + 2 * pad, "height": plate["b"] - plate["t"] + 2 * pad}
    png = pg.screenshot(clip=clip)
    (out / "t37-moon-wordmark.png").write_bytes(png)
    pg.screenshot(path=str(out / "t37-moon.png"))
    w, h, rows = png_pixels(png)
    fg = tuple(int(v) for v in plate["color"].replace("rgba(", "").replace("rgb(", "").replace(")", "").split(",")[:3])
    ox, oy = clip["x"], clip["y"]
    band, worst = 3, (99, None, None)
    for y in range(h):
        for x in range(w):
            X, Y = ox + x + 0.5, oy + y + 0.5
            in_plate = plate["l"] <= X <= plate["r"] and plate["t"] <= Y <= plate["b"]
            in_text = plate["tl"] - 1 <= X <= plate["tr"] + 1 and plate["tt"] - 1 <= Y <= plate["tb"] + 1
            near_band = (plate["l"] - band <= X <= plate["r"] + band and plate["t"] - band <= Y <= plate["b"] + band)
            # band just outside the plate: top/bottom strips over the plate's width, left/right strips over its height (no corners)
            side = (plate["l"] <= X <= plate["r"]) or (plate["t"] <= Y <= plate["b"])
            if (in_plate and not in_text) or (near_band and not in_plate and side):
                r = contrast(rows[y][x], fg)
                if r < worst[0]:
                    worst = (r, (round(X), round(Y)), rows[y][x])
    c.ok(worst[0] >= 4.5, f"6. wordmark surround over the moon: worst contrast {worst[0]:.2f}:1 at {worst[1]} {worst[2]} (>= 4.5 within 3 px of the plate)")


def run(ctx):
    c = Checks(ID, NAME)
    out = Path(os.environ["T37_OUT"]) if os.environ.get("T37_OUT") else Path(__file__).resolve().parent.parent / "out" / "t37"
    out.mkdir(parents=True, exist_ok=True)
    with ctx.playwright() as p:
        b = lib.launch(p, gl=True)
        try:
            pg, col = lib.new_page(b, viewport={"width": 1440, "height": 900})
            pg.goto(ctx.base + "index.html?test=1&force3d=1")
            lib.wait_ready(pg)
            pg.wait_for_timeout(300)
            for part in (landing, moon):
                try:
                    part(c, pg, out)
                except Exception as e:  # report, do not hide
                    c.ok(False, f"{part.__name__}: exception {type(e).__name__}: {str(e)[:300]}")
            probs = col.problems()
            c.ok(not probs, f"no page errors ({probs[:3]})")
            pg.context.close()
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
        os.environ["T37_OUT"] = sys.argv[1]
    root = os.environ.get("T37_ROOT")  # serve another checkout (an export of main for the fail-before run)
    with (lib.Site(root) if root else lib.Site()) as site:
        c = run(_Ctx(site.base))
    for ok, m in c.rows:
        print(("PASS " if ok else "FAIL ") + m)
    for n in c.notes:
        print("note " + n)
    print(c.summary().splitlines()[0])
    sys.exit(0 if c.passed else 1)
