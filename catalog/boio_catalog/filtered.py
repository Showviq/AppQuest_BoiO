"""Books that are not for everybody: the list, and what to read next (docs/catalog/filtering.md). Only reads the database.

    python -m boio_catalog.filtered list OUT.csv [--site URL]   every marked book and every book with a hidden cover
    python -m boio_catalog.filtered find OUT.tsv                listed books nobody has marked, with a word of the theme in
                                                                the title, or by a writer most of whose books are marked

`find` only gives candidates. A person reads each one and writes a line for `desk apply`.
"""
from __future__ import annotations

import argparse
import csv
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

from .db import connect

WORDS = Path(__file__).resolve().parents[2] / "src" / "server" / "catalog" / "theme-words.json"
MARKS = ("controversial", "offensive")
PEOPLE = """(SELECT string_agg(DISTINCT coalesce(p.name_bn, p.name_rom), ', ') FROM catalog.edition e
  JOIN catalog.contribution c ON c.edition_id = e.id AND c.role = '{}' JOIN catalog.person p ON p.id = c.person_id WHERE e.work_id = w.id)"""


def pattern() -> str:
    """The same expression as NAMES_THEME in src/server/catalog/db.ts."""
    w = json.loads(WORDS.read_text(encoding="utf-8"))
    return f"(^|[^[:alpha:]])(({'|'.join(w['starts'])})|({'|'.join(w['words'])})($|[^[:alpha:]]))|{'|'.join(w['bangla'])}"


def hidden_covers(conn) -> dict[str, set]:
    """Work → the pictures of it we chose not to show (covers hide)."""
    out: dict[str, set] = defaultdict(set)
    for work, key in conn.execute("""
        WITH h AS (SELECT t.value AS url, f.key FROM clean.cover_takedown t LEFT JOIN clean.cover_file f ON f.url = t.value
                   WHERE t.scope = 'url' AND t.keep_files AND t.revoked_at IS NULL)
        SELECT e.work_id::text, h.key FROM h JOIN clean.record r ON r.data->>'cover' = h.url
          JOIN core.record_link l USING (source, source_id) JOIN catalog.edition e ON e.id = l.edition_id
        UNION SELECT e.work_id::text, h.key FROM h JOIN clean.publisher_media m ON m.url = h.url AND m.kind = 'cover'
          JOIN catalog.edition e ON e.id = m.entity_id"""):
        out[work].add(key or "")
    return out


def cmd_list(conn, out: Path, site: str) -> None:
    pics = hidden_covers(conn)
    rows = []
    for i, hint, title, lang, orig, year, authors, translators, bangla, cover, theme in conn.execute(f"""
        SELECT w.id::text, w.kind_hint, w.title, w.orig_lang, w.orig_title, w.first_year, {PEOPLE.format('author')}, {PEOPLE.format('translator')},
               EXISTS (SELECT FROM catalog.edition e WHERE e.work_id = w.id AND e.lang = 'bn'),
               EXISTS (SELECT FROM catalog.edition e JOIN catalog.cover v ON v.edition_id = e.id WHERE e.work_id = w.id),
               concat_ws(' ', w.title, w.title_rom) ~* %s
        FROM catalog.work w WHERE w.kind_hint = ANY(%s) OR w.id::text = ANY(%s)""", (pattern(), list(MARKS), list(pics))):
        kind = "No Bangla edition" if not bangla else "Bangla translation" if lang not in (None, "bn") else "Original Bangla"
        mark = hint if hint in MARKS else ""
        found = {"controversial": "No" if theme else "Exact title", "offensive": "No"}.get(mark, "Yes")
        rows.append([kind, mark.capitalize(), found, "Yes" if i in pics else "", ("Another cover" if cover else "Plain cloth") if i in pics else "",
                     title, authors or "", translators or "", lang or "", orig or "", year or "",
                     "" if mark == "offensive" else f"{site}/book/{i}", i, " | ".join(sorted(k for k in pics.get(i, ()) if k))])
    first = {"Original Bangla": 0, "Bangla translation": 1}
    rows.sort(key=lambda r: (first.get(r[0], 2), {"Controversial": 0, "Offensive": 1}.get(r[1], 2), r[5]))
    with open(out, "w", encoding="utf-8-sig", newline="") as f:      # the mark at the start: Excel reads Bangla right
        w = csv.writer(f)
        w.writerow(["Bangla or not", "Mark", "In search", "Cover hidden", "Shows instead", "Title", "Author", "Translator", "Original language",
                    "Original title", "First year", "Page", "Book id", "Hidden picture"])
        w.writerows(rows)
    print(len(rows), "books")
    for k, n in sorted(Counter((r[1] or "cover only", r[0], f"search: {r[2]}") for r in rows).items()):
        print(f"{n:5}", *k, sep="  ")


def cmd_find(conn, out: Path) -> None:
    rows = conn.execute(f"""
        WITH wa AS (SELECT DISTINCT c.person_id, e.work_id FROM catalog.contribution c JOIN catalog.edition e ON e.id = c.edition_id WHERE c.role = 'author'),
             known AS (SELECT wa.person_id FROM wa JOIN catalog.work w ON w.id = wa.work_id GROUP BY 1
                       HAVING count(*) FILTER (WHERE w.kind_hint = ANY(%(m)s)) * 2 > count(*))
        SELECT w.id::text, why, w.title, {PEOPLE.format('author')}, w.first_year FROM catalog.work w
        CROSS JOIN LATERAL (SELECT CASE WHEN concat_ws(' ', w.title, w.title_rom) ~* %(p)s THEN 'word'
                                        WHEN EXISTS (SELECT FROM wa JOIN known USING (person_id) WHERE wa.work_id = w.id) THEN 'writer' END AS why) x
        WHERE w.visibility = 'listed' AND w.kind_hint IS NULL AND w.quiet IS NOT TRUE AND why IS NOT NULL ORDER BY why DESC, w.title""",
                        {"m": list(MARKS), "p": pattern()}).fetchall()
    with open(out, "w", encoding="utf-8", newline="\n") as f:
        f.writelines("\t".join(str(x or "") for x in r) + "\n" for r in rows)
    print(len(rows), "to read:", dict(Counter(r[1] for r in rows)))


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("what", choices=("list", "find"))
    ap.add_argument("out", type=Path)
    ap.add_argument("--site", default="", help="put before each page's address")
    a = ap.parse_args()
    with connect() as conn:
        cmd_list(conn, a.out, a.site.rstrip("/")) if a.what == "list" else cmd_find(conn, a.out)


if __name__ == "__main__":
    main()
