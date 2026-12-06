#!/usr/bin/env python3
"""Compile content/dialogue/src/*.dlg -> data/dialogue/<id>.json, data/thinkers.json and the
review page content/review/dialogue-script.html.   --check FILE...  lints only (exit 1 on error).

.dlg grammar (one file per character; '#' starts a comment):
  header:   character: id | name: Full Name | status: DRAFT|REVIEWED|APPROVED | thinker: id
            overhead: <line, <25 words> | src: S1E1 Title or S2E3 Title (or 'own' = our line; overhead: none + src: none = no quote, name and role only) | farewell: <line>
            by: <optional speaker of the overhead quote if not the character, e.g. Dolores, as Wyatt>
  node:     == id ==            (nodes 'start' and optional 'return_visit' are special)
  guards:   if seen(flag) -> node | if !seen(flag) -> node | if visited(build-3) -> node
            if talked(id) -> node | if loop >= 2 -> node        (top to bottom, on entry)
  effects:  set flag | clear flag
  echo:     echo: S1E4   (optional, once per node: the written scene echoes that episode; shown as a small tag)
  text:     plain line = narration;  Name: "spoken line" (<=140 chars);  src: S1E3 Title (after a spoken
            line = a real show quote, <25 words);  note: author-only (review page only)
  replies:  * "text" -> target | open build-N | thinker id | set flag      (<=4 per node)
            * (leave)          = leave the conversation          ('-> end' also ends)
"""
import glob
import html
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import check_build_links as cbl  # noqa: E402

STATUSES = ("DRAFT", "REVIEWED", "APPROVED")
MAX_LINE, MAX_REPLIES, MAX_SRC_WORDS = 140, 4, 24
FORBIDDEN = r"exams?"  # Dec 5: Ford, Bernard, Delos, Arnold, Elsie are now cast (27 class-team namesakes), so their names are allowed
PROFANE = r"fuck\w*|shit\w*|bitch\w*|bastard|asshole|damn\w*|cunt|dick|piss\w*"
GRAPHIC = r"gore|gory|entrails|disembowel\w*|dismember\w*|mutilat\w*|decapitat\w*|beheaded|torture\w*|bloodbath|brutal\w*"
BAD_WORDS = re.compile(r"\b(%s|%s|%s)\b" % (FORBIDDEN, PROFANE, GRAPHIC), re.I)
SRC_RE = re.compile(r"^S[12]E(10|[1-9])\b")
ID_RE = re.compile(r"^[a-z0-9_]+$")
GUARD_RE = re.compile(r"^if\s+(!)?(seen|visited|talked)\(([\w.\-]+)\)\s*->\s*(\w+)$|^if\s+loop\s*>=\s*(\d+)\s*->\s*(\w+)$")
REPLY_RE = re.compile(r'^\*\s*(?:"(.+?)"|\((leave)\))\s*(?:->\s*(\w+))?\s*((?:\|.*)?)$')
SAY_RE = re.compile(r'^([A-Z][^:"]{0,40}):\s*"(.*)"$')


class DlgError(Exception):
    pass


def strip_comment(line):
    i = line.rfind(" #")
    if i >= 0 and '"' not in line[i:]:
        line = line[:i]
    return line.strip()


def parse(text, fname="<dlg>"):
    errors = []
    def err(n, msg):
        errors.append("%s:%d: %s" % (fname, n, msg))
    d = {"v": 1, "id": None, "name": None, "status": None, "thinker": None, "overhead": None,
         "overheadSrc": None, "farewell": None, "start": "start", "returnNode": None, "nodes": {}}
    node, last_say = None, None
    for n, raw in enumerate(text.splitlines(), 1):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        line = strip_comment(line)
        m = re.fullmatch(r"==\s*(\S+)\s*==", line)
        if m:
            node, last_say = m.group(1), None
            if not ID_RE.match(node):
                err(n, "node id '%s' must be lowercase [a-z0-9_]" % node)
            if node in d["nodes"]:
                err(n, "duplicate node '%s'" % node)
            d["nodes"][node] = {"guards": [], "beats": [], "replies": [], "set": [], "clear": [], "notes": [], "line": n}
            continue
        if node is None:
            m = re.fullmatch(r"(character|name|status|thinker|overhead|src|by|farewell):\s*(.*)", line)
            if not m:
                err(n, "expected a header field before the first node, got: %s" % line[:40])
                continue
            k, v = m.group(1), m.group(2).strip().strip('"')
            if k == "src":
                d["overheadSrc"] = v
            elif k == "character":
                d["id"] = v
            elif k == "by":
                d["overheadBy"] = v
            else:
                d[k] = v
            continue
        nd = d["nodes"][node]
        g = GUARD_RE.match(line)
        if line.startswith("if "):
            if not g:
                err(n, "bad guard: %s" % line)
            elif g.group(5) is not None:
                nd["guards"].append({"if": "loop", "n": int(g.group(5)), "neg": False, "goto": g.group(6)})
            else:
                nd["guards"].append({"if": g.group(2), "arg": g.group(3), "neg": bool(g.group(1)), "goto": g.group(4)})
        elif re.match(r"(set|clear)\s+[\w.]+$", line):
            k, f = line.split()
            nd[k].append(f)
        elif re.match(r"echo:", line):
            ev = line[5:].strip()
            if not SRC_RE.match(ev):
                err(n, "echo '%s' must be an episode S1E1..S2E10" % ev)
            elif "echo" in nd:
                err(n, "node '%s' has two echo: lines" % node)
            else:
                nd["echo"] = ev
        elif line.startswith("note:"):
            nd["notes"].append(line[5:].strip())
        elif line.startswith("src:"):
            if last_say is None:
                err(n, "src: must follow a spoken line")
            else:
                last_say["src"] = line[4:].strip()
        elif line.startswith("*"):
            m = REPLY_RE.match(line)
            if not m or (m.group(2) is None and m.group(3) is None):
                err(n, "bad reply (use  * \"text\" -> node | open x | thinker y | set z): %s" % line)
                continue
            r = {"text": m.group(1) or "(leave)", "to": m.group(3) or "end", "open": None, "thinker": None, "set": [], "line": n}
            for part in filter(None, (p.strip() for p in m.group(4).split("|"))):
                k, _, v = part.partition(" ")
                if k == "open": r["open"] = v.strip()
                elif k == "thinker": r["thinker"] = v.strip()
                elif k == "set": r["set"].append(v.strip())
                else: err(n, "unknown reply effect '%s'" % part)
            nd["replies"].append(r)
        else:
            m = SAY_RE.match(line)
            if m:
                last_say = {"kind": "say", "who": m.group(1), "text": m.group(2), "src": None, "line": n}
                nd["beats"].append(last_say)
            else:
                last_say = None
                nd["beats"].append({"kind": "narr", "text": line, "line": n})
    if errors:
        raise DlgError("\n".join(errors))
    if d["id"] and "return_visit" in d["nodes"]:
        d["returnNode"] = "return_visit"
    return d


def words(s):
    return len(s.split())


def lint(d, fname, thinkers, town_ids, cast_ids):
    e = []
    add = lambda msg: e.append("%s: %s" % (fname, msg))
    cid = d["id"] or ""
    if d["overhead"] == "none" and d["overheadSrc"] == "none":  # no verified show line: nametag shows name + role only
        d["overhead"], d["overheadSrc"] = "", ""
    for k in ("id", "name", "status", "thinker", "farewell") + (("overhead", "overheadSrc") if d["overhead"] != "" else ()):
        if not d[k]:
            add("missing header field '%s'" % ("character" if k == "id" else "src" if k == "overheadSrc" else k))
    if d["status"] and d["status"] not in STATUSES:
        add("status '%s' must be one of %s" % (d["status"], "/".join(STATUSES)))
    if cid and not ID_RE.match(cid):
        add("character id '%s' must be lowercase [a-z0-9_]" % cid)
    if cid and not cid.startswith("_") and cid not in cast_ids:
        add("character '%s' is not in data/cast.json" % cid)
    if d["thinker"] and d["thinker"] not in thinkers:
        add("thinker '%s' is not in thinkers.json" % d["thinker"])
    if d["overhead"] and words(d["overhead"]) > MAX_SRC_WORDS:
        add("overhead quote is %d words (limit %d)" % (words(d["overhead"]), MAX_SRC_WORDS))
    if d["overheadSrc"] and d["overheadSrc"] != "own" and not SRC_RE.match(d["overheadSrc"]):
        add("src '%s' must start with an episode S1E1..S2E10" % d["overheadSrc"])
    nodes = d["nodes"]
    if "start" not in nodes:
        add("no 'start' node")
    texts = [d["name"] or "", d["overhead"] or "", d["farewell"] or ""]
    for nid, nd in nodes.items():
        w = "node '%s'" % nid
        if len(nd["replies"]) > MAX_REPLIES:
            add("%s has %d replies (max %d)" % (w, len(nd["replies"]), MAX_REPLIES))
        if not nd["replies"]:
            add("%s is a dead end (no replies; add a '* (leave)')" % w)
        if nid == "start" and len(nd["replies"]) < 2:
            add("node 'start' needs at least 2 replies")
        for g in nd["guards"]:
            if g["goto"] == "end":
                add("%s: guard target 'end' is not a node; use a reply -> end" % w)
            elif g["goto"] not in nodes:
                add("%s: '%s' points to no such node '%s'" % (w, g["goto"], g["goto"]))
        for r in nd["replies"]:
            if r["to"] != "end" and r["to"] not in nodes:
                add("%s: '%s' points to no such node '%s'" % (w, r["text"], r["to"]))
        for g in nd["guards"]:
            if g["if"] == "visited" and not re.fullmatch(r"build-\d+", g["arg"]):
                add("%s: visited() needs a build id like build-3, got '%s'" % (w, g["arg"]))
        for b in nd["beats"]:
            texts.append(b["text"])
            if b["kind"] == "say" and len(b["text"]) > MAX_LINE:
                add("%s line %d: spoken line is %d characters (max %d)" % (w, b["line"], len(b["text"]), MAX_LINE))
            if b.get("src"):
                if not SRC_RE.match(b["src"]):
                    add("%s line %d: src '%s' must start with S1E1..S1E10" % (w, b["line"], b["src"]))
                if words(b["text"]) > MAX_SRC_WORDS:
                    add("%s line %d: quoted line is %d words (limit %d)" % (w, b["line"], words(b["text"]), MAX_SRC_WORDS))
        for r in nd["replies"]:
            texts.append(r["text"])
            if len(r["text"]) > MAX_LINE:
                add("%s: reply is over %d characters" % (w, MAX_LINE))
            if r["open"] and r["open"] not in town_ids:
                add("%s: open '%s' is not a place in town.json" % (w, r["open"]))
            th = r["thinker"] or d["thinker"]
            if r["thinker"] and r["thinker"] not in thinkers:
                add("%s: thinker '%s' is not in thinkers.json" % (w, r["thinker"]))
            if r["open"] and th in thinkers:
                msg = cbl.check_link(th, r["open"], thinkers)
                if msg:
                    add("%s: %s" % (w, msg))
        texts += nd["notes"]
    for t in texts:
        m = BAD_WORDS.search(t)
        if m:
            add("forbidden word '%s' in: %s" % (m.group(0), t[:50]))
    if "start" in nodes:
        depth, seen, q = {"start": 1}, {"start"}, ["start"]
        while q:
            x = q.pop(0)
            for t in [g["goto"] for g in nodes[x]["guards"]] + [r["to"] for r in nodes[x]["replies"]]:
                if t in nodes and t not in seen:
                    seen.add(t); depth[t] = depth[x] + 1; q.append(t)
        reach = set(seen)
        if d["returnNode"]:
            reach |= {"return_visit"}
            q = ["return_visit"]
            while q:
                x = q.pop(0)
                for t in [g["goto"] for g in nodes[x]["guards"]] + [r["to"] for r in nodes[x]["replies"]]:
                    if t in nodes and t not in reach:
                        reach.add(t); q.append(t)
        for nid in nodes:
            if nid not in reach:
                add("node '%s' is an orphan (unreachable from start)" % nid)
        if max(depth.values()) < 2:
            add("needs at least 2 levels of branching")
    return e


def compile_text(text, fname, thinkers, town_ids, cast_ids):
    d = parse(text, fname)
    errs = lint(d, fname, thinkers, town_ids, cast_ids)
    if errs:
        raise DlgError("\n".join(errs))
    d["status"] = d["status"].lower()
    return d


def load_context():
    th = json.load(open(os.path.join(ROOT, "content", "dialogue", "thinkers.src.json")))
    town = {p["id"] for p in json.load(open(os.path.join(ROOT, "data", "town.json")))["places"]}
    cast = {f["id"] for f in json.load(open(os.path.join(ROOT, "data", "cast.json")))["figures"]}
    return th, town, cast


def describe_guard(g):
    if g["if"] == "loop":
        return "if you have walked the loop %d or more times" % g["n"]
    what = {"seen": "the flag '%s' is set", "visited": "you have opened %s", "talked": "you have talked to %s"}[g["if"]] % g["arg"]
    return ("if not: " if g["neg"] else "if ") + what.replace("if not: ", "")


def review_html(chars):
    e = html.escape
    out = ['<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Dialogue scripts: review</title><style>'
           'body{font:16px/1.5 Georgia,serif;max-width:46em;margin:2em auto;padding:0 1em;color:#222;background:#faf6ee}'
           'h1{margin-bottom:0}h2{border-top:3px double #8a7a55;padding-top:.6em;margin-top:2.2em}'
           '.stamp{display:inline-block;border:3px solid #b33;color:#b33;font:700 14px monospace;padding:1px 8px;transform:rotate(-4deg);margin-left:.6em;letter-spacing:.1em}'
           '.stamp.REVIEWED{border-color:#a80;color:#a80}.stamp.APPROVED{border-color:#272;color:#272}'
           '.node{margin:1.2em 0 0;padding-left:1em;border-left:3px solid #ccb}.nid{font:12px monospace;color:#776}'
           '.narr{font-style:italic;color:#555}.say b{font-variant:small-caps}.src{font-size:13px;color:#666}'
           '.guard,.eff,.note{font:13px monospace;color:#555}.note{background:#eef;padding:2px 6px}'
           'ol.rep{margin:.4em 0 0 1.2em}ol.rep li{margin:.2em 0}.meta{font-size:14px;color:#555}</style></head><body>'
           '<h1>Dialogue scripts</h1><p class="meta">Read each character like a play. Replies are numbered and show where they lead. '
           'To approve a script, change <code>status: DRAFT</code> in its .dlg file to REVIEWED or APPROVED. '
           'Lines marked <em>src</em> are short real quotes with an episode; everything else is written by us.</p>']
    for d in chars:
        out.append('<h2>%s<span class="stamp %s">%s</span></h2>' % (e(d["name"]), d["status"].upper(), d["status"].upper()))
        out.append('<p class="meta">id: %s | thinker: %s | overhead quote: &ldquo;%s&rdquo; (%s) | farewell: &ldquo;%s&rdquo;</p>' % (
            e(d["id"]), e(d["thinker"]), e(d["overhead"]), e(d["overheadSrc"]), e(d["farewell"])))
        for nid, nd in d["nodes"].items():
            label = nid + (" (first visit)" if nid == "start" else " (return visit)" if nid == "return_visit" else "")
            out.append('<div class="node"><div class="nid">scene: %s</div>' % e(label))
            for g in nd["guards"]:
                out.append('<div class="guard">%s, jump to %s</div>' % (e(describe_guard(g)), e(g["goto"])))
            for f in nd["set"]:
                out.append('<div class="eff">sets flag %s</div>' % e(f))
            for b in nd["beats"]:
                if b["kind"] == "narr":
                    out.append('<div class="narr">%s</div>' % e(b["text"]))
                else:
                    s = ' <span class="src">[src: %s]</span>' % e(b["src"]) if b.get("src") else ""
                    out.append('<div class="say"><b>%s:</b> &ldquo;%s&rdquo;%s</div>' % (e(b["who"]), e(b["text"]), s))
            for t in nd["notes"]:
                out.append('<div class="note">note: %s</div>' % e(t))
            out.append('<ol class="rep">')
            for r in nd["replies"]:
                x = ""
                if r["open"]: x += " opens %s;" % r["open"]
                if r["thinker"]: x += " thinker card: %s;" % r["thinker"]
                if r["set"]: x += " sets %s;" % ", ".join(r["set"])
                out.append('<li>&ldquo;%s&rdquo; &rarr; <b>%s</b><span class="eff">%s</span></li>' % (e(r["text"]), e("(end)" if r["to"] == "end" else r["to"]), e(x)))
            out.append('</ol></div>')
    out.append('</body></html>')
    return "\n".join(out)


def main(argv):
    th, town, cast = load_context()
    if argv and argv[0] == "--check":
        bad = 0
        for f in argv[1:]:
            try:
                compile_text(open(f, encoding="utf-8").read(), os.path.basename(f), th, town, cast)
                print("ok", f)
            except DlgError as ex:
                bad += 1
                print(str(ex), file=sys.stderr)
        return 1 if bad else 0
    files = sorted(glob.glob(os.path.join(ROOT, "content", "dialogue", "src", "*.dlg")))
    out_dir = os.path.join(ROOT, "data", "dialogue")
    os.makedirs(out_dir, exist_ok=True)
    chars, bad = [], 0
    for f in files:
        try:
            chars.append(compile_text(open(f, encoding="utf-8").read(), os.path.basename(f), th, town, cast))
        except DlgError as ex:
            bad += 1
            print(str(ex), file=sys.stderr)
    if bad:
        return 1
    for d in chars:
        for nd in d["nodes"].values():
            nd.pop("line", None)
            for b in nd["beats"]: b.pop("line", None)
            for r in nd["replies"]: r.pop("line", None)
        json.dump(d, open(os.path.join(out_dir, d["id"] + ".json"), "w"), indent=1)
    json.dump({"ids": [d["id"] for d in chars]}, open(os.path.join(out_dir, "index.json"), "w"))
    tj = {k: {"name": v["name"], "unit": v["unit"], "reading": v["reading"],
              "builds": ["build-%d" % b for b in cbl.builds_for(v["terms"])]} for k, v in th.items()}
    json.dump(tj, open(os.path.join(ROOT, "data", "thinkers.json"), "w"), indent=1)
    os.makedirs(os.path.join(ROOT, "content", "review"), exist_ok=True)
    open(os.path.join(ROOT, "content", "review", "dialogue-script.html"), "w", encoding="utf-8").write(review_html(chars))
    print("compiled %d characters: %s" % (len(chars), ", ".join(d["id"] for d in chars)))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
