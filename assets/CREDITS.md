# Credits

## Geometry
All 3D geometry in the town is made in code (boxes, cylinders, cones, prisms and spheres from three.js, merged into vertex-coloured meshes):
buildings, signs, lamps, troughs, wells, cacti, the water tower, the windmill, fences, barrels, crates and the six host figures.
There are no downloaded models, no CC0 packs, no image textures and no scans. The host figures are generic mannequins and do not depict
any real person or any film or TV character.

## Signs
Sign text is drawn at load time into one canvas from `data/town.json` (place labels and trade words). No image files.

## Music
`assets/audio/main-title.mp3` is the music file the team's existing site already uses; it is carried over unchanged and is credited
exactly as it is on that site (see the team site's own credit line; it is not restated or re-attributed here).

## Fonts (archive pages)
Self-hosted in `archive/fonts/` (Latin subset, woff2; no web-font CDN). All four families are SIL Open Font License 1.1; the licence texts are in `archive/fonts/OFL.txt`. Source: the google/fonts repository.
- Alfa Slab One, copyright 2016 The Alfa Slab One Project Authors
- IM Fell English and IM Fell English SC, copyright 2010 Igino Marini
- Spectral, copyright 2017 The Spectral Project Authors (Production Type)
The archive look (tokens, layout, components) is ported from the team's own site, `site-preview` at commit 8556cb3.

## Engine
three.js r187 (MIT license), vendored unminified in `vendor/three/`.
