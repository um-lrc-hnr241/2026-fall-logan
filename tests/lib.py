"""Shared helpers for the verifier's tests (stdlib + Playwright). Master 3.5, plan 08.

  serve(root, prefix)      local static server on a random port; serves only the RUNTIME SET, 404 outside the
                           prefix, 404 when the path's case differs from the disk (GitHub Pages is case-sensitive)
  launch(p, gl=True)       Chromium with the SwiftShader flags from mockups/tools/render.py
  watch(page)              Collector: console errors, pageerrors, failed requests, responses >= 400, transfer bytes
  Checks                   accumulate PASS/FAIL lines for one test
  fetch(url)               urllib GET -> (status, bytes, headers)  (works for the local server and a live --base)
"""
import functools
import http.server
import os
import socketserver
import sys
import threading
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RUNTIME_SET = ["index.html", ".nojekyll", "version.json", "js", "data", "archive", "vendor", "assets"]
GL_ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
PREFIX = "/team-logan-3d/"
READY_TIMEOUT = 120_000

MIME = {".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json",
        ".css": "text/css", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".svg": "image/svg+xml",
        ".mp3": "audio/mpeg", ".woff2": "font/woff2", ".txt": "text/plain"}


def exact_case_exists(root: Path, rel: str) -> bool:
    """True if every component of rel exists in root with identical case (macOS is case-insensitive; Pages is not)."""
    cur = root
    for part in [p for p in rel.split("/") if p]:
        try:
            names = os.listdir(cur)
        except (FileNotFoundError, NotADirectoryError):
            return False
        if part not in names:
            return False
        cur = cur / part
    return True


class _Handler(http.server.BaseHTTPRequestHandler):
    root: Path = ROOT
    prefix: str = PREFIX
    log: list = []

    def log_message(self, *a):
        pass

    def _send(self, code, body=b"", ctype="text/plain"):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        path = urllib.parse.unquote(urllib.parse.urlsplit(self.path).path)
        type(self).log.append(path)
        if not path.startswith(self.prefix):
            return self._send(404, b"outside prefix")
        rel = path[len(self.prefix):]
        if rel == "" or rel.endswith("/"):
            rel += "index.html"
        top = rel.split("/")[0]
        if top not in RUNTIME_SET or ".." in rel.split("/"):
            return self._send(404, b"not in runtime set")
        f = self.root / rel
        if not f.is_file() or not exact_case_exists(self.root, rel):
            return self._send(404, b"not found (or case mismatch)")
        self._send(200, f.read_bytes(), MIME.get(f.suffix.lower(), "application/octet-stream"))


class Site:
    """Context manager: Site(root) -> .base like http://127.0.0.1:PORT/team-logan-3d/ ; .requests = paths served."""

    def __init__(self, root=ROOT, prefix=PREFIX):
        self.root, self.prefix = Path(root), prefix

    def __enter__(self):
        handler = type("H", (_Handler,), {"root": self.root, "prefix": self.prefix, "log": []})
        self.srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), handler)
        self.srv.daemon_threads = True
        self.requests = handler.log
        self.base = f"http://127.0.0.1:{self.srv.server_address[1]}{self.prefix}"
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        return self

    def __exit__(self, *a):
        self.srv.shutdown()
        self.srv.server_close()


def fetch(url, timeout=30):
    """(status, body, headers). HTTP errors are returned, not raised."""
    req = urllib.request.Request(url, headers={"User-Agent": "logan-verify"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.read(), dict(r.headers)
    except urllib.error.HTTPError as e:
        return e.code, e.read(), dict(e.headers)
    except Exception as e:  # connection problems
        return 0, str(e).encode(), {}


def launch(p, gl=True):
    return p.chromium.launch(args=GL_ARGS if gl else [])


class Collector:
    """Everything that must be empty on a clean page."""

    def __init__(self, page):
        self.console, self.pageerrors, self.failed, self.bad, self.bytes, self.urls = [], [], [], [], 0, []
        page.on("console", lambda m: self.console.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: self.pageerrors.append(str(e)))
        page.on("requestfailed", lambda r: self.failed.append(f"{r.url} {r.failure}"))
        page.on("response", self._resp)

    def _resp(self, r):
        self.urls.append(r.url)
        if r.status >= 400:
            self.bad.append(f"{r.status} {r.url}")

    def problems(self):
        return self.console + self.pageerrors + self.failed + self.bad

    def reset(self):
        self.console.clear(); self.pageerrors.clear(); self.failed.clear(); self.bad.clear()


def new_page(browser, **ctx):
    c = browser.new_context(**ctx)
    pg = c.new_page()
    pg.set_default_timeout(30_000)
    return pg, Collector(pg)


def wait_ready(pg, timeout=READY_TIMEOUT):
    pg.wait_for_function("window.__logan && window.__logan.ready === true", timeout=timeout)


class Checks:
    """One test's assertions. .ok(cond, msg) prints PASS/FAIL; .notes are informational lines (not assertions)."""

    def __init__(self, tid, name):
        self.id, self.name, self.rows, self.notes, self.partial = tid, name, [], [], []

    def ok(self, cond, msg):
        self.rows.append((bool(cond), msg))
        return bool(cond)

    def note(self, msg):
        self.notes.append(msg)

    def gap(self, msg):
        """Something this test cannot check yet because the feature does not exist; reported, not failed."""
        self.partial.append(msg)

    @property
    def passed(self):
        return bool(self.rows) and all(ok for ok, _ in self.rows)

    @property
    def failures(self):
        return [m for ok, m in self.rows if not ok]

    def summary(self):
        n = len(self.rows)
        bad = self.failures
        head = f"{self.id} {self.name}: {'PASS' if self.passed else 'FAIL'} ({n - len(bad)}/{n} checks)"
        extra = "".join(f"\n    FAIL {m}" for m in bad[:12])
        if len(bad) > 12:
            extra += f"\n    ... {len(bad) - 12} more"
        extra += "".join(f"\n    gap  {m}" for m in self.partial)
        return head + extra


def result(name, ok, detail=""):
    print(f"{name}: {'PASS' if ok else 'FAIL'} {detail}".rstrip(), flush=True)


def lower_text(s):
    return " ".join(s.split()).lower()
