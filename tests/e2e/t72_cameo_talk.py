"""T72: Locations travel to every cameo, then E opens the matching TALK panel."""
import functools
import http.server
import os
from pathlib import Path
import socketserver
import sys
import threading
from playwright.sync_api import sync_playwright

ROOT = Path(os.environ.get('T72_SITE_ROOT', Path(__file__).resolve().parents[2]))
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'tests/out/t72'
OUT.mkdir(parents=True, exist_ok=True)
CAST = [('peterabernathy', 'Peter Abernathy'), ('lawrencesdaughter', "Lawrence's Daughter"),
        ('slimmiller', 'Slim Miller'), ('majorcraddock', 'Major Craddock'), ('ellazo', 'El Lazo')]

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

failures = []
with socketserver.ThreadingTCPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(ROOT))) as server:
    thread = threading.Thread(target=server.serve_forever)
    thread.start()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
            try:
                page = browser.new_page(viewport={'width': 1280, 'height': 800}, reduced_motion='reduce')
                errors = []
                page.on('pageerror', lambda error: errors.append(str(error)))
                page.goto(f'http://127.0.0.1:{server.server_address[1]}/index.html?test=1&force3d=1&quality=high')
                page.wait_for_function('window.__logan && __logan.ready === true', timeout=180000)
                page.wait_for_function("!!__logan.ext('dialogue.state')", timeout=60000)
                if page.evaluate('__logan.mode') == 'LANDING':
                    page.click('#entry-card button:visible')
                for _ in range(60):
                    if page.evaluate('__logan.mode') == 'WALK':
                        break
                    page.evaluate('__logan.step(0.1)')
                assert page.evaluate('__logan.mode') == 'WALK' 
                for cid, name in CAST:
                    page.click('#locations-btn')
                    page.wait_for_function("!document.getElementById('locations').hidden")
                    page.fill('#locations-search', name)
                    page.click(f'#locations [data-loc="person:{cid}"]')
                    page.wait_for_function("document.getElementById('locations').hidden")
                    page.evaluate('() => { for (let i=0;i<8;i++) __logan.step(1/60); }')
                    prompt = page.evaluate('__logan.state().promptKind')
                    page.keyboard.press('KeyE')
                    page.evaluate('__logan.step(0.1)')
                    mode = page.evaluate('__logan.mode')
                    panel_name = page.locator('#dlg-name').text_content()
                    ok = prompt == 'talk' and mode == 'TALK' and panel_name == name
                    print(f'{"PASS" if ok else "FAIL"} {cid}: prompt={prompt}, mode={mode}, name={panel_name!r}', flush=True)
                    if not ok:
                        failures.append(cid)
                    page.screenshot(path=str(OUT / f'{cid}.png'))
                    if mode == 'TALK':
                        page.keyboard.press('Escape')
                        page.keyboard.press('Escape')
                    else:
                        page.keyboard.press('Escape')
                    page.evaluate("__logan.requestMode('WALK')")
                    page.evaluate('() => { for (let i=0;i<20;i++) __logan.step(0.1); }')
                if errors:
                    failures.append('page errors')
                print('Page errors:', errors, flush=True)
            finally:
                browser.close()
    finally:
        server.shutdown()
        thread.join()
print('FAILS:', failures or 'none', flush=True)
sys.exit(bool(failures))
