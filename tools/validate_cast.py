#!/usr/bin/env python3
"""Validate data/cast.json (P3-07): each figure has id, name, look, anchor [x, z] and either a two-point route starting at the anchor
(+ speed) or a facing in degrees; optional season ("S1" or "S2"), ep (episode tag such as "S1E4", shown after the name) and role (short text); a figure outside the town bounds lies inside the
open world (r 905 from the origin); everything is 8 m from the spawn. A dialogue script is optional (placeholders have none yet).
Wall and door clearances are checked by tests/unit/crowd-named.test.mjs. Run: python3 -I tools/validate_cast.py"""
import json, math, os, re, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
LOOKS = {"dolores", "teddy", "mib", "maeve", "clementine", "hector", "armistice", "lawrence", "william", "logan",
         "angela", "rebus", "pickett", "ford", "bernard", "arnold", "elsie", "theresa", "hale", "stubbs", "felix", "sylvester", "akecheta", "emily", "juliet", "jamesdelos", "wyatt",
         "peterabernathy", "lawrencesdaughter", "majorcraddock", "ellazo", "slimmiller"}
WORLD_R = 905
errs = []

def load(rel):
    with open(os.path.join(ROOT, rel), encoding="utf-8") as f: return json.load(f)

def pt(v):
    return isinstance(v, list) and len(v) == 2 and all(isinstance(n, (int, float)) and not isinstance(n, bool) for n in v)

cast, town = load("data/cast.json"), load("data/town.json")
b = town.get("bounds") or {}
(x0, x1), (z0, z1) = b.get("x", [-60, 60]), b.get("z", [-50, 96])
spawn = town["spawn"]["pos"]
ids = set()
for f in cast.get("figures", []):
    i = f.get("id", "?")
    if not isinstance(f.get("id"), str) or i in ids: errs.append(f"{i}: id missing or duplicate")
    ids.add(i)
    if not isinstance(f.get("name"), str) or not f["name"]: errs.append(f"{i}: name missing")
    if f.get("look") not in LOOKS: errs.append(f"{i}: look {f.get('look')!r} unknown")
    if f.get("season", "S1") not in ("S1", "S2"): errs.append(f"{i}: season must be S1 or S2")
    if "role" in f and not (isinstance(f["role"], str) and len(f["role"]) <= 60): errs.append(f"{i}: role must be short text")
    if "ep" in f and not (isinstance(f["ep"], str) and re.fullmatch(r"S[12]E\d{1,2}", f["ep"])): errs.append(f"{i}: ep must look like S1E4")
    if "ep" in f and f["ep"][:2] != f.get("season", "S1"): errs.append(f"{i}: ep {f['ep']} does not match season {f.get('season', 'S1')}")
    if not pt(f.get("anchor")): errs.append(f"{i}: anchor must be [x, z]"); continue
    pts = [f["anchor"]]
    if "route" in f:
        r = f["route"]
        if not (isinstance(r, list) and len(r) == 2 and all(pt(p) for p in r)): errs.append(f"{i}: route must be two [x, z] points"); continue
        if r[0] != f["anchor"]: errs.append(f"{i}: route must start at the anchor")
        if not isinstance(f.get("speed"), (int, float)) or not 0.3 <= f["speed"] <= 1.6: errs.append(f"{i}: speed 0.3 to 1.6 m/s needed on a route")
        pts = r
    elif not isinstance(f.get("face"), (int, float)): errs.append(f"{i}: a standing figure needs face (degrees)")
    for x, z in pts:
        if not (x0 + 1 <= x <= x1 - 1 and z0 + 1 <= z <= z1 - 1) and math.hypot(x, z) > WORLD_R: errs.append(f"{i}: ({x}, {z}) outside the open world")
        if math.hypot(x - spawn[0], z - spawn[1]) < 8: errs.append(f"{i}: ({x}, {z}) within 8 m of the spawn")
if errs:
    print("\n".join("FAIL " + e for e in errs)); sys.exit(1)
print(f"cast ok: {len(ids)} figures")
