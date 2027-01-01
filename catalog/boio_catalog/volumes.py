"""One book printed in volumes has one page (D-122, docs/catalog/series.md "One book in volumes").

    python -m boio_catalog.volumes deal OUT [--groups 60] [--parts 1] [--titles FILE]    pages whose titles differ by a number, most read first
                                                                                         → OUT/a1/cards.txt … and the same cards in OUT/b1 …
    python -m boio_catalog.volumes decide OUT     → OUT/apply.jsonl for `desk apply` where both readers agree, OUT/open.tsv for the rest
    python -m boio_catalog.volumes check          one-book works beside which another page of a volume stands

প্রথম আলো ১ and ২ are one novel cut in two; Dune 1 to 6 are six novels; রবীন্দ্র-রচনাবলি ১ to ৩০ are thirty selections. A title never says
which, so readers do (briefs/one-book-volumes.md); two blind ones, and some groups are planted: known to be a series. Volumes sold together as a
set are no page of their own when the book or its volumes have one ("box").
"""
from __future__ import annotations

import argparse
import json
import random
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path
from typing import NamedTuple

from .series_titles import _ORDW, _ROMAN, _SUF, COLLECTION_RE, ORD_WORDS, parse_title, sanskrit_ordinal, work_text
from .sets import span

PLANT_EVERY = 20
VOLUME = re.compile(r"[1-9]\d?(?:-[1-9]\d?|/[1-9])?")     # "2", "1-2", "14/2"
_WHOLE = re.compile(r"(?<![ঀ-৿])(?:অখণ্ড|অখন্ড|সম্পূর্ণ খণ্ড)")
_BESIDE = re.compile(rf"(\d{{1,2}}{_SUF})\s+(?=\d{{1,2}}{_SUF}\s*(?:খণ্ড|খন্ড))")      # "(১ম ২য় খন্ড একত্রে)"
_BARE = re.compile(rf"^(?P<base>.*[^\s\-–—:,(\[])(?:[\s\-–—:,(\[]+(?P<n>\d{{1,2}})\s*(?:ম|য|র্থ|ষ্ঠ|তম)|\s*[\-–—:,(\[]\s*(?P<w>{_ORDW}))\s*[)\]]?\s*$")    # "সাতকাহন ১ম"
_LATIN = re.compile(r"[\s\-–—:,.(\[](?:(?:vol|volume|book)\.?\s*[-–:.]?\s*(?P<r>[ivx]{1,4}|\d{1,2})|(?P<n>\d{1,2})\s*(?:st|nd|rd|th)?\s*(?:khanda?|khondo?|porbo|parba|bhag))\s*[)\]]?\s*$")
# The end of a title as printed, word by word: "- (৪র্থ, ৫ম, ৬ষ্ঠ, ৭ম খণ্ড)", "- সপ্তদশ খণ্ড", "(৭ খন্ডে সেট)"
_WORD = re.compile(r"[^\s\-–—:,;.()\[\]।]+")
_VOLW = r"খণ্ডে?|খন্ডে?|পর্ব|ভাগ|পার্ট|ভলিউম|ভলিযম|ভল্যুম|parts?|volumes?|vols?|pt|khanda?|khondo?|porbo|parba|bhag"
_NUMBER = re.compile(rf"(\d{{1,2}})(ম|য|র্থ|ষ্ঠ|তম|শ|শে|st|nd|rd|th)?({_VOLW})?")
_VOL = re.compile(_VOLW)
_LINK = {"ও", "এবং", "and", "&", "to", "থেকে", "হতে", "নং", "টি", "এক"}
_BOX = {"সেট", "set", "বক্স", "বক্সসেট", "box", "boxed", "আলাদা", "একত্রে", "একসাথে", "সমাপ্ত", "সকল", "সব", "সমস্ত", "অখণ্ড", "অখন্ড"}
_SEPARATE = {"সেট", "set", "বক্সসেট"}      # not "box" alone: The Christmas Box


# A title without any of these has no volume: spares reading 200,000 titles word by word
_HINT = re.compile(rf"[0-9০-৯]|খণ্ড|খন্ড|সেট|খানা|\b(?:[ivx]+|sets?|{_VOLW})\b|{'|'.join(ORD_WORDS)}|দশ|বিংশ|ত্রিংশ|চত্বারিংশ|পঞ্চাশ|ষষ্টি|ষষ্ঠি|সপ্ততি|অশীতি|নবতি", re.I)


# A volume bound in parts: "১ম খণ্ড ৩য় ভাগ", "(খণ্ড-৩, অংশ-১)" → 1/3, 3/1
_ORD = rf"(?:\d{{1,2}}{_SUF}|[ঀ-৿]+)"
_PART_OF = re.compile(rf"(?:(?<![ঀ-৿\d])(?P<v>{_ORD})\s*(?:খণ্ড|খন্ড)|(?:খণ্ড|খন্ড)[\s\-–:]*(?P<v2>\d{{1,2}}))[\s,()\-–:]*"
                      rf"(?:(?P<p>{_ORD})\s*(?:ভাগ|পর্ব|অংশ|পার্ট)|(?:ভাগ|পর্ব|অংশ|পার্ট)[\s\-–:]*(?P<p2>\d{{1,2}}))[\s)]*$")


def _ordinal(w: str) -> int | None:
    return int(m[0]) if (m := re.match(r"\d+", w)) else ORD_WORDS.get(w) or sanskrit_ordinal(w)


class Tail(NamedTuple):
    base: str               # the title before it
    nums: tuple[int, ...]
    nth: bool               # a number with its ordinal, or an ordinal word: which volume, not how many
    vol: bool               # a volume word is in it
    box: bool               # সেট, box set


def tail(title: str) -> Tail:
    words, cut = list(_WORD.finditer(title)), len(title)
    nums, nth, vol, box, whole = [], False, False, False, False
    for i in range(len(words) - 1, 0, -1):       # the first word is always title
        m = words[i]
        w = work_text(m.group()).strip()
        before = title[words[i - 1].end():m.start()]
        if n := _NUMBER.fullmatch(w):
            nums.append(int(n[1]))
            nth, vol = nth or bool(n[2]), vol or bool(n[3])
        elif n := (ORD_WORDS.get(w) or sanskrit_ordinal(w)):
            if not vol and not before.strip():        # "জীবনের প্রথম"
                break
            nums.append(n)
            nth = True
        elif w in _ROMAN and i and _VOL.fullmatch(work_text(words[i - 1].group()).strip()):
            nums.append(_ROMAN[w])
            nth = True
        elif _VOL.fullmatch(w):
            vol = True
        elif w in _BOX:
            box, whole = box or w in _SEPARATE, whole or w in ("অখণ্ড", "অখন্ড")
        elif w not in _LINK or not (nums or vol or box):
            break
        cut = m.start()
    if not nums and not vol and not whole and not (box and title[:cut].rstrip()[-1:] in "([-–—:"):       # "দ্য সেট" is a title
        cut, box = len(title), False
    return Tail(title[:cut].rstrip(" \t-–—:,;.([") or title, tuple(sorted(n for n in nums if n)), nth, vol, box)


def volume_of(title: str | None) -> str | None:
    """Which volume a title names: 'প্রথম আলো - ২' → '2', '(১ম ২য় খন্ড একত্রে)' → '1-2'; None: none, or the whole (অখণ্ড)."""
    if not title or _WHOLE.search(w := work_text(title)):
        return None
    if (m := _PART_OF.search(w)) and (x := [_ordinal(m[k]) for k in ("v", "v2", "p", "p2") if m[k]]) and all(x):
        return f"{x[0]}/{x[1]}"
    t = tail(title)
    if t.vol and t.nums and (t.nth or len(t.nums) > 1):
        return f"{t.nums[0]}-{t.nums[-1]}" if t.nums[-1] > t.nums[0] else str(t.nums[0])
    i = parse_title(_BESIDE.sub(r"\1 ও ", w))
    if i.marker in ("vol", "part", "trail") and i.vol_key and VOLUME.fullmatch(i.vol_key):
        return i.vol_key
    if i.marker is None and (m := _BARE.match(w)):
        n = int(m["n"]) if m["n"] else ORD_WORDS.get(m["w"])
        return str(n) if n else None
    if i.marker is None and (m := _LATIN.search(w)):
        n = m["n"] or m["r"]
        n = int(n) if n.isdigit() else _ROMAN.get(n)
        return str(n) if n else None
    return None


def plain(title: str) -> str:
    """The title without its volume: 'সমুদ্রতটে কাফকা ১' → 'সমুদ্রতটে কাফকা', 'Purba Pashchim - 1st Khanda' → 'Purba Pashchim'."""
    return tail(title).base


_NTH = "|".join(sorted({"প্রথম", "শেষ", "একটি", *ORD_WORDS}, key=len, reverse=True))
_OF_ONE = re.compile(rf"(?:{_NTH}|\d+{_SUF})\s*(?:খণ্ড|খন্ড|পর্ব|ভাগ)|\b(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|last|final|one|\d+(?:st|nd|rd|th))\s+(?:volume|part)\b"
                     r"|\b(?:volume|part)\s+(?:one|two|three|four|five|\d+|[ivx]+)\b", re.I)


def of_a_volume(text: str | None) -> bool:
    """Does an about speak of one volume ("the second volume of …")? "ছয় খণ্ডে লেখা" speaks of the whole."""
    return bool(text and _OF_ONE.search(work_text(text)))


def several(title: str) -> bool:
    """Does a title speak of several volumes: a range, how many, a set? A set for sale or one thick book: the pages tell, and a reader."""
    t = tail(title)
    return t.box or t.vol and len(t.nums) > 1 or bool(span(work_text(title), parse_title(title)))


def ends(v: str) -> tuple[int, int]:
    a, _, b = v.split("/")[0].partition("-")
    return int(a), int(b or a)


def layout(eds: list[tuple[str | None, int | None, str | None]], told: int | None = None) -> tuple[list[str | None], dict]:
    """eds: (volume, pages, publisher) of each edition → (the volume each is shown as, {volumes, pages}). An edition that holds every volume is the
    whole book: None. Pages of the whole: of a complete edition; else one publisher's volumes added up, when all of them are there."""
    n = max([told or 0, *(ends(v)[1] for v, *_ in eds if v)])
    shown = [None if v is None or (n > 1 and ends(v) == (1, n)) else v for v, *_ in eds]
    pages = max((p for v, (_, p, _) in zip(shown, eds) if v is None and p), default=None)
    if not pages and n:
        by: dict = defaultdict(dict)
        for v, p, house in eds:
            if v and p and v.isdigit():
                by[house][int(v)] = max(p, by[house].get(int(v), 0))
        pages = max((sum(x.values()) for x in by.values() if len(x) == n), default=None)
    return shown, {"volumes": n} | ({"pages": pages} if pages else {})


# ───────────── which pages to ask about ─────────────

def groups(conn) -> list[dict]:
    """Pages of one writer whose titles are the same but for a volume, most read first; by sound too (তাফসীর ইবনে কাছীর, তাফসীরে ইব্‌ন কাসীর)."""
    from .text import Normalizer, title_phon_keys
    rows = conn.execute("""SELECT w.id::text, w.title, b.author_ids[1]::text, coalesce(b.popularity, 0), w.extra ? 'one_book',
            (SELECT array_agg(DISTINCT e.title) FROM catalog.edition e WHERE e.work_id = w.id AND e.title <> w.title)
        FROM catalog.work w JOIN serving.book_search b ON b.work_id = w.id
        WHERE w.visibility = 'listed' AND w.kind <> 'periodical' AND coalesce(w.kind_hint, '') NOT IN ('scripture', 'periodical', 'report')""").fetchall()
    key = Normalizer(conn, "catalog.title_key")
    told = {i: (volume_of(t), several(t)) if _HINT.search(work_text(t)) else (None, False) for i, t, *_ in rows}
    cut = {i: plain(t) if any(told[i]) or _WHOLE.search(work_text(t)) else t for i, t, *_ in rows}
    key.prime(list(cut.values()))

    def same(t: str) -> str | None:
        sound = (title_phon_keys(t) or [""])[0].replace("c", "s")
        return "~" + sound if len(sound) >= 6 else key(t)
    by = defaultdict(list)
    for i, t, a, pop, one, prints in rows:
        if k := same(cut[i]):
            by[(k, a)].append({"id": i, "title": t, "volume": told[i][0], "several": told[i][1], "pop": float(pop), "one": one,
                               "mixed": len({volume_of(x) for x in [t, *(prints or ())] if _HINT.search(work_text(x))} - {None}) > 1 and not one})
    owners = defaultdict(set)
    for k, a in by:
        if a:
            owners[k].add(a)
    for k, a in [x for x in by if not x[1]]:           # nobody named: to the one writer with such a book
        if len(k) >= 9 and len(owners[k]) == 1:
            by[(k, next(iter(owners[k])))] += by.pop((k, a))
    out = [{"plain": plain(min((x["title"] for x in g), key=len)), "pages": sorted(g, key=lambda x: (ends(x["volume"] or "0"), x["title"])), "pop": max(x["pop"] for x in g)}
           for g in by.values() if any(x["volume"] or x["several"] or x["mixed"] for x in g)]
    return sorted(out, key=lambda g: (-g["pop"], -len(g["pages"]), g["pages"][0]["id"]))


def asked(conn) -> set[str]:
    """Pages read before and not joined: a series, a set, or nobody could tell."""
    return {i for (i,) in conn.execute("SELECT thing_id::text FROM desk.reading WHERE verdict LIKE 'volumes: %'")}


def to_ask(conn) -> tuple[list[dict], Counter]:
    """The groups a reader is needed for. Not: a volume whose others we do not have; collected works, whose volumes are books of their own (their titles say so)."""
    done, n, out = asked(conn), Counter(), []
    for g in groups(conn):
        ps = g["pages"]
        if all(p["one"] or p["id"] in done for p in ps):
            n["asked before"] += 1
        elif len(ps) == 1 and not (ps[0]["several"] or ps[0]["mixed"]):
            n["one volume alone"] += 1
        elif all(COLLECTION_RE.search(work_text(plain(p["title"]))) for p in ps):
            n["collected works"] += 1
        elif len(ps) > 40:
            n["over 40 pages"] += 1
        else:
            n["to ask"] += 1
            out.append(g)
    return out, n


def card(n: int, g: dict, known: dict) -> str:
    """Short, a reader pays for every word: the writers once, three printings a page (the longest, a volume of another number first)."""
    who = Counter(x for p in g["pages"] for x in known[p["id"]]["people"][:3])
    out = [f"# {n} | {'; '.join(x for x, _ in who.most_common(3)) or 'nobody named'}"]
    for k, p in enumerate(g["pages"], 1):
        b = known[p["id"]]
        out.append(f"{k}  {b['title']}" + (f": {b['sub'][:60]}" if b["sub"] else "") + (f" [{b['orig'][:50]}]" if b["orig"] else ""))
        many = 3 if len(g["pages"]) < 8 else 1
        prints = sorted(b["short"], key=lambda x: (volume_of(x[0]) == p["volume"], -(x[2] or 0)))
        out += ["     " + " · ".join(str(x) for x in ("" if t == b["title"] else t[:70], h and h[:24], pg and f"{pg} p") if x) for t, h, pg in prints[:many]]
        if len(prints) > many:
            out.append(f"     +{len(prints) - many}")
    return "\n".join(out)


def deal(out: Path, want: int, parts: int, titles: Path | None) -> None:
    from .db import connect
    from .pairs import books
    if (out / "cards.jsonl").exists():
        raise SystemExit(f"{out} is dealt already")
    conn, rnd = connect(), random.Random(out.name)
    every, count = to_ask(conn)
    ask = every
    if titles:
        first = [x.strip() for x in titles.read_text(encoding="utf-8").splitlines() if x.strip()]
        ask = sorted(every, key=lambda g: min((k for k, t in enumerate(first) if work_text(plain(g["plain"])) == work_text(t)), default=len(first)))
    ask = ask[:want]
    # planted: numbered books of a story series, each with a title of its own, so known to be books of their own; shown under the series' name
    plants = []
    for title, ids in conn.execute("""SELECT s.title, array_agg(w.id::text ORDER BY e.sort_key) FROM catalog.series s JOIN catalog.series_entry e ON e.series_id = s.id AND NOT e.is_collection
            JOIN catalog.work w ON w.id = e.work_id AND w.visibility = 'listed' WHERE s.kind = 'story' AND e.sort_key IN (1, 2, 3) AND w.title !~ '[0-9০-৯]' GROUP BY s.id
            HAVING count(DISTINCT e.sort_key) = 3 AND count(*) = 3 ORDER BY md5(s.id::text || %s) LIMIT %s""", (out.name, max(2, len(ask) // PLANT_EVERY))):
        plants.append({"plain": title, "planted": True, "pop": 0, "pages": [{"id": i, "title": title, "volume": str(k)} for k, i in enumerate(ids, 1)]})
    rows = [*ask, *plants]
    rnd.shuffle(rows)
    known = books(conn, ids := [p["id"] for g in rows for p in g["pages"]])
    for b in known.values():
        b["short"] = []
    for w, t, h, pg in conn.execute("""SELECT e.work_id::text, e.title, coalesce(p.name_bn, p.name_en), e.pages FROM catalog.edition e
            LEFT JOIN catalog.publisher p ON p.id = e.publisher_id WHERE e.work_id = ANY(%s::uuid[]) ORDER BY e.id""", (ids,)):
        known[w]["short"].append((t, h, pg))
    size, text = -(-len(rows) // parts), defaultdict(list)
    for n, g in enumerate(rows, 1):
        g |= {"n": n, "part": (n - 1) // size + 1}
        text[g["part"]].append(card(n, g, known))
    for p, x in text.items():
        for r in "ab":
            (out / f"{r}{p}").mkdir(parents=True, exist_ok=True)
            (out / f"{r}{p}" / "cards.txt").write_text("\n\n".join(x) + "\n", encoding="utf-8", newline="\n")
    (out / "cards.jsonl").write_text("".join(json.dumps(g, ensure_ascii=False) + "\n" for g in rows), encoding="utf-8", newline="\n")
    print(dict(count))
    print(f"{len(ask)} of {len(every)} groups, {len(plants)} planted, parts {[len(x) for x in text.values()]}, each for two readers")


ANSWERS = ("ONE", "SERIES", "SET", "?")


def read(f: Path, mine: dict[int, dict]) -> tuple[dict[int, tuple], list[str]]:
    """number → (answer, {page: volume, 'all' or 'box'}, how many volumes the book has, title, reason)"""
    said, bad = {}, []
    for x in f.read_text(encoding="utf-8").splitlines() if f.exists() else []:
        z = [y.strip() for y in x.split("\t")]
        if not x.strip() or z[0] == "END":
            continue
        if not z[0].isdigit() or int(z[0]) not in mine or len(z) < 2 or z[1] not in ANSWERS:
            bad.append(x[:80])
            continue
        n, pages = int(z[0]), {}
        at = dict(re.findall(r"(\d+)=(all|box|[\d\-/]+)", z[2] if len(z) > 2 else ""))
        if any(not 1 <= int(k) <= len(mine[n]["pages"]) or not (v in ("all", "box") or VOLUME.fullmatch(v)) for k, v in at.items()):
            bad.append(x[:80])
            continue
        if z[1] in ("SERIES", "SET"):
            pages = {int(k): v for k, v in at.items() if v == "box"}
        if z[1] == "ONE":
            if len(z) < 5 or not at or not z[4]:
                bad.append(x[:80])
                continue
            pages = {int(k): v for k, v in at.items()}
        said[n] = (z[1], pages, int(z[3]) if len(z) > 3 and z[3].isdigit() else None, z[4] if len(z) > 4 else "", z[-1])
    if mine.keys() - said.keys():
        bad.append(f"{len(mine.keys() - said.keys())} without an answer: {sorted(mine.keys() - said.keys())[:10]}")
    return said, bad


def lines_of(g: dict, a: tuple, b: tuple) -> dict | None:
    """One `one_book` line when both readers name the same pages with the same volumes; None: they do not agree, or there is nothing to join."""
    if a[0] != "ONE" or b[0] != "ONE" or a[1] != b[1]:
        return None
    at = [(g["pages"][k - 1], v) for k, v in a[1].items()]
    if not any(v == "all" for _, v in at):   # a set under the book's plain title is the book's page
        at = [(p, "all" if v == "box" and not volume_of(p["title"]) and not several(p["title"]) else v) for p, v in at]
    boxes = [p["id"] for p, v in at if v == "box"]
    if len(boxes) == len(at) == 1:           # the only page we have of the book: it is the book's page
        at, boxes = [(at[0][0], "all")], []
    whole = sorted((p for p, v in at if v == "all"), key=lambda p: (-p.get("one", False), -p["pop"], p["id"]))
    vols = sorted(((p, v) for p, v in at if v not in ("all", "box")), key=lambda x: ends(x[1]))
    named = bool(whole) and (volume_of(whole[0]["title"]) or several(whole[0]["title"]) or _WHOLE.search(work_text(whole[0]["title"])))
    if not whole and len(vols) + len(boxes) < 2 or whole and len(at) == 1 and not (named or whole[0].get("mixed")):
        return None                          # one volume alone, or the book as it is
    if not whole and not vols:
        return None                          # two sets and nothing else: a person looks
    # a second whole page is the same book twice: it joins too, as no volume
    o = {"action": "one_book", "volumes": [{"work": p["id"], "volume": None} for p in whole[1:]] + [{"work": p["id"], "volume": v} for p, v in vols],
         "reason": f"two blind readers: {a[4] or b[4]}"[:300]}
    if whole:
        o["work"] = whole[0]["id"]
    if not whole or named:
        o["title"] = a[3] or g["plain"]
    if boxes:
        o["sets"] = boxes
    if a[2] and a[2] == b[2]:
        o["total"] = a[2]
    return o


def decide(out: Path) -> None:
    cards = [json.loads(x) for x in (out / "cards.jsonl").read_text(encoding="utf-8").splitlines()]
    n, lines, open_ = Counter(), [], []
    for p in sorted({c["part"] for c in cards}):
        mine, both, spoilt = {c["n"]: c for c in cards if c["part"] == p}, [], False
        for r in "ab":
            said, bad = read(out / f"{r}{p}" / "out.tsv", mine)
            plants = [k for k, c in mine.items() if c.get("planted")]
            joined = [k for k in plants if said.get(k, ("",))[0] == "ONE"]
            print(f"{r}{p}: planted series joined {len(joined)} of {len(plants)} {joined or ''}", *[f"PROBLEM {b}" for b in bad])
            spoilt |= bool(bad) or bool(joined)
            both.append(said)
        if spoilt:
            print(f"part {p} is left out: read it again")
            continue
        for k, g in mine.items():
            if g.get("planted"):
                continue
            a, b = both[0][k], both[1][k]
            if o := lines_of(g, a, b):
                n["one book"] += 1
                lines.append(o)
            elif a[0] == b[0] and a[0] in ("SERIES", "SET"):
                n[a[0].lower()] += 1
                lines.append({"action": "own_volumes", "works": [x["id"] for x in g["pages"]], "what": a[0].lower(), "reason": f"two blind readers: {a[4] or b[4]}"[:300]})
                lines += [{"action": "set_out", "id": g["pages"][k - 1]["id"], "reason": lines[-1]["reason"]} for k in a[1] if a[1] == b[1] and len(g["pages"]) > 1]
            else:
                n["open"] += 1
                lines.append({"action": "own_volumes", "works": [x["id"] for x in g["pages"]], "what": "unsure", "reason": f"two blind readers: {a[0]} / {b[0]}"})
                open_.append("\t".join([str(k), " / ".join(x["title"] for x in g["pages"])[:300], a[0], str(a[1]), a[4], b[0], str(b[1]), b[4]]))
    (out / "apply.jsonl").write_text("".join(json.dumps(x, ensure_ascii=False) + "\n" for x in lines), encoding="utf-8", newline="\n")
    (out / "open.tsv").write_text("".join(x + "\n" for x in open_), encoding="utf-8", newline="\n")
    print(dict(n))


def check() -> int:
    from .db import connect
    conn = connect()
    done = asked(conn)
    left = [g for g in groups(conn) if any(p["one"] for p in g["pages"]) and any(p["volume"] and not p["one"] and p["id"] not in done for p in g["pages"])]
    for g in left:
        print(" | ".join(f"{p['title']} ({p['id']})" for p in g["pages"]))
    print(f"{conn.execute('''SELECT count(*) FROM catalog.work WHERE extra ? 'one_book' ''').fetchone()[0]} books in volumes on one page; {len(left)} with a volume page beside them")
    return len(left)


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cmd", choices=("deal", "decide", "check"))
    ap.add_argument("out", type=Path, nargs="?")
    ap.add_argument("--groups", type=int, default=60)
    ap.add_argument("--parts", type=int, default=1)
    ap.add_argument("--titles", type=Path, help="deal: titles to put first, a line each")
    a = ap.parse_args()
    if a.cmd == "check":
        sys.exit(1 if check() else 0)
    deal(a.out, a.groups, a.parts, a.titles) if a.cmd == "deal" else decide(a.out)


if __name__ == "__main__":
    main()
