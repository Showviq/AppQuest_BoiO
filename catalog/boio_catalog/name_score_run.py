"""Near-misspelt names: a read-only report on which people may be one person (name_score.py has the method).

    python -m boio_catalog name-score people              today's people → people.pkl
    python -m boio_catalog name-score pairs               near pairs with their signals → pairs.pkl
    python -m boio_catalog name-score past                past decisions, measured as the people stood before the join → past.pkl
    python -m boio_catalog name-score sample              random near pairs for two blind readers → read/…
    python -m boio_catalog name-score train               learn, test on unseen people, route every pair → model.json
    python -m boio_catalog name-score check               every pair it would join, and namesakes, for the two readers → check/…
    python -m boio_catalog name-score report              counts, error rates, namesakes, 50 examples → report.json, examples.md

    python -m boio_catalog name-score queue --at 0.7      the reading queue as groups, cut into parts → queue/…
    python -m boio_catalog name-score collect             both readers' answers, web checks → ready, likely, bodies, unclear, different (.jsonl)

Every database session here is read-only. A joined pair is one person today, so `past` reads both people from the dump
taken before the build that joined them (--dumps DIR); nothing is restored into the database.
Files go to .data/catalog/name-score/.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import pickle
import random
import subprocess
import sys
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from pathlib import Path

from .db import DATA_DIR, connect
from .genres import genre_map
from .name_score import Names, Person, best_match, blockers, features
from .text import Normalizer, is_bangla, is_generic_title, name_keys, title_phon_keys

OUT = DATA_DIR / "name-score"
CONTAINER = "boio-catalog-db"
COMMON_TITLE = 4          # a title by more writers than this proves nothing (বাংলা ব্যাকরণ)
TABLES = {
    "person": ("id", "name_bn", "name_rom", "born", "died", "wikidata_qid"),
    "alias": ("entity_type", "entity_id", "text"),
    "contribution": ("edition_id", "person_id", "role"),
    "edition": ("id", "work_id", "publisher_id", "pub_year"),
    "work": ("id", "title", "title_rom", "orig_title", "first_year"),
    "subject": ("work_id", "subject"),
    "credit_source": ("person_id", "source", "source_id", "name"),
}


def reader():
    conn = connect()
    conn.execute("SET default_transaction_read_only = on")
    conn.commit()
    return conn


# ───────────── two places to read the same tables from ─────────────

def live_rows(conn):
    for t, cols in TABLES.items():
        where = " WHERE entity_type = 'person'" if t == "alias" else ""
        with conn.cursor(name=f"ns_{t}") as cur:
            cur.itersize = 20000
            cur.execute(f"SELECT {', '.join(c + '::text' for c in cols)} FROM catalog.{t}{where}")
            for r in cur:
                yield t, r


_ESC = {"\\\\": "\\", "\\t": "\t", "\\n": "\n", "\\r": "\r", "\\b": "\b", "\\f": "\f", "\\v": "\v"}


def _unescape(v: str) -> str | None:
    if v == "\\N":
        return None
    if "\\" not in v:
        return v
    out, i = [], 0
    while i < len(v):
        two = v[i:i + 2]
        out.append(_ESC.get(two, v[i]))
        i += 2 if two in _ESC else 1
    return "".join(out)


def dump_rows(path: Path):
    """The same rows out of a pg_dump file, as text; the database is not touched."""
    cmd = ["docker", "exec", "-i", CONTAINER, "pg_restore", "--data-only", "-n", "catalog", "-f", "-"]
    for t in TABLES:
        cmd += ["-t", t]
    with open(path, "rb") as f, subprocess.Popen(cmd, stdin=f, stdout=subprocess.PIPE) as p:
        t = pick = None
        for raw in p.stdout:
            line = raw.decode("utf-8").rstrip("\n")
            if t is None:
                if line.startswith("COPY catalog."):
                    t, cols = line[len("COPY catalog."):].split(" (", 1)
                    cols = cols.split(")", 1)[0].split(", ")
                    pick = [cols.index(c) for c in TABLES[t]]
            elif line == "\\.":
                t = None
            else:
                v = line.split("\t")
                r = tuple(_unescape(v[i]) for i in pick)
                if t != "alias" or r[0] == "person":
                    yield t, r
        if p.wait():
            raise SystemExit(f"pg_restore failed on {path}")


# ───────────── people ─────────────

def title_keys(conn, texts: list[str]) -> dict[str, str | None]:
    """catalog.title_key of each text: the keys the last build stored, the rest computed on four connections."""
    n = Normalizer(conn, "catalog.title_key")
    todo = n._prime_stored(texts, v) if (v := n._stored_version()) else texts
    conn.commit()

    def part(k):
        with reader() as c:
            return c.execute("SELECT t, catalog.title_key(t) FROM unnest(%s::text[]) t", (todo[k::4],)).fetchall()

    if todo:
        with ThreadPoolExecutor(4) as ex:
            for rows in ex.map(part, range(4)):
                n.cache.update(rows)
    return n.cache


def load_people(rows, conn, gmap: dict | None = None, need: set | None = None):
    """(people {id: Person}, Names over everybody, people per publisher). need: only these ids get their evidence."""
    keep = {}
    s_ = lambda v: keep.setdefault(v, v) if v else v  # noqa: E731
    people: dict[str, Person] = {}
    alias, credits, eds, works = defaultdict(list), [], {}, {}
    subj, records = defaultdict(set), defaultdict(set)
    for t, r in rows:
        if t == "person":
            i = s_(r[0])
            people[i] = Person(i, [n for n in r[1:3] if n], int(r[3]) if r[3] else None, int(r[4]) if r[4] else None, r[5])
        elif t == "alias":
            alias[s_(r[1])].append(r[2])
        elif t == "contribution":
            credits.append((s_(r[0]), s_(r[1]), s_(r[2])))
        elif t == "edition":
            eds[s_(r[0])] = (s_(r[1]), s_(r[2]), int(r[3]) if r[3] else None)
        elif t == "work":
            works[s_(r[0])] = (r[1], r[2], r[3], int(r[4]) if r[4] else None)
        elif t == "subject":
            subj[s_(r[0])].add(s_(r[1]))
        elif need is None or r[0] in need:
            records[s_(r[0])].add((s_(r[1]), r[2], "bn" if is_bangla(r[3]) else "latin"))
    for i, names in alias.items():
        if i in people:
            have = set(people[i].names)
            people[i].names += [n for n in dict.fromkeys(names) if n not in have]
    people = {i: p for i, p in people.items() if p.names}
    names = Names(people.values())
    need = need if need is not None else set(people)
    if gmap is None:
        gmap = genre_map(sorted({s for v in subj.values() for s in v}))["subjects"]
    by_ed = defaultdict(list)
    for e, p, role in credits:
        by_ed[e].append((p, role))
    want_w = {eds[e][0] for e, ps in by_ed.items() if e in eds and any(p in need for p, _ in ps)}
    texts = sorted({x for w in want_w if w in works for x in works[w][:3] if x})
    key = title_keys(conn, texts)
    ok = lambda t: t and not is_generic_title(t) and len(key.get(t) or "") >= 5  # noqa: E731
    wkeys = {}
    for w in want_w:
        if w not in works:
            continue
        title, rom, orig, _ = works[w]
        ks = {key[x] for x in (title, rom) if ok(x)} | {"~" + k for x in (title, rom) if ok(x) for k in title_phon_keys(x)[:1]}
        ok_ = {key[orig]} | {"~" + k for k in title_phon_keys(orig)[:1]} if ok(orig) else set()
        wkeys[w] = (ks, ok_)
    writers = defaultdict(set)      # title key → people: a title many writers use is no evidence
    pub_people = defaultdict(set)
    for e, ps in by_ed.items():
        if e not in eds:
            continue
        w, pub, _ = eds[e]
        for p, role in ps:
            if pub:
                pub_people[pub].add(p)
            if role == "author" and w in wkeys:
                for k in wkeys[w][0]:
                    writers[k].add(p)
    common = {k for k, v in writers.items() if len(v) > COMMON_TITLE}
    first = defaultdict(lambda: defaultdict(set))
    for e, ps in by_ed.items():
        if e not in eds:
            continue
        w, pub, y = eds[e]
        for p, role in ps:
            if p not in need or p not in people:
                continue
            q = people[p]
            q.editions.setdefault(e, set()).add(role)
            q.works.setdefault(w, set()).add(role)
            if pub:
                q.publishers.add(pub)
            q.others.update(o for o, _ in ps if o != p)
            if y:
                first[p][w].add(y)
    for i in need:
        if i not in people:
            continue
        q = people[i]
        q.records = records.get(i, set())
        for w, roles in q.works.items():
            if w not in works:
                continue
            for k in wkeys[w][0] - common:
                q.titles.setdefault(k, set()).update(roles)
            for k in wkeys[w][1] - common:
                q.originals.setdefault(k, set()).update(roles)
            y = works[w][3] or min(first[i][w], default=None)
            if y:
                q.years.append(y)
            q.genres.update({g for s in subj.get(w, ()) for g in gmap.get(s, ())} - {"translated"})
            if len(q.shown) < 6:
                q.shown.append((works[w][0], y, "/".join(sorted(roles))))
    return people, names, {k: len(v) for k, v in pub_people.items()}, gmap


def save(name: str, obj) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    with open(OUT / name, "wb") as f:
        pickle.dump(obj, f, protocol=5)


def load(name: str):
    with open(OUT / name, "rb") as f:
        return pickle.load(f)


# ───────────── near pairs ─────────────

def near_pairs(names: Names) -> set[tuple[str, str]]:
    """Pairs whose sound keys are equal or one letter apart (keys of 5+ letters)."""
    by = defaultdict(set)
    for i, ks in names.known.items():
        for k in ks:
            by[k].add(i)
    out = set()
    slots = defaultdict(set)
    for k, ids in by.items():
        ids = sorted(ids)
        out.update((a, b) for n, a in enumerate(ids) for b in ids[n + 1:])
        if len(k) >= 5:
            slots["=" + k].add(k)
            for n in range(len(k)):
                slots[k[:n] + k[n + 1:]].add(k)              # one letter more or less, or
                slots[f"{k[:n]}?{k[n + 1:]}"].add(k)         # one letter changed
    for s, ks in slots.items():
        if len(ks) < 2:
            # the shorter key itself is a slot of the longer one
            if s in by and len(s) >= 5 and s not in ks:
                ks = ks | {s}
            else:
                continue
        elif "?" not in s:
            ks = ({s} if s in by and len(s) >= 5 else set())   # both miss a letter of their own: two edits
        pool = sorted(ks)
        if "?" not in s:
            longer = [k for k in slots[s] if k != s]
            for k in pool:
                for m in longer:
                    out.update((min(a, b), max(a, b)) for a in by[k] for b in by[m] if a != b)
            continue
        for n, k in enumerate(pool):
            for m in pool[n + 1:]:
                out.update((min(a, b), max(a, b)) for a in by[k] for b in by[m] if a != b)
    return out


def cmd_people(a) -> None:
    conn = reader()
    t = dt.datetime.now()
    people, names, pubs, gmap = load_people(live_rows(conn), conn)
    save("people.pkl", (people, names, pubs, gmap))
    print(f"{len(people):,} people, {len(gmap):,} categories, {dt.datetime.now() - t}")


_HELD: tuple = ()


def _hold() -> None:
    global _HELD
    _HELD = load("people.pkl")


def _score_part(pairs: list[tuple[str, str]]) -> list[tuple]:
    people, names, pubs, _ = _HELD
    return [(x, y, *features(people[x], people[y], names, pubs), blockers(people[x], people[y])) for x, y in pairs]


def cmd_pairs(a) -> None:
    _hold()
    people, names, *_ = _HELD
    apart = apart_now(reader(), people)
    todo = sorted(near_pairs(names))
    with ProcessPoolExecutor(3, initializer=_hold) as ex:
        rows = [(*r, (r[0], r[1]) in apart) for part in ex.map(_score_part, [todo[i:i + 8000] for i in range(0, len(todo), 8000)]) for r in part]
    save("pairs.pkl", rows)
    c = Counter(r[3]["shared"] or "-" for r in rows)
    print(f"{len(rows):,} near pairs; shared book: {dict(c)}; contradictions {sum(bool(r[4]) for r in rows):,}; decided apart {sum(r[5] for r in rows):,}")


# ───────────── past decisions ─────────────

def decisions(conn) -> list[dict]:
    rows = conn.execute("""SELECT id, kind, subject_id::text, object_id::text, data->>'a_key', data->>'b_key', data ? 'b_keys', created_at, note
                           FROM catalog.decision WHERE kind IN ('same_person', 'not_same_person') AND revoked_at IS NULL
                           ORDER BY created_at, id""").fetchall()
    return [dict(zip(("id", "kind", "a", "b", "a_key", "b_key", "node", "at", "note"), r)) for r in rows]


def held_now(conn) -> dict[str, str]:
    return dict(conn.execute("SELECT natural_key, id::text FROM catalog.key_map WHERE entity_type = 'person'").fetchall())


def apart_now(conn, people) -> set[tuple[str, str]]:
    """Pairs of today's people a past decision keeps apart, found as the build finds them (key first, then id)."""
    held = held_now(conn)
    red = dict(conn.execute("SELECT old_id::text, new_id::text FROM catalog.redirect WHERE entity_type = 'person'").fetchall())
    out = set()
    for d in decisions(conn):
        if d["kind"] == "not_same_person":
            x = {held.get(d["a_key"] or ""), red.get(d["a"], d["a"])} & people.keys()
            y = {held.get(d["b_key"] or ""), red.get(d["b"], d["b"])} & people.keys()
            out.update((min(i, j), max(i, j)) for i in x for j in y if i != j)
    return out


def one_dump(f: Path, due: list[dict]) -> list[dict]:
    """The due decisions whose two people both stand in this dump, measured there."""
    _, _, _, gmap = load("people.pkl")
    people, names, pubs, _ = load_people(dump_rows(f), reader(), gmap, {i for d in due for i in (d["a"], d["b"])})
    out = []
    for d in due:
        p, q = people.get(d["a"]), people.get(d["b"])
        if p and q and p is not q and p.works and q.works:
            out.append(measure(d, p, q, names, pubs, f.name))
    return out


def dump_time(f: Path) -> dt.datetime:
    with open(f, "rb") as h:
        head = subprocess.run(["docker", "exec", "-i", CONTAINER, "pg_restore", "-l"], stdin=h, capture_output=True).stdout.decode()
    return dt.datetime.fromisoformat(head.split("Archive created at ", 1)[1].split(" UTC", 1)[0]).replace(tzinfo=dt.timezone.utc)


def cmd_past(a) -> None:
    conn = reader()
    todo = decisions(conn)
    held = held_now(conn)
    jobs, before = [], None
    for at, f in sorted((dump_time(f), f) for f in Path(a.dumps).glob("*.dump")):
        if any(d["at"] <= at and (before is None or d["at"] > before) for d in todo):   # else the dump before it says the same
            jobs.append((f, [d for d in todo if d["at"] <= at]))
            before = at
    found: dict[int, dict] = {}
    with ProcessPoolExecutor(a.workers) as ex:
        for (f, due), rows in zip(jobs, ex.map(one_dump, *zip(*jobs))):
            new = [r for r in rows if r["id"] not in found]      # the earliest dump that has both
            found.update((r["id"], r) for r in new)
            print(f"{f.name}: {len(due)} due, {len(new)} more found with both people", flush=True)
    people, names, pubs, _ = load("people.pkl")
    for d in todo:                      # still two people today
        i, j = (held.get(d["a_key"] or "", d["a"]), held.get(d["b_key"] or "", d["b"]))
        p, q = people.get(i), people.get(j)
        if d["id"] not in found and d["kind"] == "not_same_person" and p and q and p is not q:
            found[d["id"]] = measure(d, p, q, names, pubs, "today")
    save("past.pkl", list(found.values()))
    print(Counter((o["kind"], o["near"]) for o in found.values()), f"of {len(todo)}")


def is_near(p: Person, q: Person) -> bool:
    from .name_score import edits
    ka = {k for n in p.names[:8] for k in name_keys(n)[:1]}
    kb = {k for n in q.names[:8] for k in name_keys(n)[:1]}
    return any(x == y or (min(len(x), len(y)) >= 5 and edits(x, y) == 1) for x in ka for y in kb)


def measure(d, p, q, names, pubs, where) -> dict:
    held = names.held_by(p, q)
    v, f = features(p, q, names, pubs, from_decision=True, held=held)
    m = best_match(p, q)
    return {"id": d["id"], "kind": d["kind"], "p": p, "q": q, "held": held, "x": v, "f": f, "blocked": blockers(p, q), "near": is_near(p, q), "where": where,
            "names": (p.names[:3], q.names[:3]), "keys": sorted(k for n in (p.names[:8] + q.names[:8]) for k in name_keys(n)[:1]),
            "note": d["note"], "match": m and (m.a, m.b)}


# ───────────── pairs to read ─────────────

# Groups of near pairs and how many of each are read. Every pair of a group has the same chance, so a rate over all pairs
# is the groups' rates weighted by their size.
READ = {"evidence": 150, "house or colleague, alike": 120, "house or colleague, less alike": 20, "name only, same": 110, "name only, alike": 60,
        "name only, less alike": 40}


def stratum(f: dict) -> str:
    alike = "same" if f["whole"] >= 0.97 and f["worst"] >= 0.97 else "alike" if f["whole"] >= 0.85 and f["worst"] >= 0.7 else "less alike"
    if f["shared"] or f["same_qid"] or f["life"]:
        return "evidence"
    if f["co"] or f["pubs"]:
        return "house or colleague, " + ("less alike" if alike == "less alike" else "alike")
    return "name only, " + alike


class Cards:
    """What a reader sees of a person: names, life, books with house and year, colleagues; and what two share. No score."""

    def __init__(self, ids, people: dict, conn):
        self.people = people
        ids = sorted(set(ids))
        books = defaultdict(list)
        for r in conn.execute("""SELECT c.person_id::text, w.id::text, w.title, coalesce(w.title_rom, ''), min(coalesce(w.first_year, e.pub_year)),
                                        string_agg(DISTINCT c.role, '/'), string_agg(DISTINCT coalesce(p.name_bn, p.name_en), ' ; '), w.orig_title,
                                        (SELECT string_agg(DISTINCT coalesce(o.name_bn, o.name_rom) || ' (' || k.role || ')', ', ') FROM catalog.contribution k
                                         JOIN catalog.person o ON o.id = k.person_id JOIN catalog.edition x ON x.id = k.edition_id
                                         WHERE x.work_id = w.id AND k.person_id <> c.person_id)
                                 FROM catalog.contribution c JOIN catalog.edition e ON e.id = c.edition_id JOIN catalog.work w ON w.id = e.work_id
                                 LEFT JOIN catalog.publisher p ON p.id = e.publisher_id
                                 WHERE c.person_id = ANY(%s::uuid[]) GROUP BY c.person_id, w.id ORDER BY 5 NULLS LAST""", (ids,)):
            books[r[0]].append(r[1:])

        self.books = books

    def houses(self, i: str) -> set[str]:
        return {h for x in self.books[i] for h in (x[5] or "").split(" ; ") if h}

    def side(self, i: str, others: list[str], cap: int = 9) -> dict:
        p, books = self.people[i], self.books[i]
        works = set().union(*(self.people[o].works for o in others)) if others else set()
        houses = set().union(*(self.houses(o) for o in others)) if others else set()
        rows = sorted(books, key=lambda b: (b[0] not in works, not set((b[5] or "").split(" ; ")) & houses))[:cap]
        out = {"names": p.names[:6], "books": len(books),
               "list": [" | ".join(str(v) for v in (t + (f" [{o}]" if o and o != t else ""), y or "no year", role, pub or "no house", ("with " + co[:90]) if co else "") if v)
                        for _w, t, _rom, y, role, pub, o, co in rows]}
        if p.born or p.died:
            out["life"] = f"{p.born or '?'}-{p.died or ''}"
        if p.genres:
            out["fields"] = [g for g, _ in p.genres.most_common(4)]
        return out

    def both(self, a: str, b: str) -> dict:
        p, q = self.people[a], self.people[b]
        got = {"books": sorted({x[1] for x in self.books[a] if x[0] in q.works})[:3], "houses": sorted(self.houses(a) & self.houses(b))[:4],
               "colleagues": sorted({self.people[o].names[0] for o in p.others & q.others if o in self.people})[:4]}
        return {k: v for k, v in got.items() if v}


def cards(pairs: list[tuple[str, str]], people: dict, conn) -> list[dict]:
    c = Cards({i for p in pairs for i in p}, people, conn)
    return [{"a": c.side(a, [b]), "b": c.side(b, [a]), "both have": c.both(a, b)} for a, b in pairs]


def deal(name: str, pairs: list[tuple[str, str]], people: dict, conn, parts: int, seed: int) -> None:
    """The pairs as numbered cards in OUT/<name>/key.json, and per reader in an order of its own, cut into parts."""
    d = OUT / name
    made = cards(pairs, people, conn)
    (d / "key.json").parent.mkdir(parents=True, exist_ok=True)
    (d / "key.json").write_text(json.dumps([list(p) for p in pairs]), encoding="utf-8")
    for k, who in enumerate(("reader-a", "reader-b")):
        (d / who).mkdir(exist_ok=True)
        order = list(range(len(pairs)))
        random.Random(seed + k).shuffle(order)
        for n in range(parts):
            with open(d / who / f"part-{n + 1}.jsonl", "w", encoding="utf-8") as f:
                for i in order[n::parts]:
                    f.write(json.dumps({"n": i, **made[i]}, ensure_ascii=False) + "\n")


def cmd_sample(a) -> None:
    people, *_ = load("people.pkl")
    by = defaultdict(list)
    for x, y, _v, f, blocked, apart in load("pairs.pkl"):
        if not blocked and not apart:
            by[stratum(f)].append((x, y))
    rnd = random.Random(a.seed)
    pairs, meta = [], {}
    for s, n in READ.items():
        got = rnd.sample(by[s], min(n, len(by[s])))
        meta[s] = {"all": len(by[s]), "read": len(got)}
        pairs += got
    deal("read", pairs, people, reader(), a.parts, a.seed)
    (OUT / "read" / "groups.json").write_text(json.dumps(meta, indent=1), encoding="utf-8")
    print(json.dumps(meta, indent=1))


def main(argv=None) -> None:
    ap = argparse.ArgumentParser(prog="boio_catalog name-score", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("people")
    sub.add_parser("pairs")
    s = sub.add_parser("past")
    s.add_argument("--dumps", default=str(DATA_DIR))
    s.add_argument("--workers", type=int, default=2, help="each holds about 600 MB")
    s = sub.add_parser("sample")
    s.add_argument("--seed", type=int, default=20261225)
    s.add_argument("--parts", type=int, default=4)
    sub.add_parser("train")
    sub.add_parser("check")
    sub.add_parser("report")
    s = sub.add_parser("queue")
    s.add_argument("--at", type=float, default=0.7, help="read pairs from this score up")
    s.add_argument("--folder", default="queue", help="queue, queue-2 …: a wave of its own")
    s.add_argument("--backed", action="store_true", help="only groups with something besides the name")
    sub.add_parser("collect")
    sub.add_parser("third", help="deal ready + likely to a third reader, with known pairs and decoys")
    sub.add_parser("joins", help="after the third reading: joins.jsonl for `curate apply`, wanting.jsonl for the web")
    a = ap.parse_args(argv)
    sys.stdout.reconfigure(encoding="utf-8")
    if a.cmd in ("queue", "collect", "third", "joins"):
        from . import name_score_queue as t
        return t.cmd_queue(a.at, a.folder, a.backed) if a.cmd == "queue" else t.cmd_third() if a.cmd == "third" else t.cmd_joins() if a.cmd == "joins" else t.cmd_collect()
    if a.cmd in ("train", "check", "report"):
        from . import name_score_test as t
        return {"train": t.main_train, "check": t.cmd_check, "report": t.main_report}[a.cmd]()
    globals()[f"cmd_{a.cmd}"](a)
