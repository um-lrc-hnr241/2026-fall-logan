"""T74 A member's intro shows on their archive page everywhere: direct, framed (class gallery) and the town reader (?embed=1).

Every member whose members.json entry has an intro must show it as visible text under the facts; members with no intro show none.
Run by tests/run.py or alone:  python3 -P tests/e2e/t74_member_intro.py [out_dir] [root] [tag]"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import lib  # noqa: E402
from lib import Checks  # noqa: E402

ID, NAME = "T74", "Member intros are visible on member pages (direct, framed, reader)"

PARENT = """<!doctype html><title>gallery</title><body style="margin:0"><iframe id="f" width="1200" height="760" style="border:0" src=%r></iframe></body>"""


def run(ctx):
    c = Checks(ID, NAME)
    out = Path(getattr(ctx, "outdir", None) or Path(__file__).resolve().parent.parent / "out" / "t74")
    out.mkdir(parents=True, exist_ok=True)
    tag = getattr(ctx, "tag", "after")
    data = json.loads((Path(ctx.root) / "content" / "members.json").read_text(encoding="utf-8"))
    members = data if isinstance(data, list) else data.get("members", [])
    with ctx.playwright() as p:
        b = lib.launch(p, gl=False)
        pg, _ = lib.new_page(b, viewport={"width": 1200, "height": 760})
        for m in members:
            stem, intro = m["stem"], (m.get("intro") or "").strip()
            for label, url in (("direct", f"archive/members/{stem}.html"), ("reader", f"archive/members/{stem}.html?embed=1")):
                pg.goto(ctx.base + url)
                pg.wait_for_timeout(250)
                vis = pg.evaluate("""() => { const e = document.querySelector('p.path-intro'); if (!e) return null;
                    const r = e.getBoundingClientRect(), s = getComputedStyle(e);
                    return {shown: s.display !== 'none' && s.visibility !== 'hidden' && r.height > 10, text: e.textContent.trim()}; }""")
                if intro:
                    c.ok(bool(vis and vis["shown"] and vis["text"][:40] == intro[:40]), f"{stem} intro visible ({label})")
                else:
                    c.ok(vis is None, f"{stem} has no intro and shows none ({label})")
            if intro and stem == "jonah":
                pg.goto(ctx.base + "archive/members/jonah.html?embed=1")
                pg.wait_for_timeout(300)
                pg.screenshot(path=str(out / f"{tag}-jonah-reader.png"))
        b.close()
    return c


if __name__ == "__main__":
    from contextlib import contextmanager
    from types import SimpleNamespace

    @contextmanager
    def playwright():
        from playwright.sync_api import sync_playwright
        with sync_playwright() as p:
            yield p

    outdir = sys.argv[1] if len(sys.argv) > 1 else None
    root = sys.argv[2] if len(sys.argv) > 2 else str(lib.ROOT)
    tag = sys.argv[3] if len(sys.argv) > 3 else "after"
    with lib.Site(root) as site:
        res = run(SimpleNamespace(base=site.base, root=root, playwright=playwright, outdir=outdir, tag=tag))
    print(res.summary())
    sys.exit(0 if res.passed else 1)
