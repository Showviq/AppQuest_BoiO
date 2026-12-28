"""Where the catalog's three streams stand, and what comes next (WORKPLAN.md). Counted from the registers, never by hand.

    python -m boio_catalog.progress [--write DIR]            import, reading and covers now; DIR gets catalog-state.md and history.jsonl
    python -m boio_catalog.progress next [--n 50]            the writers for the next deep round (CATALOGING.md 4a)
    python -m boio_catalog.progress deal OUT --books 400 --parts 1    cards for a wide reading, most read writers first; claims them
    python -m boio_catalog.progress collect OUT              are the answers complete? what they found, planted books by reader
    python -m boio_catalog.progress record OUT               → ref.book_check, tag wide:<folder>; ends the claims
    python -m boio_catalog.progress drop OUT                 a round given up: its claims end

A wide reading is one reader, a line a book, exceptions only. It changes nothing in the catalog and never makes a book
"verified": it says that somebody looked, and which books need the two blind readers first.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import random
import re
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path

CODES = {"W": "whose", "R": "role", "T": "title", "X": "no_book", "D": "double", "F": "foreign", "U": "unknown"}
PLANT_EVERY = 25
GOAL_LEFT = "not read"

# One level a book, the strongest first; the latest reading of an author round goes before the older ones.
LEVELS = """
CREATE TEMP TABLE lvl ON COMMIT DROP AS
WITH r AS (SELECT DISTINCT ON (work_id) work_id, outcome FROM ref.work_round ORDER BY work_id, checked_at DESC),
     c AS (SELECT work_id, bool_or(verdict = 'wrong') wrong, bool_or(verdict = 'unknown') unsure, bool_or(tag LIKE 'wide:%') wide,
                  bool_or(tag NOT LIKE 'wide:%') old
           FROM ref.book_check WHERE revoked_at IS NULL GROUP BY 1),
     i AS (SELECT DISTINCT e.work_id FROM raw.record r
           JOIN catalog.identifier x ON x.scheme = 'purok' AND x.value = r.source_id JOIN catalog.edition e ON e.id = x.entity_id
           WHERE r.source = 'purok' AND r.data->>'tag' ~ '^purok:ol-pop-' AND NOT r.data ? 'retired')
SELECT w.id, w.orig_lang = 'bn' AS bn, coalesce(b.popularity, 0) AS pop,
  CASE WHEN r.outcome = 'verified' OR (v.work_id IS NOT NULL AND coalesce(r.outcome, 'checked_one_source') = 'checked_one_source') THEN 'verified'
       WHEN r.outcome IN ('fix', 'not_this_author') THEN 'fault found'
       WHEN r.outcome IN ('look_closer', 'unclear') THEN 'unsure'
       WHEN r.outcome = 'checked_one_source' THEN 'checked, one source'
       WHEN i.work_id IS NOT NULL THEN 'read at import'
       WHEN c.old THEN 'read, not settled'
       WHEN c.wrong THEN 'fault found'
       WHEN c.unsure THEN 'unsure'
       WHEN c.wide THEN 'read once'
       ELSE 'not read' END AS level
FROM catalog.work w LEFT JOIN serving.book_search b ON b.work_id = w.id LEFT JOIN r ON r.work_id = w.id LEFT JOIN c ON c.work_id = w.id
LEFT JOIN i ON i.work_id = w.id LEFT JOIN ref.book_verified v ON v.work_id = w.id
WHERE w.visibility = 'listed'"""
ORDER = ("verified", "checked, one source", "read at import", "read once", "read, not settled", "fault found", "unsure", GOAL_LEFT)


def connect_():
    from .db import connect
    conn = connect()
    conn.execute((Path(__file__).parent.parent / "sql" / "024_ref_progress.sql").read_text(encoding="utf-8"))
    conn.execute("DELETE FROM ref.work_claim WHERE claimed_at < now() - interval '7 days'")
    conn.commit()
    conn.execute("SET jit = off")
    conn.execute("SET max_parallel_workers_per_gather = 0")   # the container's small /dev/shm
    return conn


def pace(history: list[dict], left: int, today: date) -> str:
    """'3,000 read since 2026-12-01', from the oldest row of the last 14 days. No forecast: it depends on the tokens there are."""
    old = [h for h in history if 0 < (today - date.fromisoformat(h["day"])).days <= 14]
    if not old:
        return "no earlier count to compare with"
    first = min(old, key=lambda h: h["day"])
    return f"{first['left'] - left:,} fewer unread than on {first['day']}"


def state(write: Path | None) -> None:
    conn, today = connect_(), date.today()
    conn.execute(LEVELS)
    rows = conn.execute("SELECT level, count(*), count(*) FILTER (WHERE bn), count(*) FILTER (WHERE pop >= 2) FROM lvl GROUP BY 1").fetchall()
    n = {r[0]: r[1:] for r in rows}
    total = [sum(r[i] for r in rows) for i in (1, 2, 3)]
    left = n.get(GOAL_LEFT, (0, 0, 0))[0]
    cov = conn.execute("""
        WITH c AS (SELECT e.work_id, bool_or(c.file IS NOT NULL) own FROM catalog.cover c JOIN catalog.edition e ON e.id = c.edition_id GROUP BY 1)
        SELECT count(*) FILTER (WHERE c.own), count(*) FILTER (WHERE NOT c.own), count(*) FILTER (WHERE c.work_id IS NULL),
               count(*) FILTER (WHERE c.work_id IS NULL AND l.pop >= 2), count(*) FILTER (WHERE c.work_id IS NULL AND l.bn) FROM lvl l LEFT JOIN c ON c.work_id = l.id""").fetchone()
    files = conn.execute("SELECT status, count(*) FROM clean.cover_file GROUP BY 1 ORDER BY 2 DESC").fetchall()
    ol = conn.execute("SELECT status, count(*) FROM ref.ol_work GROUP BY 1 ORDER BY 2 DESC").fetchall()
    src = conn.execute("""SELECT source, count(*), max(fetched_at)::date FROM raw.record
        WHERE source IN ('rokomari', 'nanl', 'ol_edition', 'purok') OR source LIKE 'site_%%_book' GROUP BY 1 ORDER BY 2 DESC""").fetchall()
    authors = conn.execute("SELECT count(*) FROM ref.author_round").fetchone()[0]
    claims = conn.execute("SELECT round, count(*), min(claimed_at)::date FROM ref.work_claim GROUP BY 1").fetchall()
    runs = conn.execute("SELECT count(*) FROM catalog.curation_run WHERE finished_at IS NULL").fetchone()[0]
    conn.rollback()
    hist = write / "history.jsonl" if write else None
    past = [json.loads(x) for x in hist.read_text(encoding="utf-8").splitlines()] if hist and hist.exists() else []
    pct = lambda a, b: f"{100 * a / b:.1f}%" if b else "-"
    out = [f"# The catalog now ({today})", "", "Written by `python -m boio_catalog.progress --write`. Do not edit: change the registers. Plan: catalog/WORKPLAN.md.", "",
           "## Reading and verifying", "", "| Level | Books | Share | Bangla originals | Popularity 2+ |", "|---|---|---|---|---|"]
    out += [f"| {k} | {n[k][0]:,} | {pct(n[k][0], total[0])} | {n[k][1]:,} | {n[k][2]:,} |" for k in ORDER if k in n]
    out += [f"| **listed** | {total[0]:,} | | {total[1]:,} | {total[2]:,} |", "", f"- {authors} writers read by two blind readers. {left:,} books left to read; {pace(past, left, today)}.",
            "- In hand: " + (", ".join(f"{r} ({k:,} books, since {d})" for r, k, d in claims) or "nothing") + f". Open curation runs: {runs}.",
            "", "## Covers", "", f"- Listed books with a copy of our own {cov[0]:,}, only the source's picture {cov[1]:,}, none {cov[2]:,} ({cov[3]:,} of popularity 2+, {cov[4]:,} Bangla originals).",
            "- Pictures asked for: " + ", ".join(f"{s} {k:,}" for s, k in files) + ".",
            "", "## Import", "", "- Open Library works decided: " + ", ".join(f"{s} {k:,}" for s, k in ol) + ".", "", "| Source | Records | Last taken |", "|---|---|---|"]
    out += [f"| {s} | {k:,} | {d} |" for s, k, d in src]
    text = "\n".join(out) + "\n"
    print(text)
    if write:
        (write / "catalog-state.md").write_text(text, encoding="utf-8", newline="\n")
        past = [h for h in past if h["day"] != str(today)] + [{"day": str(today), "left": left, "listed": total[0], "verified": n.get("verified", (0,))[0],
                                                              "faults": n.get("fault found", (0,))[0], "no_cover": cov[2]}]
        hist.write_text("".join(json.dumps(h) + "\n" for h in past), encoding="utf-8", newline="\n")


# The first author of each book. Weight: how much the writer's unread books are read, Bangla originals double.
WRITERS = """
CREATE TEMP TABLE todo ON COMMIT DROP AS
SELECT l.id, l.pop, l.bn, l.level, a.p FROM lvl l
LEFT JOIN (SELECT DISTINCT ON (e.work_id) e.work_id, c.person_id p FROM catalog.edition e JOIN catalog.contribution c ON c.edition_id = e.id AND c.role = 'author'
           ORDER BY 1, c.position) a ON a.work_id = l.id
WHERE NOT EXISTS (SELECT 1 FROM ref.work_claim k WHERE k.work_id = l.id)"""


def next_deep(n: int) -> None:
    conn = connect_()
    conn.execute(LEVELS)
    conn.execute(WRITERS)
    for r in conn.execute("""SELECT t.p, sum(CASE WHEN bn THEN 2 ELSE 1 END * pop)::int, count(*), count(*) FILTER (WHERE level = 'fault found'), coalesce(p.name_bn, p.name_rom)
            FROM todo t JOIN catalog.person p ON p.id = t.p
            WHERE level IN ('not read', 'read once', 'fault found', 'unsure', 'read, not settled') AND NOT EXISTS (SELECT 1 FROM ref.author_round a WHERE a.person_id = t.p)
            GROUP BY 1, 5 HAVING count(*) >= 20 OR count(*) FILTER (WHERE level = 'fault found') >= 3 ORDER BY 4 DESC, 2 DESC LIMIT %s""", (n,)):
        print("|".join(str(x) for x in r))
    conn.rollback()


def line(c: dict) -> str:
    """number, title [original], people, publishers and years, kind of source."""
    title = c["title"] + (f" [{c['orig']}]" if c["orig"] and c["orig"] != c["title"] else "")
    return "\t".join([str(c["n"]), title, "; ".join(c["people"]) or "-", "; ".join(c["prints"][:3]) or "-", "+".join(c["src"]) or "-"])


def deal(out: Path, books: int, parts: int, most: int = 0, at_random: bool = False) -> None:
    """Most read writers first; `most` leaves out writers with more unread books than that."""
    if (out / "cards.jsonl").exists():
        raise SystemExit(f"{out} is dealt already")
    conn, rnd = connect_(), random.Random(7)
    conn.execute(LEVELS)
    conn.execute(WRITERS)
    ids = [r[0] for r in conn.execute("""
        WITH a AS (SELECT p, sum(CASE WHEN bn THEN 2 ELSE 1 END * pop) weight, count(*) n FROM todo WHERE level = 'not read' AND p IS NOT NULL GROUP BY 1)
        SELECT t.id::text FROM todo t LEFT JOIN a USING (p) WHERE t.level = 'not read' AND (%s = 0 OR coalesce(a.n, 0) <= %s)
        ORDER BY CASE WHEN %s THEN md5(coalesce(t.p, t.id)::text) END, a.weight DESC NULLS LAST, t.p, t.id LIMIT %s""", (most, most, at_random, books))]
    spare = [r[0] for r in conn.execute("SELECT id::text FROM todo WHERE level = 'verified' AND bn AND pop >= 3 AND p IS NOT NULL ORDER BY md5(id::text || %s) LIMIT %s",
                                        (out.name, max(1, books // PLANT_EVERY)))]
    cards = cards_of(conn, ids + spare)
    plants, real = [cards[i] for i in spare if i in cards], [cards[i] for i in ids if i in cards]
    if not real:
        raise SystemExit("nothing left to deal")
    groups = defaultdict(list)
    for k, c in enumerate(real):
        groups[(c["pid"], c["who"], 0 if c["pid"] else k // 100)].append(c)   # books that name no writer are no one page
    big = [g for g in groups if g[0] and len(groups[g]) >= 3]
    for p in plants:   # a well-known writer's book under somebody else's name: did the reader look?
        g = rnd.choice(big or list(groups))
        if g[1] in p["people"]:
            continue
        groups[g].insert(rnd.randrange(len(groups[g]) + 1), {**p, "people": [g[1] or "-"], "plant": p["who"]})
    heaps, size = [[] for _ in range(parts)], [0] * parts
    for g in sorted(groups, key=lambda g: -len(groups[g])):
        i = size.index(min(size))
        heaps[i].append(g)
        size[i] += len(groups[g])
    out.mkdir(parents=True, exist_ok=True)
    n, rows = 0, []
    for i, heap in enumerate(heaps, 1):
        text, last = [], None
        for g in heap:
            head = f"@ {g[1]}" if g[1] and len(groups[g]) > 1 else "@ one book each: the writer stands in the line" if g[1] else "@ no writer named: say W and the name when you know it"
            if head != last:
                text.append(head)
            last = head
            for c in groups[g]:
                n += 1
                c = {**c, "n": n, "part": i}
                rows.append(c)
                text.append(line(c))
        (out / f"r{i}").mkdir(exist_ok=True)
        (out / f"r{i}" / "cards.txt").write_text("\n".join(text) + "\n", encoding="utf-8", newline="\n")
    (out / "cards.jsonl").write_text("".join(json.dumps(c, ensure_ascii=False) + "\n" for c in rows), encoding="utf-8", newline="\n")
    with conn.cursor() as cur:
        cur.executemany("INSERT INTO ref.work_claim (work_id, round) VALUES (%s, %s) ON CONFLICT DO NOTHING", [(c["id"], out.name) for c in rows if "plant" not in c])
    conn.commit()
    print(f"{len(rows)} lines ({sum('plant' in c for c in rows)} planted), {len(groups)} writers, lines a part {size}")


def cards_of(conn, ids: list[str]) -> dict[str, dict]:
    cards = {i: {"id": i, "title": t, "orig": o, "people": [], "prints": [], "src": [], "pid": None, "who": None}
             for i, t, o in conn.execute("SELECT id::text, title, orig_title FROM catalog.work WHERE id = ANY(%s::uuid[])", (ids,))}
    for w, p, name, role in conn.execute("""
            SELECT e.work_id::text, p.id::text, coalesce(p.name_bn, p.name_rom), c.role FROM catalog.edition e JOIN catalog.contribution c ON c.edition_id = e.id
            JOIN catalog.person p ON p.id = c.person_id WHERE e.work_id = ANY(%s::uuid[]) AND c.role <> 'narrator' ORDER BY (c.role <> 'author'), c.position""", (ids,)):
        who = name if role == "author" else f"{name} ({role})"
        if who not in cards[w]["people"]:
            cards[w]["people"].append(who)
        if role == "author" and not cards[w]["pid"]:
            cards[w].update(pid=p, who=name)
    for w, name, year in conn.execute("""SELECT e.work_id::text, coalesce(p.name_bn, p.name_en), min(e.pub_year) FROM catalog.edition e LEFT JOIN catalog.publisher p ON p.id = e.publisher_id
            WHERE e.work_id = ANY(%s::uuid[]) AND coalesce(e.format, '') NOT IN ('ebook', 'audiobook') GROUP BY 1, 2 ORDER BY 3 NULLS LAST""", (ids,)):
        if name or year:
            cards[w]["prints"].append(" ".join(str(x) for x in (name, year) if x))
    kinds = {"rokomari_id": "shop", "nanl": "registry", "ol_edition": "library", "purok": "own"}
    for w, s in conn.execute("""SELECT DISTINCT e.work_id::text, i.scheme FROM catalog.edition e JOIN catalog.identifier i ON i.entity_id = e.id
            WHERE e.work_id = ANY(%s::uuid[]) AND i.scheme = ANY(%s) ORDER BY 1, 2""", (ids, list(kinds))):
        cards[w]["src"].append(kinds[s])
    return cards


def answers(out: Path) -> tuple[list[dict], dict[int, list[tuple]], list[str]]:
    cards = [json.loads(x) for x in (out / "cards.jsonl").read_text(encoding="utf-8").splitlines()]
    part, said, bad = {c["n"]: c["part"] for c in cards}, defaultdict(list), []
    for i in sorted(set(part.values())):
        f = out / f"r{i}" / "out.tsv"
        if not f.exists() or not re.search(r"^END\s*$", f.read_text(encoding="utf-8"), re.M):
            bad.append(f"r{i}: no out.tsv that ends with END")
            continue
        for x in f.read_text(encoding="utf-8").splitlines():
            z = [y.strip() for y in x.split("\t")]
            if x.strip() in ("", "END"):
                continue
            if len(z) < 3 or not z[0].isdigit() or z[1] not in CODES or part.get(int(z[0])) != i:
                bad.append(f"r{i}: {x[:80]}")
            else:
                said[int(z[0])].append((z[1], " ".join(z[2:])))
    return cards, said, bad


def collect(out: Path) -> bool:
    cards, said, bad = answers(out)
    for b in bad[:20]:
        print("PROBLEM", b)
    real = [c for c in cards if "plant" not in c]
    for i in sorted({c["part"] for c in cards}):
        p = [c for c in cards if c["part"] == i and "plant" in c]
        print(f"r{i}: planted books noticed {sum(any(k in 'WU' for k, _ in said[c['n']]) for c in p)} of {len(p)}")
    n = Counter(k for c in real for k in {k for k, _ in said[c["n"]]})
    print(f"{len(real)} books, nothing seen {sum(not said[c['n']] for c in real)}; " + ", ".join(f"{CODES[k]} {v}" for k, v in n.most_common()))
    (out / "found.tsv").write_text("".join(f"{c['id']}\t{c['title']}\t{'; '.join(c['people'])}\t{k}\t{v}\n" for c in real for k, v in said[c["n"]]), encoding="utf-8", newline="\n")
    return not bad


def record(out: Path) -> None:
    if not collect(out):
        raise SystemExit("not recorded: the answers have problems")
    cards, said, _ = answers(out)
    conn, tag, rows = connect_(), f"wide:{out.name}", []
    for c in cards:
        if "plant" in c:
            continue
        a = said[c["n"]]
        verdict = "ok" if not a else "unknown" if all(k == "U" for k, _ in a) else "wrong"
        seen = "w:" + hashlib.md5(json.dumps([c["title"], c["orig"], c["people"], c["prints"]], ensure_ascii=False).encode()).hexdigest()   # never equal to ref.book.seen
        rows.append((c["id"], f"ai:{tag}:r{c['part']}", seen, verdict, json.dumps([{"prop": CODES[k], "problem": v} for k, v in a], ensure_ascii=False), tag))
    with conn.cursor() as cur:
        cur.executemany("INSERT INTO ref.book_check (work_id, reader, seen, verdict, issues, tag) VALUES (%s, %s, %s, %s, %s, %s) ON CONFLICT (work_id, reader, seen) DO NOTHING", rows)
    conn.execute("DELETE FROM ref.work_claim WHERE round = %s", (out.name,))
    conn.commit()
    print(f"recorded {len(rows)}: {dict(Counter(r[3] for r in rows))}")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cmd", nargs="?", default="state", choices=("state", "next", "deal", "collect", "record", "drop"))
    ap.add_argument("out", nargs="?", type=Path)
    ap.add_argument("--write", type=Path)
    ap.add_argument("--n", type=int, default=50)
    ap.add_argument("--books", type=int, default=400)
    ap.add_argument("--parts", type=int, default=1)
    ap.add_argument("--most", type=int, default=0, help="deal: only writers with at most so many unread books (0: all)")
    ap.add_argument("--random", action="store_true", help="deal: not by priority, for a trial or an estimate")
    a = ap.parse_args()
    if a.cmd in ("deal", "collect", "record", "drop") and not a.out:
        ap.error(f"{a.cmd} needs a folder")
    if a.cmd == "drop":
        conn = connect_()
        print("claims ended:", conn.execute("DELETE FROM ref.work_claim WHERE round = %s", (a.out.name,)).rowcount)
        conn.commit()
    elif a.cmd == "deal":
        deal(a.out, a.books, a.parts, a.most, a.random)
    else:
        {"state": lambda: state(a.write), "next": lambda: next_deep(a.n), "collect": lambda: collect(a.out), "record": lambda: record(a.out)}[a.cmd]()


if __name__ == "__main__":
    main()
