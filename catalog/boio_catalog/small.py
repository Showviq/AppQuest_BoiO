"""Small entries (1–2 editions): publishers and people that are duplicates, self-publishers,
non-entities or genuine; and ALA-LC names / titles that could gain a Bangla spelling.

Dry run only: reads the catalog, writes nothing (files under --out only).

  python -m boio_catalog small alalc-eval   [--out DIR]   gold pairs: conversion accuracy
  python -m boio_catalog small publishers   [--out DIR]   task A: classify small publishers
  python -m boio_catalog small people       [--out DIR]   task B: classify small people
  python -m boio_catalog small alalc-join   [--out DIR]   task C: joins / titles ALA-LC would add
  python -m boio_catalog small estimate     [--out DIR]   the build rules on the current catalog (counts, samples)
"""
from __future__ import annotations

import argparse
import json
import random
import re
import sys
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

from .alalc import is_alalc, to_bangla, to_bangla_name
from .db import connect
from .text import name_keys, names_compatible

_BN = re.compile(r"[ঀ-৿]")


def _nfc(s):
    return unicodedata.normalize("NFC", s) if s else s


def _q(conn, sql, args=None):
    with conn.cursor() as cur:
        cur.execute(sql, args)
        return cur.fetchall()


def title_keys(conn, texts) -> dict:
    texts = sorted({t for t in texts if t})
    out = {}
    for i in range(0, len(texts), 5000):
        chunk = texts[i:i + 5000]
        for t, k in _q(conn, "SELECT t, catalog.title_key(t) FROM unnest(%s::text[]) t", (chunk,)):
            out[t] = k
    return out


def _norm_bn(s: str) -> str:
    """Compare spellings: nukta forms, ৎ, punctuation, brackets and spacing ignored."""
    s = unicodedata.normalize("NFD", _nfc(s)).replace("\u09bc", "")
    s = re.sub(r"\([^)]*\)", " ", s)
    s = re.sub(r"[^\w\s]|_", " ", s.replace("\u09cd\u200c", "\u09cd"))
    return " ".join(s.split())


def _main_title(t: str) -> str:
    t = re.split(r"\s+[:;]\s*|\s+[-–]\s+", t)[0]
    return re.sub(r"\s*\([^)]*\)\s*", " ", t).strip()


# ───────────────────────── Task C: gold evaluation ─────────────────────────

def alalc_eval(conn, out: Path) -> None:
    people = _q(conn, """SELECT a.entity_id::text, a.text, b.text FROM catalog.alias a
                         JOIN catalog.alias b ON b.entity_id = a.entity_id AND b.entity_type = 'person'
                         WHERE a.entity_type = 'person' AND b.text ~ '[ঀ-৿]'
                           AND a.text ~ '[āīūṛśṣṇṅñṭḍṃḥẏ]'""")
    by = defaultdict(lambda: [set(), set()])
    for pid, rom, bn in people:
        by[(pid, rom)][0].add(_nfc(bn))
    n = conv = exact = loose = keyeq = 0
    miss = []
    for (pid, rom), (bns, _) in by.items():
        n += 1
        b = to_bangla_name(rom)
        if not b:
            continue
        conv += 1
        nb = _norm_bn(b)
        if b in bns:
            exact += 1
        if any(nb == _norm_bn(x) or f" {nb} " in f" {_norm_bn(x)} " for x in bns):
            loose += 1
        elif any(names_compatible(b, x) or set(name_keys(b)) & set(name_keys(x)) for x in bns):
            keyeq += 1
            miss.append(("~", rom, b, sorted(bns)[:3]))
        else:
            miss.append(("x", rom, b, sorted(bns)[:3]))
    print(f"people gold: {n} (person, ALA-LC spelling) pairs; converted {conv}; exact = one Bangla spelling {exact}; "
          f"equal up to punctuation / honorific words {loose}; otherwise names_compatible / name_keys {keyeq}")
    titles = _q(conn, """SELECT title, title_rom FROM catalog.edition
                         WHERE title_rom ~ '[āīūṛśṣṇṅñṭḍṃḥẏ]' AND title ~ '[ঀ-৿]'""")
    conv_t = [(t, r, to_bangla(r)) for t, r in titles]
    ok = [(t, r, b) for t, r, b in conv_t if b]
    keys = title_keys(conn, [_main_title(t) for t, _, _ in ok] + [t for t, _, _ in ok] + [b for _, _, b in ok])
    ex = sum(1 for t, _, b in ok if b in (_nfc(t), _nfc(_main_title(t))))
    ke = sum(1 for t, _, b in ok if keys.get(b) and keys.get(b) in (keys.get(t), keys.get(_main_title(t))))
    print(f"title gold: {len(titles)} editions; converted {len(ok)}; exact {ex}; title_key equal {ke}")
    tmiss = [(r, b, t) for t, r, b in ok if not (keys.get(b) and keys.get(b) in (keys.get(t), keys.get(_main_title(t))))]
    with open(out / "alalc_eval.txt", "w", encoding="utf-8") as f:
        f.write("# people: rom | converted | bangla spellings (name_keys differ)\n")
        for r in miss:
            f.write(" | ".join([r[0], r[1], r[2], "; ".join(r[3])]) + "\n")
        f.write("\n# titles: rom | converted | bangla title (title_key differs)\n")
        for r in tmiss:
            f.write(" | ".join(r) + "\n")
        f.write("\n# not converted (titles)\n")
        for t, r, b in conv_t:
            if not b:
                f.write(f"{r} | {t}\n")
    print(f"mismatches written to {out / 'alalc_eval.txt'}")


# ───────────────────────── shared loading ─────────────────────────

def _load_eds(conn):
    """Per edition: work, publisher, isbn, title, lang; people per edition (author/translator/editor)."""
    eds = {}
    for eid, wid, pid, isbn, title, lang, status in _q(conn, """
            SELECT id::text, work_id::text, publisher_id::text, isbn13, title, lang, extra->>'publisher_status'
            FROM catalog.edition"""):
        eds[eid] = (wid, pid, isbn, title, lang, status)
    credits = defaultdict(list)
    for eid, pid, role in _q(conn, "SELECT edition_id::text, person_id::text, role FROM catalog.contribution"):
        credits[eid].append((pid, role))
    return eds, credits


def main(argv=None) -> None:
    sys.stdout.reconfigure(encoding="utf-8", line_buffering=True)
    p = argparse.ArgumentParser(prog="boio_catalog small")
    p.add_argument("what", choices=["alalc-eval", "publishers", "people", "alalc-join", "estimate"])
    p.add_argument("--out", default=".")
    p.add_argument("--seed", type=int, default=7)
    a = p.parse_args(argv)
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    random.seed(a.seed)
    with connect() as conn:
        conn.read_only = True
        if a.what == "alalc-eval":
            alalc_eval(conn, out)
        elif a.what == "publishers":
            from .small_pub import run
            run(conn, out)
        elif a.what == "estimate":
            from .small_estimate import run
            run(conn, out)
        elif a.what == "people":
            from .small_people import run
            run(conn, out)
        else:
            from .small_people import alalc_join
            alalc_join(conn, out)


if __name__ == "__main__":
    main()
