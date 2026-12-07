"""T71 arrival views. Run: HEAVY_BACKGROUND=1 heavy python3 -P tests/e2e/t71_arrivals.py [outdir]
Locations travel to Arnold, Ford (lab, 1280x800), Las Mudas (also turned 180 degrees) and a town host (390x844): the centre of the view is not one flat
colour, the person / place is in the frustum, and on the narrow screen the host arrival sits farther back than on desktop. Shots go to outdir."""
import sys, os, math, base64, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "progress", "arrival-fixes")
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

FLAT = """async (b64) => {
  const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  const w = Math.floor(img.width * 0.4), h = Math.floor(img.height * 0.4), d = g.getImageData(Math.floor(img.width * 0.3), Math.floor(img.height * 0.3), w, h).data;
  const bins = new Set(); let n = 0, s = [0, 0, 0], q = [0, 0, 0];
  for (let i = 0; i < d.length; i += 16) { n++; bins.add((d[i] >> 4) + ',' + (d[i + 1] >> 4) + ',' + (d[i + 2] >> 4)); for (let k = 0; k < 3; k++) { s[k] += d[i + k]; q[k] += d[i + k] * d[i + k]; } }
  const sd = Math.max(...[0, 1, 2].map((k) => Math.sqrt(Math.max(0, q[k] / n - (s[k] / n) ** 2))));
  return { bins: bins.size, sd };
}"""

def boot(p, w, h):
    b = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
    pg = b.new_context(viewport={"width": w, "height": h}).new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(f"http://127.0.0.1:{port}/index.html?test=1&force3d=1&quality=high")
    pg.wait_for_function("window.__logan && window.__logan.ready === true", timeout=180000)
    if pg.evaluate("__logan.mode") == "LANDING": pg.click("#entry-card button:visible")
    for _ in range(60):
        if pg.evaluate("__logan.mode") == "WALK": break
        pg.evaluate("__logan.step(0.1)")
    pg.wait_for_function("!!document.querySelector('#locations')", timeout=20000)
    return b, pg, errs

def travel(pg, query):
    pg.keyboard.press("KeyF")
    pg.wait_for_function("!document.getElementById('locations').hidden", timeout=5000)
    pg.fill("#locations-search", query)
    pg.keyboard.press("Enter")
    pg.wait_for_function("document.getElementById('locations').hidden", timeout=5000)
    pg.evaluate("for (let i = 0; i < 12; i++) __logan.step(0.1)")
    pg.evaluate("document.getElementById('mode-fade') && (document.getElementById('mode-fade').style.display='none')")
    pg.wait_for_timeout(400)

def look(pg, name, tx, ty, tz, label):
    pose = pg.evaluate("__logan.pose()")
    shot = pg.screenshot(path=os.path.join(OUT, name + ".png"))
    f = pg.evaluate(FLAT, base64.b64encode(shot).decode())
    check(label + ": centre of the view is not one flat colour", f["bins"] > 6 and f["sd"] > 8, f)
    pr = pg.evaluate("([x, y, z]) => __logan.project(x, y, z)", [tx, ty, tz])
    check(label + ": target in the frustum", pr["visible"], pr)
    return pose

with sync_playwright() as p:
    b, pg, errs = boot(p, 1280, 800)
    named = lambda i: next(f for f in pg.evaluate("__logan.ext('crowd.named')()") if f["id"] == i)
    for pid, q in (("arnold", "arnold"), ("ford", "ford")):
        travel(pg, q)
        f = named(pid)
        look(pg, pid + "-1280", f["x"], f["y"] + 1.3, f["z"], pid)
    travel(pg, "las mudas")
    pose = pg.evaluate("__logan.pose()")
    check("Las Mudas: arrival is in WALK", pg.evaluate("__logan.mode") == "WALK")
    look(pg, "las-mudas-1280", 330, pg.evaluate("__logan.ext('chunks')(330, -297).ground") + 1.5, -297, "Las Mudas")
    pg.evaluate("({x, z, yaw}) => __logan.setPose({x, z, yaw: yaw + Math.PI, pitch: 0})", pose)
    pg.evaluate("for (let i = 0; i < 6; i++) __logan.step(0.1)"); pg.wait_for_timeout(300)
    shot = pg.screenshot(path=os.path.join(OUT, "las-mudas-turned-1280.png"))
    f = pg.evaluate(FLAT, base64.b64encode(shot).decode())
    check("Las Mudas turned 180: no flat wall filling the view", f["bins"] > 6 and f["sd"] > 8, f)
    b.close()
    # narrow screen: same host, farther back than on desktop
    b2, pg2, errs2 = boot(p, 390, 844)
    travel(pg2, "neve")
    pn = pg2.evaluate("__logan.pose()")
    place = pg2.evaluate("(() => { const q = __logan.places().filter((p) => /neve/i.test(JSON.stringify(p))); return q[0] || null; })()")
    check("a host place named Neve exists", place is not None, place and place.get("id"))
    if place:
        look(pg2, "host-390", place["x"], pg2.evaluate("([x, z]) => __logan.ext('chunks')(x, z).ground", [place["x"], place["z"]]) + 1.6, place["z"], "host at 390x844")
        d_narrow = math.hypot(pn["x"] - place["x"], pn["z"] - place["z"])
        b2.close()
        b3, pg3, errs3 = boot(p, 1280, 800)
        travel(pg3, "neve")
        pd = pg3.evaluate("__logan.pose()")
        d_wide = math.hypot(pd["x"] - place["x"], pd["z"] - place["z"])
        check("narrow arrival is >= 1.5 m farther back than desktop", d_narrow >= d_wide + 1.5, (round(d_narrow, 2), round(d_wide, 2)))
        errs += errs3
        b3.close()
    else:
        b2.close()
    check("no page errors", not (errs or errs2), (errs + errs2)[:3])
print("FAILS:", fails if fails else "none")
srv.shutdown()
sys.exit(1 if fails else 0)
