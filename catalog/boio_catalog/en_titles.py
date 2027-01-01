"""English-letter titles for Bangla books (`en-titles`; docs/catalog/names.md "English titles for Bangla books", D-052).

A listed work with a Bangla title shows a Latin-letter title next to it (`work.title_rom`, searched too). The sources
give a mix: store slugs in lower case ("pother pachali", "boro k"), library romanization with diacritics ("Pathera
pām̐cālī"), the registry's word-for-word English ("Game with Foods"), typos and placeholders ("NOT APPLICABLE").
A writer (AI pass) gives the title the way it is written in English letters: the usual spelling of the Bangla
title (Pather Panchali, Shesher Kobita), or, for a book from English or with a well-known English title, that title
(Gulliver's Travels, The Alchemist). Answers {"id", "en", "kind": translit|english|skip, "conf"}. `load` accepts:

  matches a source title         the writer is not guessing and its title is a Latin title a source gives the
                                 work (its editions' titles, the store slug, the original title)
  two readings agree             a blind second writer wrote the same title (case, punctuation ignored), sure
  two readings and common words  both wrote it, neither guessing, every word in 3+ Latin titles of the sources

stored by work id in `clean.work_title_en`; build shows it as `title_rom` and keeps the old Latin title as a
search alias. `revoke --tag` undoes a batch.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter
from pathlib import Path

from .db import connect

WORD = re.compile(r"[a-z0-9]+")
LEXICON_MIN = 3


def load_titles(conn) -> dict[str, str]:
    if not conn.execute("SELECT to_regclass('clean.work_title_en')").fetchone()[0]:
        return {}
    return {str(w): t for w, t in conn.execute(
        "SELECT work_id, title_en FROM clean.work_title_en WHERE revoked_at IS NULL")}


def norm(s: str | None) -> str:
    """Compare titles: case, apostrophes, punctuation and spacing ignored (Gulliver's = gulliver s)."""
    s = re.sub(r"['’`]", "", (s or "").lower())
    return " ".join(WORD.findall(s))


SCOPE_SQL = """
WITH x AS (
  SELECT w.id, w.title, w.title_rom, w.orig_title, w.orig_lang, b.authors, b.popularity,
         row_number() OVER (ORDER BY b.popularity DESC NULLS LAST, w.id) AS rk
  FROM serving.book_search b JOIN catalog.work w ON w.id = b.work_id
  WHERE b.visibility = 'listed' AND w.title ~ '[ঀ-৿]')
SELECT x.id::text, x.title, x.title_rom, x.orig_title, x.orig_lang, x.authors, x.rk,
       (SELECT array_agg(DISTINCT t) FROM (SELECT e.title t FROM catalog.edition e WHERE e.work_id = x.id
                AND e.title ~ '[A-Za-z]' AND e.title !~ '[ঀ-৿]'
              UNION SELECT e.title_rom FROM catalog.edition e WHERE e.work_id = x.id AND e.title_rom IS NOT NULL) y) AS latin
FROM x
WHERE %s
ORDER BY x.rk"""

WAVES = {
    # 1: no Latin title or only library romanization, the 5,000 most popular, translations from Latin-letter titles
    1: "(x.title_rom IS NULL OR x.title_rom ~ '[^\\x01-\\x7f]' OR x.rk <= 5000 "
       "OR (x.orig_title ~ '[A-Za-z]' AND x.orig_title !~ '[ঀ-৿]'))",
    2: "NOT (x.title_rom IS NULL OR x.title_rom ~ '[^\\x01-\\x7f]' OR x.rk <= 5000 "
       "OR (x.orig_title ~ '[A-Za-z]' AND x.orig_title !~ '[ঀ-৿]'))",
}


def cmd_export(conn, out: Path, batch: int, wave: int, top: int | None = None) -> None:
    rows = []
    for wid, t, rom, orig, olang, by, rk, latin in conn.execute(SCOPE_SQL % WAVES[wave] + (f" LIMIT {int(top)}" if top else "")):
        srcs = [x for x in dict.fromkeys([rom, *(latin or [])]) if x]
        if orig and re.search(r"[A-Za-z]", orig) and not re.search(r"[ঀ-৿]", orig):
            srcs.append(orig)
        rows.append({"id": wid, "t": t, "latin": srcs[:5] or None, "orig": orig if orig != t else None,
                     "orig_lang": olang, "by": (by or "")[:80] or None})
    out.mkdir(parents=True, exist_ok=True)
    for n, i in enumerate(range(0, len(rows), batch)):
        d = out / f"agent-{n:02d}"
        d.mkdir(exist_ok=True)
        with open(d / "input.jsonl", "w", encoding="utf-8") as f:
            for r in rows[i:i + batch]:
                f.write(json.dumps(r, ensure_ascii=False) + "\n")
    with open(out / "works.json", "w", encoding="utf-8") as f:
        json.dump({r["id"]: {"t": r["t"], "latin": r["latin"] or []} for r in rows}, f, ensure_ascii=False)
    print(json.dumps({"works": len(rows), "batches": (len(rows) + batch - 1) // batch}))


def title_lexicon(conn) -> set[str]:
    """Words in 3+ distinct plain-ASCII Latin titles of the sources (store slugs, registry, Open Library)."""
    titles: set[str] = set()
    for (t,) in conn.execute("""SELECT DISTINCT x FROM clean.record, LATERAL (VALUES (data->>'title'), (data->>'title_rom')) v(x)
                                WHERE x ~ '[A-Za-z]' AND x ~ '^[\\x01-\\x7f]+$'"""):
        titles.add(norm(t))
    n: Counter = Counter()
    for t in titles:
        n.update(set(t.split()))
    return {w for w, k in n.items() if k >= LEXICON_MIN}


def verdict(a: dict | None, b: dict | None, w: dict, lex: set[str]) -> tuple[str, str, str | None]:
    en = ((a or {}).get("en") or "").strip()
    if not a or not en or a.get("kind") == "skip":
        return "reject", (a or {}).get("kind") or "no answer", None
    if not en.isascii() or not re.search(r"[A-Za-z]", en):
        return "reject", "not plain Latin letters", None
    if a.get("conf") not in ("high", "medium"):
        return "unsure", f"writer {a.get('conf')}", en
    k = norm(en)
    if any(k == norm(x) for x in w.get("latin") or []):
        return "accept", "matches a source title", en
    agree = b and norm(b.get("en")) == k
    if agree and b.get("conf") == "high":
        return "accept", "two readings agree", en
    if agree and b.get("conf") == "medium" and all(x in lex or x.isdigit() for x in k.split()):
        return "accept", "two readings and common words", en
    return "unsure", "one reading" if not b else "readings differ" if not agree else "rare words", en


def _answers(files) -> dict[str, dict]:
    out: dict[str, dict] = {}
    for f in files or []:
        for line in Path(f).read_text(encoding="utf-8").splitlines():
            if line.strip():
                a = json.loads(line)
                out.setdefault(a.get("id"), a)
    return out


def cmd_load(conn, files, works: Path, tag: str, apply: bool, out: Path | None, second) -> None:
    ws = json.loads(works.read_text(encoding="utf-8"))
    first, sec = _answers(files), _answers(second)
    lex = title_lexicon(conn)
    stats: Counter = Counter()
    result = []
    for wid, w in ws.items():
        if wid not in first:
            stats["no answer"] += 1
            continue
        v, why, t = verdict(first[wid], sec.get(wid), w, lex)
        stats[v] += 1
        stats[f"{v}: {why}"] += 1
        result.append({"id": wid, "t": w["t"], "en": t, "verdict": v, "why": why})
        if v == "accept" and apply:
            n = conn.execute("""INSERT INTO clean.work_title_en (work_id, title_en, rule, tag) VALUES (%s, %s, %s, %s)
                                ON CONFLICT (work_id) DO NOTHING""", (wid, t, why, tag)).rowcount
            stats["stored" if n else "already stored"] += 1
    if apply:
        conn.commit()
    if out:
        out.write_text("\n".join(json.dumps(r, ensure_ascii=False) for r in result) + "\n", encoding="utf-8")
    print(json.dumps({"applied": apply, "tag": tag, **dict(sorted(stats.items()))}, ensure_ascii=False, indent=1))


def main(argv=None) -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(prog="boio_catalog en-titles")
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("export", help="Bangla-titled listed works → one folder per writer + works.json")
    s.add_argument("--out", type=Path, required=True)
    s.add_argument("--batch", type=int, default=4000)
    s.add_argument("--wave", type=int, choices=sorted(WAVES), default=1)
    s.add_argument("--top", type=int, help="only the N most popular works of the wave")
    s = sub.add_parser("load", help="check the writers' answers; --apply stores the accepted titles")
    s.add_argument("files", nargs="+", type=Path)
    s.add_argument("--works", type=Path, required=True)
    s.add_argument("--second", type=Path, nargs="*")
    s.add_argument("--tag", required=True)
    s.add_argument("--apply", action="store_true")
    s.add_argument("--out", type=Path)
    s = sub.add_parser("revoke", help="withdraw every title stored with a tag")
    s.add_argument("--tag", required=True)
    a = ap.parse_args(argv)
    conn = connect()
    if a.cmd == "export":
        cmd_export(conn, a.out, a.batch, a.wave, a.top)
    elif a.cmd == "load":
        cmd_load(conn, a.files, a.works, a.tag, a.apply, a.out, a.second)
    else:
        n = conn.execute("UPDATE clean.work_title_en SET revoked_at = now() WHERE tag = %s AND revoked_at IS NULL",
                         (a.tag,)).rowcount
        conn.commit()
        print(json.dumps({"revoked": n}))


if __name__ == "__main__":
    main()
