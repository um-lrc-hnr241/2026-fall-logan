"""Gallery sound: a page that is only framed (cross-origin iframe, no ?embed=1) gets the Mute dock and plays music after its own
first gesture; the ?embed=1 reader stays silent with no dock. Run: python3 -P -m unittest discover -s tests/pipeline -p 'test_gallery_sound.py'
"""
import http.server, os, tempfile, threading, unittest
from functools import partial
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SHOTS = os.environ.get("GALLERY_SHOTS", "")
try:
    from playwright.sync_api import sync_playwright
except Exception:  # pragma: no cover
    sync_playwright = None

PARENT = "<!doctype html><title>gallery</title><body style='margin:0'><iframe id=f width=1100 height=700 src=%r></iframe></body>"


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


@unittest.skipIf(sync_playwright is None, "playwright not available")
class GallerySound(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), partial(Quiet, directory=str(ROOT)))
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()
        cls.site = f"http://127.0.0.1:{cls.srv.server_port}"
        cls.pw = sync_playwright().start()
        cls.browser = cls.pw.chromium.launch(args=["--mute-audio"])

    @classmethod
    def tearDownClass(cls):
        cls.browser.close(); cls.pw.stop(); cls.srv.shutdown()

    def framed(self, path):
        # a real second server (other port = other origin); a route-fulfilled parent trips Chrome local-network blocking
        d = tempfile.mkdtemp()
        Path(d, "p.html").write_text(PARENT % (self.site + path))
        srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), partial(Quiet, directory=d))
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        self.addCleanup(srv.shutdown)
        pg = self.browser.new_page(viewport={"width": 1100, "height": 700})
        self.addCleanup(pg.close)
        pg.goto(f"http://127.0.0.1:{srv.server_port}/p.html")
        return pg, pg.frame_locator("#f")

    def test_archive_framed_keeps_dock_and_music(self):
        pg, f = self.framed("/archive/index.html?obs=1")
        btn = f.locator(".sound-dock button")
        btn.wait_for(state="visible", timeout=15000)
        btn.click()  # the user's own gesture inside the cross-origin frame
        frame = [x for x in pg.frames if x != pg.main_frame][0]
        frame.wait_for_function("() => window.__music && window.__music().playing", timeout=15000)
        if SHOTS: pg.screenshot(path=SHOTS + "/archive-framed.png")
        btn.click()  # Mute persists
        frame.wait_for_function("() => localStorage.getItem('logan3d.music') === '\"off\"'", timeout=5000)
        pg.close()

    def test_archive_reader_silent(self):
        pg, f = self.framed("/archive/index.html?embed=1&obs=1")
        pg.wait_for_timeout(800)
        self.assertFalse(f.locator(".sound-dock").is_visible())
        frame = [x for x in pg.frames if x != pg.main_frame][0]
        self.assertTrue(frame.evaluate("window.__music === undefined"))
        pg.close()

    def test_town_framed_has_dock(self):
        pg, f = self.framed("/index.html?obs=1&force3d=1")
        f.locator(".sound-dock").wait_for(state="attached", timeout=30000)
        f.locator("body").click(position={"x": 300, "y": 300})
        if SHOTS: pg.screenshot(path=SHOTS + "/town-framed.png")
        pg.close()

    def test_town_reader_no_dock(self):
        pg, f = self.framed("/index.html?embed=1&obs=1&force3d=1")
        pg.wait_for_timeout(3000)
        self.assertEqual(f.locator(".sound-dock").count(), 0)
        pg.close()


if __name__ == "__main__":
    unittest.main()
