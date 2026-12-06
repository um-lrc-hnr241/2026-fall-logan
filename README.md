# Team Logan: the town (Logan-3D)
Walkable night-time frontier town portfolio (three.js, static, GitHub Pages). Plans: `../plans/00-MASTER-PLAN.md`. State: `../STATE.md`.

## WP1 foundation (what is here)
- `index.html` static title + always-visible `a#skip` (Skip to the archive), noscript link, CSS progress bar, import map (`three`, `three/addons/`).
- `js/perf/gate.js` (classic script): `window.LOGAN_CAPS`, routes phones / no WebGL2 / software GL / low memory / `?archive=1` to `archive/index.html?why=<reason>`; `?force3d=1` skips every check.
- `js/main.js` skeleton, `js/app.js` (the master 3.2 init order), `js/mode.js` (mode machine skeleton), `js/bus.js`, `js/store.js`, `js/hooks.js` (`?obs=1`, `?test=1`).
- Stub modules with the pinned `init*(app)` signatures (replace, do not move): `js/world/town.js` (initWorld, draws gray boxes), `js/controls/index.js`, `js/interact/places.js`, `js/map/diorama.js`, `js/ui/{sound,entry,hud}.js`.
- `data/town.json` + `js/world/layout.js` (the only adapter) + `tools/validate_town.py`.
- `vendor/three/` three.js r187 unminified (+ `addons/utils/BufferGeometryUtils.js`), `assets/audio/main-title.mp3`.

Checks: `npm test` (contract + unit, node), `python3 tools/validate_town.py`, `python3 -P tests/contract/t11_boot.py` (Playwright: boot, hooks, T11 routing; uses a throwaway archive placeholder).
Test URLs always add `force3d=1` (SwiftShader is otherwise routed to the archive).

## Preview push
The preview (https://joherm96.github.io/team-logan-3d/) is served from a stamped `gh-pages` branch, not from main: Pages
caches for 10 minutes and unstamped module URLs let a returning browser keep old modules after a push.
`tools/preview.py` builds it like a release (clean `git archive`, validator, pipeline, `tools/stamp.py`, audit), so every
own module, script and stylesheet URL carries `?v=<hash8>` and `version.json` records the source commit. Unlike a
release it keeps the `?test=1` / `?obs=1` hooks for the deploy suite. It never pushes.

    python3 tools/preview.py build --out /tmp/logan-preview --ref main     # --out must be new or empty
    heavy python3 -P tests/run.py deploy --root /tmp/logan-preview         # optional local check (opens a browser)
    python3 tools/preview.py publish --out /tmp/logan-preview              # gh must be joherm96; commits local gh-pages
    git push origin gh-pages                                               # by hand

One-time Pages setting (source = branch `gh-pages`, folder `/`), by hand:
`gh api -X PUT repos/joherm96/team-logan-3d/pages -f build_type=legacy -f 'source[branch]=gh-pages' -f 'source[path]=/'`.
After that, pushes to main no longer change the preview until the three commands above run again.
Test: `python3 -P -m unittest discover -s tests/pipeline -p test_preview.py`.
