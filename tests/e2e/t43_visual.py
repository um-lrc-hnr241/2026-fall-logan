"""T43 visual bugs (walkthrough video). Run: heavy python3 -P tests/e2e/t43_visual.py [outdir]
Fixed poses at night, real pixels from the page's canvas screenshot plus geometry queries; each check fails on main 7ee6e3f.
 bug1 Mariposa board is in front of the porch posts: no post crosses the sight line to it from the street (geometry)
 bug3 no pale strip at a wall base: the bottom 0.2 m of the church wall is not brighter than the wall just above it (pixels)
 bug3b street pools sit at the ground, door pools stay on the deck (module constants)
 bug5 coming Build 7 in moon shadow is not near-black (pixels)
 bug2/7 the hung porch lantern is bracketed to its post, not a floating orange box (geometry)
 bug9 depot door faces are not coplanar with the sill (geometry)
 bug4 the moon-shadow edge on a wall is a narrow band (pixels)
 bug8 the railroad rails are not a glowing white line (pixels)
Screenshots: t43-bugN.png in the out dir."""
import sys, os, io, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp"
os.makedirs(OUT, exist_ok=True)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), functools.partial(Q, directory=ROOT))
port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
fails = []
def check(name, ok, extra=""):
    print(("PASS " if ok else "FAIL ") + name + (" " + str(extra) if extra != "" else ""), flush=True)
    if not ok: fails.append(name)

BAND_MAX = 18
lum = lambda c: 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]

with sync_playwright() as p:
    b = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
    pg = b.new_context(viewport={"width": 1280, "height": 800}).new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(f"http://127.0.0.1:{port}/index.html?test=1&force3d=1&quality=high")
    pg.wait_for_function("window.__logan && window.__logan.ready === true", timeout=180000)
    pg.click("#entry-card button:visible")
    for _ in range(60):
        if pg.evaluate("__logan.mode") == "WALK": break
        pg.evaluate("__logan.step(0.1)")
    def at(x, z, yaw, name):
        pg.evaluate(f"__logan.setPose({{x:{x}, z:{z}, yaw:{yaw}, pitch:0}})")
        pg.evaluate("__logan.step(0.3)"); pg.evaluate("__logan.step(0.3)")
        pg.screenshot(path=f"{OUT}/t43-{name}.png")
    def pixels(name, pts):
        """Sample the screenshot file with the page's own PNG decoder (no Pillow): decode in the page."""
        import base64
        data = base64.b64encode(open(f"{OUT}/t43-{name}.png", "rb").read()).decode()
        return pg.evaluate("""async ([b64, pts]) => { const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode();
          const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0);
          return pts.map(([px, py]) => Array.from(x.getImageData(px, py, 1, 1).data).slice(0, 3)); }""", [data, pts])
    def region_max(name, x0, x1, y0, y1, step=2):
        pts = [[x, y] for x in range(x0, x1, step) for y in range(y0, y1, step)]
        return max(lum(c) for c in pixels(name, pts))

    # ---- bug 1: Mariposa board vs porch posts ---------------------------------------------------------------------------
    r = pg.evaluate("""async () => { const S = await import('/js/style/signs.js'); const L = await import('/js/world/layout.js');
      const T = await (await fetch('/data/town.json')).json(); const lay = L.createLayout(T);
      const f = S.placedExtraSigns || S.extraSigns; const b = f(lay.props()).find((e) => e.id.startsWith('board:')).mounts[0];
      const b3 = lay.place('build-3'); return { b, b3: { x: b3.x, z: b3.z, w: b3.w, d: b3.d, rot: b3.rot } }; }""")
    m, b3 = r["b"], r["b3"]
    import math
    sn, cs = math.sin(b3["rot"]), math.cos(b3["rot"])
    posts = [(b3["x"] + lx * cs + (b3["d"] / 2 + 2.6) * sn, b3["z"] - lx * sn + (b3["d"] / 2 + 2.6) * cs) for lx in (-b3["w"] / 2, -b3["w"] / 6, b3["w"] / 6, b3["w"] / 2)]
    hw = min(m["w"], 4 * m["h"]) / 2
    bad = 0; tot = 0
    for cz in range(40, 90, 2):          # camera positions along the street, both lanes
        for cx in (-3.0, 0.0, 3.0):
            for t in (-0.9, -0.45, 0, 0.45, 0.9):  # points across the board
                tx = m["x"] + t * hw * math.cos(m["yaw"]); tz = m["z"] - t * hw * math.sin(m["yaw"])
                tot += 1
                for (px_, pz_) in posts:
                    dx, dz = tx - cx, tz - cz; L2 = dx * dx + dz * dz
                    u = max(0, min(1, ((px_ - cx) * dx + (pz_ - cz) * dz) / L2))
                    if math.hypot(cx + u * dx - px_, cz + u * dz - pz_) < 0.14 and u < 0.999:
                        bad += 1; break
    check("bug1 Mariposa board: no porch post crosses the sight line to it from the street", bad == 0, f"{bad} of {tot} sight lines blocked, board x={m['x']:.2f}")
    at(-3, 63, 0.58, "bug1")

    # ---- bug 3: pale strip at the foot of the church wall ----------------------------------------------------------------
    at(0, 22, 0, "bug3")
    pts = [[x, y] for x in (340, 380, 420, 860, 900, 940) for y in range(463, 473)]
    base = max(lum(c) for c in pixels("bug3", pts))
    wall = sum(lum(c) for c in pixels("bug3", [[x, 430] for x in (340, 380, 420, 860, 900, 940)])) / 6
    check("bug3 wall foot is not a pale strip (brightest foot pixel vs wall just above)", base < wall * 1.5, f"foot {base:.0f} vs wall {wall:.0f}")
    r = pg.evaluate("""async () => { const P = await import('/js/world/pools.js'); return { ground: P.GROUND_POOL_Y ?? null, door: P.POOL_Y }; }""")
    check("bug3 street pools lie on the ground, door pools stay on the deck", r["ground"] is not None and r["ground"] < 0.1 and r["door"] >= 0.2, r)

    # ---- bug 5: Build 7 (coming) in moon shadow ----------------------------------------------------------------------------
    at(-8, 14, 0.2, "bug5")
    wl = [lum(c) for c in pixels("bug5", [[x, y] for x in range(60, 240, 30) for y in range(180, 420, 40)])]
    check("bug5 Build 7 wall is not near-black (mean luminance)", sum(wl) / len(wl) > 28, f"mean {sum(wl)/len(wl):.1f}")

    # ---- bug 8: rails ---------------------------------------------------------------------------------------------------------
    at(40, 66, -1.2, "bug8")
    rl = region_max("bug8", 0, 220, 400, 430)
    check("bug8 rails are not a glowing white line (max luminance on the far rail row)", rl < 110, f"max {rl:.0f}")

    # ---- bug 2 / 7: the hung porch lantern is attached to its post (it floated 0.3 m beside it as a bare orange box) -----------
    r = pg.evaluate("""async () => { const B = await import('/js/world/buildings.js'); const L = await import('/js/world/layout.js');
      const T = await (await fetch('/data/town.json')).json(); const lay = L.createLayout(T);
      const out = {};
      for (const id of ['build-5', 'cornerstone', 'dreams']) {
        const bd = B.makeBuilding(lay.place(id));
        const box = (p) => { p.geo.computeBoundingBox(); const b = p.geo.boundingBox; return [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z]; };
        const solids = bd.solid.map(box).map((b) => b.map((v, i) => v + (i < 3 ? -0.03 : 0.03)));
        const touch = (a, b) => a[0] <= b[3] && b[0] <= a[3] && a[1] <= b[4] && b[1] <= a[4] && a[2] <= b[5] && b[2] <= a[5];
        // lantern bulb: a small glow box between 2.2 and 3.0 m (windows are 1.2 m+ wide)
        const bulbs = bd.glow.map(box).filter((b) => b[4] - b[1] > 0.3 && b[4] - b[1] < 0.6 && b[3] - b[0] < 0.4 && b[1] > 2.0 && b[4] < 3.2);
        const res = [];
        for (const bu of bulbs) { // a housed lantern has an iron cap right above the bulb and a base right under it, and a bracket to the post
          const ov = (s) => s[0] <= bu[3] + 0.03 && bu[0] <= s[3] + 0.03 && s[2] <= bu[5] + 0.03 && bu[2] <= s[5] + 0.03;
          const cap = solids.some((s) => ov(s) && Math.abs((s[1] + 0.03) - bu[4]) < 0.05 && s[4] - s[1] < 0.2);
          const base = solids.some((s) => ov(s) && Math.abs((s[4] - 0.03) - bu[1]) < 0.05 && s[4] - s[1] < 0.2);
          const q = [bu], vis = new Set(); let post = false;
          while (q.length) { const c = q.pop(); solids.forEach((s, i) => { if (!vis.has(i) && touch(c, s)) { vis.add(i); if (s !== c && !(s[3] - s[0] > 0.4 && s[4] - s[1] > 3 && false)) q.push(s);
              const w = s[3] - s[0] - 0.06, d = s[5] - s[2] - 0.06, h = s[4] - s[1] - 0.06; if (h > 3 && w < 0.3 && d < 0.3) post = true; } }); }
          res.push(cap && base && post);
        }
        out[id] = { bulbs: bulbs.length, attached: res };
      }
      return out; }""")
    ok = all(v["bulbs"] >= 1 and all(v["attached"]) for v in r.values())
    check("bug2/7 the hung porch lantern is housed (cap and base) and bracketed to its post", ok, r)
    at(-7.3, 22, 0, "bug2")

    # ---- bug 9: depot door sits proud of the sill (coplanar faces z-fought into a dark hatched skirt under the door) ------------
    r = pg.evaluate("""async () => { const P = await import('/js/world/props.js'); const L = await import('/js/world/layout.js');
      const T = await (await fetch('/data/town.json')).json(); const lay = L.createLayout(T);
      const st = lay.props().find((p) => p.type === 'station'); const m = P.makeProp(st);
      const box = (p) => { p.geo.computeBoundingBox(); const b = p.geo.boundingBox; return [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z]; };
      const bs = m.solid.map(box); const near = (a, b) => Math.abs(a - b) < 0.02;
      const sill = bs.find((b) => near(b[4] - b[1], 0.35) && near(b[1], 0)); // x is the depot's depth axis (rot -pi/2)
      const doors = bs.filter((b) => near(b[4] - b[1], 2.4) && near(b[1], 0));
      return { sill, doors, rot: st.rot }; }""")
    sill = r["sill"]; doors = r["doors"]
    prud = [(d[0] < sill[0] - 0.005 or d[3] > sill[3] + 0.005) for d in doors]
    coplanar = [(abs(d[0] - sill[0]) < 0.005 or abs(d[3] - sill[3]) < 0.005) for d in doors]
    check("bug9 depot doors do not share a face plane with the sill (no z-fight)", len(doors) == 2 and not any(coplanar), {"sill": [round(v, 3) for v in sill], "doors": [[round(v, 3) for v in d] for d in doors]})
    at(45, 62, -1.45, "bug9")

    # ---- bug 4: soft diagonal shadow bands on a wall: the edge of the moon shadow should cross in a narrow band ------------------
    at(11, 9, 2.9, "bug4")
    row = [lum(c) for c in pixels("bug4", [[x, 250] for x in range(330, 700)])]
    lo = sum(row[:30]) / 30; hi = min(row[-60:]) if min(row[-60:]) < lo else lo
    dark = min(row[200:])
    span = lo - dark
    inside = [i for i, v in enumerate(row) if dark + 0.1 * span < v < lo - 0.1 * span] if span > 8 else []
    width = (max(inside) - min(inside)) if inside else 0
    check("bug4 the shadow edge on the pink wall is a narrow band, not a wide gradient", span > 8 and width <= BAND_MAX, f"edge width {width}px, wall {lo:.0f} -> shadow {dark:.0f}")

    check("no page errors", not errs, errs[:3])
    b.close()
srv.shutdown()
print("T43", "FAIL" if fails else "PASS", fails)
sys.exit(1 if fails else 0)
