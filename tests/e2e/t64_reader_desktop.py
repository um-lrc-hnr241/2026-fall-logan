"""T64 reader body is never blank on desktop. Run: heavy python3 -P tests/e2e/t64_reader_desktop.py [outdir]
At 1280x800 (?test=1) open the Build 1 reader with E. The archive page is its own document that loads after the shell opens, so the
iframe request is held back 1.5 s: the reader body (everything under the header bar) must already show visible text (a loading note)
and, once the page arrives, the page itself (non-empty text, opacity > 0.5, height > 200 px). Prints PASS/FAIL per check."""
import sys, os, re
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import lib
from playwright.sync_api import sync_playwright

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(lib.ROOT, "out", "t64")
os.makedirs(OUT, exist_ok=True)
fails = []
def check(name, ok, extra=""):
    print(("PASS " if ok else "FAIL ") + name + (" " + str(extra) if extra != "" else ""), flush=True)
    if not ok: fails.append(name)

# visible text of the reader body: the iframe document if it has any, plus any visible shell text under the bar
BODY = """() => {
  const r = document.querySelector('#reader'); if (!r) return null;
  const vis = (e) => { const s = getComputedStyle(e), b = e.getBoundingClientRect(); return s.visibility !== 'hidden' && s.display !== 'none' && !e.closest('[hidden]') && +s.opacity > 0.5 && b.height > 0; };
  let text = '', h = 0, op = 1;
  const f = r.querySelector('iframe'), d = f && f.contentDocument;
  if (d && d.body && d.readyState === 'complete' && d.location.href !== 'about:blank') {
    text += d.body.innerText.trim(); const fb = f.getBoundingClientRect(); h = fb.height; op = +getComputedStyle(f).opacity;
  }
  for (const e of r.querySelectorAll('*')) {
    if (e.closest('.reader-bar') || e.closest('iframe') || e.classList.contains('reader-sentinel')) continue;
    if (e.children.length === 0 && vis(e) && e.textContent.trim()) { text += e.textContent.trim(); h = Math.max(h, r.querySelector('.reader-body') ? r.querySelector('.reader-body').getBoundingClientRect().height : 0); }
  }
  return { len: text.length, h, op, sample: text.slice(0, 60) };
}"""

with lib.Site() as site, sync_playwright() as p:
    b = lib.launch(p, gl=True)
    pg, col = lib.new_page(b, viewport={"width": 1280, "height": 800})
    pg.route(re.compile(r".*/archive/builds/build-1\.html.*"), lambda route: (pg.wait_for_timeout(1500), route.continue_()))
    pg.goto(site.base + "index.html?test=1&force3d=1")
    lib.wait_ready(pg)
    pg.click("#entry-card button:visible")
    for _ in range(60):
        if pg.evaluate("__logan.mode") == "WALK": break
        pg.evaluate("__logan.step(0.1)")
    check("Enter reaches WALK", pg.evaluate("__logan.mode") == "WALK")
    pg.evaluate("__logan.teleport('build-1')")
    pg.evaluate("__logan.step(0.2)")
    pg.wait_for_selector("#hud-prompt:not([hidden])", timeout=8000)
    pg.keyboard.press("e")
    pg.wait_for_selector("#reader iframe", timeout=5000)
    early = pg.evaluate(BODY)
    pg.screenshot(path=os.path.join(OUT, "t64-early.png"))
    check("reader body shows visible text before the page arrives", bool(early) and early["len"] > 0 and early["op"] > 0.5 and early["h"] > 200, early)
    pg.wait_for_function("""() => { const f = document.querySelector('#reader iframe'), d = f && f.contentDocument;
        return d && d.readyState === 'complete' && d.body && d.body.innerText.length > 200; }""", timeout=20000)
    pg.wait_for_timeout(400)
    late = pg.evaluate(BODY)
    pg.screenshot(path=os.path.join(OUT, "t64-loaded.png"))
    check("loaded reader body: non-empty text, opacity > 0.5, height > 200", bool(late) and late["len"] > 200 and late["op"] > 0.5 and late["h"] > 200, late)
    check("loading note gone once the page is in", pg.evaluate("(() => { const l = document.querySelector('#reader .reader-loading'); return !l || l.hidden; })()"))
    b.close()
print("PASS T64" if not fails else "FAIL T64 " + ", ".join(fails))
sys.exit(1 if fails else 0)
