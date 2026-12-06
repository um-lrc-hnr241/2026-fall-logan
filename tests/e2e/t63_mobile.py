"""T63 mobile layout. Run: heavy python3 -P tests/e2e/t63_mobile.py [outdir]
At 390x844 and 844x390: landing, entry card, walking HUD, Locations panel, talk panel (Clementine), landmark card, region map, help panel.
Checks by DOM rects: visible buttons/panels inside the viewport, no HUD buttons overlapping, labels not clipped, tap targets >= 40 px tall,
panels scroll when taller than the screen. Screenshots go to progress/mobile-pass/ and outdir."""
import sys, os, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp"
SHOTS = os.path.join(ROOT, "progress", "mobile-pass")
os.makedirs(OUT, exist_ok=True); os.makedirs(SHOTS, exist_ok=True)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), functools.partial(Q, directory=ROOT))
port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
fails = []
def check(name, ok, extra=""):
    print(("PASS " if ok else "FAIL ") + name + (" " + str(extra) if extra != "" else ""), flush=True)
    if not ok: fails.append(name)

def boot(p, w, h):
    b = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
    pg = b.new_context(viewport={"width": w, "height": h}).new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.goto(f"http://127.0.0.1:{port}/index.html?test=1&force3d=1&quality=low")
    pg.wait_for_function("window.__logan && window.__logan.ready === true", timeout=180000)
    return b, pg, errs

def to_walk(pg):
    if pg.evaluate("__logan.mode") == "LANDING": pg.click("#entry-card button:visible")
    for _ in range(60):
        if pg.evaluate("__logan.mode") == "WALK": return True
        pg.evaluate("__logan.step(0.1)")
    return False

def settle(pg):
    pg.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r())))")
    pg.wait_for_timeout(500)

# every visible button / link / panel root under the given selectors: rect inside viewport; tap height; label clipping
AUDIT = """(roots) => {
  const W = innerWidth, H = innerHeight, out = {off: [], small: [], clipped: [], overlap: [], seen: 0};
  const vis = (e) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 1 && r.height > 1 && !e.closest('.sr-only') && c.visibility !== 'hidden' && c.display !== 'none' && !e.closest('[hidden]') && +c.opacity > 0.05; };
  const name = (e) => (e.id ? '#' + e.id : e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.split(' ')[0] : '')) + ':' + (e.textContent || '').trim().slice(0, 18);
  const els = []; // map pins (data-pin) and cluster badges (data-cluster) are exempt from the tap-height check: a 20px marker with an invisible 40px hit area (::after)
  const scrolls = (t, root) => { for (let a = t.parentElement; a && a !== document.body; a = a.parentElement) { const o = getComputedStyle(a).overflowY; if ((o === 'auto' || o === 'scroll') && a.scrollHeight > a.clientHeight + 1) return true; } return false; };
  for (const s of roots) for (const r of document.querySelectorAll(s)) if (vis(r)) els.push(r);
  const btns = [];
  for (const e of els) {
    out.seen++;
    const r = e.getBoundingClientRect();
    if (r.left < -0.5 || r.top < -0.5 || r.right > W + 0.5 || r.bottom > H + 0.5) out.off.push([name(e), Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]);
    const tgt = [...(e.matches('button,a,input') ? [e] : []), ...e.querySelectorAll('button,a[href],input')].filter(vis);
    for (const t of tgt) {
      const tr = t.getBoundingClientRect();
      if (tr.height < 39.5 && !t.closest('[data-notap]') && t.dataset.found !== '0' && !t.dataset.pin && !t.dataset.cluster) out.small.push([name(t), Math.round(tr.height)]);
      if (tr.right > W + 0.5 || tr.left < -0.5 || (tr.bottom > H + 0.5 && !scrolls(t))) out.off.push(['inner ' + name(t), Math.round(tr.left), Math.round(tr.top), Math.round(tr.right), Math.round(tr.bottom)]);
      btns.push(t);
    }
    for (const t of [e, ...e.querySelectorAll('button,a,h1,h2,h3,p,span,li,strong')]) {
      if (!vis(t)) continue;
      const cs = getComputedStyle(t);
      if (t.id !== 'region-plate' && !t.dataset.pin && cs.overflowX === 'visible' && t.scrollWidth > t.clientWidth + 1 && t.clientWidth > 0 && cs.display !== 'inline') out.clipped.push([name(t), t.scrollWidth, t.clientWidth]);
    }
    if (e.scrollHeight > e.clientHeight + 1) { const o = getComputedStyle(e).overflowY; if (!(o === 'auto' || o === 'scroll') && !e.querySelector('[style*=overflow],ol,ul')) out.clipped.push(['unscrollable ' + name(e), e.scrollHeight, e.clientHeight]); }
  }
  const clip = (t) => { let r = t.getBoundingClientRect(); for (let a = t.parentElement; a && a !== document.body; a = a.parentElement) { const o = getComputedStyle(a); if (/(auto|scroll|hidden)/.test(o.overflowY + o.overflowX)) { const c = a.getBoundingClientRect(); r = {left: Math.max(r.left, c.left), top: Math.max(r.top, c.top), right: Math.min(r.right, c.right), bottom: Math.min(r.bottom, c.bottom)}; } } return r; };
  btns.splice(0, btns.length, ...btns.filter((t) => { const c = clip(t); return c.right - c.left > 2 && c.bottom - c.top > 2 && !t.closest('#region-plate'); }));
  for (let i = 0; i < btns.length; i++) for (let j = i + 1; j < btns.length; j++) {
    const a = btns[i], b = btns[j]; if (a.contains(b) || b.contains(a)) continue;
    const x = a.getBoundingClientRect(), y = b.getBoundingClientRect();
    if (x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1) out.overlap.push([name(a), name(b)]);
  }
  return out;
}"""

def audit(pg, tag, roots, hud_only=False):
    r = pg.evaluate(AUDIT, roots)
    check(f"{tag}: something visible", r["seen"] > 0, r["seen"])
    check(f"{tag}: inside viewport", not r["off"], r["off"][:4])
    check(f"{tag}: tap targets >= 40px", not r["small"], r["small"][:5])
    check(f"{tag}: text not clipped", not r["clipped"], r["clipped"][:4])
    check(f"{tag}: no overlapping buttons", not r["overlap"], r["overlap"][:4])

HB = [".sound-dock button", "#hud-prompt", "#hud-toast"]

def no_cover(pg, tag, panel, others):
    """A visible panel must not sit under (or over) the always-on HUD buttons."""
    r = pg.evaluate("""([p, os]) => { const vis = (e) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 1 && r.height > 1 && c.display !== 'none' && c.visibility !== 'hidden' && !e.closest('[hidden]'); };
      const P = document.querySelector(p); if (!P || !vis(P)) return []; const a = P.getBoundingClientRect(), bad = [];
      for (const s of os) for (const e of document.querySelectorAll(s)) { if (!vis(e) || P.contains(e)) continue; const b = e.getBoundingClientRect();
        if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) bad.push(s); } return bad; }""", [panel, others])
    check(f"{tag}: panel does not collide with HUD buttons", not r, r)

def shot(pg, w, h, name):
    settle(pg)
    pg.screenshot(path=os.path.join(SHOTS, f"{name}-{w}x{h}.png"))

def run(p, w, h):
    sz = f"{w}x{h}"
    b, pg, errs = boot(p, w, h)
    step = lambda dt=0.1: pg.evaluate(f"__logan.step({dt})")
    # landing + entry card
    pg.wait_for_selector("#entry-card button:visible", timeout=30000)
    shot(pg, w, h, "landing")
    audit(pg, f"{sz} landing", ["#landing h1", "#skip", "#entry-card"])
    check(f"{sz} entered WALK", to_walk(pg))
    step(); pg.wait_for_selector("#locations-btn", timeout=20000); pg.wait_for_selector("#help-btn", timeout=20000)
    pg.wait_for_timeout(300)
    # HUD
    hud = ["#locations-btn", "#help-btn", ".sound-dock", "#hud-back", "#compass", "#hud-toast", "#skip", "#landing h1"]
    no_cover(pg, f"{sz} compass", "#compass", ["#landing h1", "#skip", "#help-btn", "#hud-toast"])
    audit(pg, f"{sz} walking HUD", hud)
    shot(pg, w, h, "hud")
    # help
    pg.click("#help-btn"); pg.wait_for_timeout(300)
    audit(pg, f"{sz} help panel", ["#help-card", "#help-btn", ".sound-dock", "#locations-btn"])
    check(f"{sz} help open hides the HUD prompt/toast behind it", pg.evaluate("[...document.querySelectorAll('#hud-prompt, #hud-toast')].every(e => getComputedStyle(e).visibility === 'hidden' || e.hidden)") and pg.evaluate("document.body.classList.contains('card-open')"))
    check(f"{sz} body.help-open set", pg.evaluate("document.body.classList.contains('help-open')"))
    check(f"{sz} help card is opaque", pg.evaluate("getComputedStyle(document.getElementById('help-card')).backgroundColor.split(',').length === 3 || +getComputedStyle(document.getElementById('help-card')).backgroundColor.split(',')[3] >= 0.99"))
    sc = pg.evaluate("(() => { const c = document.getElementById('help-card'); const r = c.getBoundingClientRect(); return [r.top, r.bottom, innerHeight, c.scrollHeight, c.clientHeight, getComputedStyle(c).overflowY]; })()")
    check(f"{sz} help card scrolls if taller than its box", sc[3] <= sc[4] + 1 or sc[5] in ("auto", "scroll"), sc)
    shot(pg, w, h, "help")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(200)
    # Locations
    pg.click("#locations-btn")
    pg.wait_for_function("!document.getElementById('locations').hidden && document.querySelectorAll('#locations .loc-row').length > 50", timeout=10000)
    audit(pg, f"{sz} Locations panel", ["#locations .loc-card"])
    check(f"{sz} body.locations-open set", pg.evaluate("document.body.classList.contains('locations-open')"))
    pg.evaluate("(() => { const r = document.querySelector('#locations .loc-list, #locations ul'); if (r) r.scrollTop = 200; })()")
    shot(pg, w, h, "locations")
    # travel to Clementine, talk
    pg.fill("#locations-search", "clementine"); pg.keyboard.press("Enter"); step()
    for _ in range(20): step(0.1)
    pg.keyboard.press("e")
    for _ in range(30):
        step(0.1)
        if pg.evaluate("__logan.ext('dialogue.state')()")["open"]: break
    check(f"{sz} talk panel opened", pg.evaluate("__logan.ext('dialogue.state')()")["open"])
    for _ in range(40):
        if not pg.evaluate("__logan.ext('dialogue.state')()")["panel"]["typing"]: break
        pg.keyboard.press("Space"); step(0.1); step(0.1)
    audit(pg, f"{sz} talk panel", ["#dialogue", "#dialogue > div"])
    no_cover(pg, f"{sz} talk", "#dialogue > div", HB)
    check(f"{sz} body.talk-open set", pg.evaluate("document.body.classList.contains('talk-open')"))
    check(f"{sz} body.card-open set with the talk panel", pg.evaluate("document.body.classList.contains('card-open')"))
    shot(pg, w, h, "talk")
    pg.keyboard.press("Escape")
    for _ in range(20): step(0.1)
    # landmark card
    if pg.evaluate("__logan.mode") != "WALK": to_walk(pg)
    pg.keyboard.press("f"); pg.wait_for_function("!document.getElementById('locations').hidden", timeout=5000)
    pg.fill("#locations-search", "fort forlorn"); pg.keyboard.press("Enter"); step()
    for _ in range(20): step(0.1)
    pg.keyboard.press("e")
    for _ in range(30):
        step(0.1)
        if pg.evaluate("__logan.ext('lm.state') ? __logan.ext('lm.state')().open : !!document.querySelector('#lm-card:not([hidden])')"): break
    pg.wait_for_timeout(400)
    check(f"{sz} landmark card opened", pg.evaluate("(() => { const e = document.getElementById('lm-card'); return !!e && !e.hidden && e.getBoundingClientRect().height > 0; })()"))
    audit(pg, f"{sz} landmark card", ["#lm-card"])
    no_cover(pg, f"{sz} landmark", "#lm-card", HB + ["#skip", "#help-btn"])
    check(f"{sz} body.card-open set with the landmark card", pg.evaluate("document.body.classList.contains('card-open')"))
    shot(pg, w, h, "landmark")
    pg.keyboard.press("Escape")
    for _ in range(10): step(0.1)
    if pg.evaluate("__logan.mode") != "WALK": to_walk(pg)
    if pg.evaluate("!document.getElementById('hud-back').hidden"):
        pg.click("#hud-back")
        check(f"{sz} Back to town button gone as soon as it is used", pg.evaluate("document.getElementById('hud-back').hidden"))
    # interaction prompt must clear the Locations and Mute buttons
    pg.keyboard.press("f"); pg.wait_for_function("!document.getElementById('locations').hidden", timeout=5000)
    pg.fill("#locations-search", "dry well"); pg.keyboard.press("Enter"); step()
    for _ in range(25): step(0.1)
    pg.wait_for_timeout(300)
    pg.evaluate("document.getElementById('hud-back').hidden = false")  # far from town the Back button shows beside the prompt (the earlier click hid it)
    pr = pg.evaluate("""() => { const vis = (e) => { if (!e) return false; const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 1 && r.height > 1 && c.display !== 'none' && c.visibility !== 'hidden' && !e.closest('[hidden]'); };
      const P = document.getElementById('hud-prompt'); if (!vis(P)) return null; const a = P.getBoundingClientRect(), hit = [];
      for (const s of ['#locations-btn', '.sound-dock button', '#hud-back']) for (const e of document.querySelectorAll(s)) { if (!vis(e)) continue; const b = e.getBoundingClientRect();
        if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) hit.push(s); }
      const B = document.getElementById('hud-back');
      return {text: P.textContent.trim().slice(0, 30), back: vis(B), hit, rect: [a.left, a.top, a.right, a.bottom].map(Math.round)}; }""")
    check(f"{sz} interaction prompt visible near the dry well", pr is not None, pr)
    check(f"{sz} interaction prompt clear of Locations and Mute buttons", pr is not None and not pr["hit"], pr)
    check(f"{sz} far landmark: Back to town visible and the prompt does not intersect it", pr is not None and pr["back"] and "#hud-back" not in pr["hit"], pr)
    shot(pg, w, h, "prompt")
    if pg.evaluate("__logan.mode") != "WALK": to_walk(pg)
    # region map: M (town map), M again (region)
    pg.keyboard.press("m")
    for _ in range(25): step(0.1)
    pg.wait_for_timeout(300)
    audit(pg, f"{sz} town map", ["#map-panel", "#map-card", "#help-btn", ".sound-dock", "#hud-back"])
    no_cover(pg, f"{sz} town map", "#map-panel", HB)
    check(f"{sz} card-open cleared after the cards closed", not pg.evaluate("document.body.classList.contains('card-open')"))
    shot(pg, w, h, "townmap")
    pg.keyboard.press("m")
    for _ in range(25): step(0.1)
    pg.wait_for_timeout(300)
    check(f"{sz} region map shown", pg.evaluate("(() => { const e = document.getElementById('region'); return !!e && !e.hidden && getComputedStyle(e).display !== 'none'; })()"))
    check(f"{sz} body.map-open set in the region map", pg.evaluate("document.body.classList.contains('map-open')"))
    audit(pg, f"{sz} region map", ["#region h2", "#region-back", "#region-people", "#region-plate", "#help-btn", ".sound-dock"])
    shot(pg, w, h, "region")
    check(f"{sz} zero console errors", not errs, errs[:3])
    b.close()

with sync_playwright() as p:
    run(p, 390, 844)
    run(p, 844, 390)
srv.shutdown()
print("FAILED: " + ", ".join(fails) if fails else "ALL PASS", flush=True)
sys.exit(1 if fails else 0)
