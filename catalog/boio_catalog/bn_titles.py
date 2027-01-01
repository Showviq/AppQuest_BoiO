"""Bangla titles for Bangla books the catalog shows only in Latin letters (`bn-titles`; docs/catalog/names.md
"Bangla titles for Latin-only Bangla books").

Scope: listed works whose display title has no Bangla letter while most of their editions are Bangla.
`export` writes them in batches with the evidence a writer needs (the library conversion, Bangla titles
other records give the same ISBN, authors, publisher, year). The writer (an AI pass, one file per batch)
answers one JSON line per work: {"id", "bn", "how", "conf"}. `load` accepts an answer only when a second,
independent signal agrees (below) and writes it as `clean.patch` rows on the work's source records:
`title` becomes the Bangla title, the Latin one stays as `title_rom`. Shown once the pages are remade (`clean run`);
`clean patch revoke --tag <tag>` undoes a batch.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

from . import alalc
from .clean import add_patch
from .db import connect
from .text import title_rom_close

BN = re.compile(r"[ঀ-৿]")
LATIN = re.compile(r"[A-Za-z]")
HOWS = ("isbn", "alalc", "alalc_fixed", "translit", "not_bangla", "skip")

SCOPE_SQL = """
SELECT w.id::text, w.title, w.title_rom, b.authors, b.publisher_bn, b.publisher_en, b.year,
       array_agg(DISTINCT k.natural_key) FILTER (WHERE k.natural_key IS NOT NULL) AS keys,
       array_agg(DISTINCT e.isbn13) FILTER (WHERE e.isbn13 IS NOT NULL) AS isbns,
       array_agg(DISTINCT e.title) AS ed_titles
FROM serving.book_search b
JOIN catalog.work w ON w.id = b.work_id
JOIN catalog.edition e ON e.work_id = w.id
LEFT JOIN catalog.key_map k ON k.entity_type = 'edition' AND k.id = e.id
WHERE b.visibility = 'listed' AND w.title !~ '[ঀ-৿]'
  AND (SELECT mode() WITHIN GROUP (ORDER BY coalesce(e2.lang, 'und')) FROM catalog.edition e2 WHERE e2.work_id = w.id) = 'bn'
GROUP BY w.id, w.title, w.title_rom, b.authors, b.publisher_bn, b.publisher_en, b.year, b.popularity
ORDER BY b.popularity DESC NULLS LAST, w.id
"""


def _records_by_isbn(conn) -> tuple[dict[str, list[tuple]], dict[tuple, str]]:
    """ISBN → clean records carrying it, and each record's title."""
    by_isbn: dict[str, list[tuple]] = defaultdict(list)
    title: dict[tuple, str] = {}
    for src, sid, t, isbns in conn.execute(
            "SELECT source, source_id, data->>'title', data->'isbns' FROM clean.record WHERE source IN ('nanl', 'rokomari', 'ol_edition')"):
        title[(src, sid)] = t or ""
        for i in isbns or []:
            by_isbn[i].append((src, sid))
    return by_isbn, title


def scope(conn) -> list[dict]:
    by_isbn, rtitle = _records_by_isbn(conn)
    out = []
    for wid, t, rom, authors, pbn, pen, year, keys, isbns, ed_titles in conn.execute(SCOPE_SQL):
        recs = {tuple(k.split(":", 2)[1:]) for k in keys or [] if k.startswith("src:")}
        for i in isbns or []:
            recs.update(by_isbn.get(i, []))
        isbn_bn = sorted({rtitle[r] for i in isbns or [] for r in by_isbn.get(i, []) if BN.search(rtitle.get(r, ""))})
        out.append({"id": wid, "t": t, "rom": rom if rom and rom != t else None,
                    "conv": alalc.to_bangla(t), "isbn_bn": isbn_bn or None,
                    "other_titles": [x for x in ed_titles if x != t][:3] or None,
                    "by": authors or None, "pub": pbn or pen or None, "yr": year,
                    "recs": sorted([list(r) for r in recs])})
    return out


def cmd_export(conn, out: Path, batch: int) -> None:
    rows = scope(conn)
    out.mkdir(parents=True, exist_ok=True)
    for n, i in enumerate(range(0, len(rows), batch)):
        with open(out / f"batch-{n:02d}.jsonl", "w", encoding="utf-8") as f:
            for r in rows[i:i + batch]:
                f.write(json.dumps({k: v for k, v in r.items() if k != "recs"}, ensure_ascii=False) + "\n")
    with open(out / "records.json", "w", encoding="utf-8") as f:
        json.dump({r["id"]: {"t": r["t"], "conv": r["conv"], "isbn_bn": r["isbn_bn"], "recs": r["recs"]} for r in rows},
                  f, ensure_ascii=False)
    print(json.dumps({"works": len(rows), "batches": (len(rows) + batch - 1) // batch,
                      "with_conversion": sum(1 for r in rows if r["conv"]),
                      "with_isbn_bangla": sum(1 for r in rows if r["isbn_bn"])}, ensure_ascii=False))


def lexicon(conn) -> set[str]:
    # the sources' own titles, before patches: titles this pass wrote must not vouch for each other
    return alalc.title_lexicon(t for (t,) in conn.execute(
        "SELECT DISTINCT data->>'title' FROM clean.record WHERE data->>'title' ~'[ঀ-৿]'"))


def _key(conn_cache: dict, conn, t: str) -> str:
    if t not in conn_cache:
        conn_cache[t] = conn.execute("SELECT catalog.title_key(%s)", (t,)).fetchone()[0] or ""
    return conn_cache[t]


def verdict(conn, a: dict, ev: dict, lex: set[str], cache: dict, b: dict | None = None) -> tuple[str, str]:
    """(accept | reject | unsure, why). Accept needs the writer's high confidence AND a second signal; or, for
    a title no other signal confirms, a second writer who never saw the first answer (`b`), sure of it, writing
    the same title (title_key), the first writer not guessing."""
    bn = (a.get("bn") or "").strip()
    if a.get("how") in ("not_bangla", "skip") or not bn:
        return "reject", a.get("how") or "empty"
    if LATIN.search(bn) or not BN.search(bn):
        return "reject", "not Bangla script"
    if (b and b.get("conf") == "high" and a.get("conf") in ("high", "medium") and (b.get("bn") or "").strip()
            and not LATIN.search(b["bn"]) and _key(cache, conn, b["bn"].strip()) == _key(cache, conn, bn)):
        return "accept", "two independent readings agree"
    if a.get("conf") != "high":
        return "unsure", f"writer {a.get('conf')}"
    k = _key(cache, conn, bn)
    if any(_key(cache, conn, x) == k for x in ev.get("isbn_bn") or []):
        return "accept", "same as a Bangla record of its ISBN"
    if ev.get("conv") and _key(cache, conn, ev["conv"]) == k:
        return "accept", "same as the library conversion"
    if alalc.displayable(bn, lex):
        return "accept", "every word is a catalog title word"
    words = alalc.bangla_words(bn)
    miss = [w for w in words if w not in lex]
    return "unsure", "words not in catalog titles: " + " ".join(miss[:5])


def _answers(files: list[Path]) -> dict[str, dict]:
    out: dict[str, dict] = {}
    for f in files:
        for line in f.read_text(encoding="utf-8").splitlines():
            if line.strip():
                a = json.loads(line)
                out.setdefault(a.get("id"), a)
    return out


def cmd_load(conn, files: list[Path], records: Path, tag: str, apply: bool, out: Path | None,
             second: list[Path] | None = None) -> None:
    ev = json.loads(records.read_text(encoding="utf-8"))
    sec = _answers(second or [])
    lex = lexicon(conn)
    cache: dict = {}
    stats: Counter = Counter()
    result = []
    seen = set()
    for f in files:
        for line in f.read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            a = json.loads(line)
            if a.get("id") not in ev or a["id"] in seen:
                stats["unknown or repeated id"] += 1
                continue
            seen.add(a["id"])
            e = ev[a["id"]]
            v, why = verdict(conn, a, e, lex, cache, sec.get(a["id"]))
            stats[v] += 1
            stats[f"how {a.get('how')}"] += 1
            result.append({"id": a["id"], "t": e["t"], "bn": a.get("bn"), "how": a.get("how"), "verdict": v, "why": why})
            if v != "accept" or not apply:
                continue
            norm = e["t"]
            for src, sid in e["recs"]:
                row = conn.execute("SELECT data->>'title', data->>'title_rom' FROM clean.record WHERE source = %s AND source_id = %s",
                                   (src, sid)).fetchone()
                # only the records spelling the same title (an edition under another title keeps it)
                if not row or BN.search(row[0] or "") or not title_rom_close(row[0], norm):
                    stats["record skipped (Bangla or another title)"] += 1
                    continue
                if conn.execute("""SELECT 1 FROM clean.patch WHERE source = %s AND source_id = %s AND field = 'title'
                                   AND revoked_at IS NULL AND value = %s::jsonb""",
                                (src, sid, json.dumps(a["bn"].strip(), ensure_ascii=False))).fetchone():
                    stats["record already patched"] += 1
                    continue
                reason = f"Bangla title for a Bangla book shown in Latin letters ({a.get('how')}; {why})"
                add_patch(conn, src, sid, "set", "title", a["bn"].strip(), reason, tag, "ai-curator", commit=False)
                if not row[1]:
                    add_patch(conn, src, sid, "set", "title_rom", row[0], reason, tag, "ai-curator", commit=False)
                stats["records patched"] += 1
    stats["missing answers"] = len(set(ev) - seen)
    if apply:
        conn.commit()
    if out:
        out.write_text("\n".join(json.dumps(r, ensure_ascii=False) for r in result) + "\n", encoding="utf-8")
    print(json.dumps({"applied": apply, "tag": tag, **stats}, ensure_ascii=False, indent=1))


def main(argv=None) -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(prog="boio_catalog bn-titles")
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("export", help="Latin-only Bangla books → batch files for the writer")
    s.add_argument("--out", type=Path, required=True)
    s.add_argument("--batch", type=int, default=2000)
    s = sub.add_parser("load", help="check the writer's answers; --apply writes clean.patch rows")
    s.add_argument("files", nargs="+", type=Path)
    s.add_argument("--records", type=Path, required=True, help="records.json from export")
    s.add_argument("--tag", required=True)
    s.add_argument("--apply", action="store_true")
    s.add_argument("--out", type=Path, help="per-work verdicts (JSON lines)")
    s.add_argument("--second", type=Path, nargs="*", help="a second writer's answers, written without seeing the first")
    a = ap.parse_args(argv)
    conn = connect()
    if a.cmd == "export":
        cmd_export(conn, a.out, a.batch)
    else:
        cmd_load(conn, a.files, a.records, a.tag, a.apply, a.out, a.second)


if __name__ == "__main__":
    main()
