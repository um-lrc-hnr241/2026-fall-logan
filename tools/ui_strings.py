"""Provenance registry: every visitor-facing string the generator may emit that is not the team's own text.

Each entry: id -> (template, provenance).  Provenance:
  factual-ui   a label or sentence derived from data (names, numbers, due dates, counts); says nothing in the team's voice
  team-prose   wording copied verbatim from the team's own Maze pages (so it is the team's text)
  draft-todo   shown only by --draft; --release leaves it out
Placeholders ({n}, {name}, ...) are filled with data. tests/pipeline checks that every text node outside a
.team-text element matches one of these templates (or is a bare name, date or number).
Team text itself is never in here: it lives in content/ and is copied exactly.
"""

import re

UI = {
    "skip": ("Skip to main content", "factual-ui"),
    "back_town": ("Back to the town", "factual-ui"),
    "nav_home": ("Archive home", "factual-ui"),
    "nav_members": ("Members", "factual-ui"),
    "nav_team": ("Team Builds", "factual-ui"),
    "nav_dreams": ("Dreams", "team-prose"),
    "nav_cornerstone": ("Cornerstone", "team-prose"),
    "nav_label": ("Archive", "factual-ui"),
    "title_sep": (" · ", "factual-ui"),
    "archive_word": ("Archive", "factual-ui"),
    "every_paper": ("Every paper", "factual-ui"),
    "col_build": ("Build", "factual-ui"),
    "col_kind": ("Kind", "factual-ui"),
    "col_due": ("Due", "factual-ui"),
    "col_papers": ("Papers", "factual-ui"),
    "kind_individual": ("Individual", "factual-ui"),
    "kind_team": ("Team", "factual-ui"),
    "build_n": ("Build {n}", "factual-ui"),
    "due_n": ("Due {due}", "factual-ui"),
    "kind_due": ("{kind} · due {due}", "factual-ui"),
    "coming_due": ("Coming · due {due}", "factual-ui"),
    "coming_writing": ("In progress · being written now · due {due}", "factual-ui"),
    "coming_notstarted": ("Not started yet · due {due}", "factual-ui"),
    "coming": ("Coming", "factual-ui"),
    "not_posted": ("Not posted yet", "factual-ui"),
    "members_h": ("Members", "factual-ui"),
    "more_h": ("More from the team", "factual-ui"),
    "team_builds_link": ("Team Builds 2 and 6", "factual-ui"),
    "label_intro": ("Introduction (Build {n})", "factual-ui"),
    "label_conclusion": ("Conclusion (Build {n})", "factual-ui"),
    "dreams_link": ("Dreams", "team-prose"),
    "cornerstone_link": ("Cornerstone bibliography", "factual-ui"),
    "contents": ("Contents", "factual-ui"),
    "all_papers_back": ("All papers", "factual-ui"),
    "passage_default": ("Passage", "factual-ui"),
    "host": ("Host", "factual-ui"),
    "builds_h": ("Builds", "factual-ui"),
    "journal_h": ("Journal", "factual-ui"),
    "journal_entries_n": ("{n} journal entries", "factual-ui"),
    "journal_of": ("Journal entries by {name}", "factual-ui"),
    "read_team_build": ("Read Team Build {n} on the team page", "factual-ui"),
    "team_h": ("Team Builds", "factual-ui"),
    "team_lede_built": ("Builds written together by the team", "factual-ui"),
    "sources": ("Sources: see the Cornerstone bibliography", "team-prose"),
    "dreams_h": ("The Dreams", "team-prose"),
    "before": ("Before", "team-prose"),
    "after": ("After", "team-prose"),
    "bib_h": ("Bibliography", "team-prose"),
    "units_h": ("Thinkers and where our builds use them", "factual-ui"),
    "unit_n": ("Unit {unit}", "factual-ui"),
    "also_cited": ("Also cited", "team-prose"),
    "where_used": ("Where our builds use them", "team-prose"),
    "cites_who_team": ("Build {n} (team)", "factual-ui"),
    "cites_who": ("Build {n} ({who})", "factual-ui"),
    "cites_word": ("cites", "team-prose"),
    "none_cited": ("Not yet cited in a posted build.", "team-prose"),
    "bib_count": ("{n} entries", "factual-ui"),
    # game page (WP8: js/interact/strings.js). Place names and sub lines come from data/town.json, never from here.
    "game_key_read": ("E · Read {label}", "factual-ui"),
    "game_key_open": ("E · Open page", "factual-ui"),
    "game_coming": ("Opens when it is posted", "factual-ui"),
    "game_coming_toast": ("{label} · Opens when it is posted", "factual-ui"),
    "game_close": ("Close", "factual-ui"),
    "game_open_page": ("Open as a page", "factual-ui"),
    "game_esc": ("Esc", "factual-ui"),
    "game_loc_hint": ("Press F or click Locations to jump anywhere", "factual-ui"),
    # Maze-look Build pages (WP5a): factual labels from data
    "papers_posted_n": ("{k} of {n} papers posted", "factual-ui"),
    "more_from": ("More from {name}", "factual-ui"),
    "not_posted_chip": ("not posted yet", "factual-ui"),
    "host_line": ("Host: {host}", "factual-ui"),
    "back_town_embed": ("Back to the town", "factual-ui"),
    "eyebrow_build": ("Build {n} · {kind} · Due {due}", "factual-ui"),
    # member pages, index, team (WP5b)
    "read_paper": ("Read the paper", "factual-ui"),
    "posted_of": ("{k} of {n} posted", "factual-ui"),
    # Dreams and Cornerstone (WP5c). Wording marked team-prose is copied verbatim from the Maze pages dreams.html / cornerstone.html.
    "then": ("Then", "team-prose"),
    "now": ("Now", "team-prose"),
    "drag_hint": ("Drag to compare", "factual-ui"),
    "dream_it": ("Dream it", "team-prose"),
    "dreams_lede": ("Images the team has made and dreamed. Each one gets a plate here and a few words from us.", "team-prose"),
    "reveal_lede": ("Drag the divider, use the arrow keys, or press the button and watch the painting dream.", "team-prose"),
    "reveal_hint": ("Arrow keys move the divider. Home and End jump to the edges.", "team-prose"),
    "zoom": ("Zoom", "team-prose"),
    "loupe_hint": ("Hover to magnify. On touch, tap the image to zoom.", "team-prose"),
    "map_h": ("Map of thinkers", "team-prose"),
    "map_key_lit": ("cited in a build", "team-prose"),
    "map_key_extra": ("also cited", "team-prose"),
    "search_bib": ("Filter entries", "team-prose"),
    "bib_none": ("No entries match that search.", "team-prose"),
    "bib_all_h": ("Everything we cite from", "team-prose"),
    # town entry card and sound dock (WP10: js/ui/entry.js, js/ui/sound-dock.js, archive.js dock); registered for T07
    "entry_enter": ("Enter the town", "factual-ui"),
    "entry_note_on": ("Sound on · click anywhere or press a key", "factual-ui"),
    "entry_note_off": ("Sound off", "factual-ui"),
    "dock_mute": ("Mute", "factual-ui"),
    "dock_unmute": ("Unmute", "factual-ui"),
    "todo": ("TODO (team): {what}", "draft-todo"),
    "todo_team_intro": ("write the introduction for this page (the old one talks about the maze)", "draft-todo"),
    "todo_member_intro": ("{name} writes their introduction (the old one is held back)", "draft-todo"),
    "todo_member_intro_blank": ("{name} writes their introduction", "draft-todo"),
}


def S(key, **kw):
    return UI[key][0].format(**kw)


def pattern(key):
    """Regex (full match) for one registry entry, placeholders matching anything."""
    parts = re.split(r"(\{[a-z_]+\})", UI[key][0])
    return re.compile("".join(".+?" if p.startswith("{") else re.escape(p) for p in parts), re.S)


def matchers():
    return [pattern(k) for k in UI]
