"""English (Latin-letter) spellings for people the catalog knows only in Bangla (`en-names`; docs/catalog/names.md "English
spellings for Bangla-only people"). The mirror of bn_names.py.

Scope: people credited on listed works with no Latin spelling. `export` writes them, one folder per writer, with
their Bangla spellings, roles, a few titles, a publisher, and Wikidata's English name and description when matched.
A writer answers {"id", "en", "kind", "conf"}: the spelling the person uses in English (on their English-language
books, articles, Wikipedia), else the usual Bangladeshi/Indian English spelling of each word (মোঃ → Md., চৌধুরী →
Chowdhury), never a library romanization with diacritics. `load` accepts:

  wikidata en name               the person's Wikidata item has an English name (writer agreeing, if it answered)
  two readings agree             a blind second writer wrote the same spelling and is sure of it
  two readings and common words  both wrote it, neither guessing, every word common

and stores it for every Bangla spelling of the person in `clean.person_name_en` (keyed by spelling).
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter
from pathlib import Path

from .bn_names import BN, spelling_key
from .db import connect

LATIN_WORD = re.compile(r"[A-Za-z]+")
LEXICON_MIN = 3


def load_names(conn) -> dict[str, str]:
    if not conn.execute("SELECT to_regclass('clean.person_name_en')").fetchone()[0]:
        return {}
    return dict(conn.execute("SELECT spelling, name_en FROM clean.person_name_en WHERE revoked_at IS NULL"))


SCOPE_SQL = """
WITH lp AS (
  SELECT c.person_id, c.role, e.work_id
  FROM catalog.contribution c JOIN catalog.edition e ON e.id = c.edition_id
  JOIN serving.book_search b ON b.work_id = e.work_id AND b.visibility = 'listed'
  JOIN catalog.person p ON p.id = c.person_id AND %(who)s)
SELECT p.id::text, p.name_bn, p.wikidata_qid,
       (SELECT array_agg(DISTINCT a.text) FROM catalog.alias a WHERE a.entity_type = 'person' AND a.entity_id = p.id) AS spellings,
       (SELECT jsonb_object_agg(role, n) FROM (SELECT role, count(DISTINCT work_id) n FROM lp WHERE lp.person_id = p.id GROUP BY role) r) AS roles,
       (SELECT array_agg(t) FROM (SELECT DISTINCT w.title t, b.popularity FROM lp JOIN catalog.work w ON w.id = lp.work_id
                JOIN serving.book_search b ON b.work_id = w.id WHERE lp.person_id = p.id
                ORDER BY b.popularity DESC NULLS LAST LIMIT 4) x) AS titles,
       (SELECT coalesce(pb.name_en, pb.name_bn) FROM lp JOIN catalog.edition e ON e.work_id = lp.work_id
                JOIN catalog.publisher pb ON pb.id = e.publisher_id WHERE lp.person_id = p.id
                GROUP BY 1 ORDER BY count(*) DESC LIMIT 1) AS pub,
       (SELECT count(DISTINCT work_id) FROM lp WHERE lp.person_id = p.id) AS works
FROM catalog.person p
WHERE %(who)s AND EXISTS (SELECT 1 FROM lp WHERE lp.person_id = p.id)
ORDER BY works DESC, p.id
"""
# Who is in scope: Bangla-only people, or (--scope library) people with a Bangla name whose only Latin
# spelling is library romanization with diacritics (Yāyābara, Acintya Biśvāsa): build prefers the English spelling.
SCOPES = {"bangla": "p.name_rom IS NULL",
          "library": "p.name_bn IS NOT NULL AND p.name_rom !~ '^[\\x01-\\x7f]*$'"}


def cmd_export(conn, out: Path, batch: int, scope: str = "bangla") -> None:
    wd = {q: {"en": (names or [None])[0], "desc": (desc or {}).get("en")}
          for q, names, desc in conn.execute(
              "SELECT source_id, data->'names'->'en', data->'desc' FROM raw.record WHERE source = 'wikidata_author'")}
    rows = []
    for pid, bn, qid, spellings, roles, titles, pub, works in conn.execute(SCOPE_SQL.replace("%(who)s", SCOPES[scope])):
        w = wd.get(qid or "", {})
        rows.append({"id": pid, "name": bn, "spellings": sorted(set(spellings or []) - {bn})[:6] or None,
                     "roles": roles, "titles": titles, "pub": pub, "works": works,
                     "wd_en": w.get("en"), "wd_desc": w.get("desc")})
    out.mkdir(parents=True, exist_ok=True)
    for n, i in enumerate(range(0, len(rows), batch)):
        d = out / f"agent-{n:02d}"
        d.mkdir(exist_ok=True)
        with open(d / "input.jsonl", "w", encoding="utf-8") as f:
            for r in rows[i:i + batch]:
                f.write(json.dumps(r, ensure_ascii=False) + "\n")
    with open(out / "people.json", "w", encoding="utf-8") as f:
        json.dump({r["id"]: {"name": r["name"], "spellings": [r["name"], *(r["spellings"] or [])], "wd_en": r["wd_en"]}
                   for r in rows}, f, ensure_ascii=False)
    print(json.dumps({"people": len(rows), "batches": (len(rows) + batch - 1) // batch,
                      "with_wikidata_en": sum(1 for r in rows if r["wd_en"])}))


def name_lexicon(conn) -> set[str]:
    """Words (lower case) in 3+ distinct Latin-letter person names the sources credit, diacritics excluded."""
    names: set[str] = set()
    for (row,) in conn.execute("""SELECT jsonb_build_array(data->'authors', data->'translators', data->'editors')
                                  FROM clean.record WHERE source IN ('nanl', 'rokomari', 'ol_edition')"""):
        for lst in row:
            for x in lst or []:
                if isinstance(x, str) and x.isascii() and LATIN_WORD.search(x):
                    names.add(" ".join(x.lower().split()))
    n: Counter = Counter()
    for x in names:
        n.update(set(LATIN_WORD.findall(x)))
    return {w for w, k in n.items() if k >= LEXICON_MIN}


def _norm(s: str) -> str:
    return " ".join(re.sub(r"[.,\-]", " ", (s or "").lower()).split())


def _ok_latin(s: str) -> bool:
    return bool(s) and s.isascii() and bool(LATIN_WORD.search(s)) and not BN.search(s)


def verdict(a: dict | None, b: dict | None, p: dict, lex: set[str]) -> tuple[str, str, str | None]:
    """(accept | reject | unsure, why, spelling)."""
    en = ((a or {}).get("en") or "").strip()
    wd = (p.get("wd_en") or "").strip()
    if _ok_latin(wd):
        if en and _norm(en) != _norm(wd):
            return "unsure", "writer differs from wikidata: " + wd, en
        return "accept", "wikidata en name", wd
    if not a or not en or a.get("kind") in ("skip", "not_person"):
        return "reject", (a or {}).get("kind") or "no answer", None
    if not _ok_latin(en):
        return "reject", "not plain Latin letters", None
    words = [w.lower() for w in LATIN_WORD.findall(en)]
    miss = [w for w in words if len(w) > 1 and w not in lex]   # initials (M., A.) are always fine
    agree = b and _norm(b.get("en") or "") == _norm(en)
    if agree and b.get("conf") == "high" and a.get("conf") in ("high", "medium"):
        return "accept", "two readings agree", en
    if agree and a.get("conf") in ("high", "medium") and b.get("conf") in ("high", "medium") and not miss:
        return "accept", "two readings and common words", en
    # One reading alone is never enough here (unlike bn_names): a sure writer with common words still turned
    # প্রফেসর into "Dr." (1 of 15 read), and titles and initials are where English spellings go wrong.
    if a.get("conf") != "high":
        return "unsure", f"writer {a.get('conf')}", en
    return "unsure", "one reading" + (": rare words " + " ".join(miss[:4]) if miss else ""), en


def _answers(files: list[Path]) -> dict[str, dict]:
    out: dict[str, dict] = {}
    for f in files:
        for line in f.read_text(encoding="utf-8").splitlines():
            if line.strip():
                a = json.loads(line)
                out.setdefault(a.get("id"), a)
    return out


def cmd_load(conn, files, people: Path, tag: str, apply: bool, out: Path | None, second) -> None:
    ppl = json.loads(people.read_text(encoding="utf-8"))
    first, sec = _answers(files), _answers(second or [])
    lex = name_lexicon(conn)
    stats: Counter = Counter()
    result = []
    for pid, p in ppl.items():
        if pid not in first and not p.get("wd_en"):
            stats["no answer"] += 1
            continue
        v, why, name = verdict(first.get(pid), sec.get(pid), p, lex)
        stats[v] += 1
        stats[f"{v}: {why.split(':')[0]}"] += 1
        result.append({"id": pid, "name": p["name"], "en": name, "verdict": v, "why": why})
        if v != "accept" or not apply:
            continue
        for s in {spelling_key(x) for x in p["spellings"] if x}:
            n = conn.execute("""INSERT INTO clean.person_name_en (spelling, name_en, rule, tag) VALUES (%s, %s, %s, %s)
                                ON CONFLICT (spelling) DO NOTHING""", (s, name, why, tag)).rowcount
            stats["spellings stored" if n else "spelling already named"] += 1
    if apply:
        conn.commit()
    if out:
        out.write_text("\n".join(json.dumps(r, ensure_ascii=False) for r in result) + "\n", encoding="utf-8")
    print(json.dumps({"applied": apply, "tag": tag, **dict(sorted(stats.items()))}, ensure_ascii=False, indent=1))


def main(argv=None) -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(prog="boio_catalog en-names")
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("export", help="Bangla-only people → one folder per writer (input.jsonl) + people.json")
    s.add_argument("--out", type=Path, required=True)
    s.add_argument("--batch", type=int, default=3000)
    s.add_argument("--scope", choices=sorted(SCOPES), default="bangla")
    s = sub.add_parser("load", help="check the writers' answers; --apply stores the accepted spellings")
    s.add_argument("files", nargs="+", type=Path)
    s.add_argument("--people", type=Path, required=True)
    s.add_argument("--second", type=Path, nargs="*")
    s.add_argument("--tag", required=True)
    s.add_argument("--apply", action="store_true")
    s.add_argument("--out", type=Path)
    s = sub.add_parser("revoke", help="withdraw one spelling's row (--spelling) or every spelling stored with a tag")
    g = s.add_mutually_exclusive_group(required=True)
    g.add_argument("--tag")
    g.add_argument("--spelling", help="a credited spelling (keyed by spelling_key): withdraw just that row")
    a = ap.parse_args(argv)
    conn = connect()
    if a.cmd == "export":
        cmd_export(conn, a.out, a.batch, a.scope)
    elif a.cmd == "load":
        cmd_load(conn, a.files, a.people, a.tag, a.apply, a.out, a.second)
    else:
        from .bn_names import spelling_key
        if a.spelling:
            n = conn.execute("UPDATE clean.person_name_en SET revoked_at = now() WHERE spelling = %s AND revoked_at IS NULL",
                             (spelling_key(a.spelling),)).rowcount
        else:
            n = conn.execute("UPDATE clean.person_name_en SET revoked_at = now() WHERE tag = %s AND revoked_at IS NULL",
                             (a.tag,)).rowcount
        conn.commit()
        print(json.dumps({"revoked": n}))


if __name__ == "__main__":
    main()
