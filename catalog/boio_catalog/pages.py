"""Pages from the core: catalog.* rows of any set of books, people, publishers and series. docs/catalog/overview.md.

    from boio_catalog.pages import remake
    remake(conn, works={…}, people={…}, publishers={…}, series={…})     # those pages and what hangs on them
    remake(conn)                                                         # all of them

Reads core.*, clean.record with its patches, and outside facts (raw.record, catalog.enrichment). Writes only rows that differ, in the
caller's transaction. The formulas are core_pages.py and core_pages2.py. Search (serving.book_search) is refreshed once per session.
"""
from __future__ import annotations

import json
import re
from collections import Counter, defaultdict
from weakref import WeakKeyDictionary

from . import clean as cleaning
from . import enrich, ol_covers, publishers as pubs, purok, sacred
from .alalc import is_alalc, title_lexicon, to_bangla
from .bn_names import load_names
from .build import (COVER_SOURCE, DESCRIPTION_LICENSE, DISPLAY_DESCRIPTION_SOURCES, PROFILE_FIELDS, Cand, RegistrantBlocks, _publisher_rows, _year,
                    author_languages, clean as clean_text, contents_lines, description_value, ol_description, same_original)
from .core_pages import ROLES, edition_credits, edition_row, record_order, work_row
from .core_pages2 import edition_publisher, listing, person_name
from .en_names import load_names as load_en_names
from .sets import fill_sets
from .text import is_academic, is_bangla, strip_subtitle_tag, strip_title_tags
from .volumes import ends, layout, of_a_volume, volume_of

SCHEME = {"nanl": "nanl", "rokomari": "rokomari_id", "ol_edition": "ol_edition", "purok": "purok"}
WORK = ("id", "title", "title_rom", "subtitle", "orig_lang", "orig_title", "first_year", "extra", "description", "description_source", "description_url",
        "visibility", "kind_hint", "kind", "description_en", "quiet", "together")
EDITION = ("id", "work_id", "isbn13", "title", "title_rom", "subtitle", "publisher_id", "pub_year", "edition_stmt", "pages", "lang", "format",
           "price_bdt", "price_date", "extra")
PERSON = ("id", "name_bn", "name_rom", "born", "died", "wikidata_qid", "ol_key", "bio_bn", "bio_en", "bio_source", "profile")
PUBLISHER = ("id", "name_bn", "name_en", "name_source", "distributor", "city", "country", "kind", "isbn_prefixes", "verified", "works", "listed_works",
             "editions", "visibility", "evidence", "website")
J = lambda v: json.dumps(v, ensure_ascii=False)


# ───────────── reading ─────────────

def records(conn, keys: set | None) -> list[Cand]:
    """clean.record with its patches; keys: (source, source_id), None for all. An ebook or audiobook is called what its book is called."""
    out = []
    for src in cleaning.SOURCES:
        if keys is None:
            cs = cleaning.read(conn, src, Counter())
        else:
            ids = [i for s, i in keys if s == src]
            if not ids:
                continue
            fixes = defaultdict(list)
            for sid, pid, op, field, value in conn.execute("""SELECT source_id, id, op, field, value FROM clean.patch
                    WHERE source = %s AND source_id = ANY(%s) AND revoked_at IS NULL ORDER BY id""", (src, ids)):
                fixes[sid].append((pid, op, field, value))
            cs = [Cand(**cleaning.apply_patches(d, fixes[i], Counter())) for i, d in conn.execute(
                "SELECT source_id, data FROM clean.record WHERE source = %s AND source_id = ANY(%s)", (src, ids))]
        if src == purok.SOURCE:
            have = {c.source_id for c in cs}
            of = {c.edition_of for c in cs if c.edition_of} - have
            base = [c for c in records(conn, {(src, i) for i in of})] if of else []
            purok.place_formats(lines := cs + base)
            cs = [c for c in lines if c.source_id in have]
        out += cs
    return out


class Slice:
    """What the core says about some books: their editions, records, credits and our values."""

    def __init__(self, conn, works: set | None):
        q, only = conn.execute, "" if works is None else "AND e.work_id = ANY(%s::uuid[])"
        arg = () if works is None else (list(works),)
        self.eds, self.work_of, self.recs, self.house = defaultdict(list), {}, defaultdict(list), {}
        for e, w in q(f"""SELECT e.id::text, e.work_id::text FROM core.edition e JOIN core.thing t ON t.id = e.id AND t.status = 'live'
                          JOIN core.thing b ON b.id = e.work_id AND b.status = 'live' WHERE true {only}""", arg):
            self.eds[w].append(e)
            self.work_of[e] = w
        ids = None if works is None else list(self.work_of)
        lim, a = ("", ()) if ids is None else ("WHERE edition_id = ANY(%s::uuid[])", (ids,))
        link = {}
        for s, i, e, p in q(f"SELECT source, source_id, edition_id::text, publisher_id::text FROM core.record_link {lim}", a):
            if e in self.work_of:
                link[(s, i)], self.house[(s, i)] = e, p
        for c in records(conn, None if works is None else set(link)):
            if (e := link.get((c.source, c.source_id))):
                self.recs[e].append(c)
        self.fixed = fixed(conn, None if works is None else [*works, *self.work_of])
        for e, cs in self.recs.items():       # of two records of one source, the one that spoke when the core was filled
            first = self.fixed[e].get("first record")
            cs.sort(key=lambda c: (c.prio, c.source, c.source_id != first, record_order(c)))
        for es in self.eds.values():
            es.sort(key=lambda e: record_order(min(self.recs[e], key=record_order)) if self.recs[e] else (9, e))
        self.credits, self.added, self.names = defaultdict(list), defaultdict(list), defaultdict(list)
        lim, a = ("", ()) if ids is None else ("""WHERE c.on_id = ANY(%s::uuid[]) OR (c.source, c.source_id) IN
            (SELECT source, source_id FROM core.record_link WHERE edition_id = ANY(%s::uuid[]))""", (ids, ids))
        for s, i, on, said, pos, p, r, n in q(f"""SELECT source, source_id, on_id::text, role_said, position, person_id::text, role, name FROM core.credit c {lim}""", a):
            (self.added[on] if on else self.credits[(s, i, said)]).append((pos, str(p), r))
            if s and p:
                self.names[(s, i)].append((p, r, n))
        self.isbn = defaultdict(list)
        lim, a = ("", ()) if ids is None else ("WHERE edition_id = ANY(%s::uuid[])", (ids,))
        for x, e, k in q(f"SELECT isbn, edition_id::text, kind FROM core.isbn {lim} ORDER BY isbn", a):
            self.isbn[e].append((x, k))
        self.outside = outside(conn, None if works is None else list(works))
        self.rows = {e: edition_row(cs) for e, cs in self.recs.items()}
        self.people = {e: edition_credits(cs, self.credits, self.added[e]) for e, cs in self.recs.items()}


def fixed(conn, ids: list | None) -> dict:
    out = defaultdict(dict)
    for t, f, v, b in conn.execute("SELECT thing_id::text, field, value, basis FROM core.fixed_value" + ("" if ids is None else " WHERE thing_id = ANY(%s::uuid[])"),
                                   () if ids is None else (ids,)):
        out[t][f] = v
        if f in ("bio_bn", "bio_en"):
            out[t]["bio by"] = "author" if b.startswith("owner:") else "boio"     # no librarians yet: what the desk writes is Boi-O's
    return out


def outside(conn, ids: list | None) -> dict:
    out = defaultdict(lambda: defaultdict(list))
    for t, s, v in conn.execute("SELECT thing_id::text, scheme, value FROM core.external_id" + ("" if ids is None else " WHERE thing_id = ANY(%s::uuid[])")
                                + " ORDER BY scheme, value", () if ids is None else (ids,)):
        out[t][s].append(v)
    return out


def raw(conn, source: str, ids, what: str = "data") -> dict:
    ids = [i for i in set(ids) if i]
    return dict(conn.execute(f"SELECT source_id, {what} FROM raw.record WHERE source = %s AND source_id = ANY(%s)", (source, ids)).fetchall()) if ids else {}


_ONCE: WeakKeyDictionary = WeakKeyDictionary()


def once(conn, name: str, read):
    """Small tables that no correction changes, read once per connection: a session makes many small remakes."""
    held = _ONCE.setdefault(conn, {})
    if name not in held:
        held[name] = read()
    return held[name]


def facts(conn, name: str) -> set:
    return once(conn, "fact " + name, lambda: {k for (k,) in conn.execute("SELECT key FROM core.fact WHERE name = %s", (name,))})


# ───────────── writing ─────────────

def sync(conn, table: str, cols: tuple, rows, scope: str, args: tuple, key: tuple) -> int:
    """catalog.<table> rows inside `scope` become `rows`; rows that are the same are not touched. → rows changed."""
    q, c, k = conn.execute, ", ".join(cols), " AND ".join(f"t.{x} = n.{x}" for x in key)
    tmp = "new_" + table
    q(f"DROP TABLE IF EXISTS {tmp}")
    q(f"CREATE TEMP TABLE {tmp} AS SELECT {c} FROM catalog.{table} LIMIT 0")
    with conn.cursor().copy(f"COPY {tmp} ({c}) FROM STDIN") as cp:
        for r in rows:
            cp.write_row(r)
    q(f"CREATE INDEX ON {tmp} ({', '.join(key)})")
    q(f"ANALYZE {tmp}")
    differ = " OR ".join(f"t.{x} IS DISTINCT FROM n.{x}" for x in cols if x not in key) or "false"
    n = q(f"DELETE FROM catalog.{table} t WHERE {scope} AND NOT EXISTS (SELECT 1 FROM {tmp} n WHERE {k})", args).rowcount
    if differ != "false":
        rest = [x for x in cols if x not in key]
        n += q(f"UPDATE catalog.{table} t SET {', '.join(f'{x} = n.{x}' for x in rest)} FROM {tmp} n WHERE {k} AND ({differ})").rowcount
    n += q(f"INSERT INTO catalog.{table} ({c}) SELECT {c} FROM {tmp} n WHERE NOT EXISTS (SELECT 1 FROM catalog.{table} t WHERE {k})").rowcount
    q(f"DROP TABLE {tmp}")
    return n


def aliases(conn, etype: str, rows: list) -> list[tuple]:
    """(entity id, text, kind) → alias rows: one per folded text, the first kept."""
    if not rows:
        return []
    conn.execute("CREATE TEMP TABLE IF NOT EXISTS alias_in (n int, id uuid, text text, kind text)")
    conn.execute("TRUNCATE alias_in")
    with conn.cursor().copy("COPY alias_in FROM STDIN") as cp:
        for i, r in enumerate(rows):
            cp.write_row((i, *r))
    return conn.execute("""SELECT DISTINCT ON (id, f) %s, id, text, f, kind FROM (SELECT *, catalog.norm(text) AS f FROM alias_in) x
                           WHERE f IS NOT NULL ORDER BY id, f, n""", (etype,)).fetchall()


# ───────────── books ─────────────

def covers_off(conn) -> tuple[set, set]:
    """(addresses, editions) whose cover is not shown: a picture that failed, or one taken down by address, picture or edition."""
    off = conn.execute("SELECT data->>'url', data->>'file', data->>'edition' FROM catalog.decision WHERE kind = 'cover_block' AND revoked_at IS NULL").fetchall()
    urls, files, eds = ({x for x in col if x} for col in zip(*off)) if off else (set(), set(), set())
    bad = conn.execute("SELECT url FROM clean.cover_file WHERE status IN ('placeholder', 'broken', 'rejected') OR key = ANY(%s)", (list(files),))
    return urls | {u for (u,) in bad}, eds


def scripture_page(s: Slice, w: str, es: list, house: dict, t: dict) -> list[tuple]:
    """A sacred text (sacred.py): its page is what our list says, whatever its printings say. They stay behind it as editions, so an ISBN or a
    shop's name for it finds the page; the app shows none of them. → edition rows"""
    text, rows = sacred.BY_ID[w], []
    t["work"].append((w, text["bn"], text["en"], None, None, None, None, "{}", None, None, None, "listed", "scripture", "single", None, False, False))
    t["alias"] += [(w, x, "variant") for x in text.get("aka", ())]
    for e in es:
        cs, r = s.recs[e], s.rows.get(e) or edition_row([])
        house[e] = s.fixed[e]["publisher_id"] if "publisher_id" in s.fixed[e] else edition_publisher(cs, s.house) if cs else None
        rows.append((e, w, next((x for x, k in s.isbn[e] if k == "own"), None), r["title"] or text["bn"], r["title_rom"], r["subtitle"], house[e], r["pub_year"],
                     r["edition_stmt"], r["pages"], r["lang"], r["format"], None, None, "{}"))
        t["contribution"] += [(e, p, role, i) for i, (p, role) in enumerate(s.people.get(e, ()))]
        t["identifier"] += {("edition", e, SCHEME[c.source], c.source_id) for c in cs}
        t["identifier"] += {("edition", e, {"alt": "isbn13_alt", "claimed": "isbn_claimed"}[k], x) for x, k in s.isbn[e] if k != "own"}
    return rows


def latin_form(title: str, rom: str | None) -> str | None:
    """The Latin form of a title that is in Latin letters already ends where the title does: what a source adds after it ("penguin twentieth
    century classics", "an inspector rebus novel") would stand under the title like a subtitle."""
    if not rom or is_bangla(title):
        return rom
    words, got = (re.findall(r"\w+", x.lower()) for x in (title, rom))
    return " ".join(words) if words and len(got) > len(words) and got[:len(words)] == words else rom


def books(conn, works: set | None) -> Counter:
    """catalog.* rows of these books and their editions."""
    s, n, q = Slice(conn, works), Counter(), conn.execute
    ids = list(s.eds) if works is None else list(works)
    lexicon, translated, institutions = facts(conn, "bangla title word"), facts(conn, "translated author"), facts(conn, "institution")
    item = raw(conn, "wikidata_work", (x for w in ids for x in s.outside[w]["wikidata"]))
    published = raw(conn, "wikidata_work_facts", (x for w in ids for x in s.outside[w]["wikidata"]), "data->'published'")
    article = raw(conn, "wikipedia", (x for w in ids for x in s.outside[w]["wikidata"]))
    olw = raw(conn, "ol_work", (c.ol_work for cs in s.recs.values() for c in cs))
    said = once(conn, "said", lambda: {i: (clean_text(t), lang) for i, t, lang in q("""SELECT source_id, data->>'orig_title', data->>'orig_lang' FROM raw.record
        WHERE source = 'purok' AND data->>'orig_lang' IS NOT NULL AND NOT data ? 'retired'""")})
    writers = {p for cr in s.people.values() for p, r in cr if r == "author"}
    life = {p: (d, qid) for p, d, qid in q("SELECT id::text, died, wikidata_qid FROM catalog.person WHERE id = ANY(%s::uuid[])", (list(writers),))}
    languages = once(conn, "languages", lambda: author_languages(conn))
    title_en = dict(q("SELECT work_id::text, title_en FROM clean.work_title_en WHERE revoked_at IS NULL" + ("" if works is None else " AND work_id = ANY(%s)"),
                      () if works is None else (ids,)).fetchall())
    summary = defaultdict(dict)
    for w, f, lang, v in q(f"SELECT id::text, field, lang, value FROM ({enrich.LIVE}) x" + ("" if works is None else " WHERE id = ANY(%s::uuid[])"),
                           ("work",) if works is None else ("work", ids)):
        if f == "description" and lang in ("bn", "en"):
            summary[w][lang] = v.get("text")
    # a one-book page has the texts of all the pages it came from: its own first, and never one that is about a single volume (D-122)
    whole = [w for w in ids if s.fixed[w].get("one_book")]
    texts: dict = defaultdict(dict)
    for w, e, lang, v in q("""SELECT coalesce(r.new_id, e.entity_id)::text w, e.entity_id::text, e.lang, e.value->>'text' FROM catalog.enrichment e LEFT JOIN catalog.redirect r ON r.old_id = e.entity_id
            WHERE e.revoked_at IS NULL AND e.tier IN (1, 2) AND e.entity_type = 'work' AND e.field = 'description' AND e.lang IN ('bn', 'en') AND coalesce(r.new_id, e.entity_id) = ANY(%s::uuid[])
            ORDER BY r.new_id IS NOT NULL, e.created_at DESC, e.id DESC""", (whole,)):
        texts[w].setdefault(e, {}).setdefault(lang, v)
    for w in whole:
        summary[w] = next((x for x in texts[w].values() if not any(map(of_a_volume, x.values()))), {})
    off, no_cover = covers_off(conn)
    copy = once(conn, "copies", lambda: dict(q("SELECT url, key FROM clean.cover_file WHERE status = 'ok'").fetchall()))
    media = {}
    for e, u in q("SELECT entity_id::text, url FROM clean.publisher_media WHERE kind = 'cover' ORDER BY entity_id, site"):
        media.setdefault(e, u)
    seen_at = q("SELECT max(seen_at) FROM catalog.offer").fetchone()[0]

    t: dict = defaultdict(list)
    house = {}
    for w, es in s.eds.items():
        if w in sacred.BY_ID:
            t["edition"] += scripture_page(s, w, es, house, t)
            continue
        mine = s.fixed[w]
        eds = [(s.rows[e], s.people[e], s.recs[e]) for e in es]
        q1 = next(iter(s.outside[w]["wikidata"]), None)
        ol = next((c.ol_work for _, _, cs in eds for c in cs if c.ol_work), None)
        if ol in olw and not isinstance(olw[ol], tuple):
            olw[ol] = (_year(olw[ol].get("first_publish_date")), ol_description(olw[ol]))
        row = work_row(eds, {
            "lexicon": lexicon, "translated": translated, "wikidata": item.get(q1), "published": published.get(q1), "title_en": title_en.get(w),
            "said": [said[c.source_id] for _, _, cs in eds for c in cs if c.source == purok.SOURCE and c.source_id in said],
            "author_lang": lambda p: languages.get(life.get(p, (None, None))[1]), "died": lambda p: life.get(p, (None, None))[0],
            "ol_year": olw.get(ol, (None, None))[0], "today": {"title": mine.get("tie title"), "title_rom": mine.get("tie title_rom")}})
        for e in es:
            # an override of the publisher is a person's choice; else the record that names it best
            house[e] = s.fixed[e]["publisher_id"] if "publisher_id" in s.fixed[e] else edition_publisher(s.recs[e], s.house)
        vis, hint = listing(row["title"], [(s.rows[e], s.recs[e], [x for x, k in s.isbn[e] if k != "claimed"]) for e in es], [house[e] for e in es], institutions, (mine["kind_hint"],) if "kind_hint" in mine else ())
        if hint == "scripture":     # said to be one, not filed under its text yet (sacred.py): nothing half sorted is shown
            mine = mine | {"visibility": "hidden"}
        for f in ("title", "orig_title"):     # "Klara and the Sun: A novel": the cover says so, the title does not
            row[f] = strip_subtitle_tag(row[f])
        lib = None if is_bangla(row["title"]) else row["title"]
        row |= {f: v for f, v in mine.items() if f in row}
        if "orig_title" not in mine:   # a corrected title takes the misspelt "original" along; readers would see the old one below it
            slip = "title" in mine and row["orig_lang"] == "bn" and is_bangla(row["title"]) and row["orig_title"] and not is_bangla(row["orig_title"])
            row["orig_title"] = row["title"] if slip else same_original(row["title"], row["orig_title"], row["orig_lang"])

        # what the sources call it, for search
        roms = Counter(r["title_rom"] for r, _, _ in eds if r["title_rom"])
        if "title_rom" not in mine and (short := latin_form(row["title"], row["title_rom"])) != row["title_rom"]:
            t["alias"].append((w, row["title_rom"], "romanized"))
            row["title_rom"] = short
        if roms and title_en.get(w) and (top := roms.most_common(1)[0][0]) != title_en[w]:
            t["alias"].append((w, top, "romanized"))
        conv = [to_bangla(strip_title_tags(r["title"]) or r["title"]) for r, _, _ in eds if r["title"] and not is_bangla(r["title"]) and is_alalc(r["title"])]
        if lib or not any(is_bangla(r["title"]) for r, _, _ in eds):
            t["alias"] += [(w, x, "converted") for x in list(dict.fromkeys(x for x in conv if x))[:3]]

        about = {}
        if (wk := article.get(q1)) and wk.get("extract") and wk.get("url"):
            about["wikipedia"] = (wk.get("lang"), wk["extract"], wk["url"])
        for k in dict.fromkeys(c.ol_work for _, _, cs in eds for c in cs if c.ol_work):
            d = olw.get(k)
            d = d[1] if isinstance(d, tuple) else ol_description(d) if d else None
            if d:
                about["openlibrary"] = ("bn" if is_bangla(d) else "en", d, f"https://openlibrary.org{k}")
                break
        shop = [(c.description, c.offer_url) for _, _, cs in eds for c in cs if c.source == "rokomari" and c.description and c.offer_url]
        if shop:
            d, u = max(shop, key=lambda x: (is_bangla(x[0]), len(x[0])))
            about["rokomari"] = ("bn" if is_bangla(d) else "en", d, u)
        t["description"] += [(w, src, lang, d, u, DESCRIPTION_LICENSE.get(src)) for src, (lang, d, u) in about.items()]
        shown = next(((about[x][1], x, about[x][2]) for x in DISPLAY_DESCRIPTION_SOURCES if x in about), (None, None, None))
        en = None
        if (b := summary.get(w)) and (shown[1] is None or shown[1] in enrich.SUMMARY_REPLACES):
            shown, en = (b.get("bn") or b.get("en"), "boio", None), b.get("en")
        if "description" in mine and (d := description_value(mine["description"])):
            shown, en = d, (mine["description"].get("en") or "").strip() or None if isinstance(mine["description"], dict) else None
        extra = {"contents": lines} if (lines := contents_lines(mine.get("contents"))) else {}
        volume = {}
        if told := mine.get("one_book"):     # one book in volumes (D-122): which volume each edition is, and how long the whole is
            vs, extra["one_book"] = layout([(s.fixed[e]["volume"] if "volume" in s.fixed[e] else volume_of(s.rows[e]["title"]),
                                             s.fixed[e].get("pages") or s.rows[e]["pages"], house[e]) for e in es], told if type(told) is int else None)
            volume = {e: v for e, v in zip(es, vs) if v}
        t["work"].append((w, row["title"], row["title_rom"], row["subtitle"], row["orig_lang"], row["orig_title"], row["first_year"], J(extra), *shown,
                          mine.get("visibility", vis), hint, mine.get("kind") or ("periodical" if hint == "periodical" else "single"), en, bool(mine.get("quiet")), bool(mine.get("together"))))
        t["subject"] += {(w, x[:300], "openlibrary" if c.source == "ol_edition" else c.source) for _, _, cs in eds for c in cs for x in c.subjects}
        t["identifier"] += [("work", w, sch, v) for sch in s.outside[w] for v in s.outside[w][sch]]
        for e in es:
            cs, r, own = s.recs[e], dict(s.rows[e]), s.fixed[e]
            reg = next((c.date for c in cs if c.source == "nanl" and c.date), None)
            st = {"isbn_registered": reg} if reg else {}
            price_date = next((c.price_date for c in cs if c.price is not None and c.price_date), None) if r["price_bdt"] is not None else None
            r["title"] = strip_subtitle_tag(r["title"])
            r |= {f: v for f, v in own.items() if f in r}
            if e in volume:
                st["volume"] = volume[e]
            if "publisher_status" in own:
                st["publisher_status"] = own["publisher_status"]
            elif "publisher_id" in own:
                st["publisher_status"] = "manual"
            t["edition"].append((e, w, next((x for x, k in s.isbn[e] if k == "own"), None), r["title"], r["title_rom"], r["subtitle"], house[e], r["pub_year"],
                                 r["edition_stmt"], r["pages"], r["lang"], r["format"], r["price_bdt"], price_date, J(st)))
            t["contribution"] += [(e, p, role, i) for i, (p, role) in enumerate(s.people[e])]
            on_page = {p for p, _ in s.people[e]}
            t["credit_source"] += {(e, p, role, c.source, c.source_id, name) for c in cs for p, role, name in s.names[(c.source, c.source_id)] if p in on_page and role != "none"}
            t["identifier"] += {("edition", e, SCHEME[c.source], c.source_id) for c in cs}
            t["identifier"] += {("edition", e, {"alt": "isbn13_alt", "claimed": "isbn_claimed"}[k], x) for x, k in s.isbn[e] if k != "own"}
            t["edition alias"] += [(e, a, "romanized") for c in cs for a in c.aliases]
            best = {}
            for c in cs:       # of one source the newest record's picture
                if c.cover and c.cover not in off:
                    best[COVER_SOURCE["ol_edition" if ol_covers.cover_id(c.cover) else c.source]] = c.cover
            if e in media and media[e] not in off:
                best.setdefault(COVER_SOURCE["purok"], media[e])
            t["cover"] += [] if e in no_cover else [(e, src, url, rights, copy.get(url)) for (src, rights), url in best.items()]
            rk = sorted((c for c in cs if c.source == "rokomari" and c.offer_url), key=lambda c: (c.offer_price is None, int(c.source_id) if c.source_id.isdigit() else 1 << 60))
            t["offer"] += [(e, "rokomari", rk[0].offer_url, rk[0].offer_price, seen_at)] if rk else []

    # editions that belonged to these books, or to any book now gone from the core
    eds = list(s.work_of)
    q("CREATE TEMP TABLE IF NOT EXISTS old_ed (id uuid PRIMARY KEY)")
    q("TRUNCATE old_ed")
    q("INSERT INTO old_ed SELECT id FROM catalog.edition" + ("" if works is None else " WHERE work_id = ANY(%s::uuid[]) OR id = ANY(%s::uuid[])"), () if works is None else (ids, eds))
    q("INSERT INTO old_ed SELECT unnest(%s::uuid[]) ON CONFLICT DO NOTHING", (eds,))
    q("ANALYZE old_ed")
    of_ed, of_work = "t.edition_id IN (SELECT id FROM old_ed)", "true" if works is None else "t.work_id = ANY(%s::uuid[])"
    wa = () if works is None else (ids,)
    # the row a foreign key needs first, the row it holds last
    keep = {"work": t["work"], "edition": t["edition"]}
    n["contribution"] = q(f"DELETE FROM catalog.contribution t WHERE {of_ed} AND edition_id <> ALL(%s::uuid[])", (eds,)).rowcount if works is not None else 0
    q("SET LOCAL session_replication_role = replica")       # foreign keys: checked by whole() and by remake() at the end
    n["work"] = sync(conn, "work", WORK, keep["work"], "true" if works is None else "t.id = ANY(%s::uuid[])", wa, ("id",))
    if t["edition"]:     # an ISBN may move between two editions: free it first, it is unique
        with conn.cursor() as cur:
            cur.execute("CREATE TEMP TABLE IF NOT EXISTS isbn_now (id uuid, isbn text)")
            cur.execute("TRUNCATE isbn_now")
            with cur.copy("COPY isbn_now FROM STDIN") as cp:
                for x in t["edition"]:
                    cp.write_row((x[0], x[2]))
        q("ANALYZE isbn_now")
        q("UPDATE catalog.edition e SET isbn13 = NULL FROM isbn_now i WHERE i.id = e.id AND e.isbn13 IS NOT NULL AND i.isbn IS DISTINCT FROM e.isbn13")
    n["edition"] = sync(conn, "edition", EDITION, keep["edition"], "t.id IN (SELECT id FROM old_ed)", (), ("id",))
    n["contribution"] += sync(conn, "contribution", ("edition_id", "person_id", "role", "position"), t["contribution"], of_ed, (), ("edition_id", "person_id", "role"))
    n["credit_source"] = sync(conn, "credit_source", ("edition_id", "person_id", "role", "source", "source_id", "name"), t["credit_source"], of_ed, (),
                              ("edition_id", "person_id", "role", "source", "source_id", "name"))
    n["identifier"] = sync(conn, "identifier", ("entity_type", "entity_id", "scheme", "value"), t["identifier"],
                           "((t.entity_type = 'edition' AND t.entity_id IN (SELECT id FROM old_ed)) OR (t.entity_type = 'work'"
                           + (")" if works is None else " AND t.entity_id = ANY(%s::uuid[]))") + ")", wa, ("entity_type", "entity_id", "scheme", "value"))
    col = ("entity_type", "entity_id", "text", "norm", "kind")
    n["alias"] = sync(conn, "alias", col, aliases(conn, "work", t["alias"]), "t.entity_type = 'work'" + ("" if works is None else " AND t.entity_id = ANY(%s::uuid[])"), wa,
                      ("entity_type", "entity_id", "norm"))
    n["alias"] += sync(conn, "alias", col, aliases(conn, "edition", t["edition alias"]), "t.entity_type = 'edition' AND t.entity_id IN (SELECT id FROM old_ed)", (),
                       ("entity_type", "entity_id", "norm"))
    n["subject"] = sync(conn, "subject", ("work_id", "subject", "source"), t["subject"], of_work, wa, ("work_id", "subject", "source"))
    n["description"] = sync(conn, "description", ("work_id", "source", "lang", "text", "url", "license"), t["description"], of_work, wa, ("work_id", "source"))
    n["cover"] = sync(conn, "cover", ("edition_id", "source", "url", "rights", "file"), t["cover"], of_ed, (), ("edition_id", "source"))
    n["offer"] = sync(conn, "offer", ("edition_id", "seller", "url", "price_bdt", "seen_at"), t["offer"], of_ed, (), ("edition_id", "seller"))

    lines = q("""SELECT c.work_id, c.position, c.text, c.author, t.id, c.basis FROM core.contents c JOIN core.thing b ON b.id = c.work_id AND b.status = 'live'
                 LEFT JOIN core.thing t ON t.id = c.holds_work AND t.status = 'live'""" + ("" if works is None else " WHERE c.work_id = ANY(%s::uuid[])"), wa).fetchall()
    n["work_content"] = sync(conn, "work_content", ("work_id", "position", "title", "author", "contained_work_id", "source"), lines, of_work, wa, ("work_id", "position"))
    links = q("""SELECT l.a, l.b, l.kind, l.detail FROM core.work_link l JOIN core.thing a ON a.id = l.a AND a.status = 'live' JOIN core.thing b ON b.id = l.b AND b.status = 'live'"""
              + ("" if works is None else " WHERE l.a = ANY(%s::uuid[]) OR l.b = ANY(%s::uuid[])"), wa * 2).fetchall()
    n["work_relation"] = sync(conn, "work_relation", ("work_id", "related_work_id", "kind", "detail"), links,
                              "true" if works is None else "(t.work_id = ANY(%s::uuid[]) OR t.related_work_id = ANY(%s::uuid[]))", wa * 2, ("work_id", "related_work_id", "kind"))
    q("SET LOCAL session_replication_role = origin")
    return n


# ───────────── people, publishers, series ─────────────

def people(conn, ids: set | None) -> Counter:
    """catalog.person rows: a person has a page while a live edition credits them, or they have claimed it."""
    q, n = conn.execute, Counter()
    lim, a = ("", ()) if ids is None else (" AND p.id = ANY(%s::uuid[])", (list(ids),))
    mine = {p for (p,) in q(f"""SELECT p.id::text FROM core.thing p WHERE p.kind = 'person' AND p.status <> 'merged' {lim} AND (
        EXISTS (SELECT 1 FROM catalog.contribution c WHERE c.person_id = p.id) OR EXISTS (SELECT 1 FROM catalog.owner o WHERE o.entity_type = 'person' AND o.entity_id = p.id))""", a)}
    some = list(mine)
    spell = defaultdict(Counter)
    for p, name, k in q("SELECT person_id::text, name, count(*) FROM core.credit WHERE person_id = ANY(%s::uuid[]) AND source IS NOT NULL GROUP BY 1, 2", (some,)):
        spell[p][name] = k
    out, own = outside(conn, None if ids is None else some), fixed(conn, None if ids is None else some)
    ol = raw(conn, "ol_author", (v for p in mine for v in out[p]["ol_author"]))
    for p in mine:
        for k in out[p]["ol_author"]:
            d = ol.get(k) or {}
            for x in (d.get("name"), *(d.get("alternate_names") or [])):
                if isinstance(x, str) and (x := clean_text(x)):
                    spell[p][x] += 1
    bn_of, en_of = once(conn, "names bn", lambda: load_names(conn)), once(conn, "names en", lambda: load_en_names(conn))
    lim2, a2 = ("", ()) if ids is None else (" WHERE id = ANY(%s::uuid[])", (some,))
    said = defaultdict(list)
    for p, f, lang, v in q(f"SELECT id::text, field, lang, value FROM ({enrich.LIVE}) x{lim2}", ("person", *a2)):
        said[p].append((f, lang, v))
    credited = {p: v for p, v in q(f"SELECT id::text, value FROM ({enrich.CREDITED}) x{lim2}", a2)}
    own_page = {p for (p,) in q(enrich.OWN_PAGE_BIOS, (list(enrich.AUTHOR_PAGES),))}
    photo = {}
    for p, u, page in q("SELECT entity_id::text, url, page FROM clean.publisher_media WHERE kind = 'photo' ORDER BY entity_id, site"):
        photo.setdefault(p, {"url": u, "page": page, "license": None, "artist": None, "source": "publisher"})
    copy = once(conn, "photo copies", lambda: dict(q("SELECT url, key FROM clean.cover_file WHERE status = 'ok' AND source IN ('commons', 'publisher_photo')").fetchall()))
    rows, alias = [], []
    for p in mine:
        d = ol.get(next(iter(out[p]["ol_author"]), None)) or {}
        f = own[p]
        bn, rom = person_name(spell[p], bn_of, en_of)
        bn, rom = f.get("kept name_bn", bn), f.get("kept name_rom", rom)
        qid = f.get("wikidata_qid", next(iter(out[p]["wikidata"]), None))
        got = said[p]
        box = next((v for k, _, v in got if k == "facts"), {})
        linked = bool(qid) and (box.get("qid") or qid) == qid
        profile, bio = {}, {}
        for k, lang, v in got:
            if k == "bio" and lang in ("bn", "en") and (linked or p in own_page):
                bio[lang] = v.get("text")
            elif linked and k == "facts":
                profile = {**v, **profile}
            elif linked and k == "photo":
                profile["photo"] = {**v, "url": enrich.thumb(v["original"])} if v.get("original") else v
        c = credited.get(p)
        if (c and linked and "photo" not in {k for k, _, _ in got} and box.get("living") is False and c.get("page")
                and enrich.CREDIT_LICENSE.match((c.get("license") or "").strip())):
            profile["photo"] = {**c, **({"url": enrich.thumb(c["original"])} if c.get("original") else {}), "credit": True}
        if p in photo and ("photo" not in profile or (profile["photo"] or {}).get("source") == "publisher"):
            profile["photo"] = photo[p]
        profile |= {k: f[k] for k in PROFILE_FIELDS if k in f}
        if isinstance(profile.get("photo"), dict) and (k := copy.get(profile["photo"].get("url"))):
            profile["photo"] = {**profile["photo"], "copy": k}
        text = [bio.get("bn"), bio.get("en"), "boio" if bio.get("bn") or bio.get("en") else None]
        for i, k in enumerate(("bio_bn", "bio_en")):
            if (f.get(k) or "").strip():
                if text[2] == "boio" and f["bio by"] != "boio":
                    text[1 - i] = None
                text[i], text[2] = f[k].strip()[:2000], f["bio by"]
        rows.append((p, f.get("name_bn", bn), f.get("name_rom", rom), f.get("born", _year(d.get("birth_date"))), f.get("died", _year(d.get("death_date"))), qid,
                     next(iter(out[p]["ol_author"]), None), *text, J(profile)))
        alias += [(p, x, "variant") for x, _ in sorted(spell[p].items(), key=lambda x: (-x[1], x[0]))]
    scope, arg = ("true", ()) if ids is None else ("t.id = ANY(%s::uuid[])", (list(ids),))
    by = "t.entity_type = 'person'" + ("" if ids is None else " AND t.entity_id = ANY(%s::uuid[])")
    q("SET LOCAL session_replication_role = replica")
    n["person"] = sync(conn, "person", PERSON, rows, scope, arg, ("id",))
    q("SET LOCAL session_replication_role = origin")
    n["alias"] = sync(conn, "alias", ("entity_type", "entity_id", "text", "norm", "kind"), aliases(conn, "person", alias), by, arg, ("entity_type", "entity_id", "norm"))
    n["identifier"] = sync(conn, "identifier", ("entity_type", "entity_id", "scheme", "value"),
                           [("person", p, k, v) for p in mine for k in out[p] for v in out[p][k]], by, arg, ("entity_type", "entity_id", "scheme", "value"))
    return n


class _Same:
    current = staticmethod(lambda x: x)


def publishers(conn, ids: set | None) -> Counter:
    """catalog.publisher rows with their counts: a house has a page while a live edition is theirs, or they have claimed it."""
    q, n = conn.execute, Counter()
    lim, a = ("", ()) if ids is None else (" AND p.id = ANY(%s::uuid[])", (list(ids),))
    mine = [p for (p,) in q(f"""SELECT p.id::text FROM core.thing p WHERE p.kind = 'publisher' AND p.status <> 'merged' {lim} AND (
        EXISTS (SELECT 1 FROM catalog.edition c WHERE c.publisher_id = p.id) OR EXISTS (SELECT 1 FROM catalog.owner o WHERE o.entity_type = 'publisher' AND o.entity_id = p.id))""", a)]
    counts, best, agg, prefixes = defaultdict(Counter), {}, defaultdict(Counter), defaultdict(set)
    for p, name, src, k in q("""SELECT publisher_id::text, publisher_said, source, count(*) FROM core.record_link
            WHERE publisher_id = ANY(%s::uuid[]) AND publisher_said IS NOT NULL GROUP BY 1, 2, 3 ORDER BY 1, 4 DESC, 2, 3""", (mine,)):
        counts[p][name] += k
        if name not in best or cleaning.SOURCES and {"nanl": 1, "ol_edition": 2, "rokomari": 3, "purok": 4}[src] < {"nanl": 1, "ol_edition": 2, "rokomari": 3, "purok": 4}[best[name]]:
            best[name] = src
    for p, b in q("SELECT split_part(key, ' ', 1), split_part(key, ' ', 2) FROM core.fact WHERE name = 'isbn block'"):
        prefixes[p].add(b)
    # what a house is, is judged by all its books, those without a page too
    q("CREATE TEMP TABLE IF NOT EXISTS house_ed (pub uuid, id uuid, work_id uuid, lang text, self boolean, title text)")
    q("TRUNCATE house_ed")
    q("""INSERT INTO house_ed SELECT publisher_id, id, work_id, lang, extra->>'publisher_status' IN ('confirmed_self', 'likely_self'), NULL FROM catalog.edition WHERE publisher_id = ANY(%s::uuid[])""", (mine,))
    q("""INSERT INTO house_ed SELECT DISTINCT ON (l.edition_id) l.publisher_id, e.id, e.work_id, r.data->>'lang', false, r.data->>'title' FROM core.record_link l
         JOIN core.edition e ON e.id = l.edition_id JOIN core.thing t ON t.id = e.id AND t.status = 'withheld' JOIN clean.record r ON r.source = l.source AND r.source_id = l.source_id
         WHERE l.publisher_id = ANY(%s::uuid[]) ORDER BY l.edition_id, l.source, l.source_id""", (mine,))
    q("ANALYZE house_ed")
    for p, ed, reg, not_ol, bd, ind, other, lang, en, own in q("""
            SELECT e.pub::text, count(*), count(*) FILTER (WHERE x.nanl), count(*) FILTER (WHERE x.not_ol),
                   count(*) FILTER (WHERE left(i.isbn, 6) = '978984'), count(*) FILTER (WHERE i.isbn ~ '^978(81|93)'),
                   count(*) FILTER (WHERE i.isbn !~ '^978(984|81|93)'), count(e.lang), count(*) FILTER (WHERE e.lang <> 'bn'), count(*) FILTER (WHERE e.self)
            FROM house_ed e LEFT JOIN core.isbn i ON i.edition_id = e.id AND i.kind = 'own'
            CROSS JOIN LATERAL (SELECT bool_or(l.source = 'nanl') AS nanl, bool_or(l.source IN ('nanl', 'rokomari', 'purok')) AS not_ol FROM core.record_link l WHERE l.edition_id = e.id) x
            GROUP BY 1"""):
        agg[p].update({"editions": ed, "registry": reg, "not_ol": not_ol, "isbn:BD": bd, "isbn:IN": ind, "isbn:other": other, "lang": lang, "lang_en": en, "self": own})
    for p, k, v, c in q("""SELECT e.pub::text, x.k, x.v, count(*) FROM core.record_link l JOIN house_ed e ON e.id = l.edition_id
            JOIN clean.record r ON r.source = l.source AND r.source_id = l.source_id CROSS JOIN LATERAL (VALUES ('c:', r.data->>'country'), ('city:', r.data->>'city')) x(k, v)
            WHERE x.v IS NOT NULL GROUP BY 1, 2, 3"""):
        agg[p][k + v] = c
    eds, works = [], {}
    for p, w, vis, hint, title in q("""SELECT DISTINCT ON (e.pub, e.work_id) e.pub::text, e.work_id::text, coalesce(w.visibility, 'hidden'), w.kind_hint, e.title
                                       FROM house_ed e LEFT JOIN catalog.work w ON w.id = e.work_id ORDER BY e.pub, e.work_id, e.title"""):
        hint = "academic" if title and is_academic(title) else hint
        eds.append((None, w, None, None, None, None, p))
        works[w] = (w, *[None] * 9, vis, hint)
    alias: list = []
    import contextlib
    import io
    with contextlib.redirect_stdout(io.StringIO()):
        rows = _publisher_rows(conn, [[p] for p in mine], mine, counts, best, agg, prefixes, eds, list(works.values()), alias, _Same)
    own, done = fixed(conn, None if ids is None else mine), []
    for r in rows:
        d = dict(zip(PUBLISHER, (*r, None)))
        d |= {k[5:]: v for k, v in own[r[0]].items() if k.startswith("kept ")} | {k: v for k, v in own[r[0]].items() if k in d}
        done.append(tuple(d[k] for k in PUBLISHER))
    scope, arg = ("true", ()) if ids is None else ("t.id = ANY(%s::uuid[])", (list(ids),))
    by = "t.entity_type = 'publisher'" + ("" if ids is None else " AND t.entity_id = ANY(%s::uuid[])")
    q("SET LOCAL session_replication_role = replica")
    n["publisher"] = sync(conn, "publisher", PUBLISHER, done, scope, arg, ("id",))
    q("SET LOCAL session_replication_role = origin")
    n["alias"] = sync(conn, "alias", ("entity_type", "entity_id", "text", "norm", "kind"), aliases(conn, "publisher", [(p, x, k) for _, p, x, k in alias]), by, arg,
                      ("entity_type", "entity_id", "norm"))
    return n


def own_sets(conn, entries: list, kind: dict) -> list:
    """Volumes that several publishers number each for themselves say whose set they are in (sets.fill_sets); in a story
    series that is its collections."""
    pub = dict(conn.execute("""SELECT DISTINCT ON (work_id) work_id, publisher_id FROM (
        SELECT work_id, publisher_id, count(*) AS n, min(pub_year) AS y FROM catalog.edition WHERE publisher_id IS NOT NULL GROUP BY 1, 2) x
        ORDER BY work_id, n DESC, y NULLS LAST, publisher_id""").fetchall())
    vols = defaultdict(list)
    for s, w, number, sort, coll, _, own, _ in entries:
        if kind.get(s) in ("set", "parts") or (kind.get(s) == "story" and coll):
            vols[s].append((w, sort if re.search(r"[0-9০-৯]", number or "") else None, pub.get(w), own))
    got = {(s, w): p for s, v in vols.items() for w, p in fill_sets(v).items()}
    return [(*e[:6], e[6] or got.get((e[0], e[1])), e[7]) for e in entries]


def all_series(conn) -> Counter:
    """catalog.series and series_entry: small enough to look at whole every time."""
    n = Counter()
    entries = conn.execute("""SELECT b.series_id, b.work_id, b.number, b.sort, b.is_collection, b.basis, b.set_publisher, b.set_tag FROM core.series_book b
        JOIN core.thing w ON w.id = b.work_id AND w.status = 'live' JOIN core.thing s ON s.id = b.series_id AND s.status = 'live'""").fetchall()
    held = {r[0] for r in entries}
    rows = [r for r in conn.execute("""SELECT s.id, s.title, s.title_rom, s.basis, s.names, s.phon, s.kind, s.about, array_to_string(s.names, ' ')
                                       FROM core.series s JOIN core.thing t ON t.id = s.id AND t.status = 'live'""").fetchall() if r[0] in held]
    n["series"] = sync(conn, "series", ("id", "title", "title_rom", "source", "names", "phon", "kind", "about", "search"),
                       [(*r[:7], J(r[7]) if r[7] is not None else None, r[8]) for r in rows], "true", (), ("id",))
    entries = own_sets(conn, entries, {r[0]: r[6] for r in rows})
    n["series_entry"] = sync(conn, "series_entry", ("series_id", "work_id", "position", "sort_key", "is_collection", "source", "set_publisher_id", "set_tag"), entries, "true", (),
                             ("series_id", "work_id"))
    return n


def redirects(conn) -> int:
    """catalog.redirect: every merged id → where it leads in the end. Summaries, trivia, genres, poems and addresses follow it.
    Old ids that lead nowhere in the core stay as they are."""
    rows = conn.execute("""WITH RECURSIVE f(kind, id, into_id, n) AS (
          SELECT kind, id, merged_into, 1 FROM core.thing WHERE status = 'merged'
          UNION ALL SELECT f.kind, f.id, t.merged_into, n + 1 FROM f JOIN core.thing t ON t.id = f.into_id AND t.status = 'merged' WHERE n < 50)
        SELECT DISTINCT ON (id) kind, id, into_id FROM f ORDER BY id, n DESC""").fetchall()
    # a series that was only the volumes of one book leads to the book; a type of its own, so that no reader's series row moves to a book
    into = {i: x for _, i, x in rows}
    rows += [("series_work", i, into.get(w, w)) for i, w in conn.execute("""SELECT id, substring(reason FROM 11)::uuid FROM core.thing
        WHERE kind = 'series' AND status = 'gone' AND reason LIKE 'one book: %'""").fetchall()]
    # volumes sold together: to the book; to a series the app goes by catalog.set_bundle, which also answers a scan of the set's ISBN
    sold = conn.execute("""SELECT t.id, x.id, x.kind FROM core.thing t JOIN core.thing y ON y.id = substring(t.reason FROM 33)::uuid
        LEFT JOIN LATERAL (WITH RECURSIVE g(id, kind, status, into_id, n) AS (SELECT y.id, y.kind, y.status, y.merged_into, 1
            UNION ALL SELECT z.id, z.kind, z.status, z.merged_into, n + 1 FROM g JOIN core.thing z ON z.id = g.into_id WHERE n < 50)
          SELECT id, kind FROM g WHERE status = 'live') x ON true
        WHERE t.kind = 'work' AND t.status = 'withheld' AND t.reason LIKE 'a set of volumes sold together: %'""").fetchall()
    rows += [("work", i, to) for i, to, kind in sold if kind == "work"]
    conn.execute("DELETE FROM catalog.set_bundle b USING core.thing t WHERE t.id = b.work_id AND (t.status <> 'withheld' OR t.reason LIKE 'a set of volumes sold together: %')")
    for i, to, kind in sold:
        title, isbns = conn.execute("""SELECT (array_agg(r.data->>'title' ORDER BY l.source DESC))[1], coalesce(array_agg(DISTINCT b.isbn) FILTER (WHERE b.isbn IS NOT NULL), '{}')
            FROM core.edition e LEFT JOIN core.record_link l ON l.edition_id = e.id LEFT JOIN clean.record r USING (source, source_id) LEFT JOIN core.isbn b ON b.edition_id = e.id
            WHERE e.work_id = %s""", (i,)).fetchone()
        a, b = ends(volume_of(title) or "1")
        conn.execute("INSERT INTO catalog.set_bundle (work_id, series_id, title, first_vol, last_vol, isbns) VALUES (%s, %s, %s, %s, %s, %s)",
                     (i, to if kind == "series" else None, title or "", a, b if b > a else None, isbns))
    n = sync(conn, "redirect", ("entity_type", "old_id", "new_id"), rows, "EXISTS (SELECT 1 FROM core.thing x WHERE x.id = t.old_id)", (), ("entity_type", "old_id"))
    conn.execute("""UPDATE catalog.redirect r SET reason = t.reason FROM core.thing t
        WHERE t.id = r.old_id AND t.status = 'merged' AND t.reason LIKE 'volume %' AND r.reason IS DISTINCT FROM t.reason""")
    return n


# ───────────── whole-catalog facts ─────────────

TRANSLATED = """SELECT person_id::text FROM (SELECT DISTINCT e.id, c.person_id, EXISTS (SELECT 1 FROM catalog.contribution t WHERE t.edition_id = e.id AND t.role = 'translator') AS tr
    FROM catalog.edition e JOIN catalog.contribution c ON c.edition_id = e.id AND c.role = 'author' WHERE e.lang = 'bn' {}) x GROUP BY 1 HAVING count(*) FILTER (WHERE tr) * 10 >= count(*) * 3"""


def set_facts(conn, name: str, keys: set) -> int:
    old = facts(conn, name)
    conn.execute("DELETE FROM core.fact WHERE name = %s AND key = ANY(%s)", (name, list(old - keys)))
    with conn.cursor() as cur:
        cur.executemany("INSERT INTO core.fact VALUES (%s, %s)", [(name, k) for k in keys - old])
    _ONCE.setdefault(conn, {}).pop("fact " + name, None)
    return len(old ^ keys)


def refresh_facts(conn) -> dict:
    """The facts that need the whole catalog. A full remake does this first; between two of them they stand still."""
    out, words, regs = {}, [], []
    for c in records(conn, None):
        if c.title and is_bangla(c.title):
            words.append(c.title)
        if c.source == "nanl":
            regs.append(c)
    out["words"] = set_facts(conn, "bangla title word", title_lexicon(words))
    out["translated"] = set_facts(conn, "translated author", {p for (p,) in conn.execute(TRANSLATED.format(""))})
    out["institutions"] = set_facts(conn, "institution", {p for p, n in conn.execute("""SELECT DISTINCT ON (publisher_id) publisher_id::text, publisher_said FROM core.record_link
        WHERE publisher_id IS NOT NULL AND publisher_said IS NOT NULL GROUP BY 1, 2 ORDER BY publisher_id, count(*) DESC, publisher_said""").fetchall() if pubs.is_institution_name(n)})
    from .text import Normalizer
    norm = Normalizer(conn)
    norm.prime([c.publisher for c in regs if c.publisher])
    blocks, of = RegistrantBlocks(regs, norm), {norm(n): p for p, n in conn.execute(
        "SELECT publisher_id::text, publisher_said FROM core.record_link WHERE source = 'nanl' AND publisher_id IS NOT NULL AND publisher_said IS NOT NULL")}
    out["isbn blocks"] = set_facts(conn, "isbn block", {f"{of[b[1]]} {b[0]}" for c in regs for x in c.isbns if (b := blocks.block(x)) and b[1] in of})
    return out


def keep_ties(conn) -> int:
    """Once, right after the fill, while catalog.* is still the old build's: where two values are equally good, today's is written down
    (`tie title`, `tie title_rom`; `first record`: which of two records of one source speaks). The switch renames nothing;
    a title that becomes the most used still wins."""
    from .build import _PAPER
    from .core_pages import COLUMN
    from .core_pages import EDITION as PARTS
    s, rows, note = Slice(conn, None), [], "shown when the core was filled"
    fields = [COLUMN.get(a, a) for a, _ in PARTS]
    cover = defaultdict(set)
    for e, u in conn.execute("SELECT edition_id::text, url FROM catalog.cover"):
        cover[e].add(u)
    old = {r[0]: r[1:] for r in conn.execute(f"SELECT id::text, {', '.join(fields)} FROM catalog.edition")}
    for e, cs in s.recs.items():
        if e not in old or len({c.source for c in cs}) == len(cs):
            continue
        best = None
        for c in cs:
            order = sorted(cs, key=lambda x: (x.prio, x.source, x is not c, record_order(x)))
            row, seen = edition_row(order), {}
            for x in order:
                if x.cover:
                    seen[x.source] = x.cover
            score = sum(row[f] == v for f, v in zip(fields, old[e])) + len(set(seen.values()) & cover[e])
            if best is None or score > best[0]:
                best = (score, c, row, order)
        if best[3] != cs:
            rows.append((e, "first record", J(best[1].source_id), note))
            s.rows[e] = best[2]
    for w, title, rom in conn.execute("SELECT id::text, title, title_rom FROM catalog.work").fetchall():
        for f, now, vals in (("title", title, [_PAPER.sub("", s.rows[e]["title"]) or s.rows[e]["title"] for e in s.eds[w] if s.rows[e]["title"]]),
                             ("title_rom", rom, [s.rows[e]["title_rom"] for e in s.eds[w] if s.rows[e]["title_rom"]])):
            if f == "title":
                vals = [x for x in vals if is_bangla(x)] or vals
            n = Counter(vals)
            top = max(n.values(), default=0)
            if n.get(now) == top and now != next(v for v in n if n[v] == top) and f not in s.fixed[w]:
                rows.append((w, "tie " + f, J(now), note))
    return note_down(conn, rows)


def note_down(conn, rows: list) -> int:
    conn.execute("SELECT desk.begin('import', 'core_check', 'what is shown today stays where nothing says otherwise')")
    with conn.cursor() as cur:
        cur.executemany("INSERT INTO core.fixed_value (thing_id, field, value, basis) VALUES (%s, %s, %s, %s) ON CONFLICT DO NOTHING", rows)
    return len(rows)


def keep_names(conn, before: str) -> int:
    """Once, after the first remake: people and houses whose spelling would change for no better reason keep today's (`kept name_bn` …)
    until a person changes it."""
    rows = []
    for t, cols in (("person", ("name_bn", "name_rom")), ("publisher", ("name_bn", "name_en", "name_source", "distributor"))):
        for c in cols:
            rows += [(i, "kept " + c, J(v), "shown when the core was filled") for i, v in conn.execute(
                f"""SELECT a.id::text, a.{c} FROM {before}.{t} a JOIN catalog.{t} b USING (id) WHERE a.{c} IS DISTINCT FROM b.{c}
                    AND NOT EXISTS (SELECT 1 FROM core.fixed_value f WHERE f.thing_id = a.id AND f.field = %s)""", (c,))]
    n = note_down(conn, rows)
    people(conn, {i for i, f, *_ in rows if f in ("kept name_bn", "kept name_rom")})
    publishers(conn, {i for i, *_ in rows})
    return n


# ───────────── the spread of a change ─────────────

def remake(conn, works: set | None = None, people_: set = frozenset(), publishers_: set = frozenset()) -> Counter:
    """The pages of these things and every page that shows something of them. Nothing named: every page."""
    q, n = conn.execute, Counter()
    whole = works is None and not people_ and not publishers_
    q("SET LOCAL max_parallel_workers_per_gather = 0")
    q("SET LOCAL jit = off")
    q("SET LOCAL core.pages = 'on'")       # sql/core/shown.sql lets nobody else empty these tables
    n["redirect"] = redirects(conn)
    if whole:
        n += books(conn, None) + people(conn, None)
        set_facts(conn, "translated author", {p for (p,) in q(TRANSLATED.format(""))})
        n += books(conn, None)          # now with everyone's life years and languages as they are
        n += publishers(conn, None) + all_series(conn)
        broken(conn)
        return +n
    works, who, house = {str(w) for w in works or ()}, {str(p) for p in people_}, {str(p) for p in publishers_}
    texts = lambda sql, ids: {x for (x,) in q(sql, (list(ids),))} if ids else set()
    # A book reads of its people and houses only ids, life years and language. A merge or a split changes the credits and record links
    # themselves (`touched` names their books); years and language are seen below (`turned`). So their other books stay as they are.
    # What a book says it holds, and what it is made from, goes with the page at the other end.
    works |= texts("SELECT c.work_id::text FROM core.contents c WHERE c.holds_work = ANY(%s::uuid[])", works)
    before = "SELECT DISTINCT c.person_id::text FROM catalog.contribution c JOIN catalog.edition e ON e.id = c.edition_id WHERE e.work_id = ANY(%s::uuid[])"
    houses = "SELECT DISTINCT publisher_id::text FROM catalog.edition WHERE publisher_id IS NOT NULL AND work_id = ANY(%s::uuid[])"
    who |= texts(before, works)
    house |= texts(houses, works)
    n += books(conn, works)
    who |= texts(before, works)
    house |= texts(houses, works)
    life = lambda: set(q("SELECT id::text, died, wikidata_qid FROM catalog.person WHERE id = ANY(%s::uuid[])", (list(who),)).fetchall())
    was = life()
    n += people(conn, who)
    # an author's life years, language and "mostly translated" show on all their books
    old, now = facts(conn, "translated author"), {p for (p,) in q(TRANSLATED.format("AND c.person_id = ANY(%s::uuid[])"), (list(who),))}
    set_facts(conn, "translated author", (old - who) | now)
    turned = {i for i, *_ in was ^ life()} | ((old & who) ^ now)
    more = texts("""SELECT DISTINCT e.work_id::text FROM catalog.contribution c JOIN catalog.edition e ON e.id = c.edition_id WHERE c.role = 'author'
                            AND c.person_id = ANY(%s::uuid[])""", turned)
    if more:
        n += books(conn, more)
    house |= texts(houses, more)
    n += publishers(conn, house) + all_series(conn)
    broken(conn)
    return +n


def touched(conn, sets: list[int]) -> dict:
    """What change sets (desk.change) were about: {works, people_, publishers_}, for remake(). Series rows are always looked at whole."""
    rows = conn.execute("SELECT tbl, before, after FROM desk.change WHERE set_id = ANY(%s)", (sets,)).fetchall()
    ids, records_ = set(), set()
    for tbl, *sides in rows:
        for r in filter(None, sides):
            ids |= {r[k] for k in ("id", "work_id", "edition_id", "person_id", "publisher_id", "on_id", "thing_id", "holds_work", "a", "b")
                    if isinstance(r.get(k), str) and len(r[k]) == 36}
            if tbl in ("credit", "record_link", "patch") and r.get("source"):
                records_.add((r["source"], r["source_id"]))
    if records_:
        src, sid = zip(*records_)
        ids |= {e for (e,) in conn.execute("SELECT edition_id::text FROM core.record_link WHERE edition_id IS NOT NULL AND (source, source_id) IN (SELECT * FROM unnest(%s::text[], %s::text[]))",
                                           (list(src), list(sid)))}
    kind = dict(conn.execute("SELECT id::text, kind FROM core.thing WHERE id = ANY(%s::uuid[])", (list(ids),)).fetchall())
    # an undone split takes its new thing away: whatever it was, its page goes
    lost = ids - set(kind)
    eds = {i for i in ids if kind.get(i) == "edition"} | lost
    works = {i for i in ids if kind.get(i) == "work"} | lost
    works |= {w for (w,) in conn.execute("SELECT work_id::text FROM core.edition WHERE id = ANY(%s::uuid[]) UNION SELECT work_id::text FROM catalog.edition WHERE id = ANY(%s::uuid[])",
                                         (list(eds), list(eds)))}
    return {"works": works, "people_": {i for i in ids if kind.get(i) == "person"} | lost, "publishers_": {i for i in ids if kind.get(i) == "publisher"} | lost}


def broken(conn) -> None:
    """No row may point at a page that is not there."""
    for child, col, parent in (("edition", "work_id", "work"), ("edition", "publisher_id", "publisher"), ("contribution", "edition_id", "edition"), ("contribution", "person_id", "person")):
        if k := conn.execute(f"SELECT count(*) FROM catalog.{child} c WHERE c.{col} IS NOT NULL AND NOT EXISTS (SELECT 1 FROM catalog.{parent} p WHERE p.id = c.{col})").fetchone()[0]:
            raise RuntimeError(f"pages: {k} catalog.{child}.{col} lead to no {parent}; nothing written")


if __name__ == "__main__":
    import argparse
    import sys

    from .db import connect, writing
    sys.stdout.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser(description="Every page from the core (about 6 minutes). `facts` first works out the whole-catalog facts again: after an import, or now and then.")
    p.add_argument("what", choices=("all", "facts"))
    a = p.parse_args()
    with connect() as c:
        writing(c, "pages")
        from .desk import finish
        print("first:", dict(finish(c, [])))
        if a.what == "facts":
            print("facts changed:", refresh_facts(c))
        print("rows changed:", dict(remake(c)))
        c.commit()
