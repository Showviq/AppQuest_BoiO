"""Volumes that may bind separate works of two or three writers (docs/catalog/types.md "Anthologies", `together`) and that nobody has read yet.

    python -m boio_catalog.together [--out FILE]      one JSON line per book: id, title, authors, years, publisher, signs

A sign only puts a book before a reader; the answer goes into a correction file: desk `set` together true or false.
"""
from __future__ import annotations

import argparse
import json
import re

from .db import connect

WORDS = re.compile(r"সংকলন|সঙ্কলন|সংগ্রহ|সমগ্র|রচনাবল|শ্রেষ্ঠ|নির্বাচিত|সেরা|গল্প|কবিতা|কাব্য|উপন্যাস|নাটক|একত্রে|ভলিউম|চিঠি|পত্র|"
                   r"\b(?:selected|collected|collection|anthology|omnibus|treasury|stories|tales|poems|poetry|plays|novels|classics|essays|readings|"
                   r"two|three|double|letters|works|best of|in one|and other)\b", re.I)
BETWEEN = re.compile(r"/|;|\+|&|\s[-–—]\s|[–—]|,| ও | এবং | and ", re.I)
SERIES = re.compile("তিন গোয়েন্দা")      # several writers, one series: its volumes stay theirs


def signs(title: str, authors: list, years: list[tuple], kind: str | None = None, holds: bool = False, publisher: str | None = None) -> list[str]:
    """Why a book of these writers may be several books. years: (born, died) of each, None where unknown."""
    if SERIES.search(title) or not 2 <= len(authors) <= 3:
        return []
    out, born = [], [b for b, _ in years if b]
    if any(b and d and b + 16 > d for b, _ in years for _, d in years):
        out.append("never met")
    elif born and max(born) - min(born) > 45:
        out.append("45 years apart")
    if holds:
        out.append("holds books")
    if kind == "collection":
        out.append("collection")
    if WORDS.search(title):
        out.append("a collection word")
    if publisher and "সেবা" in publisher:
        out.append("সেবা")
    if len(BETWEEN.findall(title)) >= len(authors) - 1 and re.search(r"[\u0980-\u09ff]", title + "".join(a or "" for a in authors)):
        out.append("several titles")
    return out


def unread(conn) -> list[dict]:
    rows = conn.execute("""WITH a AS (SELECT work_id, array_agg(person_id ORDER BY rank) AS p FROM serving.work_author WHERE main GROUP BY 1 HAVING count(*) BETWEEN 2 AND 3)
        SELECT w.id::text, w.title, w.kind, (SELECT array_agg(coalesce(p.name_bn, p.name_rom) ORDER BY p.id) FROM catalog.person p WHERE p.id = ANY(a.p)),
               (SELECT jsonb_agg(jsonb_build_array(p.born, p.died) ORDER BY p.id) FROM catalog.person p WHERE p.id = ANY(a.p)),
               EXISTS (SELECT 1 FROM catalog.work_relation r WHERE r.work_id = w.id AND r.kind = 'contains'),
               (SELECT string_agg(DISTINCT coalesce(h.name_bn, h.name_en), '; ') FROM catalog.edition e JOIN catalog.publisher h ON h.id = e.publisher_id WHERE e.work_id = w.id)
        FROM a JOIN catalog.work w ON w.id = a.work_id WHERE w.visibility <> 'hidden'
          AND NOT EXISTS (SELECT 1 FROM core.fixed_value f WHERE f.thing_id = w.id AND f.field = 'together') ORDER BY 1""").fetchall()
    out = []
    for w, title, kind, authors, years, holds, house in rows:
        if why := signs(title, authors, [tuple(y) for y in years], kind, holds, house):
            out.append({"id": w, "title": title, "authors": authors, "years": years, "publisher": house, "signs": why})
    return out


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--out")
    a = p.parse_args()
    found = unread(connect())
    if a.out:
        with open(a.out, "w", encoding="utf-8") as f:
            f.writelines(json.dumps(x, ensure_ascii=False) + "\n" for x in found)
    print(f"{len(found)} books to read")


if __name__ == "__main__":
    main()
