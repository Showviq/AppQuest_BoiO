"""Trilogies, series and what a collection holds, from a reader's knowledge (docs/catalog/series.md "Series read by a reader").

    python -m boio_catalog.series_look deal OUT [--lines 1400] [--pop 0] [--after EARLIER …]   lists of writers no earlier round read → OUT/rN/cards.txt
    python -m boio_catalog.series_look check OUT --parts N                  the proposals for a second reader → OUT/cN/cards.txt
    python -m boio_catalog.series_look decide OUT                           → OUT/apply.jsonl for `desk apply`, OUT/parked.tsv

Titles cannot tell that প্রথম প্রতিশ্রুতি, সুবর্ণলতা and বকুলকথা are one story. A reader names it, a second one who did not see
who said it agrees or not; one proposal in ten is spoilt on purpose (a book too many, or a wrong order).
New imports have no readers yet and few subjects, so neither may keep a foreign writer out: Bridgerton was missed that way (2026-12-30).
"""
from __future__ import annotations

import argparse
import json
import random
import re
from collections import defaultdict
from pathlib import Path

from .progress import connect_
from .ref import title_key

FAKE_EVERY = 10
BOOKS = """
SELECT DISTINCT ON (w.id) w.id::text, w.title, w.orig_title, w.first_year, w.kind, p.id::text, coalesce(p.name_bn, p.name_rom), coalesce(b.popularity, 0),
       (SELECT string_agg(s.title || coalesce(' ' || nullif(se.position, ''), ''), '; ') FROM catalog.series_entry se JOIN catalog.series s ON s.id = se.series_id WHERE se.work_id = w.id),
       EXISTS (SELECT 1 FROM catalog.work_content c WHERE c.work_id = w.id), w.orig_lang
FROM catalog.work w JOIN catalog.edition e ON e.work_id = w.id JOIN catalog.contribution c ON c.edition_id = e.id AND c.role = 'author'
JOIN catalog.person p ON p.id = c.person_id LEFT JOIN serving.book_search b ON b.work_id = w.id
WHERE w.visibility = 'listed' AND w.kind <> 'part' ORDER BY w.id, c.position, p.id"""
STORY = r"(fiction|novel|stories|drama|plays|theater|উপন্যাস|গল্প|থ্রিলার|গোয়েন্দা|নাটক|কল্পকাহিনি)"


def dealt_to(bs: list, story: set, pop: float) -> bool:
    """Is this writer worth a reader's time? bs: rows of BOOKS."""
    if len(bs) < 3 or max(b[7] for b in bs) < pop:
        return False
    return (sum((b[10] or "bn") != "bn" for b in bs) * 2 >= len(bs) or sum(b[0] in story for b in bs) >= 2 or any(b[4] == "collection" for b in bs))


def deal(out: Path, lines: int, pop: float, after: list[Path] = []) -> None:
    if (out / "cards.jsonl").exists():
        raise SystemExit(f"{out} is dealt already")
    conn, by = connect_(), defaultdict(list)
    story = {w for w, in conn.execute("SELECT DISTINCT work_id::text FROM catalog.subject WHERE subject ~* %s AND subject !~* 'nonfiction'", (STORY,))}
    for r in conn.execute(BOOKS):
        by[r[5]].append(r)
    read = {json.loads(x)["pid"] for d in after for f in d.rglob("cards.jsonl") for x in f.read_text(encoding="utf-8").splitlines()}
    who = [p for p, bs in by.items() if p not in read and dealt_to(bs, story, pop)]
    who.sort(key=lambda p: -sum(b[7] for b in by[p]))
    rows, part, held, text, n = [], 1, 0, defaultdict(list), 0
    for p in who:
        bs = sorted(by[p], key=lambda b: (b[4] == "collection", b[3] or 9999, b[1]))
        if held and held + len(bs) > lines:
            part, held = part + 1, 0
        held += len(bs) + 1
        text[part].append(f"@ {bs[0][6]}")
        for w, t, o, y, k, _p, name, _pop, ser, has, _lang in bs:
            n += 1
            rows.append({"n": n, "part": part, "id": w, "title": t, "who": name, "pid": p, "kind": k, "series": ser, "has": has})
            text[part].append(f"{n}\t{t}" + (f" [{o}]" if o and o != t else "") + f"\t{y or ''}\t" + ("C" if k == "collection" and not has else "") + (f"\t{{{ser}}}" if ser else ""))
    for i, t in text.items():
        (out / f"r{i}").mkdir(parents=True, exist_ok=True)
        (out / f"r{i}" / "cards.txt").write_text("\n".join(t) + "\n", encoding="utf-8", newline="\n")
    (out / "cards.jsonl").write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows), encoding="utf-8", newline="\n")
    print(f"{n} books, {len(who)} writers, {len(text)} parts of {[len(t) for t in text.values()]} lines")


def said(out: Path) -> tuple[dict[int, dict], list[dict], list[str]]:
    """→ (cards, proposals, problems). A proposal: {kind S|H, part, name | n, items: [(n | None, pos | title)]}"""
    cards = {c["n"]: c for c in map(json.loads, (out / "cards.jsonl").read_text(encoding="utf-8").splitlines())}
    props, bad = [], []
    for i in sorted({c["part"] for c in cards.values()}):
        f = out / f"r{i}" / "out.tsv"
        if not f.exists() or not re.search(r"^END\s*$", f.read_text(encoding="utf-8"), re.M):
            bad.append(f"r{i}: no out.tsv that ends with END")
            continue
        for x in f.read_text(encoding="utf-8").splitlines():
            z = [y.strip() for y in x.split("\t") if y.strip()]
            if not z or z == ["END"]:
                continue
            here = lambda s: s.isdigit() and int(s) in cards and cards[int(s)]["part"] == i
            if z[0] == "S" and len(z) == 3:
                its = [y.strip().split("=", 1) for y in z[2].split(",") if y.strip()]
                if len(its) >= 2 and all(here(a[0].strip()) and (len(a) == 1 or re.fullmatch(r"\d+(\.\d+)?", a[1].strip())) for a in its):
                    props.append({"kind": "S", "part": i, "name": z[1], "items": [(int(a[0]), float(a[1]) if len(a) > 1 else None) for a in its]})
                    continue
            if z[0] == "H" and len(z) == 3 and here(z[1]):
                its = [y.strip() for y in z[2].split("|") if y.strip()]
                items = [(int(y), None) if here(y) else (None, y) for y in its]
                if len(items) >= 2 and sum(a is not None for a, _ in items) >= 1 and not any(y.isdigit() and not here(y) for y in its):
                    props.append({"kind": "H", "part": i, "n": int(z[1]), "items": items})
                    continue
            bad.append(f"r{i}: {x[:110]}")
    return cards, props, bad


def show(p: dict, cards: dict[int, dict]) -> str:
    name = lambda n: f"{cards[n]['title']}"
    if p["kind"] == "S":
        its = sorted(p["items"], key=lambda a: (a[1] is None, a[1] or 0))
        return f"SERIES {p['name']} ({cards[its[0][0]]['who']}): " + " | ".join((f"{q:g}. " if q else "· ") + name(n) + (" (collection)" if cards[n]["kind"] == "collection" else "") for n, q in its)
    return f"HOLDS {name(p['n'])} ({cards[p['n']]['who']}): " + " | ".join(name(n) if n else f"{t}*" for n, t in p["items"])


def spoil(p: dict, cards: dict[int, dict], rnd) -> dict:
    """The same proposal made wrong: another book of the writer in it, or two numbers changed."""
    q = json.loads(json.dumps(p))
    in_it = {n for n, _ in p["items"]} | {p.get("n")}
    first = next(n for n, _ in p["items"] if n)
    others = [n for n, c in cards.items() if c["pid"] == cards[first]["pid"] and n not in in_it and not c["series"] and c["kind"] == "single"]
    if others:
        i = rnd.randrange(len(q["items"]))
        q["items"][i][0], q["items"][i][1] = rnd.choice(others), q["items"][i][1] if p["kind"] == "S" else None
    elif p["kind"] == "S" and len({x for _, x in p["items"]}) > 1:
        q["items"][0][1], q["items"][-1][1] = q["items"][-1][1], q["items"][0][1]
    else:
        return {}
    return q


def check(out: Path, parts: int) -> None:
    cards, props, bad = said(out)
    for b in bad:
        print("PROBLEM", b)
    rnd = random.Random(7)
    asked = [{**p, "fake": False} for p in props]
    for p in rnd.sample(props, max(1, len(props) // FAKE_EVERY)):
        if q := spoil(p, cards, rnd):
            asked.append({**q, "fake": True})
    rnd.shuffle(asked)
    size = -(-len(asked) // parts)
    for i in range(parts):
        (out / f"c{i + 1}").mkdir(exist_ok=True)
        (out / f"c{i + 1}" / "cards.txt").write_text("".join(f"{k + 1}\t{show(p, cards)}\n" for k, p in enumerate(asked) if k // size == i), encoding="utf-8", newline="\n")
    (out / "asked.jsonl").write_text("".join(json.dumps(p, ensure_ascii=False) + "\n" for p in asked), encoding="utf-8", newline="\n")
    print(f"{len(props)} proposals ({sum(p['kind'] == 'S' for p in props)} series, {sum(p['kind'] == 'H' for p in props)} collections), {len(asked) - len(props)} spoilt")


def same_name(s: str) -> str:
    return title_key(re.sub(r"(?i)^the |\b(series|trilogy|সিরিজ|ট্রিলজি)\b", "", s).strip())


def known(conn) -> tuple[dict, set]:
    """→ ({(writer, name): series}, the books that stand in a series)"""
    rows = conn.execute("""SELECT DISTINCT s.id::text, s.title, c.person_id::text FROM catalog.series s JOIN catalog.series_entry se ON se.series_id = s.id
        JOIN catalog.edition e ON e.work_id = se.work_id JOIN catalog.contribution c ON c.edition_id = e.id AND c.role = 'author'""").fetchall()
    return {(p, same_name(t)): s for s, t, p in rows}, {w for w, in conn.execute("SELECT DISTINCT work_id::text FROM catalog.series_entry")}


def decide(out: Path, series: dict = {}, standing: set = frozenset()) -> None:
    cards, _, _ = said(out)
    asked = [json.loads(x) for x in (out / "asked.jsonl").read_text(encoding="utf-8").splitlines()]
    said_, bad, lines, park, stat = {}, [], [], [], defaultdict(int)
    for f in sorted(out.glob("c*/out.tsv")):
        got = [0, 0]
        for x in f.read_text(encoding="utf-8").splitlines():
            z = x.split("\t")
            if len(z) >= 2 and z[0].strip().isdigit() and z[1].strip() in ("YES", "NO", "P"):
                said_[int(z[0])] = (z[1].strip(), " ".join(z[2:]).strip())
        for k in [int(y.split("\t")[0]) for y in (f.parent / "cards.txt").read_text(encoding="utf-8").splitlines()]:
            if asked[k - 1]["fake"]:
                got[0] += said_.get(k, ("",))[0] in ("NO", "P")
                got[1] += 1
        print(f"{f.parent.name}: spoilt ones refused {got[0]} of {got[1]}")
    placed: dict[int, str] = {}
    new: dict[str, dict] = {}   # one series under two writers' names (Asterix) is one
    for k, p in enumerate(asked, 1):
        if p["fake"]:
            continue
        v, why = said_.get(k, ("-", "no answer"))
        if v != "YES":
            stat["not agreed"] += 1
            park.append(f"{show(p, cards)}\t{v} {why}")
            continue
        reason = "named by one reader, agreed by a second"
        if p["kind"] == "S":
            if any(n in placed for n, _ in p["items"]):
                park.append(f"{show(p, cards)}\ta book in two proposals: {', '.join({placed[n] for n, _ in p['items'] if n in placed})}")
                stat["in two proposals"] += 1
                continue
            free = [(n, pos) for n, pos in p["items"] if cards[n]["id"] not in standing]
            old = next((s for n, _ in p["items"] if (s := series.get((cards[n]["pid"], same_name(p["name"]))))), None)
            if not old and len(free) < len(p["items"]):
                park.append(f"{show(p, cards)}\ta book is in another series already")
                stat["in another series"] += 1
                continue
            stat["joined" if old else "series"] += 1
            placed |= {n: p["name"] for n, _ in p["items"]}
            if old:
                lines += [{"action": "series_add", "series": old, "work": cards[n]["id"], "pos": pos, "reason": reason} for n, pos in free]
                continue
            if (k := same_name(p["name"])) not in new:
                new[k] = {"action": "series_new", "title": p["name"], "works": [], "pos": [], "reason": reason}
                lines.append(new[k])
            its = sorted([*zip(new[k]["works"], new[k]["pos"]), *((cards[n]["id"], pos) for n, pos in free)], key=lambda a: (a[1] is None, a[1] or 0))
            new[k] |= {"works": [w for w, _ in its], "pos": [pos for _, pos in its]}
        else:
            stat["collections"] += 1
            items = [{"title": cards[n]["title"] if n else t, "work": cards[n]["id"] if n else None} for n, t in p["items"]]
            lines.append({"action": "holds", "work": cards[p["n"]]["id"], "items": items, "reason": reason})
    (out / "apply.jsonl").write_text("".join(json.dumps(x, ensure_ascii=False) + "\n" for x in lines), encoding="utf-8", newline="\n")
    (out / "parked.tsv").write_text("\n".join(park) + "\n", encoding="utf-8", newline="\n")
    print(dict(stat), f"{len(lines)} lines, {len(park)} parked")


def main() -> None:
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("cmd", choices=("deal", "check", "decide"))
    a.add_argument("out", type=Path)
    a.add_argument("--lines", type=int, default=1400)
    a.add_argument("--pop", type=float, default=0)
    a.add_argument("--after", type=Path, nargs="*", default=[], help="folders of earlier rounds: their writers are not dealt again")
    a.add_argument("--parts", type=int, default=2)
    o = a.parse_args()
    if o.cmd == "deal":
        deal(o.out, o.lines, o.pop, o.after)
    elif o.cmd == "check":
        check(o.out, o.parts)
    else:
        decide(o.out, *known(connect_()))


if __name__ == "__main__":
    main()
