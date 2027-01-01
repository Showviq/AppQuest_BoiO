"""Verifying one author at a time (docs/catalog/authors.md): the author, their books and the gaps, read by two blind readers.

    python -m boio_catalog.verify export --out DIR --authors FILE --parts N   cards for the readers, and the lookup list
    python -m boio_catalog.verify find DIR "title" ["title" …] [--by "name"]   do we hold it? (excluded records too)
    python -m boio_catalog.verify check DIR/a1                                is an answer folder complete and well formed?
    python -m boio_catalog.verify collect DIR                                 compare the two readers → DIR/result/

Reads the database, writes files only: nothing here changes the catalog.
"""
from __future__ import annotations

import argparse
import json
import random
import re
import sys
import unicodedata
from collections import Counter, defaultdict
from difflib import SequenceMatcher
from pathlib import Path

from .scans import Scans, attach

VERDICTS = {"ok", "wrong", "unknown"}
WHOSE = {"this", "other", "unclear"}
PROOF = {"wikimedia", "library", "publisher", "reference", "scan"}   # reference: Banglapedia, a printed bibliography
MOST = 300                # an author with more books is dealt in parts, titles in order, so that doubles stay together
PLANT_EVERY = 25          # one stranger's book hidden among so many: did the reader look?
_FOLD = str.maketrans({"ঈ": "ই", "ী": "ি", "ঊ": "উ", "ূ": "ু", "শ": "স", "ষ": "স", "ণ": "ন", "ঁ": None, "্": None,
                       "ৎ": "ত", "য": "জ", "\u09bc": None, "\u200c": None, "\u200d": None})


def fold(s: str | None) -> str:
    """Spelling variants of one title give one key: ই/ঈ, শ/ষ/স, ণ/ন, ড/ড়; Latin without its marks."""
    s = unicodedata.normalize("NFD", (s or "").lower())
    s = "".join(c for c in s if not 0x300 <= ord(c) <= 0x36F)
    return re.sub(r"[^a-z0-9\u0980-\u09ff]+", " ", s.translate(_FOLD)).strip()


def skeleton(s: str | None) -> str:
    """The consonants, the same from Bangla and from any romanization: ঝরা পালক, "Jharā pālaka", "Jhora Palok" → "jr plk"."""
    from .ref_books import ala_plain
    s = fold(ala_plain(s or "")).replace("chh", "c").replace("ch", "c").replace("sh", "s")
    s = re.sub(r"[aeiouyhw]", "", s.translate(str.maketrans("vzqm", "bjkn")).replace("ksh", "kk").replace("x", "ks"))
    return " ".join(re.sub(r"(.)\1+", r"\1", s).split())


def rows(path: Path) -> list[dict]:
    return [json.loads(x) for x in path.read_text(encoding="utf-8").splitlines() if x.strip()]


def dump(path: Path, items) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("".join(json.dumps(x, ensure_ascii=False) + "\n" for x in items), encoding="utf-8")


def same_issue(a: dict, b: dict) -> bool:
    return bool({i.get("prop") for i in a.get("issues", [])} & {i.get("prop") for i in b.get("issues", [])})


def outcome(a: dict, b: dict, confirmed: bool, groups=()) -> str:
    """What two blind answers about one book come to. Agreement on "ok" verifies only what two source groups state: the
    records' own (`groups`) and those both readers opened a page of (`proof`). A scanned title page is the book itself."""
    if a["whose"] == b["whose"] == "this" and a["verdict"] == b["verdict"] == "ok":
        proof = set(a.get("proof") or ()) & set(b.get("proof") or ()) & PROOF
        return "verified" if confirmed or "scan" in proof or len(set(groups) | proof) >= 2 else "checked_one_source"
    if a["whose"] == b["whose"] == "other":
        return "not_this_author"
    if a["verdict"] == b["verdict"] == "wrong" and same_issue(a, b):
        return "fix"
    if "wrong" in (a["verdict"], b["verdict"]) or "other" in (a["whose"], b["whose"]):
        return "look_closer"
    return "unclear"


def book_cards(conn, work_ids: list[str], pid: str | None) -> list[tuple]:
    """(card, work id, grade, verified before, source groups) per work; pid: whose role the card shows."""
    from .ref_books import group_of
    works = conn.execute("""SELECT w.id::text, w.title, w.title_rom, w.orig_title, w.orig_lang, w.first_year, w.kind_hint, w.kind,
             array_agg(DISTINCT c.role) FILTER (WHERE %(p)s::uuid IS NULL OR c.person_id = %(p)s::uuid),
             coalesce(b.grade, 'one group'), v.work_id IS NOT NULL
           FROM catalog.work w JOIN catalog.edition e ON e.work_id = w.id JOIN catalog.contribution c ON c.edition_id = e.id
           LEFT JOIN ref.book b ON b.work_id = w.id LEFT JOIN ref.book_verified v ON v.work_id = w.id
           WHERE w.id = ANY(%(w)s::uuid[]) GROUP BY 1,2,3,4,5,6,7,8,10,11 ORDER BY w.title""", {"p": pid, "w": work_ids}).fetchall()
    rec, seen = defaultdict(list), set()
    for wid, src, sid, d in conn.execute("""SELECT DISTINCT e.work_id::text, s.source, s.source_id, r.data FROM catalog.credit_source s
           JOIN catalog.edition e ON e.id = s.edition_id JOIN clean.record r ON r.source = s.source AND r.source_id = s.source_id
           WHERE e.work_id = ANY(%s::uuid[])""", (work_ids,)):
        if (src, sid) in seen:
            continue
        seen.add((src, sid))
        r = {"rec": f"{src}:{sid}"}
        for k in ("title", "title_rom", "authors", "translators", "editors", "publisher", "year", "pages", "isbns", "subjects"):
            if d.get(k):
                r[k] = [*d[k][:12], *([f"and {len(d[k]) - 12} more"] if len(d[k]) > 12 else [])] if isinstance(d[k], list) else d[k]
        rec[wid].append(r)
    out = []
    for x in works:
        b = {"id": x[0][:13], "title": x[1], "title_en": x[2], "orig_title": x[3], "orig_lang": x[4], "first_year": x[5],
             "type": x[6] or x[7], "role_here": x[8], "sources": rec[x[0]][:6]}
        if len(rec[x[0]]) > 6:      # the rest in short: a role only a seventh record states was invisible
            b["more_sources"] = [" | ".join([r["rec"], str(r.get("title") or ""), *(f"{k} {', '.join(r[k])}" for k in ("authors", "translators", "editors") if r.get(k)),
                                             str(r.get("publisher") or ""), str(r.get("year") or "")]) for r in rec[x[0]][6:80]]
        groups = sorted({g for r in rec[x[0]] if (g := group_of(*r["rec"].split(":", 1)))})
        out.append(({k: v for k, v in b.items() if v}, x[0], x[9], x[10], groups))
    return out


def own_spelling(spelt, source: str, bangla: bool) -> list[str]:
    """How the author's own records of this source write the name, in this script; else the other sources but the library's."""
    same = [(s, x) for s, x in spelt if any("\u0980" <= ch <= "\u09ff" for ch in x) == bangla]
    return [x for s, x in same if s == source] or [x for s, x in same if s != "ol_edition"]


def export(out: Path, authors: Path, parts: int) -> None:
    from .db import connect
    conn = connect()
    conn.execute("SET default_transaction_read_only = on")
    conn.execute("SET max_parallel_workers_per_gather = 0")
    from .ref_books import age
    print(age(conn))
    shelf = Scans()
    want = [x.split()[0] for x in authors.read_text(encoding="utf-8").splitlines() if x.strip()]
    ids = {}
    for w in want:
        got = conn.execute("SELECT id::text FROM catalog.person WHERE id::text LIKE %s", (w + "%",)).fetchall()
        if len(got) != 1:
            sys.exit(f"{w}: {len(got)} people")
        ids[w] = got[0][0]
    cards, plants, renamed, planted, rng = [], {}, {}, {}, random.Random(out.name)
    strangers = conn.execute("""SELECT b.work_id::text, b.title FROM ref.book_verified b JOIN ref.book_fact f USING (work_id)
        WHERE f.prop = 'author' AND f.status = 'confirmed' AND b.title ~ '[\u0980-\u09ff]' AND length(b.title) > 7
        ORDER BY md5(work_id::text || %s) LIMIT 400""", (out.name,)).fetchall()     # other strangers each round: core-4 and core-5 had the same
    for w, pid in ids.items():
        p = conn.execute("SELECT name_bn, name_rom, born, died, wikidata_qid, bio_en FROM catalog.person WHERE id = %s", (pid,)).fetchone()
        ids_here = [r[0] for r in conn.execute("""SELECT DISTINCT e.work_id::text FROM catalog.contribution c
            JOIN catalog.edition e ON e.id = c.edition_id WHERE c.person_id = %s""", (pid,))]
        books = book_cards(conn, ids_here, pid)
        n_real = len(books)
        spelt = conn.execute("SELECT source, name FROM catalog.credit_source WHERE person_id = %s ORDER BY source, source_id, name", (pid,)).fetchall()
        left = attach([b[0] for b in books], shelf.of([p[0] or "", p[1] or "", *(x for _, x in spelt)]))
        for b in books:
            if b[0].get("scans"):
                b[4].append("scan list")
        for _ in range(max(1, n_real // PLANT_EVERY)):
            # a stranger's whole card with this author's name on it: a made-up card had empty fields, and every reader
            # of the first trial saw through it (2026-12-27). The lookup list says the same: a record it lacked gave the plant away too.
            while (sid := strangers.pop()[0]) in ids_here:      # the author's own book is no stranger's
                pass
            fake, sw, _grade, _was, _groups = book_cards(conn, [sid], None)[0]
            fake["role_here"] = ["author"]
            for r in fake["sources"]:
                bn = any("\u0980" <= ch <= "\u09ff" for ch in " ".join(r.get("authors", [])))
                # as the author's own records spell it: the one main spelling gave the plants away (batch 6), and so did
                # a library's spelling ("Jaẏa Gosvāmī") on an ISBN record (core-4): a record of the same source first
                own = own_spelling(spelt, r["rec"].split(":", 1)[0], bn)
                r["authors"] = renamed[r["rec"]] = [rng.choice(own) if own else (p[0] if bn else p[1]) or p[0] or p[1]]
                planted[sw[:13]] = renamed[r["rec"]]     # its records the card does not show: core-8 read the real writer there
            fake.pop("more_sources", None)
            books.append((fake, sw, "plant", False, []))
            plants[fake["id"]] = fake["title"]
        books.sort(key=lambda b: fold(b[0]["title"]))
        n = -(-len(books) // MOST)
        for i in range(n):
            some = books[len(books) * i // n:len(books) * (i + 1) // n]
            who = {"author": w if n == 1 else f"{w}-{i + 1}", "name": p[0], "name_en": p[1], "born": p[2], "died": p[3], "wikidata": p[4],
                   "our_bio": p[5], "books": len(some)}
            if i == 0 and left:
                who["scans_on_no_card"] = left[:80]
            if n > 1:
                who["part"] = f"{i + 1} of {n}; other readers have the rest"
            cards.append((who, some))
    load = [0] * parts
    where = {}
    for c in sorted(cards, key=lambda c: -len(c[1])):
        i = load.index(min(load))
        load[i] += len(c[1])
        where[c[0]["author"]] = i + 1
    for who, books in cards:
        for side in "ab":
            d = out / f"{side}{where[who['author']]}"
            shown = [b[0] for b in books]
            random.Random(side + who["author"]).shuffle(shown)
            dump(d / f"{who['author']}.cards.jsonl", [who, *shown])
    key = {f"{who['author']}:{b[0]['id']}": {"work": b[1], "grade": b[2], "was_verified": b[3], "groups": b[4], "title": b[0]["title"]} for who, bs in cards for b in bs}
    (out / "key").mkdir(parents=True, exist_ok=True)
    (out / "key" / "key.json").write_text(json.dumps(key, ensure_ascii=False), encoding="utf-8")
    with (out / "held.tsv").open("w", encoding="utf-8") as f:
        with conn.cursor(name="held") as cur:
            cur.execute("""SELECT r.source || ':' || r.source_id, coalesce(left(x.work, 13), '-'), r.data->>'title', r.data->>'title_rom',
                     r.data->>'authors', r.data->>'translators', r.data->>'publisher', r.data->>'year'
                   FROM clean.record r LEFT JOIN (SELECT s.source, s.source_id, min(e.work_id::text) work FROM catalog.credit_source s
                     JOIN catalog.edition e ON e.id = s.edition_id GROUP BY 1, 2) x ON x.source = r.source AND x.source_id = r.source_id""")
            for r in cur:
                c = [re.sub(r"\s+", " ", str(v or "")) for v in r]
                if r[0] in renamed or r[1] in planted:
                    c[4] = json.dumps(renamed.get(r[0]) or planted[r[1]], ensure_ascii=False)
                f.write("\t".join([*c, fold(c[2]), fold(c[3]), fold(c[4] + " " + c[5]), skeleton(c[2]), skeleton(c[3]), skeleton(c[4] + " " + c[5])]) + "\n")
    print(f"{len(ids)} authors in {len(cards)} files, {sum(len(b) for _, b in cards)} cards ({len(plants)} planted), books per part {load}")


def find(folder: Path, titles: list[str], by: str | None, limit: int = 15) -> None:
    """Several titles in one call cost one reading of the list. An empty title with --by lists all by that name."""
    who, qs, hits = fold(by).split(), [fold(t) for t in titles], defaultdict(list)
    who_sk, qs_sk = skeleton(by).split(), [skeleton(t) for t in titles]
    for line in (folder / "held.tsv").open(encoding="utf-8"):
        c = line.rstrip("\n").split("\t")
        if who and not all(t in c[10] for t in who) and not all(t in c[13].split() for t in who_sk):
            continue
        for i, q in enumerate(qs):
            best = 0.9 if not q and who else 0.0
            for t in c[8:10]:
                if not t or not q:
                    continue
                if q in t or (len(t) > 5 and t in q):
                    best = max(best, 1.0 if q == t else 0.9)
                elif who:                       # near spellings only inside one writer's records: the whole list is too long
                    best = max(best, SequenceMatcher(None, q, t).ratio())
            k = qs_sk[i]        # across scripts by consonants: five or more, or the writer agrees
            if best < 0.8 and k and (len(k.replace(" ", "")) >= 5 or (who and len(k) >= 3)):
                if any(k == t or (len(k) > 7 and k in t) for t in c[11:13]):
                    best = 0.8
            if best >= 0.7:
                hits[i].append((best, c))
    for i, t in enumerate(titles):
        hits[i].sort(key=lambda h: -h[0])
        print(f"## {t or by}: {len(hits[i])} records (work '-' = we have the record, the catalog leaves it out)")
        for s, c in hits[i][:limit]:
            print(f"{s:.2f} | work {c[1]} | {c[2]} | {c[3]} | by {c[4]} | tr {c[5]} | {c[6]} | {c[7]} | {c[0]}")


def problems(folder: Path) -> list[str]:
    bad = []
    for cards in sorted(folder.glob("*.open.jsonl")):       # a third reader's folder
        who, ans = cards.name.split(".")[0], cards.with_name(cards.name.replace("open", "settled"))
        got = {g.get("id"): g for g in rows(ans)} if ans.exists() else {}
        for b in rows(cards)[1:]:
            g = got.get(b["id"], {})
            if g.get("verdict") not in VERDICTS or g.get("whose") not in WHOSE or not g.get("why") or set(g.get("proof") or ()) - PROOF \
                    or (g["verdict"] == "wrong" and not g.get("issues")) or (g["whose"] == "other" and not g.get("person")):
                bad.append(f"{who}: {b['id']} missing or incomplete")
    for cards in sorted(folder.glob("*.cards.jsonl")):
        who = cards.name.split(".")[0]
        want = {b["id"] for b in rows(cards)[1:]}
        ans, aut = folder / f"{who}.answers.jsonl", folder / f"{who}.author.json"
        if not ans.exists() or not aut.exists():
            bad.append(f"{who}: answers or author file missing")
            continue
        try:
            got = rows(ans)
            a = json.loads(aut.read_text(encoding="utf-8"))
        except ValueError as e:
            bad.append(f"{who}: not JSON ({e})")
            continue
        seen = Counter(g.get("id") for g in got)
        bad += [f"{who}: no answer for {i}" for i in want - set(seen)] + [f"{who}: unknown or repeated id {i}" for i, n in seen.items() if n > 1 or i not in want]
        for g in got:
            if g.get("verdict") not in VERDICTS or g.get("whose") not in WHOSE:
                bad.append(f"{who}: {g.get('id')} verdict/whose")
            if g.get("verdict") == "wrong" and not g.get("issues"):
                bad.append(f"{who}: {g.get('id')} wrong without an issue")
            if set(g.get("proof") or ()) - PROOF:
                bad.append(f"{who}: {g.get('id')} proof is one of {sorted(PROOF)}")
            if g.get("whose") == "other" and not g.get("person"):
                bad.append(f"{who}: {g.get('id')} other without a person")
        if a.get("identity") not in ("one person", "several people", "unclear") or "sources" not in a:
            bad.append(f"{who}: author file needs identity and sources")
    return bad


def settled(x: dict, y: dict, c: dict, confirmed: bool, groups=()) -> tuple[dict, dict, str]:
    """A third reader saw both answers: the pair that agrees with them counts, else the book stays open. Two against one,
    never one alone. A double the other two both named is kept."""
    pairs = [(z, c, outcome(z, c, confirmed, groups), rest) for z, rest in ((x, y), (y, x))]
    for z, c_, o, rest in sorted(pairs, key=lambda q: len(q[0].get("issues") or ()), reverse=True):
        if o not in ("look_closer", "unclear"):
            return z, {**c_, "same_as": sorted({*(c_.get("same_as") or ()), *(rest.get("same_as") or ())}), "third": True}, o
    return x, y, outcome(x, y, confirmed, groups)


MAIN = {"author", "role", "title", "translator", "editor", "mixed"}


def in_main(x: dict, y: dict) -> bool:
    """The two differ on whose book it is, or one of them faults the person, the role or the title: not a year or an original title alone."""
    return x["whose"] != y["whose"] and "other" in (x["whose"], y["whose"]) or any(i.get("prop") in MAIN for z in (x, y) for i in z.get("issues") or ())


def settle(out: Path, parts: int, main_only: bool = False) -> None:
    """The books the two readers judged differently, with both answers, for a third reader: c1, c2 … (brief, section 6).
    Books dealt before are not dealt again."""
    open_ = defaultdict(dict)
    for r in rows(out / "result" / "parked.jsonl"):
        if r["why"] in ("readers differ", "same fault, other words", "part of it agreed, the rest open",
                        "not theirs, but the readers differ on what is wrong", "first year after an edition we hold", "first year from memory only"):
            if not main_only or in_main(r["a"], r["b"]):
                open_[r["author"]][r["a"]["id"]] = r
    done = {(f.name.split(".")[0], x["id"]) for f in out.glob("c[0-9]*/*.open.jsonl") for x in rows(f) if "reader_1" in x}
    todo = []
    for who, items in sorted(open_.items()):
        cards = next(out.glob(f"a[0-9]*/{who}.cards.jsonl"))
        (first, *books) = rows(cards)
        books = [{**b, "reader_1": items[b["id"]]["a"], "reader_2": items[b["id"]]["b"]} for b in books if b["id"] in items and (who, b["id"]) not in done]
        if books:
            todo.append((who, first, books))
    size, start = Counter(), max((int(d.name[1:]) for d in out.glob("c[0-9]*")), default=0)
    for who, first, books in sorted(todo, key=lambda t: -len(t[2])):
        n = min(range(1, parts + 1), key=lambda i: size[i])
        size[n] += len(books)
        dump(out / f"c{start + n}" / f"{who}.open.jsonl", [first, *books])
    print({f"c{start + n}": v for n, v in sorted(size.items())})


def collect(out: Path) -> None:
    key = json.loads((out / "key" / "key.json").read_text(encoding="utf-8"))
    res, plants, per = [], Counter(), defaultdict(Counter)
    aside = out / "aside.txt"       # author ids whose two readers took different people for "this": their agreement is none
    aside = {x.split()[0] for x in aside.read_text(encoding="utf-8").splitlines() if x.strip()} if aside.exists() else set()
    for da in sorted(out.glob("a[0-9]*")):
        db = out / ("b" + da.name[1:])
        for fa in sorted(da.glob("*.answers.jsonl")):
            who = fa.name.split(".")[0]
            if problems(da) or problems(db):
                print(da.name[1:], who, "not finished: left out")
                continue
            b = {x["id"]: x for x in rows(db / fa.name)}
            third = {x["id"]: x for f in out.glob(f"c[0-9]*/{who}.settled.jsonl") for x in rows(f)}
            for x in rows(fa):
                k, y = key[f"{who}:{x['id']}"], b[x["id"]]
                if k["grade"] == "plant":
                    for side, z in (("a", x), ("b", y)):
                        plants[(da.name[1:] + side, "caught" if z["whose"] == "other" or z["verdict"] == "wrong" else
                                "unsure" if z["whose"] == "unclear" or z["verdict"] == "unknown" else
                                "passed, said to know nothing" if "sources only" in z.get("why", "").lower() else "MISSED")] += 1
                    continue
                o = outcome(x, y, k["grade"] == "confirmed", k.get("groups", ()))
                if y["id"] in third:
                    x, y, o = settled(x, y, third[y["id"]], k["grade"] == "confirmed", k.get("groups", ()))
                if who in aside:
                    o = "unclear"
                per[who][o] += 1
                res.append({"author": who, "work": k["work"], "title": k["title"], "outcome": o, "grade": k["grade"],
                            "was_verified": k["was_verified"], "a": x, "b": y})
    dump(out / "result" / "books.jsonl", res)
    for who in per:     # to be read: is "this" the same person for both?
        f = [json.loads(next(out.glob(f"{x}[0-9]*/{who}.author.json")).read_text(encoding="utf-8")) for x in "ab"]
        if who not in aside and any(g["identity"] != "one person" for g in f):
            print("SAME PERSON?", who, *(f"\n   {x}: {g.get('full_name')}, {g.get('born')} | {str(g.get('notes'))[:260]}" for x, g in zip("AB", f)))
    print("planted books:", {" ".join(k): v for k, v in sorted(plants.items())})
    for who, c in per.items():
        print(who, dict(c))
    print("all", dict(sum(per.values(), Counter())))
    print("verified before, not now:", Counter(r["outcome"] for r in res if r["was_verified"] and r["outcome"] != "verified"))


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("export"); s.add_argument("--out", type=Path, required=True); s.add_argument("--authors", type=Path, required=True); s.add_argument("--parts", type=int, default=4)  # noqa: E702
    s = sub.add_parser("find"); s.add_argument("dir", type=Path); s.add_argument("titles", nargs="+"); s.add_argument("--by"); s.add_argument("--limit", type=int, default=15)  # noqa: E702
    s = sub.add_parser("check"); s.add_argument("dir", type=Path)  # noqa: E702
    s = sub.add_parser("collect"); s.add_argument("dir", type=Path)  # noqa: E702
    s = sub.add_parser("settle"); s.add_argument("dir", type=Path); s.add_argument("--parts", type=int, default=3); s.add_argument("--main", action="store_true", help="leave out books disputed on a year alone")  # noqa: E702
    a = ap.parse_args()
    if a.cmd == "export":
        export(a.out, a.authors, a.parts)
    elif a.cmd == "find":
        find(a.dir, a.titles, a.by, a.limit)
    elif a.cmd == "check":
        bad = problems(a.dir)
        print("\n".join(bad[:40]) or "0 problems")
        sys.exit(1 if bad else 0)
    elif a.cmd == "settle":
        settle(a.dir, a.parts, a.main)
    else:
        collect(a.dir)


if __name__ == "__main__":
    main()
