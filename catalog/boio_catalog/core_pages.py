"""What a page shows, worked out from the core's links, the records and our fixed values. docs/16-catalog-core.md.

    python -m boio_catalog.core_pages --db boio_core_trial        # compare every live book with today's catalog

No rule here joins anything: which records are one edition, which editions one book and who a name is come from core.*.
"""
from __future__ import annotations

import argparse
import sys
import time
from collections import Counter, defaultdict

from . import clean as cleaning
from .alalc import displayable, is_alalc, title_lexicon, to_bangla
from .build import (_original, _pick, _PAPER, author_languages, first_year, same_original, said_originals, wd_original, with_said)
from .db import connect
from .en_titles import load_titles
from .text import adaptation, is_bangla, strip_title_tags

EDITION = (("title", True), ("title_rom", False), ("subtitle", False), ("year", False), ("pages", False), ("lang", False),
           ("edition_stmt", False), ("format", False), ("price", False))
COLUMN = {"year": "pub_year", "price": "price_bdt"}
ROLES = {"author": "authors", "translator": "translators", "editor": "editors", "narrator": "narrators"}


def record_order(c) -> tuple:
    """The fixed order of an edition's records: best source first, then the record's own number. Every tie is settled by it."""
    return c.prio, c.source, (len(c.source_id), c.source_id)


def most_common(values) -> list:
    """Most used first; equally used: the first met, so the caller's order decides."""
    return [v for v, _ in Counter(values).most_common()]


def edition_row(records: list) -> dict:
    return {COLUMN.get(a, a): _pick(records, a, bn)[0] for a, bn in EDITION}


def edition_credits(records: list, credits: dict, added: list) -> list[tuple]:
    """[(person, role)] in the order shown: for each printed role one record speaks, the best that has it."""
    out = []
    for said in ROLES:
        have = [c for c in records if credits.get((c.source, c.source_id, said))]
        if said == "author":
            have.sort(key=lambda c: (not any(is_bangla(a) for a in c.authors), record_order(c)))
        if have:
            c = have[0]
            out += [(p, r) for _, p, r in sorted(credits[(c.source, c.source_id, said)]) if r != "none"]
    out += [(p, r) for _, p, r in sorted(added) if r != "none"]
    return list(dict.fromkeys(out))


def work_row(eds: list, facts: dict) -> dict:
    """eds: the book's editions in their fixed order, each (row, credits, records)."""
    titles = [_PAPER.sub("", e["title"]) or e["title"] for e, _, _ in eds if e["title"]]
    title = most_common([t for t in titles if is_bangla(t)] or titles)[0]
    lib = None
    if not is_bangla(title) and is_alalc(title) and not adaptation(title):
        shown = to_bangla(strip_title_tags(title) or title)
        if shown and displayable(shown, facts["lexicon"]):
            lib, title = title, shown
    roms = most_common(e["title_rom"] for e, _, _ in eds if e["title_rom"])
    metas = []
    for e, cr, recs in eds:
        tr = tuple(p for p, r in cr if r == "translator") or (("?",) if any(c.translators for c in recs) else ())
        m = [None] * 17
        m[6], m[7], m[13], m[14] = [s for c in recs for s in c.subjects], e["title"], e["lang"] or ("bn" if is_bangla(e["title"]) else None), tr
        m[11] = [p for p, r in cr if r == "author"]
        metas.append(m)
    o_title, o_lang = _original(metas, title, facts["translated"])
    o = wd_original(facts["wikidata"], title) if facts["wikidata"] else None
    if o and o[1]:
        o_title, o_lang = o[0] or (o_title if o_lang == o[1] else None), o[1]
    elif not o:
        o_title, o_lang = with_said((o_title, o_lang), title, facts["said"])
    o_title = same_original(title, o_title, o_lang)
    if o_lang is None:
        au = {p for m in metas for p in m[11]}
        if len(au) == 1:
            o_lang = facts["author_lang"](next(iter(au)))
    years = [e["pub_year"] for e, _, recs in eds if e["pub_year"] and not all(c.edition_of for c in recs)]
    years += [facts["ol_year"]] if facts["ol_year"] else []
    return {"title": title, "title_rom": (facts["title_en"] if is_bangla(title) else None) or lib or (roms[0] if roms else None),
            "subtitle": next((e["subtitle"] for e, _, _ in eds if e["subtitle"]), None),
            "orig_title": o_title, "orig_lang": o_lang, "first_year": first_year(years, facts["published"])}


# ───────────── the whole catalog against today's ─────────────

def compare(conn, real) -> int:
    t0 = time.monotonic()
    say = lambda x: print(f"{time.monotonic() - t0:5.0f} s  {x}", flush=True)
    stats: Counter = Counter()
    link = {(s, i): str(e) for s, i, e in conn.execute("SELECT source, source_id, edition_id FROM core.record_link")}
    recs = defaultdict(list)
    for src in cleaning.SOURCES:
        for c in cleaning.read(conn, src, stats):
            if (e := link.get((c.source, c.source_id))):
                recs[e].append(c)
    say(f"{len(link)} linked records")
    credits, added = defaultdict(list), defaultdict(list)
    for s, i, on, said, pos, p, r in conn.execute("SELECT source, source_id, on_id, role_said, position, person_id, role FROM core.credit"):
        (added[str(on)] if on else credits[(s, i, said)]).append((pos, str(p), r))
    fixed = defaultdict(dict)
    for t, f, v in conn.execute("SELECT thing_id, field, value FROM core.fixed_value"):
        fixed[str(t)][f] = v
    works = defaultdict(list)
    for e, w in conn.execute("SELECT id, work_id FROM core.edition"):
        works[str(w)].append(str(e))
    rows, people, ties = {}, {}, {}
    for e, cs in recs.items():
        cs.sort(key=record_order)
        rows[e] = edition_row(cs)
        people[e] = edition_credits(cs, credits, added[e])
    say(f"{len(rows)} editions worked out")

    diff: dict = defaultdict(list)
    names = [COLUMN.get(a, a) for a, _ in EDITION]
    for r in conn.execute(f"SELECT id::text, {', '.join(names)} FROM catalog.edition"):
        for f, today in zip(names, r[1:]):
            ours = rows[r[0]][f]
            if f == "price_bdt" and today is not None and ours is not None:
                today, ours = round(float(today), 2), round(float(ours), 2)
            if ours != today:
                a = next(x for x, _ in EDITION if COLUMN.get(x, x) == f)
                best = {getattr(c, a) for c in recs[r[0]] if getattr(c, a) is not None}
                diff["edition." + f + (" (tie)" if today in best else "")].append((r[0], today, ours))
    today_cr = defaultdict(set)
    for e, p, r in conn.execute("SELECT edition_id::text, person_id::text, role FROM catalog.contribution"):
        today_cr[e].add((p, r))
    for e in rows:
        if set(people[e]) != today_cr[e]:
            diff["edition.credits"].append((e, sorted(today_cr[e] - set(people[e])), sorted(set(people[e]) - today_cr[e])))
    say("editions compared")

    bn, tr = Counter(), Counter()
    for e, r in rows.items():
        if (r["lang"] or ("bn" if is_bangla(r["title"]) else None)) == "bn":
            has = any(x == "translator" for _, x in people[e]) or any(c.translators for c in recs[e])
            for p, x in people[e]:
                if x == "author":
                    bn[p] += 1
                    tr[p] += has
    translated = {p for p, n in bn.items() if tr[p] * 10 >= n * 3}
    lexicon = title_lexicon(r["title"] for r in rows.values() if r["title"] and is_bangla(r["title"]))
    q = {str(t): v for t, v in conn.execute("SELECT thing_id, min(value) FROM core.external_id WHERE scheme = 'wikidata' GROUP BY 1")}
    item = dict(real.execute("SELECT source_id, data FROM raw.record WHERE source = 'wikidata_work'").fetchall())
    published = {k: d for k, d in real.execute("SELECT source_id, data->'published' FROM raw.record WHERE source = 'wikidata_work_facts'") if d}
    ol_works, _ = cleaning.ol_lookups(real)
    said, lang_of, title_en = said_originals(real), author_languages(real), load_titles(conn)
    say("outside facts read")
    out = {}
    for w, es in works.items():
        es.sort(key=lambda e: record_order(recs[e][0]))
        olw = next((c.ol_work for e in es for c in recs[e] if c.ol_work), None)
        out[w] = work_row([(rows[e], people[e], recs[e]) for e in es], {
            "lexicon": lexicon, "translated": translated, "wikidata": item.get(q.get(w)), "published": published.get(q.get(w)),
            "said": [said[c.source_id] for e in es for c in recs[e] if c.source == "purok" and c.source_id in said],
            "author_lang": lambda p: lang_of.get(q.get(p)), "title_en": title_en.get(w), "ol_year": ol_works.get(olw, {}).get("first_year")})
        out[w].update({f: v for f, v in fixed[w].items() if f in out[w]})
    say(f"{len(out)} books worked out")
    fields = ["title", "title_rom", "subtitle", "orig_title", "orig_lang", "first_year"]
    for r in conn.execute(f"SELECT id::text, {', '.join(fields)} FROM catalog.work"):
        for f, today in zip(fields, r[1:]):
            ours = out[r[0]][f]
            if ours != today:
                same = {_PAPER.sub("", rows[e][f] or "") for e in works[r[0]]} if f in ("title", "title_rom", "subtitle") else ()
                diff["book." + f + (" (tie)" if today in same else "")].append((r[0], today, ours))
    bad = {x[0] for k, v in diff.items() if k.startswith("book") and "tie" not in k for x in v}
    for k, v in sorted(diff.items()):
        print(f"{k:28} {len(v):>7}")
        for x in v[:: max(1, len(v) // 4)][:4]:
            print("      ", str(x)[:230])
    print(f"books that differ beyond a tie: {len(bad)} of {len(out)} = {100 * len(bad) / len(out):.2f}% (rethink above 0.5%)")
    return len(bad)


if __name__ == "__main__":
    from .core_fill import copy_of
    sys.stdout.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser()
    p.add_argument("--db", required=True)
    with copy_of(p.parse_args().db) as c, connect() as r:
        r.read_only = True
        compare(c, r)
