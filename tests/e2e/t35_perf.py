"""T35 perf tiers (WP13, plan 07): ?tier= overrides, the frame-time probe's step-down, and __logan/__perf state.
Runs under ?test=1&force3d=1 (SwiftShader), so real frames never feed the probe; frame times go in through
__perf.feed(ms[]) (plan 07: injectable source). Device scale factor 2, so the pixel ratio per tier shows in the
canvas width: High min(2, 1.5) = 1.5, Medium 1, Low 0.75.

  a. ?tier=high|medium|low: world tier, __logan.state().tier, __logan.perf().pinned and the canvas pixel ratio.
  b. Auto (no override): starts High on SwiftShader; 16 ms frames never drop.
  c. Auto: a forced slow frame time (40 ms x 120) drops exactly ONE tier (High -> Medium, pixel ratio 1), and
     another 2.8 s of slow frames does not drop again (hysteresis: a fresh 3 s window per drop).
  d. Pinned (?tier=high): 400 slow frames never drop.
  e. ?test=1: the real render loop never feeds the probe (avg frame ms stays 0 while frames are drawn).

Run alone: heavy python3 -P tests/e2e/t35_perf.py     (in the runner: module run(ctx))."""
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import lib  # noqa: E402
from lib import Checks  # noqa: E402

ID, NAME = "T35", "Perf tiers: ?tier= overrides, probe step-down once, state in __logan"
W, H, DPR = 1280, 800, 2
RATIO = {"high": 1.5, "medium": 1.0, "low": 0.75}


def open_page(b, base, query):
    pg, col = lib.new_page(b, viewport={"width": W, "height": H}, device_scale_factor=DPR)
    pg.goto(base + "index.html?test=1&force3d=1" + query)
    lib.wait_ready(pg)
    return pg, col


def info(pg):
    return pg.evaluate("""() => ({perf: __logan.perf(), state: __logan.state().tier,
      ratio: document.getElementById('view').width / innerWidth, hasPerf: !!window.__perf})""")


def core(c, b, base):
    for t in ("high", "medium", "low"):
        pg, col = open_page(b, base, "&tier=" + t)
        i = info(pg)
        c.ok(i["perf"]["tier"] == t and i["state"] == t, f"a. ?tier={t}: perf().tier {i['perf']['tier']}, state().tier {i['state']}")
        c.ok(i["perf"]["pinned"] is True and i["hasPerf"], f"a. ?tier={t}: pinned, window.__perf present")
        c.ok(abs(i["ratio"] - RATIO[t]) < 0.01, f"a. ?tier={t}: pixel ratio {i['ratio']:.3f} (want {RATIO[t]})")
        c.ok(not col.problems(), f"a. ?tier={t}: no console errors {col.problems()[:3]}")
        pg.context.close()

    pg, col = open_page(b, base, "")
    i = info(pg)
    c.ok(i["perf"]["tier"] == "high" and i["perf"]["pinned"] is False, f"b. auto start tier {i['perf']['tier']} pinned {i['perf']['pinned']}")
    pg.wait_for_timeout(1000)
    c.ok(info(pg)["perf"]["avgMs"] == 0, f"e. ?test=1: real frames do not feed the probe (avgMs {info(pg)['perf']['avgMs']})")
    s = pg.evaluate("__perf.feed(Array(200).fill(16))")
    c.ok(s["tier"] == "high" and s["drops"] == 0, f"b. 16 ms x 200: tier {s['tier']}, drops {s['drops']}")
    pg.context.close()

    pg, col = open_page(b, base, "")
    s = pg.evaluate("__perf.feed(Array(120).fill(40))")
    i = info(pg)
    c.ok(s["tier"] == "medium" and s["drops"] == 1, f"c. 40 ms x 120: tier {s['tier']}, drops {s['drops']} (want medium, 1)")
    c.ok(i["state"] == "medium" and abs(i["ratio"] - 1.0) < 0.01, f"c. after the drop: state().tier {i['state']}, pixel ratio {i['ratio']:.3f}")
    c.ok(abs(s["avgMs"] - 40) < 1, f"c. avg frame ms {s['avgMs']}")
    s = pg.evaluate("__perf.feed(Array(70).fill(40))")
    c.ok(s["tier"] == "medium" and s["drops"] == 1, f"c. another 2.8 s slow: still medium, drops {s['drops']} (hysteresis)")
    c.ok(not col.problems(), f"c. no console errors {col.problems()[:3]}")
    pg.context.close()

    pg, col = open_page(b, base, "&tier=high")
    s = pg.evaluate("__perf.feed(Array(400).fill(40))")
    c.ok(s["tier"] == "high" and s["drops"] == 0, f"d. pinned high, 40 ms x 400: tier {s['tier']}, drops {s['drops']}")
    pg.context.close()


def run(ctx):
    c = Checks(ID, NAME)
    with ctx.playwright() as p:
        b = lib.launch(p, gl=True)
        try:
            core(c, b, ctx.base)
        finally:
            b.close()
    return c


if __name__ == "__main__":
    from playwright.sync_api import sync_playwright
    c = Checks(ID, NAME)
    root = os.environ.get("T35_ROOT")  # serve another checkout (fail-before run on main)
    with (lib.Site(root) if root else lib.Site()) as site, sync_playwright() as p:
        b = lib.launch(p, gl=True)
        try:
            core(c, b, site.base)
        except Exception as e:  # report, do not hide
            c.ok(False, f"exception: {type(e).__name__}: {str(e)[:300]}")
        finally:
            b.close()
    for ok, m in c.rows:
        print(("PASS " if ok else "FAIL ") + m)
    print(c.summary().splitlines()[0])
    sys.exit(0 if c.passed else 1)
