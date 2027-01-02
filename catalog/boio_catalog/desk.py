"""Corrections go into the core here, and nowhere else. docs/catalog/overview.md.

    python -m boio_catalog.desk apply corrections.jsonl --who reader:batch-8 [--dry-run]
    python -m boio_catalog.desk intake                            # what was edited in the app or came from the live site
    python -m boio_catalog.desk undo 1234 --why "two people after all"
    python -m boio_catalog.desk show 1234
    python -m boio_catalog.desk tasks [KIND]                      # open questions, as JSON lines for a reader

One line is one correction, one change set, one undo; the lines are those of `curate apply`. After the lines the pages they touch are
remade (pages.remake). A line that cannot be done says why and changes nothing; the others are done.
A line that answers a question carries its number, `"task": 12`; {"action": "no", "task": 12} answers it with no.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import time
from collections import Counter

import psycopg

from . import pages, sacred
from .db import opened
from .series_titles import COLLECTION_RE, SERIES_PHON_MIN, work_text
from .text import Normalizer, is_bangla, title_phon_keys
from .volumes import VOLUME, ends, plain, volume_of

ROLE = {"authors": "author", "editors": "editor", "translators": "translator", "narrators": "narrator"}
MERGE = {"merge_work": ("from", "into"), "merge_edition": ("from", "into"), "same_series": ("series", "into"), "same_person": ("a", "b"), "same_publisher": ("a", "b"),
         "merge_person": ("from", "into"), "merge_publisher": ("from", "into")}
FIELDS = {"work": {"title", "title_rom", "subtitle", "first_year", "orig_title", "orig_lang", "visibility", "description", "contents", "kind", "kind_hint", "quiet", "together"},
          "person": {"name_bn", "name_rom", "born", "died", "wikidata_qid", "bio_bn", "bio_en", "awards", "genres", "photo"},
          "publisher": {"name_bn", "name_en", "kind", "country", "city", "distributor", "website", "visibility"},
          "edition": {"publisher_id", "publisher_status", "title", "pub_year", "lang", "format", "pages", "volume"}}
NO_PERSON = ("organisation", "publisher", "group", "junk")
# After a merge of publishers: the editions whose publisher was said by hand follow it.
NEW_HOUSE = "UPDATE core.fixed_value SET value = to_jsonb(%(stays)s::text) WHERE field = 'publisher_id' AND value = to_jsonb(%(gone)s::text)"
TEXT_FIELDS = {"title", "title_rom", "subtitle", "year", "lang", "flags", "tags", "format", "pages", "publisher", "ol_work"}


# A person picks the type (briefs/type-reader.md); where the book shows and what readers can do with it follow (docs/catalog/taking-in.md "What we list").
TYPES = {"book": None, "scripture": "scripture", "study": "academic", "reference": "reference", "report": "report", "magazine": "periodical",
         "controversial": "controversial", "offensive": "offensive"}
MARKS = ("controversial", "offensive")       # said of a book with the reason; readers never see the word (docs/catalog/types.md "Controversial and offensive")
LEFT_OUT = ("school", "coaching", "form")
ALLOWED = {"kind_hint": set(TYPES.values()), "visibility": {"listed", "unlisted", "hidden"}, "quiet": {True, False}, "together": {True, False}}


class No(Exception):
    """This line cannot be done; the message says why."""


def one(conn, sql: str, *a):
    r = conn.execute(sql, a).fetchone()
    return r[0] if r else None


def now(conn, i: str, kind: str | None = None) -> str:
    """An id as it is today: a thing merged since is where it went."""
    for _ in range(50):
        r = conn.execute("SELECT status, merged_into::text, kind FROM core.thing WHERE id = %s", (i,)).fetchone()
        if not r:
            raise No(f"no {kind or 'thing'} {i}")
        if r[0] != "merged":
            if kind and r[2] != kind:
                raise No(f"{i} is a {r[2]}, not a {kind}")
            return str(i)
        i = r[1]
    raise No(f"{i}: merged in a circle")


def new(conn, kind: str) -> str:
    return str(one(conn, "INSERT INTO core.thing (kind) VALUES (%s) RETURNING id", kind))


def left_out(conn, work: str) -> bool:
    return bool(one(conn, "SELECT status = 'withheld' AND reason LIKE 'left out: %%' FROM core.thing WHERE id = %s", work))


def held_by_readers(conn, thing: str, kind: str = "work") -> list[str]:
    """The reader tables with a row on this book (or series): what somebody shelved or reviewed does not lose its page by a list."""
    if not one(conn, "SELECT to_regclass('ops.id_ref')"):
        return []
    at = conn.execute("SELECT tbl, col FROM ops.id_ref WHERE entity_type = %s AND NOT typed ORDER BY n", (kind,)).fetchall()
    return [t for t, c in at if one(conn, f"SELECT EXISTS (SELECT 1 FROM {t} WHERE {c} = %s)", thing)]


def edition(conn, ref: str) -> str:
    """An edition by its id or by one of its records: rokomari:123, OL5400053M."""
    if re.fullmatch(r"[0-9a-f-]{36}", ref):
        return now(conn, ref, "edition")
    src, sid = ("ol_edition", "/books/" + ref.rsplit("/", 1)[-1]) if re.fullmatch(r"(/books/)?OL\d+M", ref) else ref.split(":", 1)
    if not (e := one(conn, "SELECT edition_id::text FROM core.record_link WHERE source = %s AND source_id = %s", src, sid)):
        raise No(f"no edition holds {ref}")
    return e


def named(conn, name: str, work: str) -> tuple[str, str]:
    """(person, how they were found) for a name a reader gives. Someone of that spelling on this book, else the only person ever
    printed with it, else the one with most books (a task asks whether it is them), else someone new."""
    n: Counter = Counter()
    here = set()
    for p, k, on in conn.execute("""SELECT c.person_id::text, count(*), bool_or(e.work_id = %s) FROM core.credit c JOIN core.thing t ON t.id = c.person_id AND t.status <> 'merged'
            LEFT JOIN core.record_link l USING (source, source_id) LEFT JOIN core.edition e ON e.id = coalesce(l.edition_id, c.on_id)
            WHERE catalog.norm(c.name) = catalog.norm(%s) GROUP BY 1""", (work, name)):
        n[p] = k
        if on:
            here.add(p)
    pool = {p: n[p] for p in here} or n
    if not pool:
        return new(conn, "person"), "new"
    best = min(pool, key=lambda p: (-pool[p], p))
    return best, "only one" if len(pool) == 1 else "most books"


def value(conn, thing: str, field: str, v, basis: str) -> None:
    conn.execute("""INSERT INTO core.fixed_value (thing_id, field, value, basis) VALUES (%s, %s, %s, %s)
                    ON CONFLICT (thing_id, field) DO UPDATE SET value = excluded.value, basis = excluded.basis""", (thing, field, json.dumps(v, ensure_ascii=False), basis))


def outside(conn, thing: str, scheme: str, v: str) -> None:
    """A thing has one Wikidata item, an item one thing."""
    if (other := one(conn, "SELECT thing_id::text FROM core.external_id WHERE scheme = %s AND value = %s", scheme, v)) and other != thing:
        raise No(f"{v} is on {other}: the same one? merge them, or take it off there first")
    conn.execute("DELETE FROM core.external_id WHERE thing_id = %s AND scheme = %s AND value <> %s", (thing, scheme, v))
    conn.execute("INSERT INTO core.external_id (thing_id, scheme, value) VALUES (%s, %s, %s) ON CONFLICT DO NOTHING", (thing, scheme, v))


def credits(conn, src: str, sid: str, field: str, op: str, v, basis: str, ids: dict | None = None) -> None:
    """Who made the book of one record: `set` says all the people of a role, `drop` takes one name off. ids: name → the person, when the reader knows."""
    role, fold_name = ROLE[field], pages.once(conn, "norm", lambda: Normalizer(conn))
    held = conn.execute("""SELECT c.id, c.name, c.role, c.role_said, e.work_id::text FROM core.record_link l JOIN core.edition e ON e.id = l.edition_id
        LEFT JOIN core.credit c USING (source, source_id) WHERE l.source = %s AND l.source_id = %s ORDER BY c.position, c.id""", (src, sid)).fetchall()
    if not held:
        raise No(f"no edition holds {src} {sid}")
    work, rows = held[0][4], [r[:4] for r in held if r[0]]
    if op == "drop":
        hit = [i for i, n, r, _ in rows if r == role and fold_name(n) == fold_name(v)]
        if not hit:
            raise No(f"{src} {sid} has no {role} {v}")
        conn.execute("UPDATE core.credit SET role = 'none', basis = %s WHERE id = ANY(%s)", (basis, hit))
        return
    want = {fold_name(n): (n, i) for i, n in enumerate([v] if isinstance(v, str) else v or [])}
    known = {fold_name(n): now(conn, p, "person") for n, p in (ids or {}).items()}
    for i, n, r, said in rows:
        w = want.pop(fold_name(n), None)
        if w:       # the name is printed there already, perhaps under another role
            conn.execute("UPDATE core.credit SET role = %s, position = %s, basis = %s, person_id = coalesce(%s, person_id, %s) WHERE id = %s",
                         (role, w[1], basis, known.get(fold_name(n)), None if known.get(fold_name(n)) or one(conn, "SELECT person_id FROM core.credit WHERE id = %s", i) else named(conn, n, work)[0], i))
        elif r == role:
            conn.execute("UPDATE core.credit SET role = 'none', basis = %s WHERE id = %s", (basis, i))
    for n, i in want.values():
        who, how = (known[fold_name(n)], "told") if fold_name(n) in known else named(conn, n, work)
        conn.execute("INSERT INTO core.credit (source, source_id, role_said, name, role, position, person_id, basis) VALUES (%s, %s, %s, %s, %s, %s, %s, %s)",
                     (src, sid, role, n, role, i, who, basis))
        if how == "most books":
            conn.execute("INSERT INTO desk.task (kind, thing_id, proposal, key) VALUES ('which namesake', %s, %s, %s) ON CONFLICT (key) DO NOTHING",
                         (who, json.dumps({"name": n, "record": [src, sid], "work": work}, ensure_ascii=False), f"namesake {src} {sid} {n}"))


def spellings(conn, names: list) -> tuple[list, list]:
    """(folded names, sounds) a series is searched by."""
    names = [x for x in names if x]
    sounds = dict.fromkeys(k for x in names for k in title_phon_keys(x, min_len=SERIES_PHON_MIN))
    return [f for (f,) in conn.execute("SELECT DISTINCT f FROM unnest(%s::text[]) x, catalog.series_fold(x) f WHERE length(f) >= 2 ORDER BY 1", (names,))], list(sounds)


def of_person(conn, person: str, works: list, role: str | None = None) -> list[int]:
    """The credits of one person on these books."""
    return [i for (i,) in conn.execute("""SELECT c.id FROM core.credit c LEFT JOIN core.record_link l USING (source, source_id)
        LEFT JOIN core.edition e ON e.id = coalesce(l.edition_id, c.on_id) WHERE c.person_id = %s AND (e.work_id = ANY(%s::uuid[]) OR c.on_id = ANY(%s::uuid[]))
        AND c.role <> 'none' AND (%s::text IS NULL OR c.role = %s)""", (person, works, works, role, role))]


def apart(conn, a: str, b: str, why: str, who: str) -> None:
    conn.execute("""INSERT INTO desk.pair (a, b, verdict, why, who) VALUES (least(%s::uuid, %s::uuid), greatest(%s::uuid, %s::uuid), 'different', %s, %s)
                    ON CONFLICT (a, b) DO UPDATE SET verdict = excluded.verdict, why = excluded.why, who = excluded.who, at = now()""", (a, b, a, b, why, who))


def set_out(conn, w: str, to: str) -> None:
    """Volumes sold together have no page of their own (docs/catalog/series.md "Sets of volumes"): the address and the ISBN lead to the book, or to the series of its
    volumes (pages.redirects). The records stay on it, so the next listing of that set comes here too."""
    conn.execute("DELETE FROM core.series_book WHERE work_id = %s", (w,))
    if not conn.execute("UPDATE core.thing SET status = 'withheld', reason = %s WHERE id = %s AND status = 'live'", (f"a set of volumes sold together: {to}", w)).rowcount:
        raise No("the set has no page")


def one_book(conn, o: dict, who: str) -> None:
    """The pages of a book's volumes become its one page (D-122): {"volumes": [{"work", "volume"}], "work": the page of the whole book, or
    "title" for a page made new; "total": how many volumes it has}. Every edition keeps saying which volume it is; readers' rows follow."""
    q, vols = conn.execute, {now(conn, x["work"], "work"): x.get("volume") for x in o["volumes"]}
    if any(v and not VOLUME.fullmatch(v) for v in vols.values()):
        raise No("a volume is 2, 1-2 or 14/2")
    stays = now(conn, o["work"], "work") if o.get("work") else None
    parts = sorted((w for w in vols if w != stays), key=lambda w: ends(vols[w] or "0"))
    works = [*parts, *([stays] if stays else [])]
    boxes = [b for b in dict.fromkeys(now(conn, x, "work") for x in o.get("sets") or ()) if b not in works]
    if not works:
        raise No("no page named")
    if any(left_out(conn, w) or w in sacred.BY_ID for w in [*works, *boxes]):
        raise No("one of them is left out of the catalog, or a sacred text")
    title = o.get("title") or one(conn, "SELECT title FROM catalog.work WHERE id = %s", stays)
    if not title or volume_of(title):
        raise No("its title still names a volume: give `title`")
    rom = o.get("title_rom") or one(conn, "SELECT title_rom FROM catalog.work WHERE id = %s", stays or parts[0])
    for w in works:
        # an edition's own title says its volume (pages.books); else the page it was on does, and where a reader read that title otherwise ("স্বাধীনতা ’৭১ - ১ম খণ্ড")
        misread = volume_of(one(conn, "SELECT title FROM catalog.work WHERE id = %s", w))
        for e, t in q("SELECT c.id::text, e.title FROM core.edition c LEFT JOIN catalog.edition e ON e.id = c.id WHERE c.work_id = %s", (w,)).fetchall():
            said = volume_of(t)
            if vols.get(w) and said != vols[w] and (not said or said == misread and not said.startswith(vols[w] + "/")) and one(conn, "SELECT 1 FROM core.fixed_value WHERE thing_id = %s AND field = 'volume'", e) is None:
                value(conn, e, "volume", vols[w], who)
        # what was said of a volume's page is not true of the book
        off = ["tie title", "tie title_rom"] + (["title", "title_rom", "subtitle", "visibility"] if w != stays else [])
        if volume_of(one(conn, "SELECT value #>> '{}' FROM core.fixed_value WHERE thing_id = %s AND field = 'orig_title'", w)):
            off.append("orig_title")
        if not COLLECTION_RE.search(work_text(title)):
            off.append("kind")
        q("DELETE FROM core.fixed_value WHERE thing_id = %s AND field = ANY(%s)", (w, off))
    q("DELETE FROM core.contents WHERE work_id = ANY(%s::uuid[])", (parts,))
    # a series of nothing but these pages is the book itself: its address leads there (pages.redirects)
    ours = [s for (s,) in q("""SELECT b.series_id::text FROM core.series_book b JOIN core.thing t ON t.id = b.series_id AND t.status = 'live' GROUP BY 1
                               HAVING bool_and(b.work_id = ANY(%s::uuid[])) AND bool_or(b.work_id = ANY(%s::uuid[]))""", ([*works, *boxes], [*vols, *boxes])).fetchall()]
    for s in ours:
        if at := held_by_readers(conn, s, "series"):
            raise No(f"readers have its series ({', '.join(at)})")
        q("DELETE FROM core.series_book WHERE series_id = %s", (s,))
    # a series of volumes with others left in it: the book is not "volume 1" of it
    q("""DELETE FROM core.series_book b USING core.series s WHERE s.id = b.series_id AND s.kind IN ('set', 'parts') AND b.work_id = ANY(%s::uuid[])""",
      ([w for w, v in vols.items() if v],))
    stays = stays or new(conn, "work")
    # judged two pages because they are two volumes: that stays on record, but no longer in the way
    q("""UPDATE desk.pair SET verdict = 'unclear', why = left('volumes of one book now; before: ' || why, 1000)
         WHERE verdict = 'different' AND a = ANY(%s::uuid[]) AND b = ANY(%s::uuid[])""", ([*works, stays],) * 2)
    for w in parts:
        q("SELECT desk.merge(%s, %s)", (w, stays))
        if vols[w]:                  # its old address opens the page at this volume (pages.redirects)
            q("UPDATE core.thing SET reason = %s WHERE id = %s", (f"volume {vols[w]}", w))
    for b in boxes:
        set_out(conn, b, stays)
    for s in ours:
        q("UPDATE core.thing SET status = 'gone', reason = %s WHERE id = %s", (f"one book: {stays}", s))
    value(conn, stays, "one_book", o.get("total") or True, who)
    value(conn, stays, "title", title, who)
    for f, v in (("title_rom", plain(rom) if rom else None), ("subtitle", None)):      # else the editions' most used, a volume's, would show
        if one(conn, "SELECT 1 FROM core.fixed_value WHERE thing_id = %s AND field = %s", stays, f) is None:
            value(conn, stays, f, v, who)


def line(conn, o: dict, who: str) -> None:
    """One correction, inside a change set already begun."""
    a, q = o["action"], conn.execute
    why = o.get("reason") or a
    if a in MERGE:
        x, y = MERGE[a]
        kind = {"merge_work": "work", "same_series": "series", "merge_edition": "edition"}.get(a) or a.split("_", 1)[1]
        gone, stays = (edition if kind == "edition" else lambda c, i: now(c, i, kind))(conn, o[x]), now(conn, o[y], kind)
        if gone == stays:
            raise No("one already")
        if kind == "work" and left_out(conn, gone) != left_out(conn, stays):
            raise No("one of them is left out of the catalog: undo that first")
        if x == "a":            # "the same": the one with more books stays
            size = {i: one(conn, "SELECT count(*) FROM core.credit WHERE person_id = %s" if kind == "person" else "SELECT count(*) FROM core.record_link WHERE publisher_id = %s", i)
                    for i in (gone, stays)}
            gone, stays = sorted((gone, stays), key=lambda i: (size[i], i))
        q("SELECT desk.merge(%s, %s)", (gone, stays))
        if kind == "publisher":
            q(NEW_HOUSE, {"gone": gone, "stays": stays})
    elif a.startswith("not_same_"):
        if not (o.get("a") and o.get("b")):
            raise No("name the two by id; one spelling of a person is a split_person with its books")
        x, y = now(conn, o["a"]), now(conn, o["b"])
        if x == y:
            raise No("they are one thing now: split it")
        apart(conn, x, y, why, who)
    elif a == "split_person":
        p, works = now(conn, o["person"], "person"), [now(conn, w, "work") for w in o["works"]]
        if not (ids := of_person(conn, p, works)):
            raise No("no credit of theirs on these books")
        onto = now(conn, o["into"], "person") if o.get("into") else None
        n = str(one(conn, "SELECT desk.split_person(%s, %s, %s)", p, ids, onto))
        apart(conn, p, n, why, who)
    elif a == "drop_credit":
        if not (ids := of_person(conn, now(conn, o["person"], "person"), [now(conn, o["work"], "work")], o.get("role") or "author")):
            raise No("not credited there")
        q("DELETE FROM core.credit WHERE id = ANY(%s) AND on_id IS NOT NULL", (ids,))
        q("UPDATE core.credit SET role = 'none', basis = %s WHERE id = ANY(%s)", (who, ids))
    elif a == "translator_credit":
        w, t = now(conn, o["work"], "work"), now(conn, o["into"], "work")
        for p in o.get("people") or []:
            q("UPDATE core.credit SET role = 'translator', basis = %s WHERE id = ANY(%s)", (who, of_person(conn, now(conn, p, "person"), [w], "author")))
        if w != t:
            q("SELECT desk.merge(%s, %s)", (w, t))
    elif a == "split_edition":
        w = now(conn, o["work"], "work")
        q("SELECT desk.split_work(%s, %s::uuid[], %s)", (w, [edition(conn, e) for e in o["editions"]], now(conn, o["into"], "work") if o.get("into") else None))
    elif a == "move_record":
        q("SELECT desk.move_record(%s, %s, %s)", (o["source"], o["source_id"], edition(conn, o["into"]) if o.get("into") else None))
    elif a == "set":
        kind, f, v = o["entity_type"], o["field"], o["value"]
        t = now(conn, o["id"], kind)
        if kind == "work" and f in ("series", "series_pos"):
            raise No("a place in a series: series_add")
        if f not in FIELDS.get(kind, ()):
            raise No(f"a {kind} has no {f}")
        if f == "volume" and v is not None and not VOLUME.fullmatch(str(v)):
            raise No("a volume is 2, 1-2 or 14/2; null: the whole book")
        if f in ALLOWED and (kind == "work" or f == "visibility") and v not in ALLOWED[f]:
            raise No(f"{f} is one of {', '.join(sorted(map(str, ALLOWED[f])))}, not {v}")
        if kind == "work" and f == "visibility" and v != "listed" and not o.get("reason"):
            raise No("say why (reason), or give its type")
        if kind == "work" and f == "description" and v is not None and (v if isinstance(v, dict) else {}).get("source") not in ("author", "publisher"):
            if not isinstance(v, dict) or not is_bangla(v.get("text") or "") or not (v.get("en") or "").strip() or is_bangla(v["en"]):
                raise No('an About is in both languages: {"text": Bangla, "en": English, "source": "boio"}')
            v = {**v, "source": "boio"}
        if f == "publisher_id" and v:
            v = now(conn, v, "publisher")
        if f == "wikidata_qid" and v:
            outside(conn, t, "wikidata", v)
            q("DELETE FROM core.fixed_value WHERE thing_id = %s AND field = %s", (t, f))
        else:
            value(conn, t, f, v, who)
    elif a == "unset":
        q("DELETE FROM core.fixed_value WHERE thing_id = %s AND field = %s", (now(conn, o["id"]), o["field"]))
    elif a == "patch":
        src, sid, f = o["source"], str(o["source_id"]), o["field"]
        if f in ROLE:
            credits(conn, src, sid, f, o["op"], o["value"], who, o.get("persons"))
        elif f in ("isbns", "claimed_isbns"):
            e = edition(conn, f"{src}:{sid}")
            if o["op"] == "drop":
                q("DELETE FROM core.isbn WHERE edition_id = %s AND isbn = %s", (e, o["value"]))
            for x in o["value"] if o["op"] == "set" else ():
                free = not one(conn, "SELECT 1 FROM core.isbn WHERE isbn = %s AND kind = 'own'", x)
                first = not one(conn, "SELECT 1 FROM core.isbn WHERE edition_id = %s AND kind = 'own'", e)
                q("INSERT INTO core.isbn (isbn, edition_id, kind) VALUES (%s, %s, %s) ON CONFLICT DO NOTHING",
                  (x, e, "claimed" if f == "claimed_isbns" or not free else "own" if first else "alt"))
        elif f in TEXT_FIELDS and o["op"] == "set":
            text(conn, src, sid, f, o["value"], why, who)
            if f == "publisher" and o["value"]:
                at = [p for (p,) in q("""SELECT publisher_id::text FROM core.record_link WHERE publisher_id IS NOT NULL AND catalog.norm(publisher_said) = catalog.norm(%s)
                                         GROUP BY 1 ORDER BY count(*) DESC, 1""", (o["value"],))]
                q("UPDATE core.record_link SET publisher_id = %s, publisher_said = %s, basis = %s WHERE source = %s AND source_id = %s",
                  (at[0] if at else new(conn, "publisher"), o["value"], who, src, sid))
        else:
            raise No(f"a record's {f} is not changed this way")
    elif a in ("work_wikidata", "person_wikidata"):
        kind = a.split("_")[0]
        outside(conn, now(conn, o[kind], kind), "wikidata", o["qid"])
    elif a == "not_work_wikidata":
        if not q("DELETE FROM core.external_id WHERE thing_id = %s AND scheme = 'wikidata' AND value = %s", (now(conn, o["work"], "work"), o["qid"])).rowcount:
            raise No(f"{o['qid']} is not on it")
    elif a == "work_relation":
        q("INSERT INTO core.work_link (a, b, kind, detail) VALUES (%s, %s, %s, %s) ON CONFLICT (a, b, kind) DO UPDATE SET detail = excluded.detail",
          (now(conn, o["work"], "work"), now(conn, o["original"], "work"), o.get("kind") or "adaptation_of", o.get("detail")))
    elif a == "holds":
        w = now(conn, o["work"], "work")
        q("DELETE FROM core.contents WHERE work_id = %s", (w,))
        for i, x in enumerate(o["items"], 1):
            q("INSERT INTO core.contents (work_id, position, text, author, holds_work, basis) VALUES (%s, %s, %s, %s, %s, %s)",
              (w, i, x["title"], x.get("author"), now(conn, x["work"], "work") if x.get("work") else None, who))
        value(conn, w, "kind", "collection", who)
    elif a == "series_new":
        s = new(conn, "series")
        names, phon = spellings(conn, [o["title"], o.get("title_rom")])
        q("INSERT INTO core.series (id, title, title_rom, kind, names, phon) VALUES (%s, %s, %s, %s, %s, %s)", (s, o["title"], o.get("title_rom"), o.get("kind") or "story", names, phon))
        at = o.get("pos") or range(1, len(o["works"]) + 1)   # `pos`: the real numbers when a volume is missing, null for a book without one
        if len(at) != len(o["works"]):
            raise No("pos: one place a book")
        for n, w in zip(at, o["works"]):
            q("INSERT INTO core.series_book (series_id, work_id, number, sort, basis) VALUES (%s, %s, %s, %s, %s)", (s, now(conn, w, "work"), None if n is None else f"{n:g}", n, who))
    elif a == "series_add":
        n = o.get("pos")        # a collected volume beside a story series: "collection": true, its place as the others say it: "label": "সমগ্র ৩", "sort": 2003
        q("""INSERT INTO core.series_book (series_id, work_id, number, sort, is_collection, basis) VALUES (%s, %s, %s, %s, %s, %s)
             ON CONFLICT (series_id, work_id) DO UPDATE SET number = excluded.number, sort = excluded.sort, basis = excluded.basis,
                 is_collection = series_book.is_collection OR excluded.is_collection""",
          (now(conn, o["series"], "series"), now(conn, o["work"], "work"), o.get("label") or (None if n is None else f"{n:g}"), o.get("sort", n), bool(o.get("collection")), who))
    elif a == "series_drop":
        q("DELETE FROM core.series_book WHERE series_id = %s AND work_id = %s", (now(conn, o["series"], "series"), now(conn, o["work"], "work")))
    elif a in ("series_name", "series_kind"):
        f = "title" if a == "series_name" else "kind"
        s = now(conn, o["series"], "series")
        q(f"UPDATE core.series SET {f} = %s WHERE id = %s", (o[f], s))
        if f == "title":        # still found by its old name
            old = q("SELECT names FROM core.series WHERE id = %s", (s,)).fetchone()[0]
            q("UPDATE core.series SET names = %s, phon = %s WHERE id = %s", (*spellings(conn, [x for x in (*old, o[f], o.get("title_rom")) if x]), s))
            if "title_rom" in o:    # the old name in English letters would stay beside the new one
                q("UPDATE core.series SET title_rom = %s WHERE id = %s", (o["title_rom"], s))
    elif a == "not_person":
        p, label = now(conn, o["person"], "person"), o.get("label")
        if label not in (None, *NO_PERSON):
            raise No(f"label is one of {', '.join(NO_PERSON)}")
        # docs/catalog/people.md "Corporate authors": an organisation stays the author of a book no person is the author of
        alone = [] if label in ("publisher", "group", "junk") else [w for (w,) in q("""WITH a AS (
                SELECT DISTINCT coalesce(e.work_id, c.on_id) w, c.person_id p FROM core.credit c LEFT JOIN core.record_link l USING (source, source_id) LEFT JOIN core.edition e ON e.id = coalesce(l.edition_id, c.on_id)
                WHERE c.role = 'author')
            SELECT w::text FROM a WHERE p = %(p)s AND w IS NOT NULL AND NOT EXISTS (SELECT 1 FROM a o WHERE o.w = a.w AND o.p <> %(p)s) ORDER BY 1""", {"p": p})]
        if alone and not label:
            raise No(f"the only author of {len(alone)} books ({', '.join(alone[:3])}{' …' if len(alone) > 3 else ''}): say what it is, \"label\": \"organisation\" keeps it on those, "
                     "\"publisher\", \"group\" or \"junk\" (a placeholder) takes it off them too")
        if not q("UPDATE core.credit SET role = 'none', basis = %s WHERE person_id = %s AND role <> 'none' AND NOT (role = 'author' AND id = ANY(%s))",
                 (who, p, of_person(conn, p, alone, "author"))).rowcount:
            raise No("credited nowhere else: it stays the author of the books no person is the author of" if alone else "credited nowhere")
    elif a == "type":
        if o["type"] not in TYPES:
            raise No(f"no type {o['type']}: {', '.join(TYPES)}, or leave_out")
        w = now(conn, o["id"], "work")
        if left_out(conn, w):
            raise No("left out of the catalog: undo that first")
        if w in sacred.BY_ID:
            raise No("a sacred text of the list has no other type")
        if o["type"] in MARKS and not o.get("reason"):
            raise No("say why (reason)")
        value(conn, w, "kind_hint", TYPES[o["type"]], who)
        q("DELETE FROM core.fixed_value WHERE thing_id = %s AND field = 'visibility' AND value = '\"unlisted\"'", (w,))     # the type says it now
        if o["type"] in MARKS:
            q("DELETE FROM core.fixed_value WHERE thing_id = %s AND field IN ('visibility', 'quiet')", (w,))
        if "quiet" in o:
            value(conn, w, "quiet", bool(o["quiet"]), who)
    elif a == "leave_out":              # no page; its records stay on it, so the importer puts the next one here too and nothing comes back
        if o.get("why") not in LEFT_OUT:
            raise No(f"why is it left out: {', '.join(LEFT_OUT)}")
        w = now(conn, o["id"], "work")
        if w in sacred.BY_ID:
            raise No("a sacred text of the list")
        if at := held_by_readers(conn, w):
            raise No(f"readers have it ({', '.join(at)})")
        if not q("UPDATE core.thing SET status = 'withheld', reason = %s WHERE id = %s AND status = 'live'", (f"left out: {o['why']}", w)).rowcount:
            raise No("it has no page")
    elif a == "sacred":                 # this book is that text (sacred.py); without a book: the text gets its page
        if not (t := sacred.BY_SLUG.get(o["text"])):
            raise No(f"no sacred text {o['text']} (src/lib/sacred-texts.json)")
        if not o.get("id"):
            if not sacred.ensure(conn, t):
                raise No("it has its page")
        else:
            w = now(conn, o["id"], "work")
            if w in sacred.BY_ID:
                raise No(f"{w} is the page of {sacred.BY_ID[w]['slug']}")
            if left_out(conn, w):
                raise No("left out of the catalog: undo that first")
            sacred.file(conn, t, w)
    elif a == "not_sacred":             # read, and it is a book: `sacred unfiled` asks no more
        works = {now(conn, i, "work") for i in o.get("ids") or [o["id"]]}
        if works & set(sacred.BY_ID):
            raise No("one of them is on the list")
        q("INSERT INTO desk.reading (thing_id, reader, verdict, at) SELECT unnest(%s::uuid[]), %s, %s, now()", (sorted(works), who, sacred.NOT_ONE))
    elif a == "one_book":
        one_book(conn, o, who)
    elif a == "set_out":                # into: the book, or the series of its volumes; not said: the one series it is in
        w = now(conn, o["id"], "work")
        to = o.get("into") or [s for (s,) in q("SELECT series_id::text FROM core.series_book WHERE work_id = %s", (w,)).fetchall()]
        if isinstance(to, list):
            if len(to) != 1 or not one(conn, "SELECT 1 FROM core.series_book b JOIN core.thing t ON t.id = b.work_id AND t.status = 'live' WHERE b.series_id = %s AND b.work_id <> %s LIMIT 1", to[0], w):
                raise No("no page to lead to: give `into`")
            to = to[0]
        kind = one(conn, "SELECT kind FROM core.thing WHERE id = %s AND status = 'live'", to)
        if kind not in ("work", "series"):
            raise No("into: a book or a series with a page")
        if left_out(conn, w) or w in sacred.BY_ID or w == to:
            raise No("not a set")
        if kind == "series" and (at := held_by_readers(conn, w)):
            raise No(f"readers have it ({', '.join(at)})")
        set_out(conn, w, to)
    elif a == "own_volumes":            # read, and each is a book (or a volume) of its own: `volumes deal` asks no more
        if o["what"] not in ("series", "set", "unsure"):       # unsure: two readers could not tell or did not agree; a person may, by the open.tsv of that round
            raise No("what: series, set or unsure")
        q("INSERT INTO desk.reading (thing_id, reader, verdict, at) SELECT unnest(%s::uuid[]), %s, %s, now()",
          (sorted({now(conn, w, "work") for w in o["works"]}), who, f"volumes: {o['what']}"))
    elif a == "give_page":              # held back as one shop's word only, and now something else vouches for it
        if not o.get("reason"):
            raise No("say what vouches for it (reason)")
        w = now(conn, o["id"], "work")
        if not q("UPDATE core.thing SET status = 'live', reason = NULL WHERE id = %s AND status = 'withheld' AND reason LIKE 'one shop only%%'", (w,)).rowcount:
            raise No("it is not held back as one shop's word only")
        q("""UPDATE core.thing SET status = 'live', reason = NULL WHERE status = 'withheld' AND reason LIKE ANY(ARRAY['one shop only%%', 'only on books without a page%%'])
             AND id IN (SELECT id FROM core.edition WHERE work_id = %s UNION SELECT l.publisher_id FROM core.record_link l JOIN core.edition e ON e.id = l.edition_id WHERE e.work_id = %s
                        UNION SELECT c.person_id FROM core.credit c JOIN core.record_link l USING (source, source_id) JOIN core.edition e ON e.id = l.edition_id WHERE e.work_id = %s)""", (w, w, w))
    elif a in ("unlist", "hide"):       # the page stays, by its address and by search; or nobody sees it
        if not o.get("reason"):         # a type says why by itself, this does not
            raise No("say why (reason), or give its type")
        value(conn, now(conn, o["id"], "work"), "visibility", {"unlist": "unlisted", "hide": "hidden"}[a], who)
    elif a == "no":
        if not q("UPDATE desk.task SET status = 'no' WHERE id = %s AND status = 'open' RETURNING 1", (o["task"],)).fetchone():
            raise No(f"no open question {o['task']}")
    elif a == "audited_ok":
        q("INSERT INTO desk.reading (thing_id, reader, verdict, at) VALUES (%s, %s, 'right', now())", (now(conn, o["id"]), who))
    else:
        raise No(f"no such action here: {a}")


def text(conn, src: str, sid: str, field: str, v, why: str, who: str) -> None:
    """What a source prints is corrected as a patch on its record (clean.patch), the one before it revoked; undo turns that round."""
    s = one(conn, "SELECT current_setting('desk.set')")
    if not one(conn, "SELECT 1 FROM clean.record WHERE source = %s AND source_id = %s", src, sid):
        raise No(f"no record {src} {sid}")
    conn.execute("UPDATE clean.patch SET revoked_at = now(), revoked_by = %s WHERE source = %s AND source_id = %s AND field = %s AND revoked_at IS NULL", (f"desk:{s}", src, sid, field))
    conn.execute("INSERT INTO clean.patch (source, source_id, op, field, value, reason, tag, decided_by) VALUES (%s, %s, 'set', %s, %s, %s, %s, %s)",
                 (src, sid, field, json.dumps(v, ensure_ascii=False), why[:500], f"desk:{s}", who))
    conn.execute("INSERT INTO desk.change (set_id, tbl, after, k_new) VALUES (%s, 'patch', %s, %s)",
                 (s, json.dumps({"source": src, "source_id": sid, "field": field, "value": v}, ensure_ascii=False), f"{src}|{sid}|{field}"))


def apply(conn, lines: list[dict], who: str) -> tuple[list, list]:
    """→ (change sets made, [(line number, why not)]). Pages are not remade here."""
    done, no = [], []
    opened(conn)
    for i, o in enumerate(lines, 1):
        try:
            with conn.transaction():
                s = one(conn, "SELECT desk.begin(%s, %s, %s)", o["action"], who, (o.get("reason") or o["action"])[:1000])
                line(conn, o, who)
                if o.get("task") and o["action"] != "no":
                    conn.execute("UPDATE desk.task SET status = 'done' WHERE id = %s", (o["task"],))
                conn.execute("SET CONSTRAINTS ALL IMMEDIATE")
                conn.execute("SET CONSTRAINTS ALL DEFERRED")
            done.append(s)
        except (No, KeyError) as e:
            no.append((i, str(e)))
        except psycopg.Error as e:
            no.append((i, str(e).split("\n")[0]))
    return done, no


def as_line(kind: str, s: str | None, o: str | None, d: dict) -> dict | None:
    """A catalog.decision row as a line; None: nothing for the core (covers and "about them" are read from the row itself)."""
    if kind in ("cover_block", "about_person"):
        return None
    if kind in ("same_person", "same_publisher") or kind.startswith("not_same_"):
        return {"action": kind, "a": s, "b": o}
    return {"action": kind} | {
        "merge_work": {"from": s, "into": o}, "same_series": {"series": s, "into": o}, "series_drop": {"series": s, "work": o}, "series_add": {"series": s, "work": o, "pos": d.get("pos")},
        "series_name": {"series": s, "title": d.get("title")}, "series_kind": {"series": s, "kind": d.get("kind")}, "holds": {"work": s, "items": d.get("items") or []},
        "translator_credit": {"work": s, "into": o, "people": d.get("person_ids") or []}, "drop_credit": {"work": s, "person": o, "role": d.get("role") or "author"},
        "work_wikidata": {"work": s, "qid": d.get("qid")}, "not_work_wikidata": {"work": s, "qid": d.get("qid")}, "person_wikidata": {"person": s, "qid": d.get("qid")},
        "work_relation": {"work": s, "original": o, "kind": d.get("kind"), "detail": d.get("detail")}, "not_person": {"person": s, "label": d.get("label")},
        "split_edition": {"work": o, "editions": [s], "into": d.get("into")},
        "isbn_same_edition": {"action": "merge_edition", "from": f"{d.get('source')}:{d.get('source_id')}", "into": s},
    }.get(kind, {})


def intake(conn) -> tuple[list, list]:
    """What staff, owners and the live site wrote since (catalog.override and catalog.decision), each once, as a correction here; what they took
    back is undone. → (change sets, [(row, why not)]). An edition split off alone; several of one decision group go together."""
    sets, no = [], []

    def take(src: str, i: int, o: dict | None, who: str) -> None:
        done, bad = apply(conn, [o], who) if o else ([], [])
        why = bad[0][1] if bad else None if o else "read from the row itself"
        conn.execute("INSERT INTO desk.intake (src, id, set_id, why) VALUES (%s, %s, %s, %s)", (src, i, done[0] if done else None, why))
        sets.extend(done)
        if bad:
            no.append((f"{src} {i} {o['action']}", why))
    for i, et, e, f, v, who, src in conn.execute("""SELECT id, entity_type, entity_id::text, field, value, editor, source FROM catalog.override o
            WHERE NOT EXISTS (SELECT 1 FROM desk.intake d WHERE d.src = 'override' AND d.id = o.id) ORDER BY created_at, id""").fetchall():
        take("override", i, {"action": "set", "entity_type": et, "id": e, "field": f, "value": v, "reason": f"edit in the app ({src or 'staff'})"}, src if (src or "").startswith("owner") else f"app:{who}")
    groups: dict = {}
    for i, k, s, o, d, who, note in conn.execute("""SELECT id, kind, subject_id::text, object_id::text, data, decided_by, note FROM catalog.decision o
            WHERE revoked_at IS NULL AND NOT EXISTS (SELECT 1 FROM desk.intake d WHERE d.src = 'decision' AND d.id = o.id) ORDER BY id""").fetchall():
        x = as_line(k, s, o, d or {})
        if k == "split_edition" and (g := (d or {}).get("group")):
            groups.setdefault((g, o), []).append((i, x, who, note))
            continue
        take("decision", i, x and x | {"reason": note or k}, f"app:{who}")
    for rows in groups.values():
        first, x, who, note = rows[0]
        take("decision", first, x | {"editions": [e for _, y, *_ in rows for e in y["editions"]], "reason": note or "split_edition"}, f"app:{who}")
        for i, *_ in rows[1:]:
            conn.execute("INSERT INTO desk.intake (src, id, why) VALUES ('decision', %s, %s)", (i, f"with {first}"))
    # taken back in the app: undone here, unless something later rests on it
    for src, i, s in conn.execute("""SELECT d.src, d.id, d.set_id FROM desk.intake d WHERE d.set_id IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM desk.change_set u WHERE u.undoes = d.set_id)
            AND NOT EXISTS (SELECT 1 FROM catalog.override o WHERE d.src = 'override' AND o.id = d.id)
            AND NOT EXISTS (SELECT 1 FROM catalog.decision o WHERE d.src = 'decision' AND o.id = d.id AND o.revoked_at IS NULL) ORDER BY d.set_id DESC""").fetchall():
        try:
            sets.append(undo(conn, s, "app", "taken back in the app"))
        except psycopg.Error as e:
            no.append((f"{src} {i} taken back", str(e).split("\n")[0]))
    return sets, no


def undo(conn, s: int, who: str, why: str) -> int:
    opened(conn)
    if not one(conn, "SELECT to_regprocedure('desk.log_note()')"):
        raise SystemExit("undo needs sql/core/001_undo_notes.sql: python -m boio_catalog core migrate")
    with conn.transaction():
        u = one(conn, "SELECT desk.undo(%s, %s, %s)", s, who, why)
        conn.execute("SET CONSTRAINTS ALL IMMEDIATE")
        conn.execute("SET CONSTRAINTS ALL DEFERRED")
    return u


def finish(conn, sets: list[int]) -> Counter:
    """The pages these change sets touch, remade; readers' shelves follow. What was edited in the app meanwhile is taken in first: a remake
    writes the page from the core, and an edit the core has not heard of would be gone from it."""
    more, no = intake(conn)
    for i, why in no:
        print(f"{i}: {why}")
    sets = [*sets, *more]
    n = pages.remake(conn, **pages.touched(conn, sets)) if sets else Counter()
    if one(conn, "SELECT to_regclass('ops.id_move')"):
        n["reader rows"] = one(conn, "SELECT ops.reconcile_catalog_ids()")
    n["app edits taken in"] = len(more)
    return +n


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("step", choices=("apply", "intake", "undo", "show", "tasks"))
    p.add_argument("what", nargs="?")
    p.add_argument("--who", default="staff")
    p.add_argument("--why", default="")
    p.add_argument("--dry-run", action="store_true")
    a = p.parse_args()
    from .db import connect, writing
    with connect() as c:
        t0 = time.monotonic()
        if a.step in ("apply", "intake", "undo"):
            writing(c, f"desk {a.step}")
        if a.step == "show":
            print(c.execute("SELECT action, who, why, at, undoes FROM desk.change_set WHERE id = %s", (a.what,)).fetchone())
            for r in c.execute("SELECT tbl, before, after FROM desk.change WHERE set_id = %s ORDER BY id", (a.what,)):
                print("  ", *r)
            return
        if a.step == "tasks":
            for i, k, t, x in c.execute("SELECT id, kind, thing_id::text, proposal FROM desk.task WHERE status = 'open' AND (%s::text IS NULL OR kind = %s) ORDER BY priority DESC, id", (a.what, a.what)):
                print(json.dumps({"task": i, "kind": k, "about": t, **x}, ensure_ascii=False))
            return
        if a.step == "undo":
            sets, no = [undo(c, int(a.what), a.who, a.why)], []
        elif a.step == "intake":
            sets, no = intake(c)
        else:
            with open(a.what, encoding="utf-8") as f:
                sets, no = apply(c, [json.loads(x) for x in f if x.strip()], a.who)
        for i, why in no:
            print(f"{'line ' if isinstance(i, int) else ''}{i}: {why}")
        print(f"{len(sets)} done ({sets[0]}..{sets[-1]}), {len(no)} not" if sets else f"none done, {len(no)} not")
        if a.dry_run:
            c.rollback()
            return
        print("pages:", dict(finish(c, sets)), f"{time.monotonic() - t0:.0f} s")
        c.commit()


if __name__ == "__main__":
    main()
