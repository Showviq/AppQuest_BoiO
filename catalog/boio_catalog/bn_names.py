"""Bangla names for people the catalog knows only by Latin spellings (`bn-names`; docs/catalog/names.md "Bangla names for
Latin-only people").

Scope: people credited on listed works whose record has no Bangla spelling. `export` writes them in batches with
the evidence a writer needs (their Latin spellings, roles, a few of their titles, a publisher, Wikidata's Bangla
name and description when the person has a QID). A writer (an AI pass) answers one JSON line per person:
{"id", "bn", "kind", "conf"}; a second writer may answer the same lines without seeing the first. `load` accepts:

  wikidata bn name     the person's Wikidata item has a Bangla name (written by Wikipedia editors)
  two readings agree   both writers wrote the same name, the second sure of it, the first not guessing
  two readings and     both wrote the same name, neither guessing (a common name with two usual spellings:
  common words         রহমান/রাহমান), and every word of it is in 3+ Bangla names the sources credit
  common name words    the writer is sure and every word of the name is in 3+ different Bangla names the
                       sources credit (spelling check: মোহাম্মদ, ইসলাম; never this pass's own names)

and stores the name for every Latin spelling of the person in `clean.person_name_bn` (keyed by spelling, so it
survives joins of people). Build shows it for a person with no Bangla spelling; `revoke --tag` undoes a batch.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

from .db import connect

BN = re.compile(r"[ঀ-৿]")
LATIN = re.compile(r"[A-Za-z]")
BN_WORD = re.compile(r"[ঀ-৿]+")
LEXICON_MIN = 3


def spelling_key(s: str | None) -> str:
    """A credited Latin spelling as the lookup key: case, dots, commas and spacing ignored."""
    return " ".join(re.sub(r"[.,;:()\[\]\"']", " ", (s or "").lower()).split())


def load_names(conn) -> dict[str, str]:
    if not conn.execute("SELECT to_regclass('clean.person_name_bn')").fetchone()[0]:
        return {}
    return dict(conn.execute("SELECT spelling, name_bn FROM clean.person_name_bn WHERE revoked_at IS NULL"))


SCOPE_SQL = """
WITH lp AS (
  SELECT c.person_id, c.role, e.work_id
  FROM catalog.contribution c JOIN catalog.edition e ON e.id = c.edition_id
  JOIN serving.book_search b ON b.work_id = e.work_id AND b.visibility = 'listed')
SELECT p.id::text, p.name_rom, p.wikidata_qid,
       (SELECT array_agg(DISTINCT a.text) FROM catalog.alias a WHERE a.entity_type = 'person' AND a.entity_id = p.id
                AND a.text !~ '[ঀ-৿]') AS spellings,
       (SELECT jsonb_object_agg(role, n) FROM (SELECT role, count(DISTINCT work_id) n FROM lp WHERE lp.person_id = p.id GROUP BY role) r) AS roles,
       (SELECT array_agg(t) FROM (SELECT DISTINCT w.title t, b.popularity FROM lp JOIN catalog.work w ON w.id = lp.work_id
                JOIN serving.book_search b ON b.work_id = w.id WHERE lp.person_id = p.id
                ORDER BY b.popularity DESC NULLS LAST LIMIT 4) x) AS titles,
       (SELECT pb.name_bn FROM lp JOIN catalog.edition e ON e.work_id = lp.work_id JOIN catalog.publisher pb ON pb.id = e.publisher_id
                WHERE lp.person_id = p.id AND pb.name_bn IS NOT NULL GROUP BY pb.name_bn ORDER BY count(*) DESC LIMIT 1) AS pub,
       (SELECT count(DISTINCT work_id) FROM lp WHERE lp.person_id = p.id) AS works
FROM catalog.person p
WHERE p.name_bn IS NULL AND EXISTS (SELECT 1 FROM lp WHERE lp.person_id = p.id)
ORDER BY works DESC, p.id
"""


def _wikidata(conn) -> dict[str, dict]:
    out = {}
    for q, names, desc in conn.execute(
            "SELECT source_id, data->'names'->'bn', data->'desc' FROM raw.record WHERE source = 'wikidata_author'"):
        out[q] = {"bn": (names or [None])[0], "desc": (desc or {}).get("en") or (desc or {}).get("bn")}
    return out


def cmd_export(conn, out: Path, batch: int) -> None:
    wd = _wikidata(conn)
    rows = []
    for pid, rom, qid, spellings, roles, titles, pub, works in conn.execute(SCOPE_SQL):
        w = wd.get(qid or "", {})
        rows.append({"id": pid, "name": rom, "spellings": sorted(set(spellings or []) - {rom})[:6] or None,
                     "roles": roles, "titles": titles, "pub": pub, "works": works,
                     "wd_bn": w.get("bn"), "wd_desc": w.get("desc")})
    out.mkdir(parents=True, exist_ok=True)
    for n, i in enumerate(range(0, len(rows), batch)):
        d = out / f"agent-{n:02d}"
        d.mkdir(exist_ok=True)
        with open(d / "input.jsonl", "w", encoding="utf-8") as f:
            for r in rows[i:i + batch]:
                f.write(json.dumps(r, ensure_ascii=False) + "\n")
    with open(out / "people.json", "w", encoding="utf-8") as f:
        json.dump({r["id"]: {"name": r["name"], "spellings": [r["name"], *(r["spellings"] or [])], "wd_bn": r["wd_bn"]}
                   for r in rows}, f, ensure_ascii=False)
    print(json.dumps({"people": len(rows), "batches": (len(rows) + batch - 1) // batch,
                      "with_wikidata_bn": sum(1 for r in rows if r["wd_bn"])}))


def name_lexicon(conn) -> set[str]:
    """Words found in 3+ distinct Bangla person names the sources credit (before any of this pass's names)."""
    names: set[str] = set()
    for (row,) in conn.execute("""SELECT jsonb_build_array(data->'authors', data->'translators', data->'editors')
                                  FROM clean.record WHERE source IN ('nanl', 'rokomari', 'ol_edition')"""):
        for lst in row:
            for x in lst or []:
                if isinstance(x, str) and BN.search(x):
                    names.add(" ".join(x.split()))
    n: Counter = Counter()
    for x in names:
        n.update(set(BN_WORD.findall(x)))
    return {w for w, k in n.items() if k >= LEXICON_MIN}


def _norm(s: str) -> str:
    """Compare names: joiners (ZWJ/ZWNJ, the hasanta-ZWNJ of ড্‌), dots, commas and spacing ignored."""
    return " ".join(re.sub(r"[.,\-]", " ", re.sub("[\u200c\u200d]", "", s or "")).split())


def verdict(a: dict | None, b: dict | None, p: dict, lex: set[str]) -> tuple[str, str, str | None]:
    """(accept | reject | unsure, why, name)."""
    bn = ((a or {}).get("bn") or "").strip()
    wd = (p.get("wd_bn") or "").strip()
    if wd and BN.search(wd) and not LATIN.search(wd):
        # Wikidata labels can be wrong (Satis Chandra Vidyabhusana labelled সতীশচন্দ্র আচার্য): a writer who
        # names the person differently sends it to a person instead.
        if bn and _norm(bn) != _norm(wd):
            return "unsure", "writer differs from wikidata: " + wd, bn
        return "accept", "wikidata bn name", wd
    if not a or not bn or a.get("kind") in ("skip", "not_person"):
        return "reject", (a or {}).get("kind") or "no answer", None
    if LATIN.search(bn) or not BN.search(bn):
        return "reject", "not Bangla script", None
    if (b and b.get("conf") == "high" and a.get("conf") in ("high", "medium") and _norm(b.get("bn") or "") == _norm(bn)):
        return "accept", "two readings agree", bn
    words = BN_WORD.findall(bn)
    miss = [w for w in words if w not in lex]
    if (b and a.get("conf") in ("high", "medium") and b.get("conf") in ("high", "medium")
            and _norm(b.get("bn") or "") == _norm(bn) and words and not miss):
        return "accept", "two readings and common words", bn
    if a.get("conf") != "high":
        return "unsure", f"writer {a.get('conf')}", bn
    if words and not miss:
        return "accept", "common name words", bn
    return "unsure", "rare words: " + " ".join(miss[:4]), bn


def _answers(files: list[Path]) -> dict[str, dict]:
    out: dict[str, dict] = {}
    for f in files:
        for line in f.read_text(encoding="utf-8").splitlines():
            if line.strip():
                a = json.loads(line)
                out.setdefault(a.get("id"), a)
    return out


def cmd_load(conn, files: list[Path], people: Path, tag: str, apply: bool, out: Path | None,
             second: list[Path] | None) -> None:
    ppl = json.loads(people.read_text(encoding="utf-8"))
    first, sec = _answers(files), _answers(second or [])
    lex = name_lexicon(conn)
    stats: Counter = Counter()
    result = []
    for pid, p in ppl.items():
        if pid not in first and not p.get("wd_bn"):
            stats["no answer"] += 1
            continue
        v, why, name = verdict(first.get(pid), sec.get(pid), p, lex)
        stats[v] += 1
        stats[f"{v}: {why.split(':')[0]}"] += 1
        result.append({"id": pid, "name": p["name"], "bn": name, "verdict": v, "why": why})
        if v != "accept" or not apply:
            continue
        for s in {spelling_key(x) for x in p["spellings"] if x}:
            n = conn.execute("""INSERT INTO clean.person_name_bn (spelling, name_bn, rule, tag) VALUES (%s, %s, %s, %s)
                                ON CONFLICT (spelling) DO NOTHING""", (s, name, why, tag)).rowcount
            stats["spellings stored" if n else "spelling already named"] += 1
    if apply:
        conn.commit()
    if out:
        out.write_text("\n".join(json.dumps(r, ensure_ascii=False) for r in result) + "\n", encoding="utf-8")
    print(json.dumps({"applied": apply, "tag": tag, **dict(sorted(stats.items()))}, ensure_ascii=False, indent=1))


def main(argv=None) -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(prog="boio_catalog bn-names")
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("export", help="Latin-only people → one folder per writer (input.jsonl) + people.json")
    s.add_argument("--out", type=Path, required=True)
    s.add_argument("--batch", type=int, default=4000)
    s = sub.add_parser("load", help="check the writers' answers; --apply stores the accepted names")
    s.add_argument("files", nargs="+", type=Path)
    s.add_argument("--people", type=Path, required=True, help="people.json from export")
    s.add_argument("--second", type=Path, nargs="*", help="a second writer's answers, written without seeing the first")
    s.add_argument("--tag", required=True)
    s.add_argument("--apply", action="store_true")
    s.add_argument("--out", type=Path, help="per-person verdicts (JSON lines)")
    s = sub.add_parser("revoke", help="withdraw one spelling's row (--spelling) or every name stored with a tag")
    g = s.add_mutually_exclusive_group(required=True)
    g.add_argument("--tag")
    g.add_argument("--spelling", help="a credited spelling (keyed by spelling_key): withdraw just that row")
    a = ap.parse_args(argv)
    conn = connect()
    if a.cmd == "export":
        cmd_export(conn, a.out, a.batch)
    elif a.cmd == "load":
        cmd_load(conn, a.files, a.people, a.tag, a.apply, a.out, a.second)
    else:
        from .bn_names import spelling_key
        if a.spelling:
            n = conn.execute("UPDATE clean.person_name_bn SET revoked_at = now() WHERE spelling = %s AND revoked_at IS NULL",
                             (spelling_key(a.spelling),)).rowcount
        else:
            n = conn.execute("UPDATE clean.person_name_bn SET revoked_at = now() WHERE tag = %s AND revoked_at IS NULL",
                             (a.tag,)).rowcount
        conn.commit()
        print(json.dumps({"revoked": n}))


if __name__ == "__main__":
    main()
