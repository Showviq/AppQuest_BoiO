"""Two pages that may be one book: the open questions of `core_import doubles`, read by two blind readers (docs/catalog/work-plan.md).

    python -m boio_catalog.pairs deal OUT [--parts N] [--n 400]    open questions, most read first → OUT/a1/cards.txt … and the same cards in OUT/b1 …
    python -m boio_catalog.pairs decide OUT                        → OUT/apply.jsonl for `desk apply`: joined or not where both agree; the rest stays open

One in twelve is planted: two books known to be two. A reader who joins those is not used. Brief: briefs/one-book.md.
"""
from __future__ import annotations

import argparse
import json
import random
from collections import Counter, defaultdict
from pathlib import Path

from .db import connect

PLANT_EVERY = 12
KIND = {"rokomari": "shop", "nanl": "registry", "ol_edition": "library", "purok": "list"}


def books(conn, ids: list[str]) -> dict[str, dict]:
    out = {i: {"id": i, "title": t, "sub": s, "orig": o if o != t else None, "year": y, "pop": float(p or 0), "people": [], "prints": []} for i, t, s, o, y, p in conn.execute(
        """SELECT w.id::text, w.title, w.subtitle, w.orig_title, w.first_year, b.popularity FROM catalog.work w LEFT JOIN serving.book_search b ON b.work_id = w.id
           WHERE w.id = ANY(%s::uuid[])""", (ids,))}
    for w, n, r in conn.execute("""SELECT e.work_id::text, coalesce(p.name_bn, p.name_rom), c.role FROM catalog.edition e JOIN catalog.contribution c ON c.edition_id = e.id
            JOIN catalog.person p ON p.id = c.person_id WHERE e.work_id = ANY(%s::uuid[]) AND c.role <> 'narrator' GROUP BY 1, 2, 3, c.position ORDER BY c.position""", (ids,)):
        if (who := n if r == "author" else f"{n} ({r})") not in out[w]["people"]:
            out[w]["people"].append(who)
    for w, t, s, h, y, st, pg, isbn, said in conn.execute("""SELECT e.work_id::text, e.title, e.subtitle, coalesce(p.name_bn, p.name_en), e.pub_year, e.edition_stmt, e.pages, e.isbn13,
            (SELECT array_agg(DISTINCT l.source) FROM core.record_link l WHERE l.edition_id = e.id)
            FROM catalog.edition e LEFT JOIN catalog.publisher p ON p.id = e.publisher_id WHERE e.work_id = ANY(%s::uuid[]) ORDER BY e.pub_year NULLS LAST, e.id""", (ids,)):
        out[w]["prints"].append(" · ".join(str(x) for x in (t, s, h, y, st, pg and f"{pg} pages", isbn, "+".join(KIND.get(x, x) for x in said or [])) if x))
    return out


def card(n: int, a: dict, b: dict) -> str:
    def side(k, x):
        head = f"{k}  {x['title']}" + (f": {x['sub']}" if x["sub"] else "") + (f" [{x['orig']}]" if x["orig"] else "") + f" | {'; '.join(x['people']) or 'nobody named'}"
        more = len(x["prints"]) - 8
        return [head, *[f"     {p}" for p in x["prints"][:8]], *([f"     and {more} more"] if more > 0 else [])]
    return "\n".join([f"# {n}", *side("A", a), *side("B", b)])


def deal(out: Path, parts: int, n: int) -> None:
    if (out / "cards.jsonl").exists():
        raise SystemExit(f"{out} is dealt already")
    conn, rnd = connect(), random.Random(out.name)
    ask = conn.execute("""SELECT t.id, a.id::text, b.id::text FROM desk.task t JOIN catalog.work a ON a.id = (t.proposal->>'a')::uuid JOIN catalog.work b ON b.id = (t.proposal->>'b')::uuid
        LEFT JOIN serving.book_search x ON x.work_id = a.id LEFT JOIN serving.book_search y ON y.work_id = b.id
        WHERE t.status = 'open' AND t.kind = 'one book?' ORDER BY greatest(x.popularity, y.popularity) DESC NULLS LAST, t.id LIMIT %s""", (n,)).fetchall()
    # two books of one writer whose titles begin alike, both read by two readers: known to be two
    plants = conn.execute("""WITH v AS (SELECT DISTINCT ON (e.work_id) e.work_id, w.title, c.person_id FROM ref.book_verified r JOIN catalog.work w ON w.id = r.work_id AND w.visibility = 'listed'
          JOIN catalog.edition e ON e.work_id = w.id JOIN catalog.contribution c ON c.edition_id = e.id AND c.role = 'author' ORDER BY e.work_id, c.position)
        SELECT NULL, a.work_id::text, b.work_id::text FROM v a JOIN v b ON a.person_id = b.person_id AND a.work_id < b.work_id AND left(a.title, 5) = left(b.title, 5) AND a.title <> b.title
        ORDER BY md5(a.work_id::text || %s) LIMIT %s""", (out.name, len(ask) // PLANT_EVERY)).fetchall()
    rows = [*ask, *plants]
    rnd.shuffle(rows)
    known = books(conn, list({i for _, a, b in rows for i in (a, b)}))
    size, cards, text = -(-len(rows) // parts), [], defaultdict(list)
    for k, (t, a, b) in enumerate(rows, 1):
        p = (k - 1) // size + 1
        cards.append({"n": k, "part": p, "task": t, "a": a, "b": b, "titles": [known[a]["title"], known[b]["title"]], "size": [[known[x]["pop"], len(known[x]["prints"])] for x in (a, b)]})
        text[p].append(card(k, known[a], known[b]))
    for p, x in text.items():
        for r in "ab":
            (out / f"{r}{p}").mkdir(parents=True, exist_ok=True)
            (out / f"{r}{p}" / "cards.txt").write_text("\n\n".join(x) + "\n", encoding="utf-8", newline="\n")
    (out / "cards.jsonl").write_text("".join(json.dumps(c, ensure_ascii=False) + "\n" for c in cards), encoding="utf-8", newline="\n")
    print(f"{len(ask)} pairs, {len(plants)} planted, parts {[len(x) for x in text.values()]}, each for two readers")


def read(f: Path, mine: set[int]) -> tuple[dict[int, tuple[str, str]], list[str]]:
    said, bad = {}, []
    for x in f.read_text(encoding="utf-8").splitlines() if f.exists() else []:
        z = [y.strip() for y in x.split("\t")]
        if not x.strip():
            continue
        if len(z) < 2 or not z[0].isdigit() or int(z[0]) not in mine or z[1] not in ("ONE", "TWO", "?"):
            bad.append(x[:80])
        else:
            said[int(z[0])] = (z[1], " ".join(z[2:]))
    if mine - said.keys():
        bad.append(f"{len(mine - said.keys())} without an answer: {sorted(mine - said.keys())[:10]}")
    return said, bad


def verdict(a: str, b: str) -> str:
    return "one" if a == b == "ONE" else "two" if a == b == "TWO" else "open"


def decide(out: Path) -> None:
    cards = [json.loads(x) for x in (out / "cards.jsonl").read_text(encoding="utf-8").splitlines()]
    n, lines, open_ = Counter(), [], []
    for p in sorted({c["part"] for c in cards}):
        mine, both, spoilt = [c for c in cards if c["part"] == p], [], False
        for r in "ab":
            said, bad = read(out / f"{r}{p}" / "out.tsv", {c["n"] for c in mine})
            plants = [c for c in mine if not c["task"]]
            joined = [c["n"] for c in plants if said.get(c["n"], ("",))[0] == "ONE"]
            print(f"{r}{p}: planted pairs joined {len(joined)} of {len(plants)} {joined or ''}", *[f"PROBLEM {b}" for b in bad])
            spoilt |= bool(bad) or len(joined) * 5 > len(plants)
            both.append(said)
        if spoilt:
            print(f"part {p} is left out: read it again")
            continue
        for c in mine:
            if not c["task"]:
                continue
            (x, why), (y, why2) = both[0][c["n"]], both[1][c["n"]]
            v = verdict(x, y)
            n[v] += 1
            reason = f"two blind readers: {why or why2}"[:300]
            if v == "one":
                keep, gone = (c["a"], c["b"]) if c["size"][0] >= c["size"][1] else (c["b"], c["a"])
                lines.append({"action": "merge_work", "from": gone, "into": keep, "task": c["task"], "reason": reason})
            elif v == "two":
                lines.append({"action": "no", "task": c["task"], "reason": reason})
            else:
                open_.append(f"{c['task']}\t{' / '.join(c['titles'])}\t{x} {why}\t{y} {why2}")
    (out / "apply.jsonl").write_text("".join(json.dumps(x, ensure_ascii=False) + "\n" for x in lines), encoding="utf-8", newline="\n")
    (out / "open.tsv").write_text("".join(x + "\n" for x in open_), encoding="utf-8", newline="\n")
    print(dict(n))


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cmd", choices=("deal", "decide"))
    ap.add_argument("out", type=Path)
    ap.add_argument("--parts", type=int, default=2)
    ap.add_argument("--n", type=int, default=400)
    a = ap.parse_args()
    deal(a.out, a.parts, a.n) if a.cmd == "deal" else decide(a.out)


if __name__ == "__main__":
    main()
