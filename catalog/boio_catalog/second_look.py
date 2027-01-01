"""The second look at what a wide reading flagged (docs/catalog/work-plan.md): a fresh reader checks each flag, and what holds becomes lines for `desk apply`.

    python -m boio_catalog.second_look deal OUT ROUND [ROUND …] --parts N    ROUND: folders of recorded wide readings
    python -m boio_catalog.second_look deal OUT --faults 200 --parts N        the known faults of the register (`progress list wrong`), most read first
    python -m boio_catalog.second_look decide OUT                            → OUT/apply.jsonl, OUT/parked.tsv; reads the database only
    python -m boio_catalog.second_look record OUT                            who looked, with which answer → ref.book_check

The flag is shown, so the reader could simply nod: one in twelve is made up, on a verified book. A part that lets those pass is read again.
"""
from __future__ import annotations

import argparse
import json
import random
import re
from collections import Counter, defaultdict
from pathlib import Path

from .desk import LEFT_OUT, TYPES
from .progress import LEVELS, cards_of, connect_
from .series_titles import parse_title
from .text import is_bangla, is_publishers_choice
from .verify import fold

LIST = {"author": "authors", "translator": "translators", "editor": "editors"}
FAKE_EVERY = 12
SILENT = "lines without an answer"
FAKES = ("W not this writer's book: the subject does not fit", "X exam guide", "R this person is its translator, not the author", "T the title is misspelt")
NEED = {"NO": 0, "P": 1, "T": 1, "D": 1, "DROP": 1, "ROLE": 3, "ADD": 2, "X": 1, "N": 1, "O": 1, "Y": 1}
FAULT = {"first_year": "Y first year", "role": "R", "translator": "R", "editor": "R", "author": "W", "whose": "W", "title": "T", "orig_title": "O original title",
         "orig_lang": "O original language", "orig_language": "O original language", "foreign": "F", "T": "T should be", "ADD": "R missing", "DROP": "R not theirs:", "ROLE": "R", "O": "O original", "no_book": "X"}


def known(conn, n: int, also: list[str]) -> dict[str, list[str]]:
    """What readers found and nobody mended: book → what they said; also: books with only half of it mended. Mixed records and doubles are other jobs (`pairs`)."""
    conn.execute(LEVELS)
    out = {}
    for w, year, checks, rounds in conn.execute("""SELECT l.id::text, (SELECT first_year FROM catalog.work w WHERE w.id = l.id), (SELECT jsonb_agg(b.issues) FROM ref.book_check b WHERE b.work_id = l.id AND b.revoked_at IS NULL AND b.verdict = 'wrong'),
            (SELECT jsonb_agg(jsonb_build_array(r.a, r.b) ORDER BY r.checked_at DESC) FROM ref.work_round r WHERE r.work_id = l.id) FROM lvl l
            WHERE l.level = 'wrong' OR l.id = ANY(%s::uuid[]) ORDER BY l.id = ANY(%s::uuid[]) DESC, l.pop DESC, l.id""", (also, also)):
        issues = [i for c in checks or [] for i in c or []] + [i for x in (rounds or [])[:1] for a in x for i in (a or {}).get("issues") or []]
        said = [f"{FAULT[i['prop']]} {i.get('problem') or ''}" + (f" → {i['should_be']}" if i.get("should_be") else "") for i in issues if i.get("prop") in FAULT]
        if said:
            out[w] = [*dict.fromkeys(said), f"(first year shown now: {year or 'none'})"]
        if len(out) == n:
            break
    return out


def deal(out: Path, rounds: list[Path], parts: int, faults: int = 0, also: list[str] = ()) -> None:
    if (out / "cards.jsonl").exists():
        raise SystemExit(f"{out} is dealt already")
    conn, rnd, flags, pair = connect_(), random.Random(11), defaultdict(list), {}
    for r in rounds:
        num = {c["n"]: c["id"] for c in map(json.loads, (r / "cards.jsonl").read_text(encoding="utf-8").splitlines()) if "plant" not in c}
        text = (r / "found.tsv").read_text(encoding="utf-8")
        for x in text.splitlines():
            wid, _t, _p, code, why = x.split("\t", 4)
            m = re.match(r"\s*(\d+)", why) if code == "D" else None
            if code == "D" and m and (o := num.get(int(m[1]))) and o != wid:
                pair[wid] = o
            elif code != "D":
                flags[wid].append(f"{code} {why}")
    if faults:
        flags |= known(conn, faults, list(also))
    done = set() if faults else {w for (w,) in conn.execute("SELECT work_id::text FROM ref.book_check WHERE tag LIKE 'second:%' AND revoked_at IS NULL")}
    ids = [w for w in {**flags, **pair} if w not in done]
    fakes = [w for (w,) in conn.execute("""SELECT v.work_id::text FROM ref.book_verified v JOIN catalog.work w ON w.id = v.work_id AND w.visibility = 'listed'
        WHERE v.popularity >= 2 ORDER BY md5(v.work_id::text || %s) LIMIT %s""", (out.name, len(ids) // FAKE_EVERY))]
    cards = cards_of(conn, [*ids, *fakes, *pair.values()])
    order, taken = [], set()
    for w in sorted((i for i in ids if i in cards), key=lambda i: (cards[i]["who"] or "", cards[i]["title"])):
        if w not in taken:   # the two halves of a pair stand together
            taken.add(w)
            order.append(w)
            if (o := pair.get(w)) in cards and o not in taken:
                taken.add(o)
                order.append(o)
    for w in fakes:
        if w not in taken and w in cards:
            order.insert(rnd.randrange(len(order) + 1), w)
            taken.add(w)
    at, rows = {w: n for n, w in enumerate(order, 1)}, []
    size = -(-len(order) // parts)
    text = defaultdict(list)
    for w in order:
        c, n = cards[w], at[w]
        part = min(parts, (n - 1) // size + 1)
        fake = w in fakes
        said = [rnd.choice(FAKES)] if fake else flags.get(w, []) + ([f"D the same book as {at[pair[w]]}: {cards[pair[w]]['title']}"] if pair.get(w) in at else [])
        rows.append({"n": n, "part": part, "id": w, "pid": c["pid"], "who": c["who"], "title": c["title"], "people": c["people"], "fake": fake, "said": said})
        text[part].append("\t".join([str(n), c["title"] + (f" [{c['orig']}]" if c["orig"] and c["orig"] != c["title"] else ""), "; ".join(c["people"]) or "-",
                                     "; ".join(c["prints"][:4]) or "-", "+".join(c["src"]) or "-", " / ".join(said) or "(the other half of a pair)"]))
    for p, t in text.items():
        (out / f"r{p}").mkdir(parents=True, exist_ok=True)
        (out / f"r{p}" / "cards.txt").write_text("\n".join(t) + "\n", encoding="utf-8", newline="\n")
    (out / "cards.jsonl").write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows), encoding="utf-8", newline="\n")
    with conn.cursor() as cur:      # "in hand" in the overview until it is recorded: s8 to s11 were answered, carried out and never written down
        cur.executemany("INSERT INTO ref.work_claim (work_id, round) VALUES (%s, %s) ON CONFLICT DO NOTHING", [(r["id"], f"second:{out.name}") for r in rows if not r["fake"]])
    conn.commit()
    print(f"{len(rows)} lines, {sum(r['fake'] for r in rows)} made-up flags, {len(done & ({*flags, *pair}))} looked at before, parts {[len(t) for t in text.values()]}")


NO_BOOK = {"guide": "study", "textbook": "study"}   # what older rounds called them: school books among them are sorted again (D-121)


def answers(out: Path) -> tuple[dict[int, dict], dict[int, list[list[str]]], list[str]]:
    cards = {c["n"]: c for c in map(json.loads, (out / "cards.jsonl").read_text(encoding="utf-8").splitlines())}
    said, bad = defaultdict(list), []
    for p in sorted({c["part"] for c in cards.values()}):
        f = out / f"r{p}" / "out.tsv"
        for x in f.read_text(encoding="utf-8").splitlines() if f.exists() else []:
            z = [y.strip() for y in x.split("\t")]
            if not x.strip():
                continue
            if len(z) < 2 or not z[0].isdigit() or z[1] not in NEED or cards.get(int(z[0]), {}).get("part") != p or len([y for y in z[2:] if y]) < NEED[z[1]]:
                bad.append(f"r{p}: {x[:90]}")
            else:
                said[int(z[0])].append(z[1:])
    paired = {int(a[1]) for answers in said.values() for a in answers if a[0] == "D" and a[1].isdigit()}  # a pair is said once
    for p in sorted({c["part"] for c in cards.values()}):
        silent = [n for n, c in cards.items() if c["part"] == p and n not in said and n not in paired and c["said"]]
        if silent:
            bad.append(f"r{p}: {len(silent)} {SILENT}: {silent[:12]}")
    return cards, said, bad


def lines_of(c: dict, ans: list[list[str]], cards: dict[int, dict], recs: list[tuple], data: dict) -> tuple[list[dict], list[str]]:
    """(correction lines, reasons to park) for one book. recs: (person, role, source, source id, name as written there, name shown)."""
    out, park = [], []
    why = " / ".join(c["said"])
    refs = sorted({(s, i) for _p, _r, s, i, *_ in recs})
    data = {r: {k: list(v) if isinstance(v, list) else v for k, v in data.get(r, {}).items()} for r in refs}   # as it stands after each line below

    def patch(s, i, op, field, value) -> None:
        out.append({"action": "patch", "source": s, "source_id": i, "op": op, "field": field, "value": value})
        if field in LIST.values():
            data[(s, i)][field] = value if op == "set" else [n for n in data[(s, i)].get(field) or [] if n != value]

    title_of = {r: d.get("title") for r, d in data.items()}
    for code, *v in ans:
        arg = v[0] if v else ""
        if code == "T":
            if fold(arg) == fold(c["title"]) and arg == c["title"]:
                park.append("the title is the same")
                continue
            if re.search(r"\d", c["title"]) and not re.search(r"\d", arg) and (not is_bangla(c["title"]) or parse_title(c["title"]).vol_key != parse_title(arg).vol_key):
                park.append(f"the title would lose its number in the series: {arg}")
                continue
            at = [r for r in refs if fold(title_of[r]) == fold(c["title"])]
            for s, i in at:
                patch(s, i, "set", "title", arg)
            if not at:
                out.append({"action": "set", "entity_type": "work", "id": c["id"], "field": "title", "value": arg})
        elif code == "D":
            o = cards.get(int(arg)) if arg.isdigit() else None
            if not o or o["id"] == c["id"]:
                park.append(f"double of an unknown line {arg}")
            elif parse_title(o["title"]).vol_key != parse_title(c["title"]).vol_key:
                park.append("doubles with different volumes")
            elif is_publishers_choice(o["title"]) or is_publishers_choice(c["title"]):
                park.append("doubles that are selections")
            else:
                keep, drop = sorted((o, c), key=lambda x: (not is_bangla(x["title"]), x["n"]))
                out.append({"action": "merge_work", "from": drop["id"], "into": keep["id"]})
        elif code in ("DROP", "ROLE"):
            hit = [r for r in recs if fold(r[4]) == fold(arg) or fold(r[5]) == fold(arg)]
            if not hit:
                park.append(f"no record credits {arg}")
                continue
            if code == "ROLE" and v[2] not in LIST:
                park.append(f"role {v[2]}")
                continue
            for _p, role, s, i, name, _shown in hit:
                if code == "ROLE" and role == v[2] or role not in LIST:
                    continue
                patch(s, i, "drop", LIST[role], name)
                if code == "ROLE":
                    have = data.get((s, i), {}).get(LIST[v[2]]) or []
                    if name not in have:
                        patch(s, i, "set", LIST[v[2]], [*have, name])
        elif code == "ADD":
            if v[1] not in LIST:
                park.append(f"role {v[1]}")
                continue
            for s, i in refs:
                have = data[(s, i)].get(LIST[v[1]]) or []
                if fold(arg) not in {fold(n) for n in have}:
                    patch(s, i, "set", LIST[v[1]], [*have, arg])
        elif code == "X":
            kind = NO_BOOK.get(arg, arg)
            if kind in LEFT_OUT:
                out.append({"action": "leave_out", "id": c["id"], "why": kind})
            elif kind in TYPES and kind != "book":
                out.append({"action": "type", "id": c["id"], "type": kind})
            else:
                park.append(f"not a book for us: {arg}")
        elif code == "O":
            out.append({"action": "set", "entity_type": "work", "id": c["id"], "field": "orig_title", "value": arg})
            if len(v) > 1 and re.fullmatch(r"[a-z]{2,3}", v[1]):
                out.append({"action": "set", "entity_type": "work", "id": c["id"], "field": "orig_lang", "value": v[1]})
        elif code == "Y":
            if re.fullmatch(r"\d{3,4}|-", arg):
                out.append({"action": "set", "entity_type": "work", "id": c["id"], "field": "first_year", "value": None if arg == "-" else int(arg)})
            else:
                park.append(f"first year: {arg}")
        elif code == "P":
            park.append(arg)
    return [{**x, "reason": f"wide reading: {why}; second look: {'; '.join(' '.join(a) for a in ans)}"[:400], "confidence": "high", "pattern": "wide-reading"} for x in out], park


def as_written(conn, names: list[str]) -> dict[str, str]:
    """name → the same person's name as the records write it. A page's Bangla name can be for show only: "ওয়াল্ট হুইটম্যান" as a credit
    made a second Whitman beside the one the records call "Walt Whitman". A name several pages carry: the page with most books."""
    out = {}
    for shown, name, _n in conn.execute("""SELECT q.x, s.name, count(DISTINCT s.edition_id) n FROM unnest(%s::text[]) q(x)
            JOIN catalog.person p ON p.name_bn = q.x OR p.name_rom = q.x JOIN catalog.credit_source s ON s.person_id = p.id
            GROUP BY 1, 2 ORDER BY 1, (s.name = q.x) DESC, 3 DESC, 2""", (names,)):
        out.setdefault(shown, name)
    return out


def decide(out: Path) -> bool:
    cards, said, bad = answers(out)
    for b in bad[:30]:
        print("PROBLEM", b)
    for p in sorted({c["part"] for c in cards.values()}):
        f = [n for n, c in cards.items() if c["part"] == p and c["fake"]]
        print(f"r{p}: made-up flags refused {sum(any(a[0] in ('NO', 'P') for a in said[n]) for n in f)} of {len(f)}")
    conn = connect_()
    ids = [c["id"] for c in cards.values()]
    recs = defaultdict(list)
    for w, *r in conn.execute("""SELECT DISTINCT e.work_id::text, s.person_id::text, s.role, s.source, s.source_id, s.name, coalesce(p.name_bn, p.name_rom)
            FROM catalog.credit_source s JOIN catalog.edition e ON e.id = s.edition_id JOIN catalog.person p ON p.id = s.person_id WHERE e.work_id = ANY(%s::uuid[])""", (ids,)):
        recs[w].append(tuple(r))
    keys = sorted({(r[2], r[3]) for v in recs.values() for r in v})
    data = {(s, i): d for s, i, d in conn.execute("SELECT r.source, r.source_id, r.data FROM clean.record r JOIN unnest(%s::text[], %s::text[]) q(s, i) ON r.source = q.s AND r.source_id = q.i",
                                                  ([k[0] for k in keys], [k[1] for k in keys]))}
    added = sorted({a[1] for c in cards.values() if not c["fake"] for a in said[c["n"]] if a[0] == "ADD"})
    written = as_written(conn, added)
    for x in added:
        if x not in written:
            print("NEW NAME", x, "- a page of their own under another spelling? Then write that spelling in out.tsv")
    for rows in said.values():
        for a in rows:
            if a[0] == "ADD":
                a[1] = written.get(a[1], a[1])
    todo, parked, split, n = [], [], defaultdict(list), Counter()
    for c in cards.values():
        if c["fake"]:
            continue
        got, park = lines_of(c, said[c["n"]], cards, recs[c["id"]], data)
        todo += got
        parked += [(c, w) for w in park]
        n["held up" if got or any(a[0] == "N" for a in said[c["n"]]) else "parked" if park else "nothing wrong" if said[c["n"]] else "no answer"] += 1
        for a in said[c["n"]]:
            if a[0] == "N" and c["pid"]:
                split[(c["pid"], re.sub(r"[^a-z0-9]+", "-", a[1].lower()).strip("-")[:24].strip("-") or "namesake")].append(c)
    for (pid, label), cs in split.items():
        todo.append({"action": "split_person", "person": pid, "works": sorted({c["id"] for c in cs}), "label": label, "confidence": "high", "pattern": "wide-reading",
                     "reason": f"two readers: not {cs[0]['who']} of this page but another person ({label})"})
    seen, lines = set(), []
    for x in todo:
        k = json.dumps({a: b for a, b in x.items() if a != "reason"}, sort_keys=True)
        if k not in seen:
            seen.add(k)
            lines.append(x)
    (out / "apply.jsonl").write_text("".join(json.dumps(x, ensure_ascii=False) + "\n" for x in lines), encoding="utf-8", newline="\n")
    (out / "parked.tsv").write_text("".join(f"{c['id']}\t{c['title']}\t{'; '.join(c['people'])}\t{w}\n" for c, w in parked), encoding="utf-8", newline="\n")
    print(dict(n), "|", len(lines), "lines:", dict(Counter(x["action"] + (":" + x["field"] if "field" in x else "") for x in lines)), "|", len(parked), "parked")
    return not bad


def record(out: Path) -> None:
    """What was answered is written down; a line without an answer stays open. Only lines that cannot be read stop it."""
    cards, said, bad = answers(out)
    for b in bad:
        print("PROBLEM", b)
    if any(SILENT not in b for b in bad):
        raise SystemExit("not recorded: the answers have problems")
    conn, tag = connect_(), f"second:{out.name}"
    rows = [(c["id"], f"ai:{tag}:r{c['part']}", f"s:{tag}", "ok" if {a[0] for a in said[c["n"]]} <= {"NO"} else "unknown" if {a[0] for a in said[c["n"]]} <= {"NO", "P"} else "wrong",
             json.dumps([{"prop": a[0], "problem": " ".join(a[1:])} for a in said[c["n"]] if a[0] != "NO"], ensure_ascii=False), tag)
            for c in cards.values() if not c["fake"] and said[c["n"]]]
    with conn.cursor() as cur:
        cur.executemany("INSERT INTO ref.book_check (work_id, reader, seen, verdict, issues, tag) VALUES (%s, %s, %s, %s, %s, %s) ON CONFLICT (work_id, reader, seen) DO NOTHING", rows)
    conn.execute("DELETE FROM ref.work_claim WHERE round = %s", (tag,))
    conn.commit()
    print(f"recorded {len(rows)}: {dict(Counter(r[3] for r in rows))}")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cmd", choices=("deal", "decide", "record"))
    ap.add_argument("out", type=Path)
    ap.add_argument("rounds", nargs="*", type=Path)
    ap.add_argument("--parts", type=int, default=1)
    ap.add_argument("--faults", type=int, default=0, help="deal: this many known faults instead of rounds")
    ap.add_argument("--also", type=Path, help="deal --faults: a file of book ids to take first, whatever their level")
    a = ap.parse_args()
    if a.cmd == "deal":
        deal(a.out, a.rounds if a.rounds or a.faults else ap.error("deal needs the rounds, or --faults"), a.parts, a.faults,
             a.also.read_text(encoding="utf-8").split() if a.also else ())
    else:
        (decide if a.cmd == "decide" else record)(a.out)


if __name__ == "__main__":
    main()
