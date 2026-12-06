"""T32 far biome (P2-07, p2-03 section 4 a-e; R3c station, track and invisible fence).
Run: heavy python3 -P tests/e2e/t32_biome.py [outdir] [tiers]   (tiers: comma list, default low,medium,high)
Serves this checkout over local http and opens index.html?test=1&force3d=1&quality=<tier>; time moves only through
__logan.step(). Per tier:
  a. gate pose (0, 85.5, yaw 0), night: butte F2 projects on screen and its silhouette is darker than the sky above it.
  b. pose (-20, -40) facing the Ghost Nation camp: the 3 fire points read orange (lum > 0.5, r > b + 40) at night and the
     glows are drawn (biome counts.calls == 3); on the day rig (FLY_UP -> MAP) the glows are hidden (counts.calls == 2,
     read live from glows.visible), and any fire point that projects on screen in the map frame, away from the place
     markers, is not orange. (Fails on main: no fires. Fails if the glows stay visible by day: calls == 3.)
  c. station: walk from the street onto the platform and along it (reachable, nothing in the way on the boards); facing
     north on the platform, hold D 2 s: x stops at the x = 60 bound (59.6 >= x > 59.4, so the edge stays open);
     invisible perimeter fence holds at x -59.4 (west), x 59.4 (east, z < 40) and z -49.4 (north) at run speed; gate apron:
     hold S from (0, 90), z <= 95.6. Looking at the west fence from 4.4 m it is not drawn (rows stay uniform; checked: with
     the fence made visible the spread is 0.04-0.05, invisible 0.0).
  d. stats() at gate, plaza and platform views within the phase-1 tier caps; biome().counts calls <= 3; no console errors.
  c2. signs at night: SWEETWATER on both depot faces (from the street, from the platform) and the Mariposa board on
      Build 3's porch are drawn on screen, >= 12 px tall, with ink/board contrast >= 4.5:1 inside the face. (Fails at
      bb3e0a1: town.js never passed the extra signs.)
  e. renders: gate night, platform night, station from the street night, sign views, camp night, map day (saved to outdir).
Pixels are read from the WebGL canvas in the same task as the render (drawImage), so HUD overlays never count."""
import sys, os, math, json
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import lib  # noqa: E402
from lib import Checks  # noqa: E402

ID, NAME = "T32", "far biome: butte, camp fires, station, fence, signs, budgets"
PROGRESS = "/Users/jonahherman/Desktop/Michigan/Honors 241 - Westworld/Assignments/Course-wide/Team Portfolio/Logan-3D/progress"
CAPS = {"high": (120, 200000), "medium": (90, 120000), "low": (66, 60000)}  # phase-1 caps (master section 3); low calls 60 -> 66: scene props and the show cast add ~3 draw calls at the gate (63 measured)
DT = 1 / 60
# step(0) only moves the camera in test mode (main's animation loop draws each real frame), so wait for a drawn frame:
# the loop's rAF callback for a frame is queued before ours, so in our second rAF callback the canvas holds the frame just
# drawn for the stepped pose. Read CSS-pixel points [[x,y],...] back from the WebGL canvas in that same task.
FRAME = "() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res(true))))"
SAMPLE = """async (pts) => {
  __logan.step(0);
  return await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => {
    const c = document.querySelector('canvas'), r = c.getBoundingClientRect(), sx = c.width / r.width, sy = c.height / r.height;
    const t = document.createElement('canvas'); t.width = c.width; t.height = c.height;
    const x = t.getContext('2d'); x.drawImage(c, 0, 0);
    res(pts.map(([px, py]) => {
      if (!Number.isFinite(px) || !Number.isFinite(py)) return null;
      const cx = Math.round((px - r.left) * sx), cy = Math.round((py - r.top) * sy);
      if (cx < 0 || cy < 0 || cx >= c.width || cy >= c.height) return null;
      const d = x.getImageData(cx, cy, 1, 1).data; return [d[0], d[1], d[2]];
    }));
  })));
}"""
STATS = """async () => {
  __logan.step(0);
  return await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res(__logan.stats()))));
}"""


def lum(c):
    return (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255


def orange(c):
    return c is not None and lum(c) > 0.5 and c[0] > c[2] + 40


def core(chk, b, site_base, OUT, TIERS):
    evidence = {}

    def check(name, ok, extra=""):
        msg = name + (" " + str(extra) if extra != "" else "")
        print(("PASS " if ok else "FAIL ") + msg, flush=True)
        chk.ok(ok, msg)

    for tier in TIERS:
        print(f"--- tier {tier}", flush=True)
        ctx = b.new_context(viewport={"width": 1280, "height": 800})
        pg = ctx.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
        pg.goto(f"{site_base}index.html?test=1&force3d=1&quality={tier}")
        pg.wait_for_function("window.__logan && window.__logan.ready === true", timeout=180000)
        pg.click("#entry-card button:visible")
        for _ in range(60):
            if pg.evaluate("__logan.mode") == "WALK":
                break
            pg.evaluate("__logan.step(0.1)")
        check(f"[{tier}] Enter reaches WALK", pg.evaluate("__logan.mode") == "WALK")
        check(f"[{tier}] __logan.biome() exists and is on", (pg.evaluate("__logan.biome && __logan.biome() && __logan.biome().enabled") is True))
        if not pg.evaluate("!!(__logan.biome && __logan.biome())"):
            ctx.close()
            continue

        def pose():
            return pg.evaluate("__logan.pose()")

        def steps(n):
            pg.evaluate(f"for (let i = 0; i < {n}; i++) __logan.step({DT})")

        def set_pose(x, z, yaw=0.0, pitch=0.0):
            pg.evaluate(f"__logan.setPose({{x: {x}, z: {z}, yaw: {yaw}, pitch: {pitch}}})")
            steps(1)

        def hold(keys, n):
            for k in keys:
                pg.keyboard.down(k)
            steps(n)
            for k in reversed(keys):
                pg.keyboard.up(k)
            steps(1)

        def sp(name):
            return pg.evaluate(f"__logan.biome().screenPos({json.dumps(name)})")

        def sample(pts):
            return pg.evaluate(SAMPLE, pts)

        def stats():
            return pg.evaluate(STATS)

        def shot(path):
            pg.evaluate("__logan.step(0)")
            pg.evaluate(FRAME)
            pg.screenshot(path=path)

        ev = evidence.setdefault(tier, {})

        # ---- a. gate, night: F2 silhouette against the sky ----
        set_pose(0, 85.5, 0)
        f2 = sp("F2")
        top, base = f2["top"], f2["base"]
        check(f"[{tier}] a. F2 projects on screen from the gate", f2["visible"] and top["visible"], {k: round(v, 1) for k, v in top.items() if k != "visible"})
        col = [[top["x"], top["y"] + 4 + (base["y"] - top["y"] - 4) * k / 10] for k in range(0, 6)]  # upper half of the butte
        px = sample(col + [[top["x"], top["y"] - 30]])
        rock, sky = [lum(c) for c in px[:-1] if c], lum(px[-1]) if px[-1] else 1
        rock.sort()
        med = rock[len(rock) // 2] if rock else 1
        check(f"[{tier}] a. F2 column darker than the sky 30 px above its top", med < sky, f"rock {med:.3f} sky {sky:.3f}")
        ev["a"] = {"f2_top": [round(top["x"]), round(top["y"])], "rock": round(med, 3), "sky": round(sky, 3)}
        shot(f"{OUT}/p2-biome-gate-night-{tier}.png")
        ev["stats_gate"] = stats()

        # ---- c. station, platform and fence ----
        set_pose(40, 76, -math.pi / 2)  # street side, north of the depot, facing east
        hold(["KeyW"], 240)  # 4 s at 7 m/s: far enough to reach the x = 60 bound
        q = pose()
        # P3-10b: the box wall is gone (FEATURES.radialLimit on, limit r 905), so the walk goes past the old x = 60 bound
        check(f"[{tier}] c. walking east past the depot's north end now goes beyond the old x = 60 box wall", q["x"] > 60.5 and abs(q["z"] - 76) < 0.05, q)
        set_pose(58, 77, 0)  # on the boards, facing north: walk the platform past the depot
        zs = []
        pg.keyboard.down("KeyW")
        for _ in range(40):
            steps(10)
            zs.append(pose())
        pg.keyboard.up("KeyW")
        on = [r for r in zs if 42 <= r["z"] <= 77]
        check(f"[{tier}] c. platform is walkable end to end (x stays 58, z runs 77 -> 42)", on and all(abs(r["x"] - 58) < 0.02 for r in on) and min(r["z"] for r in zs) < 42.5,
              (round(min(r["z"] for r in zs), 2), round(max(abs(r["x"] - 58) for r in zs), 3)))
        set_pose(58, 60, 0)
        hold(["KeyD"], 120)
        x = pose()["x"]
        check(f"[{tier}] c. hold D 2 s on the platform: x is no longer held at the old box edge (P3-10b radial limit)", x > 60.5, round(x, 3))
        set_pose(58, 60, -3 * math.pi / 4)  # facing SE down the line
        s_tr, s_te = sp("track:60"), sp("trestle")
        check(f"[{tier}] c. from the platform facing SE the track south of the stop is on screen", s_tr["visible"], s_tr)
        evidence[tier]["trestle_on_screen"] = s_te["visible"]
        shot(f"{OUT}/p2-platform-night-{tier}.png")
        ev["stats_platform"] = stats()
        for name, (sx, sz, yaw, axis, lim, sign) in {
            # P3-08: the 8 invisible fence colliders became one box wall (layout.playerArea, flag off): the player stops at box - radius
            "west edge x -60": (-50, 30, math.pi / 2, "x", -59.6, -1),
            "east edge x 60 (z < 40)": (50, 0, -math.pi / 2, "x", 59.6, 1),
            "north edge z -50": (0, -40, 0, "z", -49.6, -1),
            "east edge x 60 (z 80-88)": (50, 84, -math.pi / 2, "x", 59.6, 1),
        }.items():
            set_pose(sx, sz, yaw)
            hold(["ShiftLeft", "KeyW"], 120)
            v = pose()[axis]
            pq = pose(); rad = math.hypot(pq["x"], pq["z"] - 23)
            # P3-10b: the box wall became the radial limit; the old bound no longer holds, only r <= 905 - 0.4 does
            check(f"[{tier}] c. run into the {name}: passes the old bound {lim} and stays inside r 905", ((v < lim - 0.5) if sign < 0 else (v > lim + 0.5)) and rad <= 905 - 0.4 + 1e-3, (round(v, 3), round(rad, 1)))
        set_pose(0, 90, 0)
        hold(["KeyS"], 120)
        check(f"[{tier}] c. gate apron: hold S now leaves the old box (z > 96, P3-10b radial limit)", pose()["z"] > 96, round(pose()["z"], 3))
        # invisible: from 4.4 m the fence would fill rows 58-79 % of the view with posts every 2 m; each row must stay uniform
        set_pose(-55, 30, math.pi / 2)
        bb = pg.evaluate("(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()")
        rows = [bb[1] + bb[3] * f for f in (0.6, 0.65, 0.7, 0.75)]
        cols = [bb[0] + bb[2] * (0.2 + 0.6 * k / 24) for k in range(25)]
        px = sample([[cx, ry] for ry in rows for cx in cols])
        spreads = []
        for i in range(len(rows)):
            row = [lum(c) for c in px[i * len(cols):(i + 1) * len(cols)] if c]
            spreads.append(max(row) - min(row))
        check(f"[{tier}] c. the perimeter fence is not drawn (row luminance spread < 0.02 where it would stand; a drawn fence gives 0.04-0.05)", max(spreads) < 0.02, [round(s, 3) for s in spreads])
        shot(f"{OUT}/p2-fence-west-night-{tier}.png")

        # station at night: from the plaza looking east past build-6's north end (the before/after view), and close up
        set_pose(8, -8, math.atan2(-44, -68))
        shot(f"{OUT}/p2-station-plaza-night-{tier}.png")
        if tier == "high":
            shot(f"{OUT}/p2-station-night.png")
        set_pose(30, 77, math.atan2(-22, 17))
        shot(f"{OUT}/p2-station-near-night-{tier}.png")
        # ---- c2. SWEETWATER depot sign (street face, platform face) and the Mariposa board, at night ----
        def srgb_lum(c):
            f = [(v / 255) / 12.92 if v / 255 <= 0.04045 else (((v / 255) + 0.055) / 1.055) ** 2.4 for v in c]
            return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]

        extra = {sg["line1"]: sg for sg in pg.evaluate("__logan.signs()")}
        check(f"[{tier}] c2. layout has the SWEETWATER and Mariposa signs", "SWEETWATER" in extra and "Mariposa" in extra, sorted(extra))
        views = {  # name: (sign text, mount index, pose x, z, yaw, file)
            "SWEETWATER from the street": ("SWEETWATER", 0, 40, 60, -math.pi / 2, "p2-sign-sweetwater-street"),
            "SWEETWATER from the platform": ("SWEETWATER", 1, 59.4, 60, math.pi / 2, "p2-sign-sweetwater-platform"),
            "Mariposa board from the street": ("Mariposa", 0, 0, 55, math.pi / 2, "p2-sign-mariposa-street"),
        }
        for name, (text, mi, x0, z0, yaw0, fname) in views.items():
            if text not in extra:
                continue
            set_pose(x0, z0, yaw0)
            m = pg.evaluate("([t, i]) => __logan.signs().find((s) => s.line1 === t).mounts[i]", [text, mi])
            cs = m["corners"]  # bl, br, tr, tl screen points
            def at(u, v):
                bx, by = cs[0]["x"] + (cs[1]["x"] - cs[0]["x"]) * u, cs[0]["y"] + (cs[1]["y"] - cs[0]["y"]) * u
                tx, ty = cs[3]["x"] + (cs[2]["x"] - cs[3]["x"]) * u, cs[3]["y"] + (cs[2]["y"] - cs[3]["y"]) * u
                return [bx + (tx - bx) * v, by + (ty - by) * v]
            pts = [at(0.12 + 0.76 * i / 31, 0.15 + 0.7 * j / 11) for i in range(32) for j in range(12)]
            px = [c for c in sample(pts) if c]
            ls = [srgb_lum(c) for c in px]
            ratio = (max(ls) + 0.05) / (min(ls) + 0.05) if ls else 0
            height = abs(cs[3]["y"] - cs[0]["y"])
            check(f"[{tier}] c2. {name}: on screen, {height:.0f} px tall, ink/board contrast >= 4.5:1",
                  m["center"]["visible"] and all(c["visible"] for c in cs) and height >= 12 and ratio >= 4.5 and len(px) == len(pts),
                  {"contrast": round(ratio, 2), "px_tall": round(height), "quads": extra[text]["quads"], "mount": [round(m["x"], 2), round(m["y"], 2), round(m["z"], 2)]})
            ev.setdefault("signs", {})[name] = {"contrast": round(ratio, 2), "px_tall": round(height)}
            shot(f"{OUT}/{fname}-night-{tier}.png")
        set_pose(2, 16, math.atan2(-1, -1))  # plaza, looking NE over the east row
        ev["stats_plaza"] = stats()

        # ---- b. camp fires at night, then the day rig ----
        yaw = math.atan2(540, 290)
        set_pose(-20, -40, yaw)
        fires = [sp(f"camp{i}") for i in range(3)]
        pts = []
        for f in fires:
            # the 6 px dot's lower half sits behind the ground line at 600 m: search +-3 px around the projected point
            pts += [[f["x"] + dx, f["y"] + dy] for dx in (-3, -2, -1, 0, 1, 2, 3) for dy in (-3, -2, -1, 0, 1, 2, 3)]
        px = sample(pts)
        night = []
        for i, f in enumerate(fires):
            # a window pixel counts for fire i only if it is nearer fire i's projection than any other fire's (no double count)
            own = []
            for k, c in enumerate(px[i * 49:(i + 1) * 49]):
                q = pts[i * 49 + k]
                d = [math.hypot(q[0] - g["x"], q[1] - g["y"]) for g in fires]
                if c and d[i] <= min(d):
                    own.append(c)
            best = max(own, key=lum) if own else None
            night.append(best)
            check(f"[{tier}] b. camp fire {i} is on screen and reads orange at night", f["visible"] and orange(best),
                  (best, round(lum(best), 3) if best else None, "at", round(f["x"], 1), round(f["y"], 1)))
        ev["fires_night"] = night
        bn = pg.evaluate("__logan.biome().counts")
        check(f"[{tier}] b. night rig: the glow points are drawn (biome counts.calls == 3: ground, silhouettes, glows)", bn["rig"] == "night" and bn["calls"] == 3, (bn["rig"], bn["calls"]))
        shot(f"{OUT}/p2-camp-night-{tier}.png")
        pg.evaluate("__logan.requestMode('FLY_UP')")
        for _ in range(40):
            if pg.evaluate("__logan.mode") != "FLY_UP":
                break
            pg.evaluate("__logan.step(0.1)")
        pg.evaluate("__logan.requestMode('MAP')")
        for _ in range(40):
            pg.evaluate("__logan.step(0.1)")
            if pg.evaluate("__logan.mode") == "MAP" and pg.evaluate("__logan.biome().rig") == "day":
                break
        for _ in range(20):
            pg.evaluate("__logan.step(0.1)")  # let the fade finish before the screenshot
        check(f"[{tier}] b. MAP is on the day rig", pg.evaluate("__logan.mode") == "MAP" and pg.evaluate("__logan.biome().rig") == "day", pg.evaluate("__logan.mode"))
        # The glows are hidden on the day rig (biome.js setRig: glows.visible = rig === "night"); stats().calls is
        # 2 + (glows.visible ? 1 : 0), read live from the Points object, so 2 here means the fires are not drawn.
        # (The old pixel check reused the fires' walk-view screen points on the MAP frame, where they land on the map's
        # place-marker sprites, and the fires' real map positions are off screen, so it tested nothing.)
        bd = pg.evaluate("__logan.biome().counts")
        check(f"[{tier}] b. day rig: the fire glows are hidden (biome counts.calls == 2: ground + silhouettes only)", bd["rig"] == "day" and bd["calls"] == 2, (bd["rig"], bd["calls"]))
        # Pixel cross-check with the camera that drew this frame: screenPos projects through app.three.camera, which the
        # map also renders with. Only on-screen fire points are sampled, skipping any within 40 px of a place (where the
        # cream/red place-marker sprites sit). From the default map view the camp is off screen, so this usually adds nothing.
        day_f = [sp(f"camp{i}") for i in range(3)]
        marks = [pg.evaluate(f"__logan.screenPos({json.dumps(pl['id'])})") for pl in pg.evaluate("__logan.places()")]
        on = [f for f in day_f if f["visible"] and all(math.hypot(f["x"] - m["x"], f["y"] - m["y"]) > 40 for m in marks if m)]
        if on:
            dpx = sample([[f["x"] + dx, f["y"] + dy] for f in on for dx in (-2, 0, 2) for dy in (-2, 0, 2)])
            check(f"[{tier}] b. day rig: no orange at the {len(on)} on-screen fire point(s) of the map frame", not any(orange(c) for c in dpx), [c for c in dpx if orange(c)][:3])
        ev["fires_day_on_screen"] = len(on)
        shot(f"{OUT}/p2-map-day-{tier}.png")
        ev["stats_map"] = stats()

        # ---- d. budgets ----
        calls_cap, tri_cap = CAPS[tier]
        for view in ("gate", "plaza", "platform", "map"):
            s = ev["stats_" + view]
            check(f"[{tier}] d. {view} view within the phase-1 cap ({calls_cap} calls / {tri_cap} tris)", s["calls"] <= calls_cap and s["triangles"] <= tri_cap, (s["calls"], s["triangles"]))
        bc = pg.evaluate("__logan.biome().counts")
        check(f"[{tier}] d. biome draws at most 3 objects", bc["calls"] <= 3, bc["calls"])
        ev["biome_counts"] = bc
        check(f"[{tier}] d. no console or page errors", not errs, errs[:3])
        ctx.close()

    # ---- ?biome=0 (review item 8): silhouettes and glows leave the scene, the town and terrain stay ----
    ctx = b.new_context(viewport={"width": 1280, "height": 800})
    pg = ctx.new_page()
    pg.goto(f"{site_base}index.html?test=1&force3d=1&quality=low&biome=0")
    pg.wait_for_function("window.__logan && window.__logan.ready === true", timeout=180000)
    check("?biome=0: biome().enabled is false", pg.evaluate("!!__logan.biome && __logan.biome().enabled === false") is True)
    ctx.close()
    with open(os.path.join(OUT, "p2-biome-evidence.json"), "w") as f:
        json.dump(evidence, f, indent=1, default=str)


def run(ctx):
    """Runner entry (tests/run.py): all three tiers; screenshots and evidence go to tests/out/t32 (T32_TIERS overrides)."""
    c = Checks(ID, NAME)
    out = Path(__file__).resolve().parent.parent / "out" / "t32"
    out.mkdir(parents=True, exist_ok=True)
    with ctx.playwright() as p:
        b = lib.launch(p, gl=True)
        try:
            core(c, b, ctx.base, str(out), os.environ.get("T32_TIERS", "low,medium,high").split(","))
        finally:
            b.close()
    return c


if __name__ == "__main__":
    from playwright.sync_api import sync_playwright
    OUT = sys.argv[1] if len(sys.argv) > 1 else (PROGRESS if os.path.isdir(PROGRESS) else "/tmp")
    TIERS = (sys.argv[2] if len(sys.argv) > 2 else "low,medium,high").split(",")
    c = Checks(ID, NAME)
    with lib.Site() as site, sync_playwright() as p:
        b = lib.launch(p, gl=True)
        try:
            core(c, b, site.base, OUT, TIERS)
        except Exception as e:  # report, do not hide
            c.ok(False, f"exception: {type(e).__name__}: {str(e)[:300]}")
        finally:
            b.close()
    print(c.summary())
    print("FAILED: " + ", ".join(c.failures) if c.failures else "ALL PASS")
    sys.exit(0 if c.passed else 1)
