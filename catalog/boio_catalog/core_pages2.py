"""The second half of the pages against today's: listed or not, book type, an edition's publisher, a person's shown name, covers.

    python -m boio_catalog.core_pages2 --db boio_core_trial
"""
from __future__ import annotations

import argparse
import sys
from collections import Counter, defaultdict

from . import clean as cleaning
from . import ol_covers, publishers as pubs, purok
from .bn_names import load_names, spelling_key
from .build import COVER_SOURCE, _PAPER, _pick, shown_name
from .core_pages import edition_row, most_common, record_order
from .en_names import load_names as load_en_names
from .text import book_type, entry_kind, is_bangla, is_reference, is_report, visibility, work_is_academic

BIT = {"nanl": 1, "ol_edition": 2, "rokomari": 4, "purok": 16}


def edition_publisher(records: list, link: dict):
    """The publisher of the record that names it best (Bangla first), as we placed it; without one, any we placed."""
    _, c = _pick([c for c in records if link.get((c.source, c.source_id))], "publisher", True)
    return link[(c.source, c.source_id)] if c else next((p for c in records if (p := link.get((c.source, c.source_id)))), None)


def listing(title: str, eds: list, houses: list, institutions: set, said: tuple = ()) -> tuple[str, str | None]:
    """(visibility, book type). eds: (row, records, isbns). said: (type,) a person chose; where the book shows follows from it (docs/catalog/taking-in.md "What we list")."""
    bits = [sum({BIT[c.source] for c in cs}) for _, cs, _ in eds]
    subjects = [(c.source, s) for _, cs, _ in eds for c in cs for s in c.subjects]
    academic = said[0] == "academic" if said else work_is_academic(title, [(r["title"], [s for c in cs for s in c.subjects]) for r, cs, _ in eds])
    vis = visibility(title, verified=any(b & 1 for b in bits), popular=len(eds) >= 3, ol_only=all(b & 7 == 2 for b in bits),
                     has_984=any(x.startswith("978984") for _, _, xs in eds for x in xs),
                     has_bangla=any(r["lang"] == "bn" or is_bangla(r["title"]) for r, _, _ in eds), academic=academic)
    if said:
        return "unlisted" if vis == "listed" and said[0] in ("periodical", "report") else vis, said[0]
    entry = entry_kind(has_isbn=any(xs for _, _, xs in eds), rokomari_only=all(b & 7 in (0, 4) for b in bits),
                       subjects=[s for src, s in subjects if src in ("rokomari", "purok")], title=None if academic else title)
    words = [s for _, s in subjects]
    report = is_report(title, most_common(h for h in houses if h) in institutions, words)
    kind = book_type(entry=entry, academic=academic, report=report, reference=is_reference(title, words))
    return "unlisted" if vis == "listed" and (entry == "periodical" or kind == "report") else vis, kind


def person_name(spellings: Counter, bn_of: dict, en_of: dict) -> tuple[str | None, str | None]:
    """(Bangla, English) as shown: the most used spelling of each script, without a trailing bracket."""
    order = [shown_name(x) for x, _ in sorted(spellings.items(), key=lambda x: (-x[1], x[0]))]
    bn, rom = [x for x in order if is_bangla(x)], [x for x in order if not is_bangla(x)]
    bn = bn or [bn_of[k] for k in map(spelling_key, rom) if k in bn_of][:1]
    if bn and (not rom or not rom[0].isascii()):
        rom = [en_of[k] for k in map(spelling_key, bn + rom) if k in en_of][:1] or rom
    return (bn or [None])[0], (rom or [None])[0]


def compare(conn) -> None:
    q = conn.execute
    link, house = {}, {}
    for s, i, e, p in q("SELECT source, source_id, edition_id::text, publisher_id::text FROM core.record_link WHERE edition_id IS NOT NULL"):
        link[(s, i)], house[(s, i)] = e, p
    recs, spell = defaultdict(list), defaultdict(Counter)
    for src in cleaning.SOURCES:
        cs = cleaning.read(conn, src, Counter())
        if src == purok.SOURCE:
            purok.place_formats(cs)
        for c in cs:
            if (e := link.get((c.source, c.source_id))):
                recs[e].append(c)
    fixed = defaultdict(dict)
    for t, f, v in q("SELECT thing_id::text, field, value FROM core.fixed_value"):
        fixed[t][f] = v
    own = defaultdict(list)
    for x, e in q("SELECT isbn, edition_id::text FROM core.isbn WHERE kind <> 'claimed'"):
        own[e].append(x)
    diff = defaultdict(list)

    pub_of = {}
    for e, today in q("SELECT id::text, publisher_id::text FROM catalog.edition"):
        cs = sorted(recs[e], key=record_order)
        pub_of[e] = edition_publisher(cs, house)
        if pub_of[e] != today:
            tie = today in {house[(c.source, c.source_id)] for c in cs}
            diff["edition.publisher" + (" (another record's)" if tie else "")].append((e, today, pub_of[e], [(c.source, c.publisher) for c in cs][:3]))
    names = {str(i): b or n for i, b, n in q("SELECT id, name_bn, name_en FROM catalog.publisher")}
    inst = {i for i, n in names.items() if n and pubs.is_institution_name(n)}
    works = defaultdict(list)
    for e, w in q("SELECT id::text, work_id::text FROM catalog.edition ORDER BY id"):
        works[w].append(e)
    title_fixed = 0
    for w, title, vis, kind in q("SELECT id::text, title, visibility, kind_hint FROM catalog.work").fetchall():
        eds = [(edition_row(sorted(recs[e], key=record_order)), recs[e], own[e]) for e in works[w]]
        if "title" in fixed[w]:   # the build decides before our title is put on
            ts = [_PAPER.sub("", r["title"]) or r["title"] for r, _, _ in eds if r["title"]]
            title, title_fixed = most_common([t for t in ts if is_bangla(t)] or ts), title_fixed + 1
        v, k = listing(title, eds, [pub_of[e] for e in works[w]], inst)
        v, k = fixed[w].get("visibility", v), k
        if v != vis:
            diff["book.visibility"].append((w, vis, v, title))
        if k != kind:
            diff["book.type"].append((w, kind, k, title))
    for n, p, k in q("SELECT name, person_id::text, count(*) FROM core.credit WHERE person_id IS NOT NULL GROUP BY 1, 2"):
        spell[p][n] += k
    bn_of, en_of = load_names(conn), load_en_names(conn)
    for p, b, r in q("SELECT id::text, name_bn, name_rom FROM catalog.person"):
        ob, o = person_name(spell[p], bn_of, en_of)
        ob, o = fixed[p].get("name_bn", ob), fixed[p].get("name_rom", o)
        for f, t, x in (("name_bn", b, ob), ("name_rom", r, o)):
            if t != x:
                top = {shown_name(s) for s, k in spell[p].items() if k == max((v for y, v in spell[p].items() if is_bangla(y) == is_bangla(s)), default=0)}
                diff[f"person.{f}" + (" (tie)" if t in top else "")].append((p, t, x, spell[p].most_common(4)))
    # A cover counts when its picture passed and nobody had it taken down: by address, by the picture itself (the same one under
    # another address), or for the whole edition (covers.drop_blocked, enforce_takedowns).
    off = q("SELECT data->>'url', data->>'file', data->>'edition' FROM catalog.decision WHERE kind = 'cover_block' AND revoked_at IS NULL").fetchall()
    urls, files, no_cover = ({x for x in col if x} for col in zip(*off))
    blocked = urls | {u for (u,) in q("SELECT url FROM clean.cover_file WHERE status IN ('placeholder', 'broken', 'rejected') OR key = ANY(%s)", (list(files),))}
    if q("SELECT count(*) FROM clean.cover_takedown WHERE revoked_at IS NULL").fetchone()[0]:
        raise SystemExit("clean.cover_takedown has live rows: this comparison does not know them yet")
    media = {}
    for e, u in q("SELECT entity_id::text, url FROM clean.publisher_media WHERE kind = 'cover' ORDER BY entity_id, site"):
        media.setdefault(e, u)
    today_c = defaultdict(set)
    for e, u in q("SELECT edition_id::text, url FROM catalog.cover"):
        today_c[e].add(u)
    for e in pub_of:
        best = {}
        for c in sorted(recs[e], key=record_order):
            if c.cover and c.cover not in blocked:
                best.setdefault(COVER_SOURCE["ol_edition" if ol_covers.cover_id(c.cover) else c.source][0], c.cover)
        if e in media and media[e] not in blocked:
            best.setdefault("publisher", media[e])
        best = {} if e in no_cover else best
        if set(best.values()) != today_c[e]:
            every = {c.cover for c in recs[e]}
            diff["edition.covers" + (" (tie)" if today_c[e] <= every and len(today_c[e]) == len(best) else "")].append((e, today_c[e], best))
    for k, v in sorted(diff.items()):
        print(f"{k:42} {len(v):>7}")
        if "tie" not in k:
            for x in v[:: max(1, len(v) // 6)][:6]:
                print("      ", str(x)[:330])
    print(f"of {len(works)} books, {len(pub_of)} editions")


if __name__ == "__main__":
    from .db import copy_of
    sys.stdout.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser()
    p.add_argument("--db", required=True)
    with copy_of(p.parse_args().db) as c:
        compare(c)
