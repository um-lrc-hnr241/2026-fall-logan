"""T06 archive links: crawl archive/ (and the landing page's links): every href/src answers 200 (case-exact), every
#fragment exists in its target page, nothing escapes the site prefix. Then repeat the text check with JavaScript
DISABLED: every paper, team paper and journal entry of the inventory must be in the page's visible text.
Works against a local Site or a live --base (ctx.base)."""
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urldefrag, urljoin, urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import inventory as inv  # noqa: E402
import lib  # noqa: E402
from lib import Checks  # noqa: E402

ID, NAME = "T06", "archive links"
SKIP_SCHEMES = ("mailto:", "tel:", "javascript:", "data:", "blob:")


class Refs(HTMLParser):
    def __init__(self, text):
        super().__init__(convert_charrefs=True)
        self.refs = []  # (tag, attr, value)
        self.feed(text)

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        for k in ("href", "src", "poster"):
            if a.get(k) is not None and tag in ("a", "link", "script", "img", "source", "iframe", "audio", "video"):
                if tag == "link" and a.get("rel", "") in ("preconnect", "dns-prefetch"):
                    continue
                self.refs.append((tag, k, a[k]))


def run(ctx):
    c = Checks(ID, NAME)
    base = ctx.base
    host = urlsplit(base).netloc
    prefix = urlsplit(base).path
    status_cache, id_cache, seen, queue = {}, {}, set(), [base + "index.html", base + "archive/index.html"]
    external = set()
    n_refs = 0

    def get(url):
        if url not in status_cache:
            status_cache[url] = lib.fetch(url)
        return status_cache[url]

    pages = []
    while queue:
        url = queue.pop(0)
        if url in seen:
            continue
        seen.add(url)
        st, body, hdr = get(url)
        if st != 200:
            c.ok(False, f"page {url} -> HTTP {st}")
            continue
        text = body.decode("utf-8", "replace")
        pg = inv.Page(text)
        id_cache[url] = pg.ids
        pages.append(url)
        for tag, attr, val in Refs(text).refs:
            v = val.strip()
            if not v or v.startswith(SKIP_SCHEMES):
                continue
            full = urljoin(url, v)
            sp = urlsplit(full)
            if sp.scheme not in ("http", "https"):
                continue
            if sp.netloc != host:
                external.add(full)
                continue
            n_refs += 1
            if not sp.path.startswith(prefix):
                c.ok(False, f"{url}: <{tag} {attr}> {val!r} escapes the site prefix -> {full}")
                continue
            target, frag = urldefrag(full)
            target_noq = target.split("?")[0]
            st2, body2, h2 = get(target_noq)
            if st2 != 200:
                c.ok(False, f"{url}: <{tag} {attr}> {val!r} -> HTTP {st2}")
                continue
            if frag and "html" in h2.get("Content-Type", ""):
                if target_noq not in id_cache:
                    id_cache[target_noq] = inv.Page(body2.decode("utf-8", "replace")).ids
                if frag not in id_cache[target_noq]:
                    c.ok(False, f"{url}: <{tag} {attr}> {val!r}: anchor #{frag} not found in {target_noq}")
            if tag == "a" and "html" in h2.get("Content-Type", "") and "/archive/" in target_noq and target_noq not in seen:
                queue.append(target_noq)
    c.ok(len([p for p in pages if "/archive/" in p]) >= 14, f"crawl reached {len(pages)} pages, {n_refs} internal refs")
    c.ok(not c.failures, "every internal href/src is HTTP 200 (case-exact), every #anchor exists")
    if external:
        c.note(f"{len(external)} external links not fetched (e.g. {sorted(external)[:2]})")

    # workshop artifacts on team.html
    tp = id_cache.get(base + "archive/team.html")
    c.ok(tp is not None and {"build-2", "build-6"} <= set(tp), "archive/team.html has #build-2 and #build-6")

    # JS-off text check
    iv = inv.load_baseline()
    with ctx.playwright() as p:
        b = lib.launch(p, gl=False)
        jctx = b.new_context(java_script_enabled=False)
        pg = jctx.new_page()
        cache = {}

        def text_of(rel):
            if rel not in cache:
                r = pg.goto(base + "archive/" + rel)
                cache[rel] = lib.lower_text(pg.inner_text("body")) if r and r.status == 200 else None
            return cache[rel]

        def need(rel, blocks, label):
            t = text_of(rel)
            if t is None:
                c.ok(False, f"[JS off] {rel}: page did not load")
                return
            miss = [b for b in blocks if b["type"] not in ("meta:due", "eyebrow", "link") and lib.lower_text(b["text"]) not in t]
            c.ok(not miss, f"[JS off] {label}: all text visible" + (f" (missing {len(miss)}: {miss[0]['text'][:60]!r})" if miss else ""))

        for papr in iv["papers"]:
            need(f"members/{papr['stem']}.html", papr["blocks"], f"{papr['id']} on member page")
            need(f"builds/build-{papr['build']}.html", papr["blocks"], f"{papr['id']} on build page")
        for t in iv["team"]:
            need("team.html", t["blocks"], t["id"])
        for stem in sorted({j["stem"] for j in iv["journals"]}):
            blocks = []
            for j in (j for j in iv["journals"] if j["stem"] == stem):
                blocks.append({"type": "title", "text": j["title"]})
                blocks.extend(j["blocks"])
            need(f"members/{stem}.html", blocks, f"journal {stem} ({sum(1 for j in iv['journals'] if j['stem'] == stem)} entries)")
        b.close()
    return c
