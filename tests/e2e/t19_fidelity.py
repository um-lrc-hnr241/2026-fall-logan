"""T19 archive fidelity: the verifier's independent inventory (tests/baseline/inventory.json, from inventory.py's own
parser of the Maze source) against the generated archive/. Every inventory block present, verbatim (modulo whitespace
and markdown markers), in order, in the right scope; nothing dropped. No browser. Reads files from ctx.root."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import inventory as inv  # noqa: E402
from lib import Checks  # noqa: E402

ID, NAME = "T19", "archive fidelity"
FIG_PAGE = {"index.html": "team.html", "dreams.html": "dreams.html", "jonah.html": "members/jonah.html",
            "kaylee.html": "members/kaylee.html", "neve.html": "members/neve.html", "team.html": "team.html"}


def load(root, rel):
    f = Path(root) / "archive" / rel
    return inv.Page(f.read_text(encoding="utf-8")) if f.is_file() else None


def in_order(els, blocks, label, c):
    """Each block's text must equal some element's text, later than the previous match. Reports every miss."""
    pos, ok = 0, True
    texts = [e["text"] for e in els]
    for b in blocks:
        t = b["text"]
        if b["type"] == "meta:due":
            continue  # checked separately (the archive formats the date)
        if b["type"] in ("eyebrow",):
            continue
        if b["type"] == "link":
            continue
        try:
            k = texts.index(t, pos)
        except ValueError:
            seen_early = t in texts
            c.ok(False, f"{label}: block missing{' (present but out of order)' if seen_early else ''}: [{b['type']}] {t[:70]!r}")
            ok = False
            continue
        pos = k + 1
    return ok


def run(ctx):
    c = Checks(ID, NAME)
    root = Path(ctx.root)
    base_path = Path(__file__).resolve().parent.parent / "baseline" / "inventory.json"
    if not base_path.is_file():
        c.ok(False, "tests/baseline/inventory.json missing (run tests/inventory.py --write)")
        return c
    iv = json.loads(base_path.read_text(encoding="utf-8"))
    for msg in inv.check_counts(iv):
        c.ok(False, "inventory counts: " + msg)
    c.ok(iv["counts"]["individual_papers"] == 15 and iv["counts"]["team_papers"] == 2 and iv["counts"]["journal_entries"] == 51,
         "inventory counts are 15 individual papers / 2 team papers / 51 journal entries")
    # is the committed baseline still what the Maze source parses to? (warn only: a legitimate re-import changes it)
    try:
        fresh = inv.build_inventory()
        if fresh["counts"] != iv["counts"] or [p["blocks"] for p in fresh["papers"]] != [p["blocks"] for p in iv["papers"]]:
            c.note("baseline differs from a fresh parse of site-preview; refresh with inventory.py --write if the Maze changed on purpose")
    except SystemExit:
        pass

    cache = {}

    def page(rel):
        if rel not in cache:
            cache[rel] = load(root, rel)
        return cache[rel]

    # individual papers: member page (#build-N) and build page (#<stem>)
    for p in iv["papers"]:
        stem, n = p["stem"], p["build"]
        due = next((b["text"] for b in p["blocks"] if b["type"] == "meta:due"), None)
        for rel, anchor in ((f"members/{stem}.html", f"build-{n}"), (f"builds/build-{n}.html", stem)):
            pg = page(rel)
            label = f"{p['id']} in {rel}#{anchor}"
            if pg is None:
                c.ok(False, f"{label}: page missing")
                continue
            sc = pg.scope(anchor)
            if sc is None:
                c.ok(False, f"{label}: paper container #{anchor} missing")
                continue
            before = len(c.failures)
            in_order(sc, p["blocks"], label, c)
            if due and rel.startswith("builds/") and due.lower() not in pg.els[0]["text"].lower():
                c.ok(False, f"{label}: due date {due!r} not shown on the page")
            c.ok(len(c.failures) == before, f"{label}: all {len(p['blocks'])} blocks verbatim and in order")

    # team papers on team.html
    tp = page("team.html")
    for t in iv["team"]:
        label = f"{t['id']} in team.html#build-{t['build']}"
        if tp is None:
            c.ok(False, "archive/team.html missing")
            break
        sc = tp.scope(f"build-{t['build']}")
        if sc is None:
            c.ok(False, f"{label}: container missing")
            continue
        before = len(c.failures)
        in_order(sc, t["blocks"], label, c)
        link = next((b for b in t["blocks"] if b["type"] == "link"), None)
        if link:
            c.ok(any(e["tag"] == "a" and (e["href"] or "").endswith("cornerstone.html#bib") for e in sc), f"{label}: Cornerstone bibliography link kept")
        eb = next((b["text"] for b in t["blocks"] if b["type"] == "eyebrow"), "")
        date = " ".join(eb.split(" ")[-2:])  # "September 25"
        if date:
            mon, day = date.split(" ")[0][:3].lower(), date.split(" ")[-1]
            txt = " ".join(e["text"] for e in sc).lower()
            c.ok(mon in txt and day in txt, f"{label}: due date {date} shown")
        c.ok(len(c.failures) == before, f"{label}: all {len(t['blocks'])} blocks verbatim and in order")

    # journals: every entry (title + blocks) on its member page, in order
    for stem in sorted({j["stem"] for j in iv["journals"]}):
        pg = page(f"members/{stem}.html")
        entries = [j for j in iv["journals"] if j["stem"] == stem]
        if pg is None:
            c.ok(False, f"members/{stem}.html missing")
            continue
        sc = pg.scope("journal") or pg.els
        seq = []
        for j in entries:
            seq.append({"type": "title", "text": j["title"]})
            seq.extend(j["blocks"])
        before = len(c.failures)
        in_order(sc, seq, f"journal {stem}", c)
        c.ok(len(c.failures) == before, f"journal {stem}: {len(entries)} entries, {len(seq)} blocks verbatim and in order")

    # images and captions
    for im in iv["images"]:
        rel = FIG_PAGE.get(im["page"])
        pg = page(rel) if rel else None
        if pg is None:
            c.ok(False, f"image {im['base']}: archive page for {im['page']} missing")
            continue
        got = [i for i in pg.imgs if i["src"].split("/")[-1] == im["base"]]
        c.ok(bool(got) and any(inv.norm(g["alt"]) == im["alt"] for g in got), f"image {im['base']} (from {im['page']}) present in archive/{rel} with its alt text")
    for fg in iv["figures"]:
        rel = FIG_PAGE.get(fg["page"])
        pg = page(rel) if rel else None
        if pg is None:
            continue
        texts = {e["text"] for e in pg.els}
        for cap in fg["captions"]:
            c.ok(cap in texts, f"caption kept in archive/{rel}: {cap[:60]!r}")

    # team page workshop artifacts: DeepDream header, Build 2, second illustration, Build 6 (document order)
    if tp is not None:
        order = []
        for im in tp.imgs:
            order.append((max(im["scope"]) if im["scope"] else 0, im["src"].split("/")[-1]))
        b2, b6 = tp.ids.get("build-2"), tp.ids.get("build-6")
        dd = next((i for i, n in order if n == "deepdream.jpg"), None)
        hg = next((i for i, n in order if n == "hegel-consciousness.jpg"), None)
        c.ok(None not in (b2, b6, dd, hg) and dd < b2 < hg < b6, "team.html order: DeepDream header, Build 2, second illustration, Build 6")

    # manifest (WP3): checked once it exists
    mf = root / "archive" / "manifest.json"
    if not mf.is_file():
        c.gap("archive/manifest.json not built yet (WP3): manifest vs inventory not checked")
    else:
        try:
            m = json.loads(mf.read_text(encoding="utf-8"))
        except ValueError as e:
            c.ok(False, f"manifest.json is not valid JSON: {e}")
            m = []
        ids = [x.get("id") for x in m]
        c.ok(len(ids) == len(set(ids)), "manifest ids unique")
        for x in m:
            for k in ("id", "build", "member", "title", "url", "source_ref", "first_hash"):
                if k not in x or x[k] in (None, ""):
                    if not (k == "title" and x.get("member") is not None):
                        c.ok(False, f"manifest entry {x.get('id')}: field {k} missing")
        want = {(p["stem"], p["build"]) for p in iv["papers"]} | {("team", t["build"]) for t in iv["team"]}
        have = {(str(x.get("member")), int(x.get("build", -1))) for x in m}
        c.ok(want <= have, f"manifest covers every inventory paper (missing: {sorted(want - have)})")
        fold = lambda t: t.replace("\u2018", "'").replace("\u2019", "'").replace("\u201c", '"').replace("\u201d", '"')
        first = {}
        for p in iv["papers"]:
            first[(p["stem"], p["build"])] = next(b["text"] for b in p["blocks"] if b["type"] == "p")
        for t in iv["team"]:
            first[("team", t["build"])] = next(b["text"] for b in t["blocks"] if b["type"] == "p")
        import hashlib
        for x in m:
            key = (str(x.get("member")), int(x.get("build", -1)))
            if key in first:
                want_h = hashlib.sha256(fold(first[key]).encode("utf-8")).hexdigest()
                c.ok(x.get("first_hash") == want_h, f"manifest {x.get('id')}: first_hash is sha256 of the normalized first paragraph of MY inventory")
        for x in m:
            u = str(x.get("url", "")).split("#")[0]
            c.ok((root / u).is_file() or (root / "archive" / u).is_file(), f"manifest url exists: {x.get('url')}")
    return c
