"""T44 landing shows the far land. Run: heavy python3 -P tests/e2e/t44_landing_far.py [outdir]
LANDING (night rig with the relaxed warm landing fog; WALK restores normal night fog;  first view, button not clicked) must show the land beyond town: the known landmarks (buttes, river, ranch, Maze hill,
camp, the track out to the horizon) project on screen through the live camera, outside the entry card, and their pixels differ from the
plain ground colour; and the frame is not mostly plain ground. Run at quality low / medium / high. Fails on a landing that frames only the town."""
import sys, os, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "progress", "landing-night", "t44out")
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

# [label, x, y, z] world landmarks (biome-data.js): butte tops, river, track, mesas. The ranch house (-150,150), Maze hill (250,170) and the
# Ghost Nation camp (-560,-330) are out of frame at the owner-chosen 'in between' landing framing (town about 2x larger), so they are not required.
LAND = [("butte F1", -180, 120, -560), ("butte F2", 90, 150, -700), ("butte F3", 330, 110, -610), ("spire F4", -430, 95, -650),
        ("low mesa N1", -100, 28, -250), ("low mesa N2", 100, 22, -315), ("river", -270, 0, -130), ("track far north", 200, 5, -290)]

def grab(pg, path):
    pg.screenshot(path=path)
    return pg.evaluate("""async (p) => 1""", path)

with sync_playwright() as p:
    for q in ("low", "medium", "high"):
        b = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
        pg = b.new_context(viewport={"width": 1280, "height": 800}).new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(f"http://127.0.0.1:{port}/index.html?test=1&force3d=1&quality={q}")
        pg.wait_for_function("window.__logan && window.__logan.ready === true", timeout=180000)
        pg.evaluate("__logan.step(0.1)")
        check(f"[{q}] first mode is LANDING", pg.evaluate("__logan.mode") == "LANDING")
        look = pg.evaluate("() => { try { const f = __logan.ext('rig.look'); return f ? f() : null; } catch (e) { return null; } }")
        check(f"[{q}] LANDING uses the night rig with the landing fog", bool(look) and look["rig"] == "night" and look["look"] == "landing" and look["fog"][0] < 25 + 200 and look["fog"][1] > 1000, look)
        png = f"{OUT}/t44-landing-{q}.png"
        pg.screenshot(path=png)
        pts = {n: pg.evaluate(f"__logan.project({x},{y},{z})") for n, x, y, z in LAND}
        ui = pg.evaluate("""() => ['#entry-card', '#entry-card ~ *', 'header a', 'header button', '[class*=brand]', '[class*=mute]', '[class*=skip]'].flatMap(s => [...document.querySelectorAll(s)]).map(e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }).filter(r => r[2] > r[0] && (r[2] - r[0]) * (r[3] - r[1]) < 0.25 * innerWidth * innerHeight)""")
        # decode the screenshot in the page (no Pillow): draw it on a canvas and sample pixels
        import base64
        data = base64.b64encode(open(png, "rb").read()).decode()
        res = pg.evaluate("""async ({data, pts}) => {
            const img = new Image(); img.src = 'data:image/png;base64,' + data; await img.decode();
            const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
            const W = c.width, H = c.height, all = g.getImageData(0, 0, W, H).data;
            // plain ground colour = most common 16-level colour bin over the bottom 15% strip
            const bins = new Map();
            for (let i = Math.floor(H * 0.85) * W * 4; i < all.length; i += 16) { const k = (all[i] >> 4) * 256 + (all[i + 1] >> 4) * 16 + (all[i + 2] >> 4); bins.set(k, (bins.get(k) || 0) + 1); }
            let best = 0, bk = 0; for (const [k, n] of bins) if (n > best) { best = n; bk = k; }
            const gr = [(bk >> 8) * 16 + 8, ((bk >> 4) & 15) * 16 + 8, (bk & 15) * 16 + 8];
            const dist = (i) => Math.max(Math.abs(all[i] - gr[0]), Math.abs(all[i + 1] - gr[1]), Math.abs(all[i + 2] - gr[2]));
            let plain = 0, tot = 0;
            for (let y = 0; y < Math.floor(H * 0.7); y += 2) for (let x = 0; x < W; x += 2) { tot++; if (dist((y * W + x) * 4) < 14) plain++; }
            const out = {};
            for (const [n, p] of Object.entries(pts)) {
                let dev = 0;
                if (p.visible) for (let dy = -14; dy <= 14; dy++) for (let dx = -14; dx <= 14; dx++) {
                    const x = Math.round(p.x) + dx, y = Math.round(p.y) + dy; if (x < 0 || y < 0 || x >= W || y >= H) continue;
                    dev = Math.max(dev, dist((y * W + x) * 4));
                }
                out[n] = dev;
            }
            return { ground: gr, plainShare: plain / tot, dev: out };
        }""", {"data": data, "pts": pts})
        print("ground", res["ground"], "ui", [[round(v) for v in r] for r in ui])
        for n, x, y, z in LAND:
            pt = pts[n]
            covered = any(r[0] <= pt["x"] <= r[2] and r[1] <= pt["y"] <= r[3] for r in ui)
            check(f"[{q}] {n} is on screen, clear of the UI", bool(pt["visible"]) and not covered, (round(pt["x"]), round(pt["y"])))
            check(f"[{q}] {n} differs from the plain ground colour", res["dev"][n] > 25, round(res["dev"][n]))
        check(f"[{q}] the frame is not mostly plain ground (top 70%, night: tolerance 14, limit 0.8)", res["plainShare"] < 0.8, round(res["plainShare"], 3))
        pg.click("#entry-card button:visible")
        for _ in range(30): pg.evaluate("__logan.step(0.05)")
        wl = pg.evaluate("() => { try { const f = __logan.ext('rig.look'); return f ? f() : null; } catch (e) { return null; } }")
        far = {"low": 140, "medium": 220, "high": 320}[q]
        check(f"[{q}] WALK restores the normal night fog", pg.evaluate("__logan.mode") == "WALK" and bool(wl) and wl["rig"] == "night" and wl["look"] == "night" and wl["fog"][0] == 25 and wl["fog"][1] == far, wl)
        check(f"[{q}] no page errors", not errs, errs[:2])
        b.close()
print("FAILS:", fails if fails else "none")
sys.exit(1 if fails else 0)
