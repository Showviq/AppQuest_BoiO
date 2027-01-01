"""Internal knowledge notes for works with no outside source (`notes`; docs/catalog/abouts.md "Knowledge notes").

    python -m boio_catalog notes export --works 600 --out DIR [--offset 0] [--batch 100] [--ids FILE]
    python -m boio_catalog notes load --out DIR --tag ai:notes-1 [--apply]
    python -m boio_catalog notes facts --out DIR --tag ai:notes-1      works.json for the writers (enrich quotes)

Most popular Bangla books have no Wikipedia article and no Open Library description, so `enrich`
gives them nothing. Two AI readers, blind to each other, write down what they know of each book as
short facts (form, genre, subject, characters, setting, premise, audience). The notes are stored in
`catalog.enrichment` (field 'notes', tier 3): internal, never shown, never copied into a page.
A summary may rest only on facts both notes state: `enrich quotes` keeps a notes fact only when its
quote_a is in reader A's note and quote_b in reader B's, then the independent checker and the
sample read run as for every summary. Revoking the tag revokes the notes.
"""
from __future__ import annotations

import argparse
import json
import random
import re
import sys
from collections import Counter
from pathlib import Path

from .db import connect

FIELD = "notes"

BARE_SQL = """
SELECT b.work_id::text, b.title, b.title_rom, b.authors, b.year, b.edition_count, b.popularity::float
FROM serving.book_search b JOIN catalog.work w ON w.id = b.work_id
WHERE b.visibility = 'listed' AND b.author_ids IS NOT NULL
  AND w.description IS NULL AND w.description_source IS NULL
  AND NOT EXISTS (SELECT 1 FROM catalog.description d WHERE d.work_id = w.id)
  AND NOT EXISTS (SELECT 1 FROM catalog.identifier i WHERE i.entity_type = 'work' AND i.entity_id = w.id AND i.scheme = 'wikidata')
  AND NOT EXISTS (SELECT 1 FROM catalog.enrichment e WHERE e.entity_type = 'work' AND e.entity_id = w.id
                  AND e.field = 'notes' AND e.revoked_at IS NULL)
ORDER BY b.popularity DESC NULLS LAST, b.edition_count DESC, b.work_id
OFFSET %(off)s LIMIT %(n)s
"""

# Works a sourced writer could not describe (a one-line library subject is too thin): same card, chosen by id.
IDS_SQL = """
SELECT b.work_id::text, b.title, b.title_rom, b.authors, b.year, b.edition_count, b.popularity::float
FROM serving.book_search b JOIN catalog.work w ON w.id = b.work_id
WHERE b.work_id = ANY(%(ids)s::uuid[]) AND b.visibility = 'listed' AND b.author_ids IS NOT NULL
  AND w.description_source IS DISTINCT FROM 'boio'
  AND NOT EXISTS (SELECT 1 FROM catalog.enrichment e WHERE e.entity_type = 'work' AND e.entity_id = w.id
                  AND e.field = 'notes' AND e.revoked_at IS NULL)
ORDER BY b.popularity DESC NULLS LAST, b.work_id
"""


def work_card(conn, wid: str, title, rom, authors, year, editions) -> dict:
    au = [" / ".join(x for x in r if x) for r in conn.execute(
        """SELECT p.name_bn, p.name_rom FROM serving.work_author wa JOIN catalog.person p ON p.id = wa.person_id
           WHERE wa.work_id = %s AND wa.main ORDER BY wa.rank""", (wid,))]
    pubs = [r[0] for r in conn.execute(
        """SELECT coalesce(pb.name_bn, pb.name_en) FROM catalog.edition e JOIN catalog.publisher pb ON pb.id = e.publisher_id
           WHERE e.work_id = %s GROUP BY 1 ORDER BY count(*) DESC LIMIT 2""", (wid,)) if r[0]]
    ser = [s for (s,) in conn.execute("""SELECT s.title FROM catalog.series_entry se JOIN catalog.series s ON s.id = se.series_id
                                       WHERE se.work_id = %s LIMIT 2""", (wid,))]
    card = {"id": wid, "title": title, "title_rom": rom,
            "authors": au or ([authors] if authors else []), "first_year": year, "editions": editions,
            "publishers": pubs, "series": ser}
    return {k: v for k, v in card.items() if v}


def cmd_export(conn, out: str, n: int, offset: int, batch: int, ids: str | None = None) -> dict:
    if ids:
        wanted = json.loads(Path(ids).read_text(encoding="utf-8"))
        rows = conn.execute(IDS_SQL, {"ids": wanted}).fetchall()
    else:
        rows = conn.execute(BARE_SQL, {"n": n, "off": offset}).fetchall()
    cards = [work_card(conn, *r[:6]) for r in rows]
    base = Path(out)
    for reader, seed in (("a", 1), ("b", 2)):
        order = cards[:]
        random.Random(seed).shuffle(order)   # the two readers see the books in a different order
        for i in range(0, len(order), batch):
            d = base / f"{reader}-{i // batch + 1:02d}"
            d.mkdir(parents=True, exist_ok=True)
            (d / "input.jsonl").write_text("".join(json.dumps(c, ensure_ascii=False) + "\n" for c in order[i:i + batch]),
                                           encoding="utf-8")
    print(f"notes export: {len(cards)} works (offset {offset}) → {out} (a-*/ and b-*/, {batch} a folder)")
    return {"works": len(cards)}


def _answers(base: Path, reader: str) -> tuple[dict, Counter]:
    got, n = {}, Counter()
    for d in sorted(base.glob(f"{reader}-*")):
        if not (d / "input.jsonl").exists():   # a reader's own scratch folder (a-01-script), not a batch
            continue
        ids = {json.loads(x)["id"] for x in (d / "input.jsonl").read_text(encoding="utf-8").splitlines() if x.strip()}
        f = d / "answers.jsonl"
        if not f.exists():
            n["folders without answers"] += 1
            continue
        for line in f.read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            a = json.loads(line)
            if a.get("id") not in ids:
                n["answer not in this folder's input (dropped)"] += 1
                continue
            got[a["id"]] = a
        n["missing answers"] += len(ids - set(got))
    return got, n


# Filler a reader may add to reach two facts: true of most books, says nothing about this one.
FILLER = re.compile(r"^\s*(?:audience\s*:?\s*)?(?:for\s+)?(?:adult|general)\s*(?:readers|audience)?s?\.?\s*$|^\s*audience\s*:\s*(?:adults?|general)", re.I)


def note_text(a: dict) -> str:
    return "\n".join(f"- {f['fact']}" for f in a.get("facts") or []
                     if f.get("fact") and f.get("conf") == "high" and not FILLER.search(f["fact"]))


def cmd_load(conn, out: str, tag: str, apply: bool) -> dict:
    base = Path(out)
    A, na = _answers(base, "a")
    B, nb = _answers(base, "b")
    n = Counter({f"a: {k}": v for k, v in na.items()} | {f"b: {k}": v for k, v in nb.items()})
    for wid in sorted(set(A) | set(B)):
        for reader, src in (("a", A), ("b", B)):
            a = src.get(wid)
            if not a:
                continue
            knows = a.get("knows") == "yes" and bool(note_text(a))
            n[f"{reader} knows" if knows else f"{reader} does not know"] += 1
            if apply:
                conn.execute("""INSERT INTO catalog.enrichment (entity_type, entity_id, field, lang, value, tier, source)
                                VALUES ('work', %s, %s, NULL, %s, 3, %s)""",
                             (wid, FIELD, json.dumps({"reader": reader, "knows": knows, "facts": a.get("facts") or []},
                                                     ensure_ascii=False), tag))
        if A.get(wid, {}).get("knows") == "yes" and B.get(wid, {}).get("knows") == "yes":
            n["both know"] += 1
    if apply:
        conn.commit()
    print(("notes load: " if apply else "notes load (dry run): ") + json.dumps(dict(n), ensure_ascii=False))
    return dict(n)


def cmd_facts(conn, out: str, tag: str) -> dict:
    """works.json in `enrich facts` shape, for the works both readers know: catalog facts plus the two
    notes as sources notes_a / notes_b (only high-confidence facts)."""
    rows = conn.execute("""SELECT entity_id::text, value FROM catalog.enrichment
                           WHERE entity_type = 'work' AND field = %s AND source = %s AND revoked_at IS NULL""",
                        (FIELD, tag)).fetchall()
    notes: dict[str, dict] = {}
    for wid, v in rows:
        notes.setdefault(wid, {})[v["reader"]] = v
    works = []
    for wid, rs in notes.items():
        if not (rs.get("a", {}).get("knows") and rs.get("b", {}).get("knows")):
            continue
        r = conn.execute("""SELECT b.title, b.title_rom, b.authors, w.kind FROM serving.book_search b
                            JOIN catalog.work w ON w.id = b.work_id WHERE b.work_id = %s""", (wid,)).fetchone()
        if not r:
            continue
        title, rom, auth, kind = r
        facts = []

        def add(text, src):
            facts.append({"id": f"f{len(facts) + 1}", "fact": text, "src": src})
        add(f"Title: {title}" + (f" (romanized {rom})" if rom else ""), "catalog")
        au = conn.execute("""SELECT p.name_bn, p.name_rom FROM serving.work_author wa JOIN catalog.person p ON p.id = wa.person_id
                             WHERE wa.work_id = %s AND wa.main ORDER BY wa.rank""", (wid,)).fetchall()
        add("Main author(s): " + "; ".join(" / ".join(x for x in r_ if x) for r_ in au), "catalog")
        if kind and kind != "single":
            add(f"Kind: {kind}", "catalog")
        works.append({"id": wid, "title": title, "authors": auth, "facts": facts,
                      "sources": {"notes_a": note_text(rs["a"]), "notes_b": note_text(rs["b"])}, "bare": False})
    Path(out).mkdir(parents=True, exist_ok=True)
    Path(out, "works.json").write_text(json.dumps(works, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"notes facts: {len(works)} works both readers know → {out}/works.json")
    return {"works": len(works)}


def main(argv=None) -> None:
    sys.stdout.reconfigure(encoding="utf-8", line_buffering=True)
    p = argparse.ArgumentParser(prog="boio_catalog notes")
    sub = p.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("export")
    s.add_argument("--out", required=True)
    s.add_argument("--works", type=int, default=600)
    s.add_argument("--offset", type=int, default=0)
    s.add_argument("--batch", type=int, default=100)
    s.add_argument("--ids", help="JSON list of work ids to export in place of the most popular bare works")
    s = sub.add_parser("load")
    s.add_argument("--out", required=True)
    s.add_argument("--tag", required=True)
    s.add_argument("--apply", action="store_true")
    s = sub.add_parser("facts")
    s.add_argument("--out", required=True)
    s.add_argument("--tag", required=True)
    a = p.parse_args(argv)
    conn = connect()
    if a.cmd == "export":
        cmd_export(conn, a.out, a.works, a.offset, a.batch, a.ids)
    elif a.cmd == "load":
        cmd_load(conn, a.out, a.tag, a.apply)
    elif a.cmd == "facts":
        cmd_facts(conn, a.out, a.tag)
