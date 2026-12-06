"""T39 boot guard (BUG-3): a deploy must never leave the landing stuck on the loading bar.

Builds two stamped trees from the checkout under test (tools/stamp.py) and serves them like a browser/CDN that still
caches the previous deploy (Pages sends max-age=600):
  NEW  = this checkout, stamped, with data/town.json carrying "format": 2
  OLD  = this checkout, stamped, with js/world/layout.js rejecting format 2 (as 190cd98's layout.js threw on the
         station track/fence props of c81cd44: `pr.pos[0]` of undefined, boot dies at 30%)
Cases:
  stale    index.html without ?_b -> OLD index; ?v=<old hash> module URLs -> OLD bytes; everything else NEW.
           Expect: one cache-busting reload (?_b=), then html.ready; ?_b dropped from the address bar.
  missing  NEW tree with js/world/props.js 404 (the module graph never runs).
           Expect: exactly one reload, then a visible message + archive link, then archive/index.html?why=boot.
  slow     NEW tree, every .js answered one at a time 0.5 s apart (load > 20 s but always progressing).
           Expect: html.ready with no reload.
  test=1   the missing case under ?test=1: the guard stays out of the way (no reload, no redirect).
On a checkout without the guard, stale ends boot-failed at 30% and missing hangs: both FAIL."""
import hashlib
import http.server
import json
import shutil
import socketserver
import sys
import tempfile
import threading
import time
import urllib.parse
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import lib  # noqa: E402
from lib import Checks  # noqa: E402

ID, NAME = "T39", "boot guard"
OLD_THROW = 'if (town && town.format === 2) throw new TypeError("old layout.js cannot read town.json format 2");\n'


def h8(b):
    return hashlib.sha256(b).hexdigest()[:8]


def build_trees(root, tmp):
    """-> (new, old) stamped site roots under tmp, both from root's runtime set."""
    sys.path.insert(0, str(Path(root) / "tools"))
    import stamp
    out = {}
    for name in ("new", "old"):
        dst = Path(tmp) / name
        for top in stamp.RUNTIME:
            s = Path(root) / top
            if s.is_dir():
                shutil.copytree(s, dst / top, ignore=shutil.ignore_patterns(".DS_Store"))
            elif s.is_file():
                dst.mkdir(parents=True, exist_ok=True)
                shutil.copy2(s, dst / top)
        if name == "new":
            tj = dst / "data" / "town.json"
            t = json.loads(tj.read_text(encoding="utf-8"))
            t["format"] = 2
            tj.write_text(json.dumps(t, indent=1), encoding="utf-8")
        else:
            lj = dst / "js" / "world" / "layout.js"
            src = lj.read_text(encoding="utf-8")
            marker = "export function createLayout(town"
            i = src.index(marker)
            j = src.index("{", i) + 1
            lj.write_text(src[:j] + "\n  " + OLD_THROW + src[j:], encoding="utf-8")
        stamp.write(dst, stamp.plan(dst, source_commit=name))
        out[name] = dst
    return out["new"], out["old"]


class MixSite:
    """Serve NEW as a cache still holding OLD would (see module docstring). .log = '<src> <path>' per request."""

    def __init__(self, new, old=None, stale_index=False, missing=(), delay=0.0):
        self.new, self.old = Path(new), Path(old) if old else None
        self.stale_index, self.missing, self.delay = stale_index, set(missing), delay
        self.log, self.lock = [], threading.Lock()

    def __enter__(self):
        site = self

        class H(http.server.BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def send(self, code, body, ctype="text/plain"):
                self.send_response(code)
                self.send_header("Content-Type", ctype)
                self.send_header("Content-Length", str(len(body)))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                self.wfile.write(body)

            def do_GET(self):
                u = urllib.parse.urlsplit(self.path)
                q = urllib.parse.parse_qs(u.query)
                path = urllib.parse.unquote(u.path)
                if not path.startswith(lib.PREFIX):
                    return self.send(404, b"outside prefix")
                rel = path[len(lib.PREFIX):] or "index.html"
                if rel.endswith("/"):
                    rel += "index.html"
                if ".." in rel.split("/"):
                    return self.send(404, b"no")
                if rel in site.missing:
                    site.log.append(f"404 {self.path}")
                    return self.send(404, b"gone")
                f, src = site.new / rel, "new"
                if rel == "index.html" and site.stale_index and "_b" not in q and site.old:
                    f, src = site.old / rel, "old"
                elif "v" in q and site.old and (site.old / rel).is_file():
                    if h8((site.old / rel).read_bytes()) == q["v"][0] and not (f.is_file() and h8(f.read_bytes()) == q["v"][0]):
                        f, src = site.old / rel, "old"
                if not f.is_file():
                    site.log.append(f"404 {self.path}")
                    return self.send(404, b"not found")
                if site.delay and rel.endswith(".js"):
                    with site.lock:
                        time.sleep(site.delay)
                site.log.append(f"{src} {self.path}")
                self.send(200, f.read_bytes(), lib.MIME.get(f.suffix.lower(), "application/octet-stream"))

        self.srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), H)
        self.srv.daemon_threads = True
        self.base = f"http://127.0.0.1:{self.srv.server_address[1]}{lib.PREFIX}"
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        return self

    def __exit__(self, *a):
        self.srv.shutdown()
        self.srv.server_close()


def state(pg):
    """Page state, or None while a navigation tears the context down."""
    try:
        return pg.evaluate("""() => ({url: location.href, ready: document.documentElement.classList.contains('ready'),
            failed: document.documentElement.classList.contains('boot-failed'),
            msg: (document.getElementById('fail') || {}).innerText || '',
            msgShown: !!document.getElementById('fail') && getComputedStyle(document.getElementById('fail')).display !== 'none',
            retry: (() => { try { return sessionStorage.getItem('logan3d.bootRetry'); } catch (e) { return 'n/a'; } })()})""")
    except Exception:
        return None


def poll(pg, until, limit_s):
    """Sample state every 0.5 s until until(state) or limit; -> (last state, every distinct url seen, seconds)."""
    t0, urls, st = time.time(), [], None
    while time.time() - t0 < limit_s:
        s = state(pg)
        if s:
            st = s
            if not urls or urls[-1] != s["url"]:
                urls.append(s["url"])
            if until(s):
                break
        pg.wait_for_timeout(500)
    return st, urls, time.time() - t0


def index_hits(site):
    return [l for l in site.log if l.split(" ", 1)[1].split("?")[0].endswith(("/", "index.html")) and "/archive/" not in l]


def run(ctx):
    c = Checks(ID, NAME)
    if not ctx.root:
        c.ok(False, "T39 needs a checkout (--root) to build stamped trees")
        return c
    shots = Path(ctx.root) / "tests" / "out" / "t39"
    shots.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="logan-t39-") as tmp:
        new, old = build_trees(ctx.root, tmp)
        with ctx.playwright() as p:
            # Each case gets its own browser process (and its own MixSite server + context): the slow case needs ~40 s of
            # uninterrupted GPU-process/network-stack progress, and sharing one Chromium with the stale/missing cases
            # (whose pages are torn down mid-load, leaving broken pipes and a GPU process under load) is the only cross-case
            # state left. The one-at-a-time lock in MixSite cannot leak: it is held only around time.sleep, per server.
            class _Per:
                def __init__(self): self.b = None
                def fresh(self, label):
                    if self.b:
                        self.b.close()
                    self.b = lib.launch(p, gl=True)
                    print(f"[t39] {label} start {time.strftime('%H:%M:%S')}", flush=True)
                    return self.b
            per = _Per()
            b = per.fresh("stale")

            # 1. stale index + cached old modules + fresh town.json (the 1:41pm report)
            with MixSite(new, old, stale_index=True) as s:
                pg, col = lib.new_page(b, viewport={"width": 1280, "height": 720})
                pg.goto(s.base + "index.html?force3d=1")
                st, urls, secs = poll(pg, lambda x: x["ready"], 90)
                pg.screenshot(path=str(shots / "stale.png"))
                idx = index_hits(s)
                c.ok(any(l.startswith("old ") and "layout.js" in l for l in s.log), "stale: the old layout.js was served first (repro is live)")
                c.ok(st and st["ready"], f"stale: town boots after recovery ({secs:.0f}s; last {st and {k: st[k] for k in ('url', 'failed', 'msg')}})")
                c.ok(len(idx) == 2 and "_b=" in idx[1], f"stale: exactly one cache-busting reload ({idx})")
                c.ok(st and "_b=" not in st["url"] and "force3d=1" in st["url"], f"stale: address bar keeps its flags, drops _b ({st and st['url']})")
                c.ok(st and not st["retry"], f"stale: retry marker cleared after boot ({st and st['retry']})")
                pg.context.close()

            b = per.fresh("missing")
            # 2. a module 404s: graph never runs; one retry, then a message and the archive
            with MixSite(new, missing={"js/world/props.js"}) as s:
                pg, col = lib.new_page(b, viewport={"width": 1280, "height": 720})
                pg.goto(s.base + "index.html?force3d=1")
                st, urls, secs = poll(pg, lambda x: x["msgShown"] and "could not load" in x["msg"], 60)
                pg.screenshot(path=str(shots / "missing-message.png"))
                c.ok(st and st["msgShown"] and "could not load" in st["msg"] and "archive" in st["msg"].lower(),
                     f"missing: a clear message with an archive link after the retry ({secs:.0f}s; {st and st['msg'][:80]!r})")
                c.ok(pg.locator("#fail a[href*='archive/index.html']").count() == 1, "missing: message links to the archive")
                st2, urls2, secs2 = poll(pg, lambda x: "/archive/" in x["url"], 20)
                c.ok(st2 and "/archive/index.html?why=boot" in st2["url"], f"missing: auto-redirects to the archive ({st2 and st2['url']}, {secs2:.0f}s)")
                idx = index_hits(s)
                c.ok(len(idx) == 2 and "_b=" in idx[1], f"missing: exactly one reload, no loop ({idx})")
                pg.context.close()

            b = per.fresh("slow")
            # 3. slow but working: > 20 s of module loading, always progressing -> no reload
            with MixSite(new, delay=0.5) as s:
                pg, col = lib.new_page(b, viewport={"width": 1280, "height": 720})
                t0 = time.time()
                pg.goto(s.base + "index.html?force3d=1", timeout=150_000)  # the load event waits for the module graph
                st, urls, _ = poll(pg, lambda x: x["ready"] or x["failed"], 150)
                secs = time.time() - t0
                idx = index_hits(s)
                njs = sum(1 for l in s.log if ".js" in l)
                c.ok(st and st["ready"] and not st["failed"], f"slow: boots ({secs:.0f}s, {njs} scripts at 0.5 s each)")
                c.ok(secs > 20, f"slow: the load really outlasted the 20 s idle window ({secs:.0f}s)")
                c.ok(len(idx) == 1, f"slow: no reload ({idx})")
                pg.context.close()

            b = per.fresh("test=1")
            # 4. ?test=1: the guard is off (test hooks drive boot themselves)
            with MixSite(new, missing={"js/world/props.js"}) as s:
                pg, col = lib.new_page(b, viewport={"width": 1280, "height": 720})
                pg.goto(s.base + "index.html?test=1&force3d=1")
                pg.wait_for_timeout(4000)
                st = state(pg)
                c.ok(len(index_hits(s)) == 1 and st and "_b=" not in st["url"] and "/archive/" not in st["url"],
                     f"test=1: no reload or redirect ({index_hits(s)}, {st and st['url']})")
                pg.context.close()
            per.b.close()
    c.note(f"screenshots: {shots}")
    return c


if __name__ == "__main__":
    from types import SimpleNamespace
    from contextlib import contextmanager

    @contextmanager
    def _pw():
        from playwright.sync_api import sync_playwright
        with sync_playwright() as p:
            yield p
    r = sys.argv[1] if len(sys.argv) > 1 else str(lib.ROOT)
    res = run(SimpleNamespace(base=None, root=r, playwright=_pw))
    print(res.summary())
    sys.exit(0 if res.passed else 1)
