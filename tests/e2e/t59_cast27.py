"""T59 the 32-figure cast (cast27). Runs under ?test=1 (time moves only through __logan.step).
Run alone: python3 -P tests/e2e/t59_cast27.py [outdir]    (screenshots t59-region-people.png, t59-arrival-ford.png go to outdir)

  a. All 32 cast figures are in the crowd at the High tier; the placeholders have no Talk prompt.
  b. The region map has a person pin for every figure (separate from place pins), the town map panel lists them, the People toggle hides and shows them.
  c. Clicking the Ford pin and the Akecheta pin fast-travels to 3 m in front of them, facing them, in WALK, fade gone.
  d. The nametag of a nearby cast figure shows; an S2 figure carries the small S2 tag.
  e. Zero console errors."""
import json
import math
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import lib  # noqa: E402
from lib import Checks  # noqa: E402

ID, NAME = "T59", "Cast27: 32 figures, people pins, pin travel, S2 tag"
ROOT = Path(__file__).resolve().parent.parent.parent
CAST = json.load(open(ROOT / "data" / "cast.json"))["figures"]


def steps(pg, n, dt=0.1):
    for _ in range(n):
        pg.evaluate(f"__logan.step({dt})")


def step_until(pg, fn, limit=40, dt=0.1):
    for _ in range(limit):
        if fn():
            return True
        pg.evaluate(f"__logan.step({dt})")
    return fn()


def mode(pg):
    return pg.evaluate("__logan.mode")


def rs(pg):
    return pg.evaluate("__logan.ext('region.state')()")


def named(pg):
    return pg.evaluate("__logan.ext('crowd.named')()")


def open_map(pg):
    pg.keyboard.press("m")
    return step_until(pg, lambda: mode(pg) == "MAP", 30)


def travel(c, pg, pid, label):
    open_map(pg)
    pg.keyboard.press("m")
    steps(pg, 1)
    try:
        pg.click(f"#region [data-pin='{pid}']", timeout=5000)
    except Exception:  # a pin near the town cluster can sit under a neighbour: fire the click on the pin itself
        pg.locator(f"#region [data-pin='{pid}']").dispatch_event("click")
    step_until(pg, lambda: mode(pg) == "WALK" and rs(pg)["travelling"] is None, 60, 0.05)
    steps(pg, 15)
    fig = next(f for f in named(pg) if f["id"] == pid.split(":")[1])
    pose = pg.evaluate("__logan.pose()")
    d = math.hypot(pose["x"] - fig["x"], pose["z"] - fig["z"])
    want = math.atan2(-(fig["x"] - pose["x"]), -(fig["z"] - pose["z"]))
    dyaw = math.atan2(math.sin(pose["yaw"] - want), math.cos(pose["yaw"] - want))
    c.ok(mode(pg) == "WALK", f"{label}: pin travel ends in WALK")
    c.ok(abs(d - 3.0) < 0.6, f"{label}: you stand 3 m from them ({d:.2f} m)")
    c.ok(abs(dyaw) < 0.1, f"{label}: facing them (yaw off by {dyaw:.3f})")
    c.ok(pg.evaluate("document.getElementById('region-fade').style.opacity") in ("0", ""), f"{label}: fade gone")
    return fig


def core(c, b, base, outdir):
    ctx = b.new_context(viewport={"width": 1280, "height": 800})
    pg = ctx.new_page()
    col = lib.Collector(pg)
    pg.goto(base + "index.html?test=1&force3d=1&quality=high")
    lib.wait_ready(pg)
    pg.click("#entry-card button:visible")
    step_until(pg, lambda: mode(pg) == "WALK", 40)
    pg.wait_for_function("window.__logan && __logan.ext('region.state') && __logan.ext('crowd.named') && __logan.ext('crowd.named')().length === 32", timeout=90000)
    pg.wait_for_function("document.querySelector('#help-btn')")
    steps(pg, 3)

    ids = sorted(f["id"] for f in named(pg))
    c.ok(ids == sorted(x["id"] for x in CAST) and len(ids) == 32, f"all 32 cast figures are in the crowd ({len(ids)})")

    # b. the maps
    pg.evaluate("__logan.setPose({x: 20, z: 80, yaw: 0.4, pitch: 0})")
    steps(pg, 2)
    c.ok(open_map(pg), "M opens the town map")
    step_until(pg, lambda: pg.evaluate("document.querySelectorAll('#map-people-list [data-person]').length") == 32, 10)
    c.ok(pg.evaluate("document.querySelectorAll('#map-people-list [data-person]').length") == 32, "town map panel lists 32 people")
    pg.keyboard.press("m")
    steps(pg, 1)
    people = [p for p in rs(pg)["pins"] if p["kind"] == "person"]
    c.ok(len(people) == 32 and all(p["id"].startswith("person:") for p in people), f"32 person pins on the region map ({len(people)})")
    c.ok(len([p for p in rs(pg)["pins"] if p["kind"] != "person"]) > 5, "place and halt pins are still there")
    c.ok(pg.evaluate("document.querySelectorAll('#region [data-kind=person]').length") == 32, "one person button per figure")
    c.ok(all(p["found"] for p in people), "people pins are never gated")
    steps(pg, 10)
    pg.screenshot(path=str(Path(outdir) / "t59-region-people.png"))
    vis = lambda: pg.evaluate("[...document.querySelectorAll('#region [data-kind=person]')].filter(b => getComputedStyle(b).display !== 'none').length")
    pg.click("#region-people")
    c.ok(vis() == 0, "People off hides every person pin")
    pg.click("#region-people")
    c.ok(vis() == 32, "People on shows them again")

    # c. travel to Ford (Mesa site) and Akecheta (Ghost Nation camp)
    ford = travel(c, pg, "person:ford", "ford")
    c.ok(ford["y"] > 1.0, f"ford stands on the ground, not at y 0 ({ford['y']:.2f})")
    c.ok(pg.evaluate("__logan.state().promptKind") == "talk", "Ford has a script: the Talk prompt shows")
    pg.wait_for_timeout(400)
    pg.screenshot(path=str(Path(outdir) / "t59-arrival-ford.png"))
    nt = {l["id"]: l for l in pg.evaluate("__logan.ext('nametags.state')()")["labels"]}
    c.ok(nt["ford"]["name"] == "Ford" and not nt["ford"]["shown"], f"Ford's card gives way to the Talk prompt ({nt['ford']['shown']})")
    # a scene figure has no script: no Talk prompt, and the nametag shows name + episode
    travel(c, pg, "person:peterabernathy", "peterabernathy")
    steps(pg, 8)
    nt = {l["id"]: l for l in pg.evaluate("__logan.ext('nametags.state')()")["labels"]}
    c.ok(pg.evaluate("__logan.state().promptKind") != "talk", "scene figures have no Talk prompt")
    c.ok(nt["peterabernathy"]["shown"] and nt["peterabernathy"]["name"] == "Peter Abernathy \u00b7 S1E1", f"Peter's nametag shows with the episode ({nt['peterabernathy']['name']})")
    travel(c, pg, "person:akecheta", "akecheta")
    steps(pg, 8)
    nt = {l["id"]: l for l in pg.evaluate("__logan.ext('nametags.state')()")["labels"]}
    c.ok(nt["akecheta"]["season"] == "S2", "Akecheta's card carries season S2")
    travel(c, pg, "person:majorcraddock", "majorcraddock")
    steps(pg, 8)
    nt = {l["id"]: l for l in pg.evaluate("__logan.ext('nametags.state')()")["labels"]}
    c.ok(nt["majorcraddock"]["shown"] and nt["majorcraddock"]["season"] == "S2" and nt["majorcraddock"]["name"].endswith("S2E2"), f"Craddock's nametag shows with S2 ({nt['majorcraddock']['name']})")
    c.ok(pg.evaluate("(() => { const e = document.querySelector('.nt-card[data-id=akecheta] .nt-season'); return !!e && e.textContent === 'S2'; })()"), "the S2 tag is in the card")
    c.ok(pg.evaluate("document.querySelector('.nt-card[data-id=ford] .nt-season')") is None, "S1 figures carry no season tag")
    c.ok(not col.problems(), f"no console errors ({col.problems()[:3]})")
    ctx.close()


def run(ctx):
    c = Checks(ID, NAME)
    with ctx.playwright() as p:
        b = lib.launch(p, gl=True)
        try:
            core(c, b, ctx.base, os.environ.get("TMPDIR", "/tmp"))
        finally:
            b.close()
    return c


if __name__ == "__main__":
    from playwright.sync_api import sync_playwright
    out = sys.argv[1] if len(sys.argv) > 1 else "/tmp"
    os.makedirs(out, exist_ok=True)
    c = Checks(ID, NAME)
    with lib.Site() as site, sync_playwright() as p:
        b = lib.launch(p, gl=True)
        try:
            core(c, b, site.base, out)
        except Exception as e:
            c.ok(False, f"exception: {type(e).__name__}: {str(e)[:300]}")
        finally:
            b.close()
    for ok, m in c.rows:
        print(("PASS " if ok else "FAIL ") + m)
    print(c.summary().splitlines()[0])
    sys.exit(0 if c.passed else 1)
