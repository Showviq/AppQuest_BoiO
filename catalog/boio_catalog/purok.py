"""purok (পূরক, "that which completes"): our own raw source for entries no other source has.

    python -m boio_catalog purok plan [--out FILE]      what is missing and what would be added (nothing written)
    python -m boio_catalog purok apply --tag T          add those records to raw.record (source 'purok')
    python -m boio_catalog purok add FILE --tag T       records from a JSON lines file: a work, a volume, an issue
    python -m boio_catalog purok retire --tag T | --id ID --reason "…"
    python -m boio_catalog purok status

A temporary layer beside nanl, ol_edition and rokomari (docs/catalog/overview.md, docs/catalog/taking-in.md "purok"): raw.record → clean → build
like the others, with the lowest priority. When a real record of the same book arrives, the build puts both in one
edition: the real record's fields win and the page keeps its id, readers' data and slug.
Every record names its evidence (basis): 'list' (a stored list names the book), 'gap' (volumes on both sides of it
are known, so it exists; nothing but its number is), 'source' (a page read by a person or a tool, with its URL).
Never a guessed name, year, page count or cover.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter, defaultdict

from .db import connect, upsert_raw, writing
from .ol_covers import URL as OL_COVER
from .text import Normalizer, clean, is_bangla, isbn13, names_compatible, same_name

SOURCE = "purok"
BASES = ("list", "gap", "source")
KINDS = ("work", "volume", "issue", "edition")   # edition: an ebook or audiobook of a book we have a line for (D-115)
FORMATS = ("ebook", "audiobook")
LISTED = {"masud_rana": "মাসুদ রানা", "tin_goyenda": "তিন গোয়েন্দা"}   # lists of books; ব্যোমকেশ's names stories
MAX_GAP = 10          # more numbers missing than this: the last number is more likely a misread title
TEXTBOOKS = re.compile(r"excel publishing|এক্সেল পাবলি|বাংলামেড|একাডেমিক প্রেস", re.I)   # as serving.work_backed
ROLES = {"author": "authors", "translator": "translators", "editor": "editors"}
_SERIES_NAME = re.compile("(?:" + "|".join(LISTED.values()) + r")\s*(?:সিরিজ)?\s*[:ঃ\-–—]?\s*(?=\S)(.+)$")
_TO_BN = str.maketrans("0123456789", "০১২৩৪৫৬৭৮৯")


def problems(d: dict) -> list[str]:
    """Why a record may not enter the layer ([] = fine)."""
    out = []
    if d.get("kind") not in KINDS:
        out.append("kind must be one of " + ", ".join(KINDS))
    if d.get("basis") not in BASES:
        out.append("basis must be one of " + ", ".join(BASES))
    if not clean(d.get("title")):
        out.append("no title")
    if d.get("basis") in ("list", "source") and not re.match(r"https?://", d.get("url") or ""):
        out.append("a listed or sourced record needs the url it was read from")
    if d.get("kind") == "edition":
        if d.get("format") not in FORMATS or not d.get("edition_of") or not isbn13(d.get("isbn")):
            out.append("an edition needs its format (ebook, audiobook), its book (edition_of) and an ISBN")
        if any(d.get(f) for f in ROLES.values()):
            out.append("an edition names no author: they are its book's")
    if d.get("narrators") and d.get("format") != "audiobook":
        out.append("only an audiobook has narrators")
    if not any(d.get(f) for f in (*ROLES.values(), "publisher")):
        out.append("nobody named: no author, translator, editor or publisher")
    if d.get("cover") and d.get("basis") != "source":
        out.append("a cover comes only from the publisher's own page")
    for f in (*ROLES.values(), "narrators"):
        if d.get(f) is not None and not (isinstance(d[f], list) and all(isinstance(x, str) and x.strip() for x in d[f])):
            out.append(f"{f} must be a list of names")
    return out


def cand(sid: str, d: dict):
    """A raw record → build.Cand (clean.cleaned calls it); None for a retired one."""
    from .build import Cand
    if d.get("retired"):
        return None
    title = clean(d.get("title"))
    return Cand(SOURCE, sid, title=title, title_rom=clean(d.get("title_en")),
                authors=list(d.get("authors") or []), translators=list(d.get("translators") or []),
                editors=list(d.get("editors") or []), publisher=clean(d.get("publisher")), year=d.get("year"),
                pages=d.get("pages"), isbns=[x] if (x := isbn13(d.get("isbn"))) else [], cover=d.get("cover") or (OL_COVER.format(d["cover_ol"]) if d.get("cover_ol") else None), joins=d.get("joins"), credits=d.get("credits"),
                narrators=list(d.get("narrators") or []), format=d.get("format"), edition_of=d.get("edition_of"), wikidata=d.get("wikidata"),
                subjects=["Magazine"] if d.get("kind") == "issue" else [], lang=d.get("lang") or ("bn" if is_bangla(title) else None))


def place_formats(cands: list) -> int:
    """An ebook or audiobook line takes its book's title and language as they stand now (patched, corrected), so it never
    changes what the book is called; in place. One whose book is gone is left out. → how many were."""
    book = {c.source_id: c for c in cands if c.source == SOURCE and not c.edition_of}
    n = len(cands)
    cands[:] = [c for c in cands if not c.edition_of or c.edition_of in book]
    for c in cands:
        if c.edition_of:
            b = book[c.edition_of]
            c.title, c.title_rom, c.subtitle, c.lang = b.title, b.title_rom, b.subtitle, b.lang or c.lang
            c.work_hint = c.edition_of        # no author on the line: two such "Selected Poems" of one house stay two books
    return n - len(cands)


def gap_title(base: str, position: str | None, n: int, parts: bool) -> str:
    """The title of an unnamed volume, in the words of its siblings: 'X - ৭ম খণ্ড', 'X ভলিউম ৭', 'X ৭'."""
    from .series import bn_ordinal
    bn = is_bangla(base)
    num = str(n).translate(_TO_BN) if bn else str(n)
    word = re.search(r"খণ্ড|খন্ড|ভাগ|পর্ব|ভলিউম", position or "")
    if parts and bn:
        if word and word.group() == "ভলিউম":
            return f"{base} ভলিউম {num}"
        return f"{base} - {bn_ordinal(n)} {(word.group() if word else 'খণ্ড').replace('খন্ড', 'খণ্ড')}"
    return f"{base} - Volume {num}" if parts else f"{base} {num}"


def _series(conn) -> dict:
    out: dict[str, dict] = {}
    for sid, title, kind, src, wid, pos, n, wt in conn.execute("""
            SELECT s.id::text, s.title, s.kind, s.source, e.work_id::text, e.position, e.sort_key::int, w.title
            FROM catalog.series s JOIN catalog.series_entry e ON e.series_id = s.id JOIN catalog.work w ON w.id = e.work_id
            WHERE NOT e.is_collection AND w.visibility = 'listed' AND e.sort_key BETWEEN 1 AND 999 AND e.sort_key = floor(e.sort_key)
              -- an entry this layer added is no evidence for another one
              AND EXISTS (SELECT 1 FROM catalog.identifier i JOIN catalog.edition d ON d.id = i.entity_id
                          WHERE d.work_id = w.id AND i.entity_type = 'edition' AND i.scheme <> 'purok')"""):
        s = out.setdefault(sid, {"title": title, "kind": kind, "source": src, "vols": defaultdict(list)})
        s["vols"][n].append((wid, pos, wt))
    return out


def _credits(conn, wids: list[str]) -> dict:
    """work → {"authors": …, "publisher": …}: names as shown, credited on it."""
    out: dict[str, dict] = defaultdict(lambda: {f: [] for f in (*ROLES.values(), "publishers")})
    for w, role, name in conn.execute("""
            SELECT DISTINCT e.work_id::text, c.role, coalesce(p.name_bn, p.name_rom) FROM catalog.edition e
            JOIN catalog.contribution c ON c.edition_id = e.id JOIN catalog.person p ON p.id = c.person_id
            WHERE e.work_id = ANY(%s::uuid[]) ORDER BY 1, 2, 3""", (wids,)):
        if role in ROLES and name:
            out[w][ROLES[role]].append(name)
    for w, name in conn.execute("""SELECT DISTINCT e.work_id::text, coalesce(b.name_bn, b.name_en) FROM catalog.edition e
                                   JOIN catalog.publisher b ON b.id = e.publisher_id WHERE e.work_id = ANY(%s::uuid[])""", (wids,)):
        out[w]["publishers"].append(name)
    return out


def _gaps(conn, tkey, stats: Counter) -> list[tuple[str, dict]]:
    """Volumes missing between numbers we hold, in series found from titles."""
    from .series import _display_name, parse_title
    series = {i: s for i, s in _series(conn).items() if s["source"] == "title" and len(s["vols"]) >= 2}
    cred = _credits(conn, [w for s in series.values() for v in s["vols"].values() for w, _, _ in v])
    parsed = {t: parse_title(t) for s in series.values() for v in s["vols"].values() for _, _, t in v}
    tkey.prime([x for s in series.values() for x in [s["title"]]] + [_display_name(t, i) for t, i in parsed.items() if i.base])
    # "X" beside "X ২য় খণ্ড": the plain title may be the first volume
    plain = {k for (k,) in conn.execute("SELECT title_key FROM serving.book_search WHERE title_key = ANY(%s)",
                                        ([tkey(s["title"]) for s in series.values()],))}
    out = []
    for sid, s in series.items():
        have = sorted(s["vols"])
        miss = [n for n in range(1, have[-1]) if n not in s["vols"]]
        if not miss:
            continue
        parts = s["kind"] in ("parts", "set")
        if any(TEXTBOOKS.search(p) for v in s["vols"].values() for w, _, _ in v for p in cred[w]["publishers"]):
            stats["skipped: a textbook or exam-guide house"] += len(miss)
            continue
        if len(miss) > MAX_GAP or len(miss) > len(have):
            stats["skipped: too many numbers missing"] += len(miss)
            continue
        # its volumes are called "<series> <number>": then the missing one is too
        titles = [t for v in s["vols"].values() for _, _, t in v]
        bases = Counter(_display_name(t, i) for t in titles if (i := parsed[t]).base and i.marker and not i.series and not i.multi)
        named = {b: n for b, n in bases.items() if tkey(b) == tkey(s["title"])}
        # a story series with one named book ("অদ্ভুতুড়ে ৩ : …"): the missing one has a name too, and may be
        # in the catalog under it. Numbered parts of one book have no names, so most of them is enough
        if sum(named.values()) < max(2, len(titles) / 2 if parts else len(titles)):
            stats["skipped: volumes have names of their own"] += len(miss)
            continue
        base = max(named, key=lambda b: (named[b], b))
        works = [w for v in s["vols"].values() for w, _, _ in v]
        common = {f: [n for n in cred[works[0]][f] if all(n in cred[w][f] for w in works)] for f in ROLES.values()}
        for n in miss:
            if n == 1 and not parts:
                stats["skipped: a first book, often titled without a number"] += 1
                continue
            if n == 1 and tkey(s["title"]) in plain:
                stats["skipped: a book with the plain title may be volume 1"] += 1
                continue
            near = [w for m in (n - 1, n + 1) for w, _, _ in s["vols"].get(m, ())]
            pubs = [set(cred[w]["publishers"]) for w in near]
            pub = set.intersection(*pubs) if pubs else set()
            d = {"kind": "volume", "basis": "gap", "title": gap_title(base, next(iter(s["vols"].values()))[0][1], n, parts),
                 **{f: v for f, v in common.items() if v}, "publisher": min(pub) if len(pub) == 1 else None,
                 "series": s["title"], "series_id": sid, "number": n, "known": have}
            i = parse_title(d["title"])
            if i.vol_key != str(n) or not i.base or tkey(i.base) != tkey(s["title"]):
                stats["skipped: the title would not be read back as that volume"] += 1
                continue
            if problems(d):
                stats["skipped: " + problems(d)[0]] += 1
                continue
            stats[f"gap: {s['kind']}"] += 1
            out.append((f"gap:{sid}:{n}", d))
    return out


def _listed(conn, tkey, stats: Counter) -> list[tuple[str, dict]]:
    """Books and omnibus volumes a stored series list names and the catalog does not have."""
    from .series import WIKI_SERIES, name_fold, parse_title, parse_wiki_list
    out = []
    for key, d in conn.execute("SELECT data->>'series', data FROM raw.record WHERE source = 'wikipedia_list'").fetchall():
        if key not in LISTED:
            continue
        cfg, pl = WIKI_SERIES[key], parse_wiki_list(key, d.get("wikitext") or "")
        # one numbered book of two stories: both names are its title
        members = pl["members"] + [(str(n).translate(_TO_BN), float(n), ", ".join(t for t, _ in items), items[0][1])
                                   for n, items in pl["doubles"].items()]
        source = {"url": d["url"], "revid": d.get("revid"), "license": d.get("license")}
        have = {float(k) for (k,) in conn.execute("""
            SELECT e.sort_key FROM catalog.series_entry e JOIN catalog.series s ON s.id = e.series_id
            JOIN catalog.edition x ON x.work_id = e.work_id
            JOIN catalog.identifier i ON i.entity_type = 'edition' AND i.entity_id = x.id AND i.scheme <> 'purok'
            WHERE s.title = %s AND s.source = 'wikipedia' AND NOT e.is_collection AND e.sort_key IS NOT NULL""", (cfg["name"],))}
        numbers = Counter(n for _, n, _, _ in members)
        for pos, n, title, author in members:
            if n in have:
                stats[f"list {key}: held"] += 1
            elif numbers[n] > 1 or n != int(n):
                stats[f"list {key}: number unclear"] += 1
            else:
                stats[f"list {key}: missing"] += 1
                out.append((f"list:{key}:{int(n)}", {
                    "kind": "volume", "basis": "list", "title": f"{cfg['name']} {pos} : {title}",
                    "authors": [author or cfg["authors"][0]], "publisher": cfg["publishers"][0], "series": cfg["name"],
                    "number": int(n), **source}))
        # omnibus volumes, held by an edition's own title: a volume once filed under another is still held
        vols = {parse_title(t).vol_key for (t,) in conn.execute("""
            SELECT DISTINCT x.title FROM catalog.series_entry e JOIN catalog.series s ON s.id = e.series_id
            JOIN catalog.edition x ON x.work_id = e.work_id
            JOIN catalog.identifier i ON i.entity_type = 'edition' AND i.entity_id = x.id AND i.scheme <> 'purok'
            WHERE s.title = %s AND s.source = 'wikipedia' AND e.is_collection""", (cfg["name"],))}
        spelled = {name_fold(a): a for a in reversed(cfg["authors"]) if is_bangla(a)}
        for vk, items in pl["volumes"].items():
            if vk in vols:
                stats[f"list {key}: volume held"] += 1
                continue
            stats[f"list {key}: volume missing"] += 1
            # the name on the cover: of "কাজী শাহনূর হোসেন/শামসুদ্দীন নওয়াব" the one the series is published under
            who = {k for _, a in items for x in (a or "").split("/") if (k := name_fold(x)) in spelled}
            out.append((f"list:{key}:v{vk}", {
                "kind": "volume", "basis": "list", "title": f"{cfg['name']} ভলিউম {vk.translate(_TO_BN)}",
                "authors": [a for k, a in spelled.items() if k in who][::-1] or None, "publisher": cfg["publishers"][0],
                "series": cfg["name"], "volume": vk, **source}))
    return out


def plan(conn) -> tuple[list[tuple[str, dict]], Counter]:
    stats: Counter = Counter()
    tkey = Normalizer(conn, "catalog.title_key")
    return _listed(conn, tkey, stats) + _gaps(conn, tkey, stats), stats


def store(conn, rows: list[tuple[str, dict]], tag: str) -> tuple[int, int]:
    """Adds records (no commit). One retired earlier stays retired: a person said it is wrong."""
    bad = [(i, p) for i, d in rows if (p := problems(d))]
    if bad:
        raise SystemExit(f"purok: {len(bad)} records refused, nothing written: {bad[:5]}")
    retired = {i for (i,) in conn.execute("SELECT source_id FROM raw.record WHERE source = %s AND data ? 'retired'", (SOURCE,))}
    return upsert_raw(conn, SOURCE, [(i, {**d, "tag": tag}) for i, d in rows if i not in retired])


def retire(conn, reason: str, tag: str | None = None, ident: str | None = None) -> int:
    rows = conn.execute("SELECT source_id, data FROM raw.record WHERE source = %s AND NOT data ? 'retired' "
                        "AND (%s::text IS NULL OR data->>'tag' = %s) AND (%s::text IS NULL OR source_id = %s)",
                        (SOURCE, tag, tag, ident, ident)).fetchall()
    upsert_raw(conn, SOURCE, [(i, {**d, "retired": reason}) for i, d in rows])
    return len(rows)


def same_printing(mine: list, theirs: list) -> bool:
    """A record with an ISBN or a year of its own fills the blanks of an edition only when they can be one edition:
    a reprint's ISBN on the 1966 edition would be wrong. Both stay editions of one work then."""
    a, b = {x for c in mine for x in c.isbns}, {x for c in theirs for x in c.isbns}
    if a and b:
        return bool(a & b)
    # a registry year is the year of the ISBN, not of the book
    ya, yb = {c.year for c in mine if c.year}, {c.year for c in theirs if c.year and c.source != "nanl"}
    return not (ya and yb) or min(abs(x - y) for x in ya for y in yb) <= 1


def other_edition(mine: list, theirs: list) -> bool:
    """A line of ours about another translator's book, or about a printing long before the edition's registration:
    another edition of the work (Dinesh Gangopadhyay's অলিভার টুইস্ট is not Asif Mahtab's of 2014; a 1942 রুবাইয়াত
    is not the one registered in 2026). A publisher's own page is not asked: it speaks of its own edition."""
    from .build import person_key_text
    if any(map(is_site, mine)):
        return False
    tr = [n for c in mine for n in c.translators if n]
    held = [n for c in theirs for n in c.translators if n]
    # the edition's authors and editors too: a shop often puts the translator there
    known = held + [n for c in theirs for n in (*c.authors, *c.editors) if n]
    if tr and held and not any(same_name(a, b) or names_compatible(person_key_text(a), person_key_text(b), loose=True)
                               for a in tr for b in known):
        return True
    ours, reg = [c.year for c in mine if c.year], [c.year for c in theirs if c.year and c.source == "nanl"]
    return bool(ours and reg) and min(reg) - max(ours) > 5


def is_site(c) -> bool:
    """A record read from the publisher's own page (sources/site_books.py)."""
    return c.source == SOURCE and c.source_id.startswith("site:")


def set_credits_right(group: list) -> int:
    """The publisher's page names author and translator apart; a shop often gives the translator as the author
    (রুমির প্রেমের কবিতা "by" আনোয়ার হোসেইন মঞ্জু). That name then leaves the other records' authors, and the author
    the publisher names stands. Only with both named, and only that one person."""
    n = 0
    for s in [c for c in group if is_site(c) and c.credits]:     # a person checked: the publisher's credits replace ours
        for c in group:
            if c is not s and (c.authors, c.translators, c.editors) != (s.authors, s.translators, s.editors):
                c.authors, c.translators, c.editors = list(s.authors), list(s.translators), list(s.editors)
                n += 1
    for s in [c for c in group if is_site(c) and c.authors and c.translators]:
        real = [t for t in s.translators if not any(same_name(t, a) for a in s.authors)]
        for c in group:
            if c is s or not c.authors:
                continue
            wrong = [a for a in c.authors if any(same_name(a, t) for t in real)]
            if wrong:
                c.authors = [a for a in c.authors if a not in wrong]
                c.translators = c.translators or wrong
                n += 1
    for s in [c for c in group if is_site(c) and not c.credits]:
        _fill_blanks_only(s, [c for c in group if not is_site(c)])
    return n


def _fill_blanks_only(s, ours: list) -> None:
    """A shop's page adds the people a joined edition lacks and never changes who did what: the "author" we know as the
    translator or editor is not an author, and other people than ours are left out (পেদ্রো পারামো "by" its translator
    once pushed out Juan Rulfo, whom our record names in Latin letters)."""
    from .build import person_key_text
    known = {r: [n for c in ours for n in getattr(c, r)] for r in ("authors", "translators", "editors")}
    # by sound too: "Manish Roy" of a library is মণীশ রায় of the shop, and that is how the two spellings become one person
    alike = lambda n, ns: any(same_name(n, x) or names_compatible(person_key_text(n), person_key_text(x), loose=True) for x in ns)
    if not (s.authors and s.translators):   # both named: the page tells them apart, and is right more often than ours
        helped = known["translators"] + known["editors"]
        s.authors = [n for n in s.authors if alike(n, known["authors"]) or not alike(n, helped)]
    for r, ns in known.items():
        if ns and getattr(s, r) and not any(alike(n, ns) for n in getattr(s, r)):
            setattr(s, r, [])


def attach(ed_groups: list[list[int]], cands: list, tkey, norm) -> int:
    """`_attach`, then the credits of every edition a publisher's page shares with another source: most of them were
    one edition already, by ISBN, before this step."""
    told = _attach(ed_groups, cands, tkey, norm)
    for g in ed_groups:
        cs = [cands[i] for i in g]
        if any(map(is_site, cs)) and not all(map(is_site, cs)):
            set_credits_right(cs)
    return told


def _attach(ed_groups: list[list[int]], cands: list, tkey, norm) -> int:
    """Edition groups (indexes into cands), in place: a purok record joins the edition of the same book from another
    source: the one it was matched with (`joins`), else same title, or same work and volume, with a shared person or
    publisher. Returns how many joined."""
    from .series import parse_title, series_tag_base
    at = {f"{cands[i].source}:{cands[i].source_id}": g for g in ed_groups for i in g if cands[i].source != SOURCE}
    told = 0
    for g in [g for g in ed_groups if all(cands[i].source == SOURCE for i in g)]:
        to = next((at[j] for i in g if (j := cands[i].joins) in at), None)
        if to is not None:
            set_credits_right([cands[i] for i in (*to, *g)])
        if to is not None and same_printing([cands[i] for i in g], [cands[i] for i in to]):
            to.extend(g)
            g.clear()
            told += 1
    ed_groups[:] = [g for g in ed_groups if g]
    mine = [g for g in ed_groups if all(cands[i].source == SOURCE and not cands[i].edition_of for i in g)]
    if not mine:
        return told

    def titles(c) -> list[tuple]:
        i = parse_title(c.title)
        out = [(c.title, None), (series_tag_base(c.title), None)]
        if i.marker == "vol" or i.marker == "part":
            out = [(i.base, i.vol_key)]          # never the bare title: volume 2 is not volume 3
        elif i.marker and i.base:
            out.append((i.base, None) if i.marker in ("series", "lead") and i.series else (i.base, i.vol_key))
        elif m := _SERIES_NAME.match(c.title or ""):     # "মাসুদ রানা : গুপ্তসংঘ": the series named, no number
            out.append((m.group(1), None))
        return [(t, v) for t, v in out if t]

    def other_house(site, c) -> bool:   # a publisher's own page speaks of its own edition
        return is_site(site) and bool(c.publisher) and norm(site.publisher) != norm(c.publisher)

    def persons(c) -> list:
        return [n for n in (*c.authors, *c.translators, *c.editors) if n]

    def other_people(site, c) -> bool:   # two poets' "নির্বাচিত কবিতা" at one house are two books
        a, b = persons(site), persons(c)
        return is_site(site) and bool(a and b) and not any(same_name(x, y) for x in a for y in b)

    def who(c) -> set:
        return {k for n in (*c.authors, *c.translators, *c.editors, c.publisher) if n and (k := norm(n))}

    tkey.prime([t for g in mine for i in g for t, _ in titles(cands[i])])
    want: dict[tuple, list] = defaultdict(list)
    for g in mine:
        for i in g:
            for t, v in titles(cands[i]):
                want[(tkey(t), v)].append(g)
    people = {k for g in mine for i in g for k in who(cands[i])}
    near = [(g, c) for g in ed_groups if cands[g[0]].source != SOURCE for c in [cands[g[0]]] if who(c) & people]
    keyed = [(g, c, titles(c)) for g, c in near]
    tkey.prime([t for _, _, ts in keyed for t, _ in ts])
    joined = 0
    gone = set()
    for g, c, ts in keyed:
        for t, v in ts:
            for m in want.get((tkey(t), v), ()):
                if id(m) not in gone and who(cands[m[0]]) & who(c) and not other_house(cands[m[0]], c) \
                        and not other_people(cands[m[0]], c) \
                        and not other_edition([cands[i] for i in m], [cands[i] for i in g]) \
                        and same_printing([cands[i] for i in m], [cands[i] for i in g]):
                    g.extend(m)
                    gone.add(id(m))
                    joined += 1
    ed_groups[:] = [g for g in ed_groups if id(g) not in gone]
    return told + joined


def main(argv=None) -> None:
    ap = argparse.ArgumentParser(prog="boio_catalog purok", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("plan").add_argument("--out")
    sub.add_parser("apply").add_argument("--tag", required=True)
    s = sub.add_parser("add")
    s.add_argument("file")
    s.add_argument("--tag", required=True)
    s = sub.add_parser("retire")
    s.add_argument("--tag")
    s.add_argument("--id")
    s.add_argument("--reason", required=True)
    sub.add_parser("status")
    a = ap.parse_args(argv)
    conn = connect()
    if a.cmd in ("apply", "add", "retire"):
        writing(conn, f"purok {a.cmd}")
    if a.cmd in ("plan", "apply"):
        rows, stats = plan(conn)
        for k, n in sorted(stats.items()):
            print(f"{n:6}  {k}")
        if a.cmd == "apply":
            print("records seen, added or changed:", store(conn, rows, a.tag))
        elif a.out:
            with open(a.out, "w", encoding="utf-8", newline="\n") as f:
                f.writelines(json.dumps({"id": i, **d}, ensure_ascii=False) + "\n" for i, d in rows)
    elif a.cmd == "add":
        with open(a.file, encoding="utf-8") as f:
            rows = [(d.pop("id"), d) for d in map(json.loads, filter(str.strip, f))]
        print("records seen, added or changed:", store(conn, rows, a.tag))
    elif a.cmd == "retire":
        if not (a.tag or a.id):
            sys.exit("purok retire: give --tag or --id")
        print("retired:", retire(conn, a.reason, a.tag, a.id))
    else:
        for r in conn.execute("SELECT data->>'kind', data->>'basis', data->>'tag', count(*), count(*) FILTER (WHERE data ? 'retired') "
                              "FROM raw.record WHERE source = %s GROUP BY 1, 2, 3 ORDER BY 1, 2, 3", (SOURCE,)):
            print(*r)
    conn.commit()


if __name__ == "__main__":
    main()
