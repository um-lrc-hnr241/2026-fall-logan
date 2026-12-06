# content/

The team's own text, the single source for the archive (and, through the pipeline, the town). Copy text in exactly; the generator never rewrites it.

- `builds/<stem>.md`: individual Builds. `## Build N`, then `due:` / `about:` / `passage-label:` / `passage:` lines, then paragraphs separated by blank lines, `### ` for subheads. `*word*` is italic.
- `journals/<stem>.md`: `## Title`, optional `status:`, paragraphs, `- ` lists, `> ` quotes.
- `team/build-2.md`, `build-6.md`: the two team Builds (shown as "Introduction (Build 2)" and "Conclusion (Build 6)"), same format plus `title:` and `pull:` lines.
- `members.json` (facts, host role, intro or null, illustration), `site.json` (team intro or null, Build table with due dates), `gallery.json` (Dreams), `bibliography.json`, `redirects.json` (old Maze URL -> new URL, path and fragment), `images/`.

## Add Build 7 (individual)
Paste `## Build 7`, `due: Dec 11`, `about: ...` and the paragraphs at the bottom of that member's `content/builds/<stem>.md`. Run `python3 tools/build_site.py --release`. `archive/builds/build-7.html` opens, the index row and the member page fill in, and the "coming" label goes away. No code changes.

## Add Build 8 (individual, Dec 18)
Same as Build 7: paste `## Build 8`, `due: Dec 18`, `about: ...` and the paragraphs at the bottom of that member's `content/builds/<stem>.md`. Run `python3 tools/build_site.py --release`. `archive/builds/build-8.html` lists it, and it fills the last Build slot at the end of the member's Builds list.

## Missing team text (shown as yellow TODO boxes in the default `--draft` build, left out of `--release`)
Each member's introduction (`members.json` -> `intro`). The team introduction (`site.json` -> `team_intro`) is the Maze intro with its ring sentence adapted to the town; removing it brings its TODO box back. Jonah's old intro is kept as `intro_old` but not shown, because it talks about the maze.

`tools/import_maze.py` re-imports from the Maze clone (`--src PATH`) and prints what changed.
