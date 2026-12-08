#!/usr/bin/env python3
"""Generate the plain, readable archive/ from content/.

    python3 tools/build_site.py             # --draft (default): visible TODO boxes for missing team text
    python3 tools/build_site.py --release   # no TODO boxes; the TODO report is still printed

Writes archive/index.html, builds/build-N.html (N = 1, 3, 4, 5, 7, 8), members/<stem>.html, team.html,
dreams.html, cornerstone.html and copies archive/images/. archive.css and archive.js are hand-edited
files that already live in archive/ (never regenerated). Output is deterministic (no timestamps), so a
second run changes nothing. Every non-team word comes from ui_strings.py; team text is copied exactly.

Importable: load_model(root) and the render_* functions are what the pipeline tests (and WP3) use.
"""

import argparse
import json
import re
import shutil
import sys
from pathlib import Path
from string import Template

sys.path.insert(0, str(Path(__file__).resolve().parent))
from lib_parse import ALL_BUILDS, INDIVIDUAL, TEAM, inline, paper_posted, parse_builds, parse_journals, read, slug  # noqa: E402
import pipeline_fields  # noqa: E402
import pipeline_quotes  # noqa: E402
from ui_strings import S  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
PAGE = Template((Path(__file__).resolve().parent / "templates" / "page.html").read_text(encoding="utf-8"))


def esc(t):
    return t.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")


# ---------------------------------------------------------------- model

class Model:
    pass


def load_model(root=ROOT):
    root = Path(root)
    c = root / "content"
    m = Model()
    m.root = root
    m.site = json.loads(read(c / "site.json"))
    m.members = json.loads(read(c / "members.json"))
    m.gallery = json.loads(read(c / "gallery.json"))
    m.bib = json.loads(read(c / "bibliography.json"))
    m.redirects = {r["from"]: r["to"] for r in json.loads(read(c / "redirects.json"))}
    m.table = {b["n"]: b for b in m.site["builds"]}
    m.papers = {}      # n -> {stem: build}   (posted individual papers)
    m.journals = {}    # stem -> [entry]
    for mem in m.members:
        s = mem["stem"]
        f = c / "builds" / f"{s}.md"
        for b in (parse_builds(read(f)) if f.exists() else []):
            if b["n"] in INDIVIDUAL and paper_posted(b):
                m.papers.setdefault(b["n"], {})[s] = b
        j = c / "journals" / f"{s}.md"
        m.journals[s] = parse_journals(read(j)) if j.exists() else []
    m.team = {}        # n -> build or None (empty slot)
    for n in TEAM:
        f = c / "team" / f"build-{n}.md"
        bs = [b for b in parse_builds(read(f)) if b["n"] == n] if f.exists() else []
        m.team[n] = bs[0] if bs and paper_posted(bs[0]) else None
    return m


def kind(m, n):
    return "team" if n in TEAM else "individual"


ROLE_LABEL = {2: "label_intro", 6: "label_conclusion"}   # the team Builds the course calls Introduction / Conclusion


def build_title(n):
    """Heading for a Build: "Introduction (Build 2)", "Conclusion (Build 6)", otherwise "Build N"."""
    return S(ROLE_LABEL.get(n, "build_n"), n=n)


def due(m, n):
    return m.table[n]["due"]


# Where each unposted Build stands right now; any Build not listed here is just "Coming".
BUILD_PHASE = {7: "writing", 8: "notstarted"}
PHASE_STRING = {"writing": "coming_writing", "notstarted": "coming_notstarted"}


def phase_cls(n):
    return f" phase-{BUILD_PHASE[n]}" if n in BUILD_PHASE else ""


def coming_line(m, n):
    return S(PHASE_STRING.get(BUILD_PHASE.get(n), "coming_due"), due=esc(due(m, n)))


def is_open(m, n):
    return bool(m.team.get(n)) if n in TEAM else bool(m.papers.get(n))


# ---------------------------------------------------------------- render helpers

class Ctx:
    def __init__(self, model, release):
        self.m, self.release, self.todos = model, release, []

    def todo(self, what, page):
        self.todos.append(f"{page}: {what}")
        if self.release:
            return ""
        return f'<div class="todo-box" role="note">{esc(S("todo", what=what))}</div>'


def tt(tag, text, src, cls="", rich=True):
    c = ("team-text " + cls).strip()
    return f'<{tag} class="{c}" data-src="{esc(src)}">{inline(text) if rich else esc(text)}</{tag}>'


def page(ctx, up, title_parts, place, body, extra="", main_cls="", head_extra=""):
    s = ctx.m.site
    title = S("title_sep").join(title_parts + [s["team_name"]])
    return PAGE.substitute(
        title=esc(title), up=up, place=place, extra=extra, skip=S("skip"), team=esc(s["team_name"]),
        nav_label=S("nav_label"), nav_home=S("nav_home"), nav_members=S("nav_members"), nav_team=S("nav_team"),
        nav_dreams=S("nav_dreams"), nav_cornerstone=S("nav_cornerstone"), back_town=S("back_town"),
        course_line=esc(s["course_line"]), body=body,
        main_attr=f' class="{main_cls}"' if main_cls else "", head_extra=head_extra)


def blocks_html(blocks, src, level_h4="h4"):
    out = []
    for k, t in blocks:
        out.append(tt(level_h4, t, src) if k == "h4" else tt("p", t, src))
    return "\n".join(out)


def paper_html(m, stem, name, n, b, hlevel, heading, anchor=None, build_page=False, member_page=False):
    """One individual paper: heading, about line, passage, paragraphs.

    member_page=True is the essay card on a member page: header and about line stay visible, the passage and text sit in
    <details class="build-full" open> (open server-side so JS-off text stays; archive.js collapses all but the :target one).

    build_page=True is the Maze-look card on a Build page: same outer <article class="paper" id> and the same
    team-text elements, plus the inner Maze classes, the host beside the name, the text OPEN (no <details>) and a
    "More from <first name>" link to the member page."""
    src = f"builds/{stem}.md#build-{n}"
    meta = b["meta"]
    if build_page:
        host = member_by(m, stem)["host"]
        h = (f'<header class="pd-head"><h{hlevel} class="pd-who">{heading}</h{hlevel}>'
             f'{tt("span", host, "members.json#" + stem, "pd-host", rich=False)}</header>')
    else:
        h = f'<h{hlevel}>{heading}</h{hlevel}>'
    out = [f'<article class="paper{" essay-card" if member_page else ""}" id="{anchor or "build-%d" % n}">', h]
    if meta.get("about"):
        out.append(tt("p", meta["about"], src, "about build-kind" if (build_page or member_page) else "about"))
    if member_page:
        out.append(f'<details class="build-full" open><summary>{S("read_paper")}</summary>')
    if meta.get("passage"):
        pl, bl = ("passage-label bp-label", "passage build-passage") if (build_page or member_page) else ("passage-label", "passage")
        label = tt("span", meta["passage-label"], src, pl) if meta.get("passage-label") \
            else f'<span class="{pl}">{S("passage_default")}</span>'
        out.append(f'<blockquote class="{bl}">{label}{tt("span", meta["passage"], src, "passage-text")}</blockquote>')
    text = blocks_html(b["blocks"], src, "h" + str(hlevel + 1))
    out.append(f'<div class="build-text">\n{text}\n</div>' if (build_page or member_page) else text)
    if member_page:
        out.append("</details>")
    if build_page:
        first = name.split()[0]
        out.append(f'<a class="pd-go" href="../members/{stem}.html#build-{n}">{S("more_from", name=esc(first))}</a>')
    out.append("</article>")
    return "\n".join(out)


def missing_members(m, n):
    have = m.papers.get(n, {})
    return [mem for mem in m.members if mem["stem"] not in have]


def member_by(m, stem):
    return next(x for x in m.members if x["stem"] == stem)


# ---------------------------------------------------------------- pages

def back_embed(up):
    """The way out of an embedded page (the footer is hidden in embed); archive.js turns it into postMessage logan:close."""
    return f'<p class="back-embed"><a class="back-town" href="{up}../index.html">{S("back_town_embed")}</a></p>'


def head_band(band, crumb, eyebrow, h1, lede="", cls=""):
    """Maze page head: crumb, eyebrow, slab h1, lede. Each argument is ready HTML (empty = omitted)."""
    return f'<section class="page-head {cls + " " if cls else ""}{band}"><div class="wrap">{crumb}{eyebrow}{h1}{lede}</div></section>'


def render_index(ctx):
    m = ctx.m
    s = m.site
    intro = tt("p", s["team_intro"], "site.json#team_intro", "intro") if s.get("team_intro") \
        else ctx.todo(S("todo_team_intro"), "archive/index.html")
    body = [head_band("band-1", "", tt("p", s["course_line"], "site.json#course_line", "eyebrow", rich=False),
                      tt("h1", s["team_name"], "site.json#team_name", rich=False), intro, "index-head")]
    cards = []
    for n in ALL_BUILDS:
        k = kind(m, n)
        link = f"team.html#build-{n}" if k == "team" else f"builds/build-{n}.html"
        head = f'<h3><a href="{link}">{build_title(n)}</a></h3>'
        if is_open(m, n):
            meta = f'<p class="meta">{S("kind_due", kind=S("kind_" + k), due=esc(due(m, n)))}</p>'
            if k == "team":
                inner = (f'<p class="inline"><a href="team.html#build-{n}" class="team-text" data-src="site.json#team_name">'
                         f'{esc(s["team_name"])}</a></p>')
            else:
                items = [f'<li><a href="builds/build-{n}.html#{x["stem"]}">{esc(x["name"])}</a></li>'
                         for x in m.members if x["stem"] in m.papers[n]]
                items += [f'<li class="missing">{esc(x["name"])}{S("title_sep")}{S("not_posted")}</li>' for x in missing_members(m, n)]
                inner = f'<p class="posted">{S("posted_of", k=len(m.papers[n]), n=len(m.members))}</p><ul class="inline">{"".join(items)}</ul>'
            cards.append(f'<li class="build-card">{head}{meta}{inner}</li>')
        else:
            cards.append(f'<li class="build-card coming{phase_cls(n)}">{head}<p class="meta">{S("kind_" + k)}</p>'
                         f'<p class="coming-note">{coming_line(m, n)}</p></li>')
    body.append(f'<section class="bp-body band-1" id="papers"><div class="wrap"><h2>{S("every_paper")}</h2>'
                f'<ul class="build-list">{"".join(cards)}</ul></div></section>')
    mem = "".join(f'<li><a class="path-card" href="members/{x["stem"]}.html"><span class="pc-name">{esc(x["name"])}</span>'
                  f'<span class="pc-host">{S("host")}: <span class="team-text" data-src="members.json#{x["stem"]}">{esc(x["host"])}</span></span></a></li>'
                  for x in m.members)
    body.append(f'<section class="bp-body band-4 dark" id="members"><div class="wrap"><h2>{S("members_h")}</h2>'
                f'<ul class="path-grid">{mem}</ul></div></section>')
    body.append(f'<section class="bp-body band-5 dark" id="more"><div class="wrap"><h2>{S("more_h")}</h2><ul class="path-grid">'
                f'<li><a class="path-card" href="team.html"><span class="pc-name">{S("team_builds_link")}</span></a></li>'
                f'<li><a class="path-card" href="dreams.html"><span class="pc-name">{S("dreams_link")}</span></a></li>'
                f'<li><a class="path-card" href="cornerstone.html"><span class="pc-name">{S("cornerstone_link")}</span></a></li></ul>'
                f'{back_embed("")}</div></section>')
    return page(ctx, "", [S("archive_word")], "gate", "\n".join(body), main_cls="maze")


def render_build(ctx, n):
    """One Maze-look page per Build: head band with member chips (posted first, then not-posted dashed chips), then the
    full papers in the same order. Coming Builds show the band, dashed chips and the due line."""
    m = ctx.m
    opened = is_open(m, n)
    have = m.papers.get(n, {})
    posted = [x for x in m.members if x["stem"] in have]
    absent = [x for x in m.members if x["stem"] not in have]
    dark = n >= 4
    eyebrow = S("eyebrow_build", n=n, kind=S("kind_individual"), due=esc(due(m, n)))
    lede = S("papers_posted_n", k=len(posted), n=len(m.members)) if opened else coming_line(m, n)
    chips = []
    for x in posted:
        chips.append(f'<li><a href="#{x["stem"]}"><span class="chip-name">{esc(x["name"])}</span> '
                     f'{tt("span", x["host"], "members.json#" + x["stem"], "chip-host", rich=False)}</a></li>')
    for x in absent:
        tail = f' <span class="chip-note">{S("not_posted_chip")}</span>' if opened else ""
        chips.append(f'<li class="missing"><span class="chip-name">{esc(x["name"])}</span> '
                     f'{tt("span", x["host"], "members.json#" + x["stem"], "chip-host", rich=False)}{tail}</li>')
    head = (f'<section class="page-head band-{n}{" dark" if dark else ""}"><div class="wrap">'
            f'<p class="crumb"><a href="../index.html#papers">{S("all_papers_back")}</a></p>'
            f'<p class="eyebrow">{eyebrow}</p><h1>{S("build_n", n=n)}</h1><p class="lede">{lede}</p>'
            f'<nav class="contents" aria-label="{S("contents")}"><h2 class="sr-only">{S("contents")}</h2>'
            f'<ul>{"".join(chips)}</ul></nav></div></section>')
    body = [head, f'<section class="bp-body band-{n}{" dark" if dark else ""}"><div class="wrap"><div class="bp-list">']
    if opened:
        for x in posted:
            st = x["stem"]
            body.append(paper_html(m, st, x["name"], n, have[st], 2,
                                   f'<a href="../members/{st}.html">{esc(x["name"])}</a>', anchor=st, build_page=True))
        for x in absent:
            st = x["stem"]
            body.append(f'<article class="paper missing slot" id="{st}"><p><a href="../members/{st}.html">{esc(x["name"])}</a>'
                        f'{S("title_sep")}{tt("span", x["host"], "members.json#" + st, "pd-host", rich=False)}: {S("not_posted")}</p></article>')
    body.append(f'</div><p class="back-embed"><a class="back-town" href="../../index.html">{S("back_town_embed")}</a></p></div></section>')
    return page(ctx, "../", [S("build_n", n=n), S("archive_word")], f"build-{n}", "\n".join(body), main_cls="maze")


def journal_html(stem, entries):
    """The trail: alternating left/right cards (li.rev.l / li.rev.r), each keeps id="journal-<slug>"."""
    out = []
    for i, e in enumerate(entries):
        src = f"journals/{stem}.md#{slug(e['title'])}"
        a = [f'<li class="rev {"l" if i % 2 == 0 else "r"}"><article class="entry" id="journal-{slug(e["title"])}">', tt("h3", e["title"], src)]
        if e["status"]:
            a.append(tt("p", e["status"], src, "status"))
        for k, v in e["blocks"]:
            if k == "p":
                a.append(tt("p", v, src))
            elif k == "quote":
                a.append(tt("blockquote", v, src))
            else:
                a.append('<ul class="team-text-list">' + "".join(tt("li", i, src) for i in v) + "</ul>")
        a.append("</article></li>")
        out.append("\n".join(a))
    return "\n".join(out)


def render_member(ctx, mem):
    m, st = ctx.m, mem["stem"]
    src = f"members.json#{st}"
    head = [f'<p class="crumb"><a href="../index.html#members">{S("nav_members")}</a></p>',
            f'<h1>{esc(mem["name"])}</h1>',
            f'<p class="hostline">{S("host")}: {tt("span", mem["host"], src, rich=False)}</p>']
    if mem.get("facts"):
        cells = []
        for f in mem["facts"]:
            empty = ' class="is-empty"' if re.match(r"\s*\[", f["value"]) else ""   # bracketed placeholder values
            cells.append(f'<div class="fact"><dt>{tt("span", f["label"], src, rich=False)}</dt>'
                         f'<dd{empty}>{tt("span", f["value"], src, rich=False)}</dd></div>')
        head.append('<dl class="facts">' + "".join(cells) + "</dl>")
    if mem.get("intro"):
        head.append(tt("p", mem["intro"], src, "intro path-intro"))
    else:   # nothing visible on the page; the team still sees it in ctx.todos and the TODO report
        ctx.todos.append(f"archive/members/{st}.html: " + S("todo_member_intro" if mem.get("intro_old") else "todo_member_intro_blank", name=mem["name"]))
    body = [f'<section class="page-head path-head band-1"><div class="wrap">{"".join(head)}</div></section>']
    items = []
    for n in ALL_BUILDS:
        k = kind(m, n)
        if k == "team":
            items.append(f'<section class="paper slot build-slot" id="build-{n}"><h3>{build_title(n)}</h3>'
                         f'<p><a href="../team.html#build-{n}">{S("read_team_build", n=n)}</a></p></section>')
        elif st in m.papers.get(n, {}):
            items.append(paper_html(m, st, mem["name"], n, m.papers[n][st], 3, S("build_n", n=n), member_page=True))
        elif m.papers.get(n):
            items.append(f'<section class="paper slot build-slot missing" id="build-{n}"><h3>{S("build_n", n=n)}</h3><p>{S("not_posted")}</p></section>')
        else:
            items.append(f'<section class="paper slot build-slot coming{phase_cls(n)}" id="build-{n}"><h3>{S("build_n", n=n)}</h3>'
                         f'<p>{coming_line(m, n)}</p></section>')
    body.append(f'<section class="bp-body band-1" id="builds"><div class="wrap"><h2>{S("builds_h")}</h2>'
                f'<div class="bp-list essays">{"".join(items)}</div></div></section>')
    ill = mem.get("illustration")
    if ill:
        cap = "".join(tt("p", c, src) for c in ill["caption"]) + (tt("p", ill["credit"], src, "credit illus-credit") if ill.get("credit") else "")
        body.append(f'<section class="illustration" id="illustration"><div class="wrap">{tt("p", ill["eyebrow"], src, "eyebrow")}{tt("h2", ill["title"], src)}'
                    f'<figure class="illus"><img src="../images/{ill["src"]}" width="{ill["width"]}" height="{ill["height"]}" '
                    f'alt="{esc(ill["alt"])}" loading="lazy"><figcaption>{cap}</figcaption></figure></div></section>')
    ents = m.journals.get(st, [])
    trail = f'<ol class="revs">{journal_html(st, ents)}</ol>' if ents else ""
    body.append(f'<section class="trail dark" id="journal"><div class="wrap"><h2>{S("journal_h")}</h2>'
                f'<p class="meta">{S("journal_entries_n", n=len(ents))}</p>{trail}{back_embed("../")}</div></section>')
    return page(ctx, "../", [mem["name"], S("archive_word")], f"host-{st}", "\n".join(body), main_cls="maze")


def team_build_html(ctx, n):
    m = ctx.m
    b = m.team[n]
    src = f"team/build-{n}.md"
    out = [f'<section class="team-build paper{"" if b else " slot"}{"" if b else phase_cls(n)}" id="build-{n}">',
           f'<p class="eyebrow">{S("kind_due", kind=S("kind_team"), due=esc(due(m, n)))}</p>']
    if not b:
        lab = m.table[n].get("label")
        out.append(f'<h2>{build_title(n)}</h2>')
        if lab:
            out.append(tt("p", lab, "site.json#builds", "about", rich=False))
        out.append(f'<p class="coming-note">{coming_line(m, n)}</p></section>')
        return "\n".join(out)
    meta = b["meta"]
    out.append(f'<h2>{build_title(n)}</h2>')
    if meta.get("about"):
        out.append(tt("p", meta["about"], src, "about"))
    if meta.get("title"):
        out.append(tt("h3", meta["title"], src, "paper-title"))
    if meta.get("pull"):
        out.append(tt("blockquote", meta["pull"], src, "pull"))
    out.append(f'<div class="build-text">\n{blocks_html(b["blocks"], src, "h4")}\n</div>')
    out.append(f'<p class="sources"><a href="cornerstone.html#bib">{S("sources")}</a></p></section>')
    return "\n".join(out)


def team_plate(ctx, g, extra_cls=""):
    """Team-page figure for one Dream: image, short caption, the team's note, credits."""
    src = f"gallery.json#{g['id']}"
    img = next(i for i in g["images"] if i["role"] in ("after", "main"))
    credits = "".join(tt("p", c, src) for c in g["credits"])
    return (f'<figure class="plate {extra_cls}" id="{g["id"]}"><img src="images/{img["src"]}" width="{img["width"]}" '
            f'height="{img["height"]}" alt="{esc(g["plate_alt"])}"><figcaption>{tt("p", g["plate_caption"], src, "plate-caption", rich=False)}'
            f'{tt("p", g["note"], src, "dream-note")}{credits}</figcaption></figure>')


def render_team(ctx):
    m = ctx.m
    g1, g2 = m.gallery[0], m.gallery[1]
    head = head_band("band-1", f'<p class="crumb"><a href="index.html">{S("nav_home")}</a></p>', "", f'<h1>{S("team_h")}</h1>',
                     f'<p class="lede">{S("team_lede_built")}</p>')
    inner = [team_plate(ctx, g1, "header-plate"), team_build_html(ctx, 2), team_plate(ctx, g2, "second-plate"),
             team_build_html(ctx, 6)]
    body = [head, f'<section class="bp-body team-band band-4 dark"><div class="wrap"><div class="bp-list">{"".join(inner)}</div>'
                  f'{back_embed("")}</div></section>']
    return page(ctx, "", [S("nav_team"), S("archive_word")], "build-2", "\n".join(body),
                extra=' data-places="build-2 build-6"', main_cls="maze")


def render_dreams(ctx):
    """Dream I is the Before/After reveal slider (both images in the HTML, JS-off shows the 50% split with alt text);
    a Dream with a single image gets the loupe. dreams.js wires #reveal/#handle/#dream-it and #loupe/#zoom-btn."""
    m = ctx.m
    body = [head_band("band-1", f'<p class="crumb"><a href="index.html">{S("nav_home")}</a></p>', f'<p class="eyebrow">{S("nav_dreams")}</p>',
                      f'<h1>{S("dreams_h")}</h1>', f'<p class="lede">{S("dreams_lede")}</p>')]
    for i, g in enumerate(m.gallery, 1):
        src = f"gallery.json#{g['id']}"
        by = {x["role"]: x for x in g["images"]}
        last = i == len(m.gallery)
        sec = [f'<section class="dream dream-{i}{" dark" if i > 1 else ""}" id="{g["id"]}" aria-labelledby="h-{g["id"]}"><div class="wrap">',
               tt("p", g["label"], src, "eyebrow", rich=False),
               f'<h2 id="h-{g["id"]}" class="team-text" data-src="{esc(src)}">{esc(g["title"])}</h2>']
        credits = ('<div class="credits">' + "".join(tt("p", c, src) for c in g["credits"]) + "</div>") if g["credits"] else ""
        if "before" in by:
            bf, af, st = by["before"], by["after"], by["style"]
            sec.append(f'<p class="lede">{S("reveal_lede")}</p>')
            sec.append(
                f'<figure class="reveal-fig"><div class="reveal" id="reveal" style="--pos:50%">'
                f'<img class="reveal-base" src="images/{bf["src"]}" width="{bf["width"]}" height="{bf["height"]}" alt="{esc(bf["alt"])}">'
                f'<img class="reveal-dream" src="images/{af["src"]}" width="{af["width"]}" height="{af["height"]}" alt="{esc(af["alt"])}">'
                f'<span class="reveal-tag tag-before" aria-hidden="true">{S("before")}</span>'
                f'<span class="reveal-tag tag-after" aria-hidden="true">{S("after")}</span>'
                f'<div class="reveal-handle" id="handle" role="slider" tabindex="0" aria-label="{S("before")} / {S("after")}" '
                f'aria-orientation="horizontal" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50"><span class="grip" aria-hidden="true"></span></div></div>'
                f'<div class="reveal-bar" hidden><button type="button" class="btn dream-btn" id="dream-it">{S("dream_it")}</button>'
                f'<span class="hint">{S("reveal_hint")}</span></div>'
                f'<figcaption>{credits}</figcaption></figure>')
            sec.append(f'<div class="d1-side"><figure class="style-fig"><img src="images/{st["src"]}" alt="{esc(st["alt"])}" loading="lazy">'
                       f'<figcaption>{tt("span", st["caption"], src, rich=False)}</figcaption></figure>'
                       f'{tt("p", g["note"], src, "dream-note")}</div>')
        else:
            x = by["main"]
            sec.append(
                f'<div class="d2-grid"><figure class="loupe-fig"><div class="loupe" id="loupe">'
                f'<img id="loupe-img" src="images/{x["src"]}" width="{x["width"]}" height="{x["height"]}" alt="{esc(x["alt"])}">'
                f'<span class="lens" id="lens" aria-hidden="true"></span></div>'
                f'<div class="loupe-bar" hidden><button type="button" class="btn" id="zoom-btn" aria-pressed="false">{S("zoom")}</button>'
                f'<span class="hint">{S("loupe_hint")}</span></div></figure>'
                f'<div class="d2-text">{tt("p", g["note"], src, "dream-note")}{credits}</div></div>')
        if last:
            sec.append(back_embed(""))
        sec.append("</div></section>")
        body.append("\n".join(sec))
    return page(ctx, "", [S("nav_dreams"), S("archive_word")], "dreams", "\n".join(body), main_cls="maze",
                head_extra='\n<link rel="stylesheet" href="dreams.css">\n<script src="dreams.js" defer></script>')


def new_href(m, old):
    """Rewrite an imported Maze href (e.g. ian.html#build-3) to a path relative to archive/ via the redirect table."""
    tgt = m.redirects.get(old)
    if tgt is None:
        raise KeyError(f"no redirect for old link {old!r}")
    assert tgt.startswith("archive/"), tgt
    return tgt[len("archive/"):]


def render_cornerstone(ctx):
    """Generated unit and bibliography lists are the JS-off content. cornerstone.js draws the spiral map from #units-data
    (the same units, hrefs already rewritten by new_href) and wires the filter box; both are hidden until it runs."""
    m = ctx.m
    bib = m.bib
    units = bib["units"] + [bib["extra"]]

    def with_hrefs(u):
        return dict(u, cites=[dict(c, href=new_href(m, c["href"])) if c.get("href") else dict(c) for c in u["cites"]])

    data = {"units": [with_hrefs(u) for u in bib["units"]], "extra": with_hrefs(bib["extra"]), "bib_keys": bib["bib_keys"]}
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
    body = [head_band("band-1", f'<p class="crumb"><a href="index.html">{S("nav_home")}</a></p>', "", f'<h1>{S("nav_cornerstone")}</h1>')]
    body.append(
        f'<section class="cs-map" id="map-sec" aria-labelledby="map-heading" hidden><div class="wrap">'
        f'<h2 id="map-heading" class="sr-only">{S("map_h")}</h2><div class="cs-grid"><div class="map-wrap">'
        f'<svg id="map" class="map-svg" viewBox="0 0 760 760" role="group" aria-label="{S("map_h")}"></svg>'
        f'<ol id="map-list" class="map-list" aria-label="{S("map_h")}"></ol>'
        f'<p class="map-key" aria-hidden="true"><span class="k-lit">{S("map_key_lit")}</span><span class="k-extra">{S("map_key_extra")}</span></p></div>'
        f'<aside id="panel" class="panel" tabindex="-1" aria-live="polite" aria-label="{S("units_h")}"></aside></div></div></section>')
    cards = [f'<section class="bp-body band-1" id="units"><div class="wrap"><h2>{S("units_h")}</h2><div class="unit-grid">']
    for u in units:
        src = f"bibliography.json#{u['id']}"
        sec = [f'<section class="unit paper" id="unit-{u["id"]}">']
        sec.append(f'<p class="eyebrow">{S("also_cited") if u.get("extra") else S("unit_n", unit=esc(u["unit"]))}</p>')
        sec.append(tt("h3", u["title"], src, rich=False))
        sec.append("<dl>" + "".join(f'<div><dt>{tt("span", t["name"], src, rich=False)}</dt><dd>{tt("span", t["work"], src, rich=False)}</dd></div>'
                                    for t in u["thinkers"]) + "</dl>")
        sec.append(f'<h4>{S("where_used")}</h4>')
        if u["cites"]:
            lis = []
            for c in u["cites"]:
                lab = S("cites_who_team", n=c["build"]) if c["who"] == "team" else S("cites_who", n=c["build"], who=esc(c["who"]))
                href = new_href(m, c["href"]) if c.get("href") else None
                head = f'<a href="{href}">{lab}</a>' if href else lab
                lis.append(f'<li>{head} {S("cites_word")} {tt("span", c["thinker"], src, rich=False)}: {tt("span", c["text"], src, rich=False)}</li>')
            sec.append("<ul class=\"cites\">" + "".join(lis) + "</ul>")
        else:
            sec.append(f'<p class="none">{S("none_cited")}</p>')
        sec.append("</section>")
        cards.append("\n".join(sec))
    cards.append("</div></div></section>")
    body.append("\n".join(cards))
    items = "".join(f'<li>{tt("span", e, "bibliography.json#entries", rich=False)}</li>' for e in bib["entries"])
    body.append(f'<section class="cs-bib" id="bib" aria-labelledby="bib-heading"><div class="wrap"><p class="eyebrow">{S("bib_h")}</p>'
                f'<h2 id="bib-heading">{S("bib_all_h")}</h2><p class="meta">{S("bib_count", n=len(bib["entries"]))}</p>'
                f'<div class="bib-tools" hidden><label for="bib-q">{S("search_bib")}</label>'
                f'<input id="bib-q" type="search" autocomplete="off"><span id="bib-count" role="status"></span></div>'
                f'<p id="bib-none" hidden>{S("bib_none")}</p><ul class="bib-list" id="bib-list">{items}</ul>{back_embed("")}</div></section>')
    return page(ctx, "", [S("nav_cornerstone"), S("archive_word")], "cornerstone", "\n".join(body), main_cls="maze",
                head_extra='\n<link rel="stylesheet" href="dreams.css">\n<script type="application/json" id="units-data">'
                           + payload + '</script>\n<script src="cornerstone.js" defer></script>')


# ---------------------------------------------------------------- driver

def todo_report(m):
    r = []
    if not m.site.get("team_intro"):
        r.append("archive/index.html: team introduction (the Maze version talks about the maze)")
    for x in m.members:
        if not x.get("intro"):
            r.append(f"archive/members/{x['stem']}.html: introduction by {x['name']}" + (" (old one held back: mentions the maze)" if x.get("intro_old") else ""))
    for n in ALL_BUILDS:
        if kind(m, n) == "team":
            if not m.team[n]:
                r.append(f"team Build {n}: no text yet (content/team/build-{n}.md), shown as coming")
        else:
            miss = [x["name"] for x in missing_members(m, n)]
            if miss and m.papers.get(n):
                r.append(f"Build {n}: no paper from {', '.join(miss)}")
            elif not m.papers.get(n):
                r.append(f"Build {n}: no papers yet, shown as coming")
    approved = {q["stem"] for q in pipeline_quotes.load_content_quotes(m.root) if q.get("approved") is True}
    for x in m.members:
        if x["stem"] not in approved:
            r.append(f"host-{x['stem']}: no approved quote for {x['name']} (candidates in content/quotes.json, Jonah sets approved:true); the host shows only its page link")
    return r


def build(root=ROOT, release=False):
    root = Path(root)
    m = load_model(root)
    ctx = Ctx(m, release)
    out = root / "archive"
    for need in ("archive.css", "archive.js"):
        if not (out / need).exists():
            sys.exit(f"missing {out / need} (hand-edited file)")
    pages = {"index.html": render_index(ctx), "team.html": render_team(ctx), "dreams.html": render_dreams(ctx),
             "cornerstone.html": render_cornerstone(ctx)}
    for n in INDIVIDUAL:
        pages[f"builds/build-{n}.html"] = render_build(ctx, n)
    for mem in m.members:
        pages[f"members/{mem['stem']}.html"] = render_member(ctx, mem)
    keep = set(pages)
    for rel, html_text in pages.items():
        p = out / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        if not p.exists() or p.read_text(encoding="utf-8") != html_text:
            p.write_text(html_text, encoding="utf-8")
    for p in list(out.rglob("*.html")):  # drop pages that are no longer generated
        if str(p.relative_to(out)) not in keep:
            p.unlink()
    (out / "images").mkdir(exist_ok=True)
    src_imgs = root / "content" / "images"
    for f in sorted(src_imgs.iterdir()):
        dst = out / "images" / f.name
        if not dst.exists() or dst.read_bytes() != f.read_bytes():
            shutil.copyfile(f, dst)
    # pipeline data (WP3): town.json fields, manifest, approved-only quotes; invalid quotes fail the build
    intros = {x["stem"]: x["intro"] for x in m.members if x.get("intro")}   # host card in town reads this (js/interact/reader.js)
    ip = root / "archive" / "members-intros.json"
    itxt = json.dumps(intros, ensure_ascii=False, indent=1) + "\n"
    if not ip.exists() or ip.read_text(encoding="utf-8") != itxt:
        ip.write_text(itxt, encoding="utf-8")
    ctx.pipeline = {"town": pipeline_fields.write_town(m, root), "manifest": pipeline_fields.write_manifest(m, root)}
    errs, ctx.pipeline["quotes"] = pipeline_quotes.write_data(root)
    if errs:
        sys.exit("quote validation failed:\n  " + "\n  ".join(errs))
    return m, ctx, sorted(keep)


def main():
    ap = argparse.ArgumentParser()
    g = ap.add_mutually_exclusive_group()
    g.add_argument("--draft", action="store_true", help="default: show TODO boxes for missing team text")
    g.add_argument("--release", action="store_true", help="omit TODO boxes")
    ap.add_argument("--root", default=str(ROOT), help="directory holding content/ and archive/ (default: this repo)")
    a = ap.parse_args()
    m, ctx, pages = build(a.root, release=a.release)
    print(f"{'release' if a.release else 'draft'}: wrote {len(pages)} pages to {Path(a.root) / 'archive'}")
    print("pipeline: " + ", ".join(f"{k} {v}" for k, v in ctx.pipeline.items()))
    print("TODO report (team text still missing):")
    for line in todo_report(m):
        print("  - " + line)


if __name__ == "__main__":
    main()
