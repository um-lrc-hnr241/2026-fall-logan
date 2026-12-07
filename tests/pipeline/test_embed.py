"""Embed contract + JS-off checks with headless Playwright (skips when Playwright is not installed).

Run with: python3 -P -m unittest discover -s tests/pipeline -p 'test_embed.py'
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


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


@unittest.skipIf(sync_playwright is None, "playwright not available")
class Embed(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # serve the repo from a SUBPATH (/sub/) to prove links are relative
        import tempfile, os
        cls.tmp = tempfile.mkdtemp()
        os.symlink(ROOT, Path(cls.tmp) / "sub")
        cls.srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), partial(Quiet, directory=cls.tmp))
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()
        cls.base = f"http://127.0.0.1:{cls.srv.server_port}/sub/archive/"
        cls.pw = sync_playwright().start()
        cls.browser = cls.pw.chromium.launch()

    @classmethod
    def tearDownClass(cls):
        cls.browser.close(); cls.pw.stop(); cls.srv.shutdown()

    def test_embed_param_hides_chrome_and_keeps_state(self):
        pg = self.browser.new_page()
        pg.goto(self.base + "index.html?embed=1")
        self.assertTrue(pg.evaluate("document.documentElement.classList.contains('embed')"))
        self.assertFalse(pg.is_visible(".site-head"))
        pg.click("a[href*='build-5.html']")
        pg.wait_for_url("**/builds/build-5.html?embed=1*")
        self.assertTrue(pg.evaluate("document.documentElement.classList.contains('embed')"))
        self.assertEqual(pg.evaluate("history.length"), 2)       # initial blank + one entry: location.replace added none
        pg.click(".crumb a")
        pg.wait_for_url("**/index.html?embed=1*")
        self.assertEqual(pg.evaluate("history.length"), 2)
        pg.close()

    def test_framed_page_is_embed_and_posts_close_and_esc(self):
        pg = self.browser.new_page()
        pg.goto(self.base + "index.html")   # same-origin host page: put the archive team page in an iframe
        pg.evaluate("""() => { const f = document.createElement('iframe'); f.id='f'; f.src='team.html?embed=1'; f.width=900; f.height=600;
            document.body.appendChild(f); window.msgs=[]; addEventListener('message', e => msgs.push(e.data)); }""")
        frame = None
        for _ in range(50):
            frame = next((x for x in pg.frames if x.url.endswith("/team.html?embed=1")), None)
            if frame and frame.evaluate("document.readyState") == "complete":
                break
            pg.wait_for_timeout(100)
        self.assertTrue(frame.evaluate("document.documentElement.classList.contains('embed')"))
        frame.click("main h1")                      # focus inside the frame, as the reader does
        pg.keyboard.press("Escape")
        frame.evaluate("document.querySelector('.back-town').click()")
        pg.wait_for_timeout(200)
        self.assertEqual(pg.evaluate("msgs"), ["logan:esc", "logan:close"])
        frame.click(".sources a >> nth=0")
        pg.wait_for_timeout(500)
        frame = next(x for x in pg.frames if "cornerstone.html" in x.url)
        self.assertIn("embed=1", frame.url)
        self.assertTrue(frame.evaluate("document.documentElement.classList.contains('embed')"))
        pg.close()

    def test_build_page_maze_look_in_embed(self):
        """WP5a: Maze fonts self-hosted (nothing leaves 127.0.0.1), header hidden, first card above the fold at 1280x744."""
        pg = self.browser.new_page(viewport={"width": 1280, "height": 744})
        origin = self.base.split("/sub/")[0]
        off = []
        pg.on("request", lambda r: off.append(r.url) if not r.url.startswith(origin) and not r.url.startswith("data:") else None)
        pg.goto(self.base + "builds/build-3.html?embed=1")
        pg.evaluate("document.fonts.ready")
        self.assertFalse(pg.is_visible(".site-head"))
        self.assertTrue(pg.evaluate("getComputedStyle(document.querySelector('h1')).fontFamily").startswith('"Alfa Slab One"'))
        self.assertTrue(pg.evaluate("document.fonts.ready.then(() => document.fonts.check('1em \"Alfa Slab One\"'))"))
        self.assertTrue(pg.evaluate("document.fonts.check('1em \"Spectral\"') && document.fonts.check('1em \"IM Fell English SC\"')"))
        self.assertEqual(off, [])
        top = pg.evaluate("document.querySelector('.paper').getBoundingClientRect().top")
        self.assertLessEqual(top, 340)
        self.assertLessEqual(pg.evaluate("document.querySelector('.page-head').getBoundingClientRect().height"), 330)  # centred 46rem column wraps the six chips onto three rows (was 300 at 72rem)
        self.assertEqual(pg.evaluate("document.querySelectorAll('.contents li').length"), 6)
        self.assertEqual(pg.evaluate("[...document.querySelectorAll('.contents li')].map(l => l.classList.contains('missing')).join()"),
                         "false,false,false,false,true,true")
        self.assertTrue(pg.is_visible(".back-embed a.back-town"))   # the footer is hidden in embed, so this is the way out
        pg.close()

    def test_build_page_chip_and_member_link_add_no_history(self):
        pg = self.browser.new_page(viewport={"width": 1280, "height": 744})
        pg.goto(self.base + "builds/build-3.html?embed=1")
        n0 = pg.evaluate("history.length")
        pg.click(".contents a[href$='#kaylee']")
        pg.wait_for_url("**/build-3.html?embed=1#kaylee")
        self.assertEqual(pg.evaluate("history.length"), n0)
        pg.click("#kaylee .pd-who a")
        pg.wait_for_url("**/members/kaylee.html?embed=1*")
        self.assertEqual(pg.evaluate("history.length"), n0)
        pg.close()

    def test_build_page_in_frame_posts_esc_and_close_once(self):
        pg = self.browser.new_page()
        pg.goto(self.base + "index.html")
        pg.evaluate("""() => { const f = document.createElement('iframe'); f.src='builds/build-3.html?embed=1'; f.width=1280; f.height=744;
            document.body.appendChild(f); window.msgs=[]; addEventListener('message', e => msgs.push(e.data)); }""")
        frame = None
        for _ in range(50):
            frame = next((x for x in pg.frames if x.url.endswith("/build-3.html?embed=1")), None)
            if frame and frame.evaluate("document.readyState") == "complete":
                break
            pg.wait_for_timeout(100)
        self.assertTrue(frame.evaluate("document.documentElement.classList.contains('embed')"))
        frame.click(".pd-who a >> nth=0", modifiers=[])  # focus lands in the frame; navigation is location.replace
        pg.wait_for_timeout(300)
        frame = next(x for x in pg.frames if "/members/ian.html" in x.url)
        frame.click("main h1")
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(200)
        self.assertEqual(pg.evaluate("msgs"), ["logan:esc"])
        pg.close()

    # ---- WP5b / WP5c: member pages, Dreams, Cornerstone ----

    def test_member_page_details_open_only_the_target_in_embed(self):
        pg = self.browser.new_page(viewport={"width": 1280, "height": 744})
        pg.goto(self.base + "members/jonah.html?embed=1#build-3")
        self.assertFalse(pg.is_visible(".site-head"))
        state = pg.evaluate("[...document.querySelectorAll('details.build-full')].map(d => [d.closest('.essay-card').id, d.open])")
        self.assertEqual([i for i, o in state if o], ["build-3"])
        self.assertGreaterEqual(len(state), 3)
        self.assertTrue(pg.evaluate("getComputedStyle(document.querySelector('h1')).fontFamily").startswith('"Alfa Slab One"'))
        pg.close()
        ctx = self.browser.new_context(java_script_enabled=False)
        pg = ctx.new_page()
        pg.goto(self.base + "members/jonah.html")
        self.assertTrue(pg.evaluate("[...document.querySelectorAll('details.build-full')].every(d => d.open)"))
        ctx.close()

    def test_more_from_link_opens_member_build_without_history(self):
        pg = self.browser.new_page(viewport={"width": 1280, "height": 744})
        pg.goto(self.base + "builds/build-3.html?embed=1")
        n0 = pg.evaluate("history.length")
        pg.click("#ian .pd-go")
        pg.wait_for_url("**/members/ian.html?embed=1#build-3")
        pg.wait_for_selector("details.build-full")
        self.assertEqual(pg.evaluate("history.length"), n0)
        self.assertEqual(pg.evaluate("[...document.querySelectorAll('details.build-full')].filter(d => d.open).map(d => d.closest('.essay-card').id).join()"), "build-3")
        pg.evaluate("location.replace(location.href.split('#')[0] + '#build-1')")   # what archive.js does for an in-page anchor
        pg.wait_for_function("document.querySelector('#build-1 details').open")
        self.assertEqual(pg.evaluate("history.length"), n0)
        pg.close()

    def test_dreams_slider_keyboard_and_no_history(self):
        pg = self.browser.new_page(viewport={"width": 1280, "height": 744})
        origin = self.base.split("/sub/")[0]
        off = []
        pg.on("request", lambda r: off.append(r.url) if not r.url.startswith(origin) and not r.url.startswith("data:") else None)
        pg.goto(self.base + "dreams.html?embed=1")
        self.assertFalse(pg.is_visible(".site-head"))
        n0 = pg.evaluate("history.length")
        self.assertEqual(pg.get_attribute("#handle", "aria-valuenow"), "50")
        pg.focus("#handle")
        pg.keyboard.press("ArrowLeft")
        self.assertEqual(pg.get_attribute("#handle", "aria-valuenow"), "48")
        pg.keyboard.press("End")
        self.assertEqual(pg.get_attribute("#handle", "aria-valuenow"), "100")
        self.assertTrue(pg.is_visible("#dream-it"))
        self.assertEqual(pg.evaluate("history.length"), n0)
        self.assertEqual(off, [])
        pg.close()

    def test_dreams_without_javascript_shows_split_and_images(self):
        ctx = self.browser.new_context(java_script_enabled=False)
        pg = ctx.new_page()
        pg.goto(self.base + "dreams.html")
        self.assertTrue(pg.is_visible("#reveal .reveal-base"))
        self.assertFalse(pg.is_visible("#dream-it"))      # inert without JS: hidden
        self.assertEqual(pg.evaluate("[...document.querySelectorAll('#reveal img, #loupe-img')].every(i => i.alt.length > 20)"), True)
        ctx.close()

    def test_dreams_loupe_escape_posts_one_esc(self):
        """Review item 28: Escape from a script-handled element in dreams.html still closes the reader once."""
        pg = self.browser.new_page(viewport={"width": 1280, "height": 800})
        pg.goto(self.base + "index.html")
        pg.evaluate("""() => { const f = document.createElement('iframe'); f.src='dreams.html?embed=1'; f.width=1280; f.height=744;
            document.body.appendChild(f); window.msgs=[]; addEventListener('message', e => msgs.push(e.data)); }""")
        frame = None
        for _ in range(50):
            frame = next((x for x in pg.frames if x.url.endswith("/dreams.html?embed=1")), None)
            if frame and frame.evaluate("document.readyState") == "complete":
                break
            pg.wait_for_timeout(100)
        frame.focus("#loupe")
        pg.keyboard.press("Enter")                      # loupe handles Enter itself
        self.assertTrue(frame.evaluate("document.getElementById('loupe').classList.contains('zoomed')"))
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(200)
        self.assertEqual(pg.evaluate("msgs"), ["logan:esc"])
        pg.close()

    def test_cornerstone_map_filter_and_no_history(self):
        pg = self.browser.new_page(viewport={"width": 1280, "height": 744})
        pg.goto(self.base + "cornerstone.html?embed=1")
        n0 = pg.evaluate("history.length")
        self.assertEqual(pg.evaluate("document.querySelectorAll('.cnode').length"), 12)
        self.assertTrue(pg.is_visible("#panel"))
        pg.click(".cnode[data-id='scarry']")
        self.assertIn("Scarry", pg.inner_text("#panel h3"))
        total = pg.evaluate("document.querySelectorAll('#bib-list li').length")
        pg.fill("#bib-q", "hegel")
        shown = pg.evaluate("[...document.querySelectorAll('#bib-list li')].filter(li => !li.hidden).length")
        self.assertTrue(0 < shown < total)
        self.assertEqual(pg.evaluate("history.length"), n0)
        pg.close()
        ctx = self.browser.new_context(java_script_enabled=False)
        pg = ctx.new_page()
        pg.goto(self.base + "cornerstone.html")
        self.assertFalse(pg.is_visible("#map"))
        self.assertTrue(pg.is_visible("#unit-hegel"))
        self.assertTrue(pg.is_visible("#bib-list"))
        ctx.close()

    def test_no_audio_in_embed_and_none_requested(self):
        pg = self.browser.new_page()
        reqs = []
        pg.on("request", lambda r: reqs.append(r.url))
        pg.goto(self.base + "index.html?embed=1")
        self.assertEqual(pg.evaluate("document.querySelectorAll('audio,video').length"), 0)
        self.assertFalse([u for u in reqs if u.endswith((".mp3", ".ogg", ".wav"))])

    def test_works_with_javascript_off(self):
        ctx = self.browser.new_context(java_script_enabled=False)
        pg = ctx.new_page()
        pg.goto(self.base + "index.html")
        self.assertTrue(pg.is_visible(".site-head"))
        pg.click("a[href='builds/build-5.html#jonah']")
        self.assertTrue(pg.is_visible("#jonah h2"))
        ctx.close()
