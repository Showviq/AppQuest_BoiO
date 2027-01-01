"""Dry run of the small-entries / ALA-LC build rules on the current catalog (reads only).

  python -m boio_catalog small estimate [--out DIR]

Runs the matching functions on the catalog's rows, people and publishers as they are now, and shows what
they would join. It writes nothing; the corrections go through `desk apply`:
  * dups.person_variants          people: converted ALA-LC names, small variants (title / publisher)
  * publishers.plan_merges        publishers: the `small` rule (block rule off: blocks are applied)
  * text.credit_kind              credits that are not a person
  * converted title + author      ALA-LC titles converted to Bangla meeting a Bangla work
  * converted title aliases       works known only by ALA-LC titles
Writes samples (30 random per rule) to DIR/estimate_*.tsv.
"""
from __future__ import annotations

import random
from collections import Counter, defaultdict
from pathlib import Path

from . import dups
from . import publishers as P
from .alalc import is_alalc, to_bangla
from .small import _q, title_keys
from .text import credit_kind, is_bangla, is_generic_title, is_selection_title, strip_title_tags


def _sample(out: Path, name: str, rows: list, n: int = 30) -> None:
    random.seed(11)
    with open(out / f"estimate_{name}.tsv", "w", encoding="utf-8") as f:
        for r in random.sample(rows, min(n, len(rows))):
            f.write("\t".join(str(x) for x in r) + "\n")


def run(conn, out: Path) -> None:
    eds = _q(conn, """SELECT e.id::text, e.work_id::text, e.publisher_id::text, e.title, catalog.title_key(e.title)
                      FROM catalog.edition e""")
    credits = defaultdict(lambda: ([], []))
    for eid, pid, role, pos in _q(conn, "SELECT edition_id::text, person_id::text, role, position FROM catalog.contribution ORDER BY position"):
        credits[eid][0 if role == "author" else 1].append(pid)
    names = defaultdict(list)
    is_bn = {}
    for pid, bn, rom in _q(conn, "SELECT id::text, name_bn, name_rom FROM catalog.person"):
        names[pid] = [x for x in (bn, rom) if x]
        is_bn[pid] = bool(bn)
    for pid, t in _q(conn, "SELECT entity_id::text, text FROM catalog.alias WHERE entity_type = 'person'"):
        if t not in names[pid]:
            names[pid].append(t)
        is_bn[pid] = is_bn.get(pid) or is_bangla(t)

    # ── people ──
    v_eds = [(frozenset({tk} if tk else ()), frozenset({pub} if pub else ()), tuple(credits[eid][0]), tuple(credits[eid][1]))
             for eid, _, pub, _, tk in eds]
    links, reviews = dups.person_variants(v_eds, names, is_bn)
    c = Counter(f"{ev['rule']}: {ev['names']}" for _, _, ev in links)
    print(f"people: links {len(links)} {dict(c)}")
    print(f"people: reviews {dict(Counter(k + ': ' + ev['rule'] for k, _, _, ev in reviews))}")
    by_rule = defaultdict(list)
    for s, b, ev in links:
        by_rule[ev["rule"]].append((ev["a"], ev["b"], ev["names"], "+".join(ev["signals"]), ev["a_editions"], ev["b_editions"]))
    for r, rows in by_rule.items():
        _sample(out, "people_" + r.split(",")[0].replace(" ", "_").replace("=", "")[:30], rows)
    del v_eds

    # ── publishers ──
    first = {eid: (credits[eid][0][:1] or [None])[0] for eid, *_ in eds}
    clusters = {}
    for pid, bn, en, country in _q(conn, "SELECT id::text, name_bn, name_en, country FROM catalog.publisher"):
        cl = P.Cluster(country=country if country in ("BD", "IN", "other") else None)
        for x in (bn, en):
            if x:
                cl.names[x] += 5
        clusters[pid] = cl
    for pid, t in _q(conn, "SELECT entity_id::text, text FROM catalog.alias WHERE entity_type = 'publisher'"):
        if pid in clusters:
            clusters[pid].names[t] += 1
    for eid, _, pub, _, tk in eds:
        if pub in clusters:
            cl = clusters[pub]
            cl.editions += 1
            cl.people.update(credits[eid][0] + credits[eid][1])
            if first[eid]:
                cl.authors.add(first[eid])
                if tk:
                    cl.books.add((tk, first[eid]))
    unions, previews, st = P.plan_merges(clusters, lambda x: None)
    small = [(a, b) for a, b, r in unions if r == "small"]
    print(f"publishers: small merges {len(small)}; other rules {Counter(r for _, _, r in unions if r != 'small')} "
          f"(already applied by the last build where names were alike); stats {dict(st)}")
    _sample(out, "publishers_small", [(clusters[a].top(1)[0], clusters[b].top(1)[0], clusters[a].editions, clusters[b].editions)
                                      for a, b in small])
    printers = [(cl.top(1)[0], cl.editions) for cl in clusters.values() if cl.names and cl.printer]
    print(f"publishers: printers {len(printers)} ({sum(n for _, n in printers)} editions)")
    _sample(out, "printers", printers)

    # ── credits ──
    ck = Counter()
    rows = []
    for pid, ns in names.items():
        k = credit_kind(ns[0]) if ns else None
        if k:
            ck[k] += 1
            rows.append((k, ns[0]))
    print(f"credits (people records now): {dict(ck)}")
    _sample(out, "credit_kind", rows)

    # ── titles ──
    by_tk_author = defaultdict(set)
    work_title = {}
    for wid, t in _q(conn, "SELECT id::text, title FROM catalog.work"):
        work_title[wid] = t
    for eid, wid, _, t, tk in eds:
        if tk and t and is_bangla(t) and first[eid]:
            by_tk_author[(tk, first[eid])].add(wid)
    conv = {}
    for eid, wid, _, t, tk in eds:
        if t and not is_bangla(t) and is_alalc(t):
            b = to_bangla(strip_title_tags(t) or t)
            if b and not is_generic_title(b) and not is_selection_title(b):
                conv[eid] = b
    keys = title_keys(conn, list(conv.values()))
    meets = set()
    rows = []
    eds_by = {e[0]: e for e in eds}
    for eid, b in conv.items():
        k = keys.get(b)
        _, wid, _, t, tk = eds_by[eid]
        if not k or len(k) < 4 or k == tk or not first[eid]:
            continue
        ws = by_tk_author.get((k, first[eid]), set()) - {wid}
        if len(ws) == 1:
            w2 = next(iter(ws))
            if (wid, w2) not in meets:
                meets.add((wid, w2))
                rows.append((t, b, work_title.get(w2)))
    print(f"works: converted title + author merges (work pairs) {len(meets)}")
    _sample(out, "titles", rows)
    alias = sum(1 for wid, t in work_title.items() if t and not is_bangla(t) and is_alalc(t) and to_bangla(strip_title_tags(t) or t))
    print(f"works: converted title aliases (works with an ALA-LC display title that converts) ~{alias}")
