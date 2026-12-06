#!/usr/bin/env python3
"""Propose 2-3 candidate host quotes per member into content/quotes.json (all `approved: false`).

    python3 tools/quote_candidates.py [--root DIR] [--per-member 3] [--print]

Candidates are single sentences copied verbatim (markdown markers removed) from `p` blocks of the member's
OWN builds and journals. Never from passage:, blockquote, list, caption or subhead blocks, and never a
sentence containing quotation marks (so third-party quotations are out by construction). The tool does not
rank by merit: it filters mechanically, prefers first-person reflective sentences of readable length, and
spreads picks over different sources. Jonah reads them and sets "approved": true by hand; this tool never
does. Existing entries (approved or not) are kept untouched, and a member who already has enough entries is
skipped, so re-running never changes an approval. Only approved entries reach data/quotes.json (see
pipeline_quotes.py, run by build_site.py).
"""

import argparse
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from lib_parse import norm, plain, read  # noqa: E402
from pipeline_quotes import OVERHEAD_MAX, MAX_LEN, MIN_LEN, QUOTE_CHARS, check_quote, own_blocks  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
BAD = re.compile(r"[\d()\[\]/<>@#_]|https?:|TODO|\bet al\b|\bFig\b", re.I)
FIRST_PERSON = re.compile(r"\b(I|I'm|I’m|my|me|we|our)\b")
NEEDS_CONTEXT = re.compile(r"^(Another|Thus|Also|This|That|These|Those|It|However|But|And|So|Then|Therefore|Instead)\b|\b(build (one|two|three|four|five|six|seven|eight|\d)|this reading|their)\b", re.I)
SPLIT = re.compile(r"(?<=[.!?])\s+(?=[A-Z])")


def sentences(p):
    return [s.strip() for s in SPLIT.split(p) if s.strip()]


def score(s):
    n = len(s)
    sc = 0.0
    sc += 3 if 70 <= n <= 170 else 1 if n <= MAX_LEN else -9
    sc += 2 if FIRST_PERSON.search(s) else 0
    sc += 1 if s.endswith(".") else -2
    sc -= 4 if NEEDS_CONTEXT.search(s) else 0   # leans on a sentence the visitor cannot see
    return sc


def candidates(root, stem, limit):
    cands = []
    for order, (ref, _file, _label, _anchor, p) in enumerate(own_blocks(root, stem)):
        for j, raw in enumerate(sentences(p)):
            s = plain(raw)
            if not (MIN_LEN + 20 <= len(s) <= MAX_LEN) or any(c in s for c in QUOTE_CHARS) or BAD.search(s):
                continue
            if not s[0].isupper() or s[-1] not in ".!?":
                continue
            q = {"stem": stem, "text": s, "source_ref": ref, "approved": False}
            if check_quote(root, q):
                continue
            cands.append((-score(s), order, j, q))
    cands.sort(key=lambda c: c[:3])
    picked, refs = [], set()
    for _, _, _, q in cands:                      # best per source first
        if q["source_ref"] not in refs:
            picked.append(q)
            refs.add(q["source_ref"])
        if len(picked) == limit:
            break
    return picked


# Jonah's approval (P3-09b): the 19 overhead quotes from plans/p3/R3-overhead-quotes.md section 4. Texts only; the section is
# found by searching the member's own files, so a quote that is not verbatim cannot be approved.
APPROVED_SELECTION = {
    "aaron": ["I believe that I hold the same identity throughout life but not in another.",
              "Repetitive behavior in the gym trained me physically to become stronger but to also value my time and self more.",
              "I feel that what I do on the day to day is what explains what happens to me."],
    "ian": ["How can the servant obtain self-consciousness while doing his work only on inanimate objects?",
            "Is Hegel arguing that a person is what they do, or that a person does what they are?",
            "Now, with no checks on his state of mind, the servant can regulate his thought, and with that, consciousness."],
    "jonah": ["I believe, however, that the servant's surrender is a genuine choice.",
              "Perhaps a life can also be staked slowly, through service, rather than all at once.",
              "Deliberating is what consciousness does with fear.",
              "Eve's weighing leads to the Fall, not because it is careless, but because it removes her fear of death."],
    "kaylee": ["Hegel shows that self-consciousness cannot appear all at once as a finished achievement.",
               "The contradictions that constrain consciousness also create the conditions for its development.",
               "Beneath these differences lies a common insight: consciousness cannot fully understand itself in isolation."],
    "neve": ["One self-consciousness meets another and sees itself reflected in the other.",
             "Hegel traces the journey to self-consciousness; Fanon shows what happens when identity is shaped by the outside.",
             "I previously claimed that the self is unstable because it depends on an other it cannot control."],
    "noah": ["I used to believe that consciousness was just the term for being awake.",
             "I associate freedom with autonomy.",
             "I care more about their inner self, what they like and dislike, their attitude on a daily basis."],
}


def approve_selection(root=ROOT, selection=APPROVED_SELECTION):
    """Set approved:true for the selected texts (adding the entry, with its real section, when it is not listed yet)."""
    root = Path(root)
    path = root / "content" / "quotes.json"
    out = json.loads(read(path)) if path.exists() else []
    for stem, texts in selection.items():
        for t in texts:
            if len(t) > OVERHEAD_MAX:
                raise ValueError(f"{stem}: over {OVERHEAD_MAX} characters: {t}")
            hit = next((b for b in own_blocks(root, stem) if norm(t) in norm(b[4])), None)
            if hit is None:
                raise ValueError(f"{stem}: not verbatim in the member's own files: {t}")
            cur = next((q for q in out if q["stem"] == stem and norm(q["text"]) == norm(t)), None)
            if cur is None:
                out.append({"stem": stem, "text": t, "source_ref": hit[0], "approved": True})
            else:
                cur["approved"] = True
    out.sort(key=lambda q: q["stem"])  # stable: keeps each member's order
    text = json.dumps(out, indent=1, ensure_ascii=False) + "\n"
    if not path.exists() or read(path) != text:
        path.write_text(text, encoding="utf-8")
    return out


def run(root=ROOT, per_member=3):
    root = Path(root)
    members = [m["stem"] for m in json.loads(read(root / "content" / "members.json"))]
    path = root / "content" / "quotes.json"
    existing = json.loads(read(path)) if path.exists() else []
    out = list(existing)
    for stem in members:
        have = sum(1 for q in existing if q["stem"] == stem)
        if have < 2:
            out.extend(candidates(root, stem, per_member - have))
    text = json.dumps(out, indent=1, ensure_ascii=False) + "\n"
    if not path.exists() or read(path) != text:
        path.write_text(text, encoding="utf-8")
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", default=str(ROOT))
    ap.add_argument("--per-member", type=int, default=3)
    ap.add_argument("--approve-selected", action="store_true", help="apply Jonah's P3-09b approvals (APPROVED_SELECTION)")
    a = ap.parse_args()
    if a.approve_selected:
        approve_selection(a.root)
    for q in run(a.root, a.per_member):
        print(f"{q['stem']:7} approved={str(q['approved']).lower():5} {q['source_ref']}\n        {q['text']}")


if __name__ == "__main__":
    main()
