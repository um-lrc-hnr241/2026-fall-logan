#!/usr/bin/env python3
"""Validate data/town.json (master plan 3.1). Stdlib only.

Usage:
  python3 tools/validate_town.py [path/to/town.json] [--hrefs SITE_ROOT]

The href-exists check is OFF unless --hrefs is given (skipped until WP3 has produced archive/,
per the master erratum). Exit code 0 = valid, 1 = errors (each printed on its own line).

The numbers below mirror js/world/layout.js exactly; keep the two in step.
"""
import json
import math
import os
import re
import sys

PLAYER_R = 0.4
FENCE_R = 0.2
GATE_POST = (1.5, 2.0, 6.25)  # w, d, dx
GATE_APPROACH = (0.0, 85.5, 0.0)
STAND_MAX = 1.0  # layout.js STAND_MAX: no standable top above this (a jump apex is 1.1 m)
PROP_R = {"lamp": 0.2, "trough": 0.8, "cactus": 0.6}
DEFAULT_PROP_R = 0.5
BUILDING_CLEARANCE = 2.0
CELL = 0.5

KINDS = {"building", "host", "landmark"}
VARIANTS = {"falsefront", "gable", "corner", "church", "scaffold", "arch"}
COLORS = {"red", "blue", "yellow", "purple", "orange", "green", "teal", "pink", "grey", "brown", "white", "host"}
STATUSES = {"open", "coming"}
PROP_TYPES = {"lamp", "trough", "well", "watertower", "windmill", "cactus", "fence", "station", "track", "board"}
RECT_PROPS = {"station"}  # props with w/d/rot: rect collider (layout.js)
NO_COLLIDER_PROPS = {"track", "board"}  # rails outside the bounds; a name board hung overhead
MAX_SUBSTEP = 0.2  # js/controls/collide.js: thinnest expanded obstacle must span 4 sub-steps
MAX_COLLIDERS = 60  # master K11
TRAIN_HALF_W, TRAIN_CLEAR = 1.6, 1.8  # master K3: train body edge at least 1.8 m outside the walk bounds
EDGE_FENCE = 1.0  # a fence within this distance of the bounds edge is the perimeter fence: it must be invisible (K11)
CROWD_KEYS = {"graph", "figures", "anchors"}
FIGURE_KEYS = {"id", "kind", "look", "tiers", "react", "name", "speed", "with", "post"}
NODE_KINDS = {"lane", "cross", "deck", "visit", "lean", "open", "exit"}
CROWD_CLEAR, CROWD_LEAN_CLEAR, CROWD_POST_CLEAR, CROWD_HOST, CROWD_DOOR = 0.75, 0.65, 0.65, 1.5, 1.2  # BUG-4: graph edges, lean spots against a wall, posts, hosts (centre), door line
FOLK_SPEED = (1.1, 1.5)
LOOK_RE = re.compile(r"^(cowhand|rancher|shopkeeper|drifter|prospector|washerwoman)-[0-2]$")
BANNED_CROWD = re.compile(r"ford|bernard|delos|mesa|\blab\b", re.I)
ID_RE = re.compile(r"^(gate|build-[1-8]|dreams|cornerstone|host-[a-z]+)$")


def finite(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def pair(v):
    return isinstance(v, list) and len(v) == 2 and all(finite(a) for a in v)


# ---------- geometry (mirrors layout.js) ----------
def _seg_dist(a, b, p):
    ex, ez = b[0] - a[0], b[1] - a[1]
    l2 = ex * ex + ez * ez
    t = 0 if l2 == 0 else max(0, min(1, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ez) / l2))
    return math.hypot(p[0] - a[0] - t * ex, p[1] - a[1] - t * ez)


def _segs_cross(a, b, c, d):
    def o(p, q, r):
        return (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
    return o(a, b, c) * o(a, b, d) < 0 and o(c, d, a) * o(c, d, b) < 0


class Rect:
    kind = "rect"

    def __init__(self, id, cx, cz, rot, w, d):
        self.id, self.cx, self.cz, self.rot, self.hw, self.hd = id, cx, cz, rot, w / 2.0, d / 2.0

    def dist(self, x, z):
        s, c = math.sin(self.rot), math.cos(self.rot)
        rx, rz = x - self.cx, z - self.cz
        lx, lz = rx * c - rz * s, rx * s + rz * c
        qx, qz = abs(lx) - self.hw, abs(lz) - self.hd
        return math.hypot(max(qx, 0), max(qz, 0)) + min(max(qx, qz), 0)

    def corners(self, grow=0.0):
        s, c = math.sin(self.rot), math.cos(self.rot)
        u, n = (c, -s), (s, c)
        hw, hd = self.hw + grow, self.hd + grow
        return [(self.cx + u[0] * a * hw + n[0] * b * hd, self.cz + u[1] * a * hw + n[1] * b * hd)
                for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]

    def bbox(self, pad=0.0):
        cs = self.corners(pad)
        return min(p[0] for p in cs), min(p[1] for p in cs), max(p[0] for p in cs), max(p[1] for p in cs)

    def samples(self):  # points used for overlap tests against capsules/circles are not needed
        return None


class Circle:
    kind = "circle"

    def __init__(self, id, cx, cz, r):
        self.id, self.cx, self.cz, self.r = id, cx, cz, r

    def dist(self, x, z):
        return math.hypot(x - self.cx, z - self.cz) - self.r

    def bbox(self, pad=0.0):
        return self.cx - self.r - pad, self.cz - self.r - pad, self.cx + self.r + pad, self.cz + self.r + pad


class Capsule:
    kind = "capsule"

    def __init__(self, id, ax, az, bx, bz, r):
        self.id, self.ax, self.az, self.bx, self.bz, self.r = id, ax, az, bx, bz, r

    def dist(self, x, z):
        dx, dz = self.bx - self.ax, self.bz - self.az
        l2 = dx * dx + dz * dz
        t = 0.0 if l2 == 0 else max(0.0, min(1.0, ((x - self.ax) * dx + (z - self.az) * dz) / l2))
        return math.hypot(x - (self.ax + t * dx), z - (self.az + t * dz)) - self.r

    def bbox(self, pad=0.0):
        return (min(self.ax, self.bx) - self.r - pad, min(self.az, self.bz) - self.r - pad,
                max(self.ax, self.bx) + self.r + pad, max(self.az, self.bz) + self.r + pad)

    def discs(self, step=0.1):
        length = math.hypot(self.bx - self.ax, self.bz - self.az)
        n = max(1, int(math.ceil(length / step)))
        return [Circle(self.id, self.ax + (self.bx - self.ax) * i / n, self.az + (self.bz - self.az) * i / n, self.r)
                for i in range(n + 1)]


def sat_overlap(a, b, grow=0.0):
    """Rotated-rect separating-axis test; each rect grown by `grow` per side."""
    ca, cb = a.corners(grow), b.corners(grow)
    for poly in (ca, cb):
        for i in range(4):
            x1, z1 = poly[i]
            x2, z2 = poly[(i + 1) % 4]
            ax, az = z1 - z2, x2 - x1
            pa = [p[0] * ax + p[1] * az for p in ca]
            pb = [p[0] * ax + p[1] * az for p in cb]
            if max(pa) <= min(pb) or max(pb) <= min(pa):
                return False
    return True


def overlap(a, b):
    """True when two colliders (rect/circle/capsule) intersect (no clearance)."""
    if a.kind == "capsule":
        return any(overlap(d, b) for d in a.discs())
    if b.kind == "capsule":
        return overlap(b, a)
    if a.kind == "rect" and b.kind == "rect":
        return sat_overlap(a, b)
    if a.kind == "circle" and b.kind == "circle":
        return math.hypot(a.cx - b.cx, a.cz - b.cz) < a.r + b.r
    rect, circ = (a, b) if a.kind == "rect" else (b, a)
    return rect.dist(circ.cx, circ.cz) < circ.r


def street_rect(street):
    x0, x1 = street["x"]
    z0, z1 = sorted((street["z_to"], street["z_from"]))
    return Rect("street", (x0 + x1) / 2, (z0 + z1) / 2, 0.0, x1 - x0, z1 - z0)


# ---------- build colliders ----------
def expand(town):
    """Return (building_rects, host_circles, gate_posts, prop_colliders, by_place_id)."""
    buildings, hosts, posts, props = [], [], [], []
    for p in town["places"]:
        fp = p["footprint"]
        x, z = p["pos"]
        rot = p.get("rot", 0)
        if p["kind"] == "host":
            hosts.append(Circle(p["id"], x, z, fp["r"]))
        elif p.get("variant") == "arch" or fp.get("solid") == "posts":
            for sgn, tag in ((-1, "W"), (1, "E")):
                ox, oz = math.cos(rot) * GATE_POST[2] * sgn, -math.sin(rot) * GATE_POST[2] * sgn
                posts.append(Rect(f"{p['id']}:post{tag}", x + ox, z + oz, rot, GATE_POST[0], GATE_POST[1]))
        else:
            buildings.append(Rect(p["id"], x, z, rot, fp["w"], fp["d"]))
    for i, pr in enumerate(town.get("props", [])):
        if pr["type"] == "fence":
            props.append(Capsule(f"fence:{i}", pr["from"][0], pr["from"][1], pr["to"][0], pr["to"][1], FENCE_R))
        elif pr["type"] in NO_COLLIDER_PROPS:
            continue
        elif pr["type"] in RECT_PROPS:
            props.append(Rect(f"{pr['type']}:{i}", pr["pos"][0], pr["pos"][1], pr.get("rot", 0), pr["w"], pr["d"]))
        else:
            r = pr.get("r", PROP_R.get(pr["type"], DEFAULT_PROP_R))
            props.append(Circle(f"{pr['type']}:{i}", pr["pos"][0], pr["pos"][1], r))
    return buildings, hosts, posts, props


def approach_pose(p):
    fp = p["footprint"]
    x, z = p["pos"]
    rot = p.get("rot", 0)
    if p["kind"] == "host":
        side = 1 if x > 0 else -1 if x < 0 else 0
        if side == 0:
            return (x, z + 1.8, 0.0)
        return (x - side * 1.8, z, -side * math.pi / 2)
    if p.get("variant") == "arch" or fp.get("solid") == "posts":
        return GATE_APPROACH
    reach = fp["d"] / 2 + 2.5
    return (x + math.sin(rot) * reach, z + math.cos(rot) * reach, rot)


# ---------- checks ----------
def check_schema(town, errs):
    for key in ("bounds", "spawn", "street", "places"):
        if key not in town:
            errs.append(f"schema: missing top-level '{key}'")
    if errs:
        return False
    b = town["bounds"]
    if not (isinstance(b, dict) and pair(b.get("x")) and pair(b.get("z")) and b["x"][0] < b["x"][1] and b["z"][0] < b["z"][1]):
        errs.append("schema: bounds needs x:[min,max], z:[min,max]")
    sp = town["spawn"]
    if not (isinstance(sp, dict) and pair(sp.get("pos")) and finite(sp.get("yaw_deg", 0))):
        errs.append("schema: spawn needs pos:[x,z] and numeric yaw_deg")
    st = town["street"]
    if not (isinstance(st, dict) and pair(st.get("x")) and finite(st.get("z_from")) and finite(st.get("z_to"))):
        errs.append("schema: street needs x:[a,b], z_from, z_to")
    elif isinstance(st.get("plaza"), dict) and not (pair(st["plaza"].get("center")) and finite(st["plaza"].get("r"))):
        errs.append("schema: street.plaza needs center and r")
    if not isinstance(town["places"], list) or not town["places"]:
        errs.append("schema: places must be a non-empty list")
        return False
    seen = set()
    for i, p in enumerate(town["places"]):
        pid = p.get("id") if isinstance(p, dict) else None
        where = f"places[{i}] ({pid})"
        if not isinstance(pid, str) or not ID_RE.match(pid):
            errs.append(f"{where}: id must match gate|build-1..8|dreams|cornerstone|host-<stem>")
        if pid in seen:
            errs.append(f"{where}: duplicate id")
        seen.add(pid)
        if p.get("kind") not in KINDS:
            errs.append(f"{where}: kind must be one of {sorted(KINDS)}")
            continue
        if not isinstance(p.get("label"), str) or not p["label"]:
            errs.append(f"{where}: label required")
        if not pair(p.get("pos")):
            errs.append(f"{where}: pos must be [x,z] finite")
        if not finite(p.get("rot", 0)):
            errs.append(f"{where}: rot must be finite")
        fp = p.get("footprint")
        if not isinstance(fp, dict):
            errs.append(f"{where}: footprint required")
            continue
        if p["kind"] == "host":
            if not (finite(fp.get("r")) and fp["r"] > 0 and finite(fp.get("h")) and fp["h"] > 0):
                errs.append(f"{where}: host footprint must be {{r,h}} positive")
        else:
            if not all(finite(fp.get(k)) and fp[k] > 0 for k in ("w", "d", "h")):
                errs.append(f"{where}: footprint must be {{w,d,h}} positive")
        if p["kind"] != "host" and p.get("variant") not in VARIANTS:
            errs.append(f"{where}: variant must be one of {sorted(VARIANTS)}")
        if p.get("color") not in COLORS:
            errs.append(f"{where}: color must be a palette key {sorted(COLORS)}")
        if p.get("status") not in STATUSES:
            errs.append(f"{where}: status must be open|coming")
        href = p.get("href")
        if not isinstance(href, str) or not href or href.startswith("/") or "://" in href:
            errs.append(f"{where}: href must be a non-empty site-relative path with no leading '/'")
        if p["kind"] == "building" and fp.get("solid") not in (None, "box"):
            errs.append(f"{where}: building footprint.solid must be absent or 'box'")
        for k in ("papers",):
            if k in p and not isinstance(p[k], list):
                errs.append(f"{where}: {k} must be a list")
        if "missing" in p and not (isinstance(p["missing"], list) and all(isinstance(m, str) for m in p["missing"])):
            errs.append(f"{where}: missing must be a list of member stems")
    for need in ("gate", "build-8"):
        if need not in seen:
            errs.append(f"schema: required place '{need}' missing")
    for i, pr in enumerate(town.get("props", [])):
        where = f"props[{i}]"
        t = pr.get("type") if isinstance(pr, dict) else None
        if t not in PROP_TYPES:
            errs.append(f"{where}: type must be one of {sorted(PROP_TYPES)}")
        elif t in ("fence", "track"):
            if "from_" in pr or not (pair(pr.get("from")) and pair(pr.get("to"))):
                errs.append(f"{where}: {t} needs from:[x,z] and to:[x,z] (key 'from', not 'from_')")
            if "invisible" in pr and (t != "fence" or not isinstance(pr["invisible"], bool)):
                errs.append(f"{where}: invisible must be true/false, and only on a fence")
        elif t in RECT_PROPS:
            if not pair(pr.get("pos")):
                errs.append(f"{where}: pos must be [x,z]")
            if not all(finite(pr.get(k)) and pr[k] > 0 for k in ("w", "d", "h")):
                errs.append(f"{where}: {t} needs positive w, d, h")
            if not finite(pr.get("rot", 0)):
                errs.append(f"{where}: rot must be finite")
            if "sign" in pr and not (isinstance(pr["sign"], str) and pr["sign"].strip()):
                errs.append(f"{where}: sign must be a non-empty string")
            pf = pr.get("platform")
            if pf is not None and not (isinstance(pf, dict) and pair(pf.get("x")) and pair(pf.get("z"))
                                       and pf["x"][0] < pf["x"][1] and pf["z"][0] < pf["z"][1]):
                errs.append(f"{where}: platform needs x:[min,max] and z:[min,max]")
        elif t == "board":
            if not pair(pr.get("pos")):
                errs.append(f"{where}: pos must be [x,z]")
            if not (isinstance(pr.get("text"), str) and pr["text"].strip()):
                errs.append(f"{where}: board needs text")
            if not (finite(pr.get("y")) and pr["y"] > 0 and all(finite(pr.get(k)) and pr[k] > 0 for k in ("w", "h"))):
                errs.append(f"{where}: board needs positive y, w, h")
            if not finite(pr.get("yaw", 0)):
                errs.append(f"{where}: yaw must be finite")
            if "at" in pr and pr["at"] not in seen:
                errs.append(f"{where}: board at {pr['at']!r} is not a place id")
        else:
            if not pair(pr.get("pos")):
                errs.append(f"{where}: pos must be [x,z]")
            if "r" in pr and not (finite(pr["r"]) and pr["r"] > 0):
                errs.append(f"{where}: r must be positive")
            if "top" in pr and not (finite(pr["top"]) and pr["top"] > 0):
                errs.append(f"{where}: top must be positive")
            if "standable" in pr and not isinstance(pr["standable"], bool):
                errs.append(f"{where}: standable must be true/false")
            if pr.get("standable") is True and not (finite(pr.get("top")) and pr["top"] <= STAND_MAX):
                errs.append(f"{where}: a standable prop needs a top of at most {STAND_MAX} m")
            if t in ("well", "watertower", "windmill") and (pr.get("standable") or "top" in pr):
                errs.append(f"{where}: {t} is a wall, never standable")
            if t in ("well", "watertower", "windmill") and "r" not in pr:
                errs.append(f"{where}: {t} must carry its own r")
    return not errs


def check_bounds(town, buildings, hosts, posts, props, errs):
    bx, bz = town["bounds"]["x"], town["bounds"]["z"]
    for c in buildings + hosts + posts + props:
        x0, z0, x1, z1 = c.bbox()
        if x0 < bx[0] or x1 > bx[1] or z0 < bz[0] or z1 > bz[1]:
            errs.append(f"bounds: {c.id} extends outside bounds")
    sx, sz = town["spawn"]["pos"]
    if not (bx[0] <= sx <= bx[1] and bz[0] <= sz <= bz[1]):
        errs.append("bounds: spawn outside bounds")


def check_buildings(town, buildings, errs):
    for i in range(len(buildings)):
        for j in range(i + 1, len(buildings)):
            if sat_overlap(buildings[i], buildings[j], BUILDING_CLEARANCE / 2):
                errs.append(f"overlap: {buildings[i].id} and {buildings[j].id} are closer than {BUILDING_CLEARANCE} m")
    street = street_rect(town["street"])
    for b in buildings:
        if b.id == "build-8":
            continue  # the church (and the plaza circle) are the only allowed street intrusions
        if sat_overlap(b, street):
            errs.append(f"street: {b.id} intrudes into the street rectangle")


def check_props(town, buildings, hosts, posts, props, errs):
    street = street_rect(town["street"])
    solids = buildings + posts
    for i, pr in enumerate(props):
        for s in solids:
            if overlap(pr, s):
                errs.append(f"prop: {pr.id} overlaps {s.id}")
        for h in hosts:
            if overlap(pr, h):
                errs.append(f"prop: {pr.id} overlaps {h.id}")
        if overlap(pr, street):
            errs.append(f"prop: {pr.id} intrudes into the street")
        for other in props[i + 1:]:
            if pr.kind == "capsule" and other.kind == "capsule":
                continue  # fence segments meet at their joints
            if overlap(pr, other):
                errs.append(f"prop: {pr.id} overlaps {other.id}")
    for i, h in enumerate(hosts):
        for s in solids:
            if overlap(h, s):
                errs.append(f"host: {h.id} overlaps {s.id}")
        for o in hosts[i + 1:]:
            if overlap(h, o):
                errs.append(f"host: {h.id} overlaps {o.id}")
    for p in posts:
        for b in buildings:
            if overlap(p, b):
                errs.append(f"gate: {p.id} overlaps {b.id}")


def check_poses(town, errs):
    for p in town["places"]:
        a = approach_pose(p)
        if not all(finite(v) for v in a):
            errs.append(f"pose: {p['id']} approach not finite")
    sp = town["spawn"]
    if not all(finite(v) for v in (*sp["pos"], sp.get("yaw_deg", 0))):
        errs.append("pose: spawn not finite")


def check_reachability(town, all_colliders, errs, extra_points=()):
    bx, bz = town["bounds"]["x"], town["bounds"]["z"]
    nx, nz = int(math.ceil((bx[1] - bx[0]) / CELL)), int(math.ceil((bz[1] - bz[0]) / CELL))
    blocked = bytearray(nx * nz)
    for c in all_colliders:
        x0, z0, x1, z1 = c.bbox(PLAYER_R)
        i0, i1 = max(0, int((x0 - bx[0]) / CELL) - 1), min(nx - 1, int((x1 - bx[0]) / CELL) + 1)
        j0, j1 = max(0, int((z0 - bz[0]) / CELL) - 1), min(nz - 1, int((z1 - bz[0]) / CELL) + 1)
        for j in range(j0, j1 + 1):
            cz = bz[0] + (j + 0.5) * CELL
            for i in range(i0, i1 + 1):
                if c.dist(bx[0] + (i + 0.5) * CELL, cz) < PLAYER_R:
                    blocked[j * nx + i] = 1

    def cell(x, z):
        return int((x - bx[0]) // CELL), int((z - bz[0]) // CELL)

    si, sj = cell(*town["spawn"]["pos"])
    if not (0 <= si < nx and 0 <= sj < nz) or blocked[sj * nx + si]:
        errs.append("reach: spawn is inside or too close to a collider")
        return
    seen = bytearray(nx * nz)
    seen[sj * nx + si] = 1
    stack = [(si, sj)]
    while stack:
        i, j = stack.pop()
        for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            a, b = i + di, j + dj
            if 0 <= a < nx and 0 <= b < nz and not seen[b * nx + a] and not blocked[b * nx + a]:
                seen[b * nx + a] = 1
                stack.append((a, b))
    for p in town["places"]:
        ax, az, _ = approach_pose(p)
        for c in all_colliders:
            if c.dist(ax, az) <= 0:
                errs.append(f"approach: {p['id']} approach ({ax:.2f},{az:.2f}) lies inside collider {c.id}")
                break
        i, j = cell(ax, az)
        if not (0 <= i < nx and 0 <= j < nz) or not seen[j * nx + i]:
            errs.append(f"reach: {p['id']} approach ({ax:.2f},{az:.2f}) is not reachable from spawn")
    for name, (px, pz) in extra_points:
        i, j = cell(px, pz)
        if not (0 <= i < nx and 0 <= j < nz) or not seen[j * nx + i]:
            errs.append(f"reach: {name} ({px:.2f},{pz:.2f}) is not reachable from spawn")


def check_station(town, all_colliders, errs):
    """p2-03 R3c rules: thin walls, collider count, invisible perimeter fence, track clearance, platform open edge.
    Returns the platform points that must be reachable from spawn."""
    bx, bz = town["bounds"]["x"], town["bounds"]["z"]
    for c in all_colliders:
        half = min(c.hw, c.hd) if c.kind == "rect" else c.r
        if 2 * (half + PLAYER_R) < 4 * MAX_SUBSTEP - 1e-9:
            errs.append(f"thin: {c.id} expanded width {2 * (half + PLAYER_R):.2f} m is under 4 sub-steps ({4 * MAX_SUBSTEP} m)")
    if len(all_colliders) > MAX_COLLIDERS:
        errs.append(f"colliders: {len(all_colliders)} colliders (max {MAX_COLLIDERS}, K11)")
    points = []
    for i, pr in enumerate(town.get("props", [])):
        t = pr["type"]
        if t == "fence":
            edge = min(min(abs(x - bx[0]), abs(x - bx[1])) for x in (pr["from"][0], pr["to"][0]))
            edge_z = min(min(abs(z - bz[0]), abs(z - bz[1])) for z in (pr["from"][1], pr["to"][1]))
            on_x = abs(pr["from"][0] - pr["to"][0]) < 1e-9 and edge <= EDGE_FENCE
            on_z = abs(pr["from"][1] - pr["to"][1]) < 1e-9 and edge_z <= EDGE_FENCE
            if (on_x or on_z) and pr.get("invisible") is not True:
                errs.append(f"fence: props[{i}] runs along the bounds edge and must be invisible (K11)")
        elif t == "track":
            (ax, az), (qx, qz) = pr["from"], pr["to"]
            n = max(1, int(math.ceil(math.hypot(qx - ax, qz - az))))
            gap = min(math.hypot(max(bx[0] - x, 0, x - bx[1]), max(bz[0] - z, 0, z - bz[1]))
                      for x, z in ((ax + (qx - ax) * k / n, az + (qz - az) * k / n) for k in range(n + 1)))
            if gap < TRAIN_HALF_W + TRAIN_CLEAR - 1e-9:
                errs.append(f"track: props[{i}] passes {gap:.2f} m from the walk bounds "
                            f"(need {TRAIN_HALF_W + TRAIN_CLEAR:.1f} for the train, K3)")
        elif t in RECT_PROPS and pr.get("platform"):
            px, pz = pr["platform"]["x"], pr["platform"]["z"]
            if px[0] < bx[0] or px[1] > bx[1] + 1e-9 or pz[0] < bz[0] or pz[1] > bz[1]:
                errs.append(f"platform: props[{i}] platform lies outside the bounds")
            zm = (pz[0] + pz[1]) / 2
            for a in all_colliders:
                if a.kind == "capsule" and a.dist(px[1], zm) < PLAYER_R + 0.2:
                    errs.append(f"platform: {a.id} closes the platform edge at ({px[1]},{zm}) (it must stay open)")
            for zz in (pz[0] + 1.5, zm - 9, zm + 9, pz[1] - 1.5):  # walkable boards along the edge, beside the depot
                points.append((f"platform props[{i}]", (min(px[1], bx[1]) - PLAYER_R - 0.3, zz)))
    return points


def edge_samples(a, b, step=0.25):
    """Points along the segment a-b every `step` metres, both ends included."""
    k = max(1, int(math.ceil(math.hypot(b[0] - a[0], b[1] - a[1]) / step)))
    return [(a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k) for j in range(k + 1)]


def check_crowd(town, all_colliders, hosts, errs):
    """BUG-4 rules, mirroring tests/unit/crowd-data.test.mjs: schema, a connected walk graph in bounds and clear of walls, props and
    hosts, dwell spots clear of the door lines, posts clear, tier counts, no non-park ids. Porch posts and clutter are checked in the
    unit test (they come from layout.js formulas). Absent `crowd` is fine."""
    cr = town.get("crowd")
    if cr is None:
        return
    if not isinstance(cr, dict) or set(cr) - CROWD_KEYS or not {"graph", "figures"} <= set(cr):
        errs.append("crowd: needs exactly the keys graph, figures, anchors (anchors optional)")
        return
    if BANNED_CROWD.search(json.dumps(cr)):
        errs.append("crowd: a non-park id (Ford, Bernard, Delos, Mesa, lab) is not allowed (K22)")
    bx, bz = town["bounds"]["x"], town["bounds"]["z"]
    lines = []  # door -> reading point segments
    for p in town["places"]:
        if p["kind"] == "building" and p.get("variant") != "arch":
            r, d = p.get("rot", 0), p["footprint"]["d"]
            door = (p["pos"][0] + math.sin(r) * d / 2, p["pos"][1] + math.cos(r) * d / 2)
            reach = d / 2 + 2.5
            lines.append((p["id"], door, (p["pos"][0] + math.sin(r) * reach, p["pos"][1] + math.cos(r) * reach)))
    for k, a in (cr.get("anchors") or {}).items():
        if not pair(a):
            errs.append(f"crowd: anchors.{k} must be [x, z]")
    g = cr["graph"]
    nodes = {}
    for n in g.get("nodes", []):
        nid = n.get("id")
        if not nid or nid in nodes or n.get("k") not in NODE_KINDS or not pair(n.get("p")):
            errs.append(f"crowd: node {nid!r} needs a unique id, a kind {sorted(NODE_KINDS)} and p [x, z]")
            continue
        nodes[nid] = n
        x, z = n["p"]
        if not (bx[0] <= x <= bx[1] and bz[0] <= z <= bz[1]):
            errs.append(f"crowd: node {nid} is outside the bounds")
        if n["k"] in ("visit", "lean", "open") and not (finite(n.get("face")) or pair(n.get("look"))):
            errs.append(f"crowd: dwell node {nid} needs a face (degrees) or a look [x, z]")
        if n["k"] in ("visit", "lean", "open") and not (pair(n.get("s")) and 0 < n["s"][0] <= n["s"][1]):
            errs.append(f"crowd: dwell node {nid} needs s [min, max] seconds")
        for h in hosts:
            if math.hypot(x - h.cx, z - h.cz) < CROWD_HOST - 1e-6:
                errs.append(f"crowd: node {nid} is within {CROWD_HOST} m of {h.id}")
        for did, door, appr in lines:
            if n["k"] in ("visit", "lean", "open") and _seg_dist(door, appr, (x, z)) < CROWD_DOOR - 1e-6:
                errs.append(f"crowd: dwell node {nid} is within {CROWD_DOOR} m of the door line of {did}")
    adj = {k: set() for k in nodes}
    for e in g.get("edges", []):
        if not (isinstance(e, list) and len(e) == 2 and e[0] in nodes and e[1] in nodes and e[0] != e[1]):
            errs.append(f"crowd: edge {e!r} must name two different nodes")
            continue
        adj[e[0]].add(e[1]); adj[e[1]].add(e[0])
        a, b = nodes[e[0]]["p"], nodes[e[1]]["p"]
        for x, z in edge_samples(a, b):
            lean = nodes[e[0]]["k"] == "lean" or nodes[e[1]]["k"] == "lean"
            bad = next((c.id for c in all_colliders if c.dist(x, z) < (CROWD_LEAN_CLEAR if lean and c.id not in ("gate",) else CROWD_CLEAR) - 1e-6 and not str(c.id).startswith("host")), None)
            if bad:
                errs.append(f"crowd: edge {e[0]}-{e[1]} passes within {CROWD_CLEAR} m of {bad} at ({x:.2f},{z:.2f})")
                break
            if not (bx[0] <= x <= bx[1] and bz[0] <= z <= bz[1]):
                errs.append(f"crowd: edge {e[0]}-{e[1]} leaves the bounds at ({x:.2f},{z:.2f})")
                break
            if any(math.hypot(x - h.cx, z - h.cz) < CROWD_HOST - 1e-6 for h in hosts):
                errs.append(f"crowd: edge {e[0]}-{e[1]} passes within {CROWD_HOST} m of a host at ({x:.2f},{z:.2f})")
                break
        if nodes[e[0]]["k"] in ("lane", "cross", "open", "exit") and nodes[e[1]]["k"] in ("lane", "cross", "open", "exit"):
            for did, door, appr in lines:
                if _segs_cross(a, b, door, appr):
                    errs.append(f"crowd: lane edge {e[0]}-{e[1]} crosses the door line of {did}")
    if nodes:  # one connected graph, with at least two exits
        seen, todo = set(), [next(iter(nodes))]
        while todo:
            k = todo.pop()
            if k not in seen:
                seen.add(k); todo += list(adj[k])
        if len(seen) != len(nodes):
            errs.append(f"crowd: the walk graph is not connected ({len(seen)} of {len(nodes)} nodes reachable)")
        if sum(1 for n in nodes.values() if n["k"] == "exit") < 2:
            errs.append("crowd: the walk graph needs at least two exit nodes")
    ids, counts = set(), {"low": 0, "medium": 0, "high": 0}
    for f in cr["figures"]:
        fid = f.get("id")
        if not fid or fid in ids or set(f) - FIGURE_KEYS or f.get("kind") not in ("folk", "named"):
            errs.append(f"crowd: figure {fid!r} needs a unique id, kind folk or named and only the schema's keys")
            continue
        ids.add(fid)
        tiers = f.get("tiers")
        if not isinstance(tiers, list) or not tiers or set(tiers) - set(counts):
            errs.append(f"crowd: figure {fid} tiers must be a non-empty list of low, medium, high")
            continue
        if f["kind"] == "folk":
            for t in tiers:
                counts[t] += 1
            if not LOOK_RE.match(str(f.get("look", ""))):
                errs.append(f"crowd: figure {fid} look {f.get('look')!r} is not a folk look")
        if "post" not in f:
            if not (finite(f.get("speed")) and FOLK_SPEED[0] <= f["speed"] <= FOLK_SPEED[1]) and f["kind"] == "folk":
                errs.append(f"crowd: figure {fid} speed must be {FOLK_SPEED[0]}-{FOLK_SPEED[1]} m/s")
        elif not (isinstance(f.get("post"), list) and len(f["post"]) >= 3 and all(finite(v) for v in f["post"][:3])):
            errs.append(f"crowd: figure {fid} needs a post [x, z, yaw_deg, action] or a speed")
        if "with" in f and "post" in f:
            errs.append(f"crowd: figure {fid} cannot be both a pair walker and a standing post")
        if "post" in f:
            x, z = f["post"][:2]
            if not (bx[0] <= x <= bx[1] and bz[0] <= z <= bz[1]):
                errs.append(f"crowd: figure {fid} post is outside the bounds")
            bad = next((c.id for c in all_colliders if c.dist(x, z) < CROWD_POST_CLEAR - 1e-6), None)
            if bad:
                errs.append(f"crowd: figure {fid} post is within {CROWD_POST_CLEAR} m of {bad}")
            if any(math.hypot(x - h.cx, z - h.cz) < CROWD_HOST for h in hosts):
                errs.append(f"crowd: figure {fid} post is within {CROWD_HOST} m of a host")
            for did, door, appr in lines:
                if _seg_dist(door, appr, (x, z)) < CROWD_DOOR:
                    errs.append(f"crowd: figure {fid} post is within {CROWD_DOOR} m of the door line of {did}")
    for f in cr["figures"]:
        if "with" in f and f["with"] not in ids:
            errs.append(f"crowd: figure {f['id']} walks with unknown figure {f['with']!r}")
    folk = [f for f in cr["figures"] if f.get("kind") == "folk"]
    if folk and [counts["low"], counts["medium"], counts["high"]] != [6, 12, 18]:
        errs.append(f"crowd: folk per tier must be 6 / 12 / 18, found {counts['low']} / {counts['medium']} / {counts['high']}")


def check_hrefs(town, root, errs):
    for p in town["places"]:
        path = p["href"].split("#")[0].split("?")[0]
        if not os.path.isfile(os.path.join(root, path)):
            errs.append(f"href: {p['id']} -> {path} does not exist under {root}")
        for paper in p.get("papers", []):
            pp = paper.get("href", "").split("#")[0]
            if pp and not os.path.isfile(os.path.join(root, pp)):
                errs.append(f"href: {p['id']} paper -> {pp} does not exist under {root}")


def validate(town, hrefs_root=None):
    errs = []
    try:
        ok = check_schema(town, errs)
    except (KeyError, TypeError, AttributeError) as e:  # malformed shapes surface as schema errors
        return [f"schema: malformed ({type(e).__name__}: {e})"]
    if not ok:
        return errs
    buildings, hosts, posts, props = expand(town)
    check_bounds(town, buildings, hosts, posts, props, errs)
    check_buildings(town, buildings, errs)
    check_props(town, buildings, hosts, posts, props, errs)
    check_poses(town, errs)
    allc = buildings + hosts + posts + props
    plat = check_station(town, allc, errs)
    check_crowd(town, allc, hosts, errs)
    check_reachability(town, allc, errs, plat)
    if hrefs_root:
        check_hrefs(town, hrefs_root, errs)
    return errs


def main(argv):
    args = argv[1:]
    root = None
    if "--hrefs" in args:
        k = args.index("--hrefs")
        root = args[k + 1]
        del args[k:k + 2]
    path = args[0] if args else os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data", "town.json")
    try:
        with open(path, encoding="utf-8") as f:
            town = json.load(f)
    except (OSError, ValueError) as e:
        print(f"FAIL: cannot read {path}: {e}")
        return 1
    errs = validate(town, root)
    if errs:
        print(f"FAIL: {len(errs)} problem(s) in {path}")
        for e in errs:
            print("  - " + e)
        return 1
    print(f"OK: {path} ({len(town['places'])} places, {len(town.get('props', []))} props)"
          + ("" if root else "; href-exists check skipped (no --hrefs)"))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
