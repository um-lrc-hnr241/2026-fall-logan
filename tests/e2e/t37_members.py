"""T37 (P2-05 WP5b/5c) Member page and Dreams inside the real reader: enter the town through the Enter button, walk to
host-jonah, open it with E and check the member page (embed, header hidden, Alfa Slab One, three fact cards, the journal
trail, one history entry); Escape closes. Then the same for Dreams: the Before/After slider answers ArrowLeft inside the
frame. Saves a screenshot of each (default tests/out/t37/, or the directory given as argv[1]).

Run by tests/run.py (ctx.base) or alone:  python3 -P tests/e2e/t37_members.py [screenshot-dir]"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import lib  # noqa: E402
from lib import Checks  # noqa: E402

ID, NAME = "T37", "Member page and Dreams in the reader"


def open_place(pg, place):
    pg.evaluate(f"__logan.teleport('{place}')")
    pg.evaluate("__logan.step(0.2)")
    pg.wait_for_selector("#hud-prompt:not([hidden])", timeout=5000)
    pg.keyboard.press("e")
    pg.wait_for_selector("#reader iframe", timeout=5000)
    pg.frame_locator("#reader iframe").locator("h1").first.wait_for(timeout=15000)
    pg.wait_for_function("""() => { const d = document.querySelector('#reader iframe').contentDocument;
        return d.readyState === 'complete' && d.fonts.status === 'loaded'; }""", timeout=15000)
    pg.wait_for_timeout(500)


def close_reader(pg, c, what):
    pg.keyboard.press("Escape")
    try:
        pg.wait_for_selector("#reader", state="detached", timeout=5000)
        closed = True
    except Exception:
        closed = False
    c.ok(closed and pg.evaluate("__logan.mode") == "WALK", f"Escape closes the {what} and returns to WALK")


def run(ctx):
    c = Checks(ID, NAME)
    out = Path(getattr(ctx, "screenshot", None) or Path(__file__).resolve().parent.parent / "out" / "t37")
    out.mkdir(parents=True, exist_ok=True)
    with ctx.playwright() as p:
        b = lib.launch(p, gl=True)
        pg, col = lib.new_page(b, viewport={"width": 1280, "height": 800})
        pg.goto(ctx.base + "index.html?test=1&force3d=1")
        lib.wait_ready(pg)
        pg.click("#entry-card button:visible")
        for _ in range(60):
            if pg.evaluate("__logan.mode") == "WALK":
                break
            pg.evaluate("__logan.step(0.1)")
        c.ok(pg.evaluate("__logan.mode") == "WALK", "Enter reaches WALK")
        hist0 = pg.evaluate("history.length")

        open_place(pg, "host-jonah")
        info = pg.evaluate("""() => { const w = document.querySelector('#reader iframe').contentWindow, d = w.document, q = s => d.querySelector(s);
            return { embed: d.documentElement.classList.contains('embed'), place: d.body.dataset.place,
              head: w.getComputedStyle(q('.site-head')).display, font: w.getComputedStyle(q('h1')).fontFamily,
              facts: d.querySelectorAll('.fact').length, trail: d.querySelectorAll('.revs .rev').length,
              cards: d.querySelectorAll('.essay-card').length, h1: q('h1').textContent.trim() }; }""")
        c.ok(info["embed"] and info["place"] == "host-jonah", f"embed, data-place host-jonah ({info['place']})")
        c.ok(info["head"] == "none", ".site-head hidden in the reader")
        c.ok(info["font"].startswith('"Alfa Slab One"'), f"h1 in Alfa Slab One ({info['font'][:30]})")
        c.ok(info["h1"] == "Jonah Herman" and info["facts"] == 3, f"name and three fact cards ({info['h1']}, {info['facts']})")
        c.ok(info["trail"] > 0 and info["cards"] > 0, f"journal trail {info['trail']} entries, {info['cards']} build cards")
        c.ok(pg.evaluate("history.length") == hist0 + 1, "reader added exactly one history entry")
        pg.screenshot(path=str(out / "p2-member-jonah.png"))
        c.note(f"screenshot {out / 'p2-member-jonah.png'}")
        close_reader(pg, c, "member page")

        open_place(pg, "dreams")
        fr = next(f for f in pg.frames if f.url.endswith("dreams.html?embed=1") or "dreams.html" in f.url)
        v0 = fr.get_attribute("#handle", "aria-valuenow")
        fr.focus("#handle")
        pg.keyboard.press("ArrowLeft")
        v1 = fr.get_attribute("#handle", "aria-valuenow")
        c.ok(v0 == "50" and v1 == "48", f"slider answers ArrowLeft inside the reader ({v0} -> {v1})")
        c.ok(pg.evaluate("history.length") == hist0 + 1, "Dreams added no history entry")
        fr.evaluate("document.getElementById('reveal').scrollIntoView()")
        pg.wait_for_timeout(200)
        pg.screenshot(path=str(out / "p2-dreams.png"))
        c.note(f"screenshot {out / 'p2-dreams.png'}")
        close_reader(pg, c, "Dreams page")
        c.ok(not col.problems(), f"zero console errors / failed requests {col.problems()[:3]}")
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

    with lib.Site() as site:
        res = run(SimpleNamespace(base=site.base, root=str(lib.ROOT), playwright=playwright,
                                  screenshot=sys.argv[1] if len(sys.argv) > 1 else None))
    print(res.summary())
    sys.exit(0 if res.passed else 1)
