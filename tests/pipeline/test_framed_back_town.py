"""Back-town regression: an archive page that is only framed (gallery iframe, no ?embed=1) must navigate normally;
the town reader (?embed=1) still posts logan:close. Run: python3 -P -m unittest discover -s tests/pipeline -p 'test_framed_back_town.py'
"""

import http.server
import threading
import unittest
from functools import partial
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
try:
    from playwright.sync_api import sync_playwright
except Exception:  # pragma: no cover
    sync_playwright = None

PARENT = """<!doctype html><title>gallery</title><body><script>
window.msgs = []; addEventListener('message', e => msgs.push(e.data));
const f = document.createElement('iframe'); f.id = 'f'; f.width = 1000; f.height = 700;
if (%s) f.setAttribute('sandbox', 'allow-scripts'); f.src = %r; document.body.appendChild(f);
</script></body>"""


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


@unittest.skipIf(sync_playwright is None, "playwright not available")
class FramedBackTown(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), partial(Quiet, directory=str(ROOT)))
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()
        cls.origin = f"http://127.0.0.1:{cls.srv.server_port}"
        cls.pw = sync_playwright().start()
        cls.browser = cls.pw.chromium.launch()

    @classmethod
    def tearDownClass(cls):
        cls.browser.close(); cls.pw.stop(); cls.srv.shutdown()

    def open_framed(self, src, sandbox=True):
        pg = self.browser.new_page(viewport={"width": 1100, "height": 800})
        # the parent is served by route() from the same origin so the sandboxed frame is just "framed"
        pg.route(self.origin + "/gallery.html", lambda r: r.fulfill(status=200, content_type="text/html", body=PARENT % (str(sandbox).lower(), src)))
        pg.goto(self.origin + "/gallery.html")
        frame = None
        for _ in range(60):
            frame = next((x for x in pg.frames if x != pg.main_frame and "/archive/" in x.url), None)
            if frame:
                try:
                    if frame.evaluate("document.readyState") == "complete":
                        break
                except Exception:
                    pass
            pg.wait_for_timeout(100)
        return pg, frame

    def test_framed_without_embed_param_back_town_navigates_and_links_stay_plain(self):
        pg, frame = self.open_framed("/archive/index.html")
        self.assertTrue(frame.evaluate("document.documentElement.classList.contains('embed')"))  # chrome still hidden
        hrefs = frame.evaluate("[...document.querySelectorAll('a[href]')].map(a => a.getAttribute('href'))")
        self.assertTrue(hrefs)
        self.assertEqual([h for h in hrefs if "embed=" in h], [])
        town = []   # the town page may bounce to the archive without WebGL (headless), so watch requests, not the final URL
        pg.on("request", lambda r: town.append(r.url) if r.is_navigation_request() and r.url == self.origin + "/index.html" else None)
        frame.click(".back-embed a.back-town")
        for _ in range(50):
            if town:
                break
            pg.wait_for_timeout(100)
        self.assertEqual(town, [self.origin + "/index.html"])
        self.assertEqual(pg.evaluate("msgs"), [])
        pg.close()

    def test_framed_internal_link_does_not_add_embed(self):
        pg, frame = self.open_framed("/archive/index.html")
        frame.click("a[href*='build-5.html']")
        for _ in range(50):
            f2 = next((x for x in pg.frames if x != pg.main_frame), None)
            if f2 and f2.url.endswith("/builds/build-5.html"):
                break
            pg.wait_for_timeout(100)
        f2 = next(x for x in pg.frames if x != pg.main_frame)
        self.assertTrue(f2.url.endswith("/builds/build-5.html"), f2.url)
        self.assertEqual(f2.evaluate("[...document.querySelectorAll('a[href]')].filter(a => a.href.includes('embed=')).length"), 0)
        pg.close()

    def test_reader_embed_back_town_posts_close_and_does_not_navigate(self):
        pg, frame = self.open_framed("/archive/index.html?embed=1", sandbox=False)  # the reader iframe is not sandboxed
        frame.click(".back-embed a.back-town")
        pg.wait_for_timeout(400)
        self.assertEqual(pg.evaluate("msgs"), ["logan:close"])
        self.assertTrue(next(x for x in pg.frames if x != pg.main_frame).url.endswith("/archive/index.html?embed=1"))
        pg.close()


if __name__ == "__main__":
    unittest.main()
