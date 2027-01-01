"""Our own books (`ref.book*`, docs/catalog/reference.md "Books"): the works two or more independent source groups hold, each fact with
who says it, and the readers' checks that make a book verified.

    python -m boio_catalog ref books [--apply]                       rebuild from the clean layer (about a minute)
    python -m boio_catalog ref books-export --out DIR --n 500        unchecked confirmed books for readers, popular first
    python -m boio_catalog ref books-load --out DIR --round R [--apply]   readers' answers (DIR/a-*.jsonl, b-*.jsonl)
    python -m boio_catalog ref books-stats

A record's group is who wrote it, not which site it came through: agreement inside one group proves nothing new.
Our own additions (lists, gap fills) are in no group. The catalog is read, never written.
"""
from __future__ import annotations

import hashlib
import json
import re
import unicodedata
from collections import Counter, defaultdict
from difflib import SequenceMatcher
from pathlib import Path

from .db import SQL_DIR, get_state, has_core
from .text import title_phon_keys, title_rom_close

GROUP = {"nanl": "library", "ol_edition": "library", "rokomari": "trade"}
PUROK_GROUP = {"site": "publisher", "wd": "wikimedia", "ol": "library", "dli": "library", "wl": "wikimedia", "ws": "wikimedia"}
SCHEME = {"rokomari_id": "rokomari"}
STATE = "ref books"      # raw.crawl_state: after which change ref.book was made
READ = ("title_bn", "title_latin", "author", "translator", "editor", "orig_title", "orig_language")   # what a reader is shown
WANTED = ("title_bn", "title_latin", "author", "publisher", "year", "isbn", "pages", "genre", "about", "cover", "first_year")
WANTED_TRANSLATION = WANTED + ("translator", "orig_title")


# ---------------------------------------------------------------- pure rules (tested)

def group_of(source: str, source_id: str) -> str | None:
    if source == "purok":
        return PUROK_GROUP.get(source_id.split(":", 1)[0])
    return GROUP.get(source)


# ALA-LC, the libraries' romanization of Bangla, without its marks: one letter, one form, every inherent a written
_ALA_CONS = dict(zip("কখগঘঙচছজঝঞটঠডঢণতথদধনপফবভমযরলশষসহ", "k kh g gh n c ch j jh n t th d dh n t th d dh n p ph b bh m y r l s s s h".split()))
_ALA_VOWEL = dict(zip("অআইঈউঊঋএঐওঔ", "a a i i u u r e ai o au".split()))
_ALA_SIGN = dict(zip("ািীুূৃেৈোৌ", "a i i u u r e ai o au".split()))
_ALA_OTHER = {"ং": "m", "ঃ": "h", "ঁ": "n", "ৎ": "t", **{chr(0x9E6 + i): str(i) for i in range(10)}}
_VOLUME = re.compile(r"খণ্ড|খন্ড|পর্ব|ভাগ|ভলিউম|volume|\bvol\b|\bpart\b|khanda", re.I)
_SUBTITLE = re.compile(r"\s*[:;(\[–—]\s*|\s+-+\s+")


def ala_plain(title: str) -> str:
    """A title as a library romanizes it, in plain letters: 'বাংলার মাটি' and 'Bāṃlāra māṭi' both give 'bamlara mati'."""
    s = unicodedata.normalize("NFC", title).replace("\u200c", "").replace("\u200d", "")
    for dotted, mark in (("\u09a1\u09bc", "\x01"), ("\u09a2\u09bc", "\x02"), ("\u09af\u09bc", "\x03")):   # NFC keeps the dot apart
        s = s.replace(dotted, mark)
    out = []
    for i, ch in enumerate(s):
        cons = _ALA_CONS.get(ch) or {"\x01": "r", "\x02": "rh", "\x03": "y"}.get(ch)
        if cons:
            after = s[i + 1:i + 2]
            out.append(cons + ("" if after == "্" or after in _ALA_SIGN else "a"))
        elif ch != "্":
            out.append(_ALA_VOWEL.get(ch) or _ALA_SIGN.get(ch) or _ALA_OTHER.get(ch) or ch)
    plain = "".join(c for c in unicodedata.normalize("NFD", "".join(out).lower()) if not unicodedata.combining(c))
    return " ".join(re.findall(r"[a-z0-9]+", plain.replace("ʼ", "").replace("'", "").replace("v", "b")))   # ব is v in স্বাদ


def same_title(a: str | None, b: str | None) -> bool:
    """The same words in either script; numbers must agree (১ম খণ্ড is not ২য় খণ্ড). A subtitle that only one side gives
    is no difference; two unlike subtitles are."""
    if not a or not b:
        return False
    if _same_words(a, b):
        return True
    (ma, *sa), (mb, *sb) = (_SUBTITLE.split(x.strip(), maxsplit=1) for x in (a, b))
    sub = "".join(sa + sb)
    if bool(sa) == bool(sb) or _VOLUME.search(sub) or any(c.isdigit() for c in sub):
        return False
    return len(ma) >= 5 and len(mb) >= 5 and _same_words(ma, mb)


def _same_words(a: str, b: str) -> bool:
    from .ref import title_key
    ka, kb = title_key(a), title_key(b)
    if ka and ka == kb:
        return True
    if [c for c in ka if c.isdigit()] != [c for c in kb if c.isdigit()]:
        return False
    if set(title_phon_keys(a)) & set(title_phon_keys(b)) or title_rom_close(a, b):
        return True
    if _bn(a) == _bn(b):
        return False
    x, y = ala_plain(a), ala_plain(b)
    return len(x) >= 6 and SequenceMatcher(None, x, y).ratio() >= 0.93


def fact_status(groups: set[str], disputed: bool = False) -> str:
    return "disputed" if disputed else "confirmed" if len(groups) >= 2 else "single" if groups else "unsourced"


def authors_disputed(by_group: dict[str, set[str]]) -> bool:
    """Two groups that name authors and share none of them."""
    sets = [s for s in by_group.values() if s]
    return any(not (a & b) for i, a in enumerate(sets) for b in sets[i + 1:])


def grade(title: str, authors: list[str], editors: list[str] = ()) -> str:
    """Of the title's status and the authors' statuses: confirmed needs the title and every author. A collected volume
    without an author needs one confirmed editor (a classic's many editors are never all on two records)."""
    if "disputed" in (title, *authors):
        return "disputed"
    who = all(a == "confirmed" for a in authors) if authors else "confirmed" in editors
    return "confirmed" if title == "confirmed" and who else "partial"


def year_said(shown: int, sources: list[tuple]) -> tuple[list[tuple], bool]:
    """(who says the shown first year, disputed). sources: (group, source, id, words, year). A named source that gives an
    earlier year disputes it; one year apart is the same book announced and printed."""
    named = [s for s in sources if s[4]]
    return [s[:4] for s in named if abs(s[4] - shown) <= 1], any(s[4] < shown - 1 for s in named)


def language_said(shown: str, editions: list[tuple], translated: bool, author: list[tuple]) -> list[tuple]:
    """Who says the original language. editions: (group, source, id, lang); a record's language counts only for a work nobody
    credits a translator on (a missing translator is the usual fault of a shop). author: the same shape, the languages of
    the only author's Wikidata profile."""
    said = [] if translated else [(g, s, i, lang) for g, s, i, lang in editions if lang == shown]
    return said + [(g, s, i, lang) for g, s, i, lang in author if lang == shown]


def seen_hash(facts: list[tuple[str, object]]) -> str:
    shown = sorted(json.dumps([p, v], ensure_ascii=False, sort_keys=True) for p, v in facts if p in READ)
    return hashlib.md5("\n".join(shown).encode()).hexdigest()


# ---------------------------------------------------------------- database

RECORDS_SQL = """
SELECT e.work_id::text, r.source, r.source_id, r.data->>'title', r.data->>'title_rom', r.data->>'publisher', r.data->>'year',
       r.data->>'lang'
FROM catalog.identifier i
JOIN catalog.edition e ON e.id = i.entity_id
JOIN catalog.work w ON w.id = e.work_id AND w.visibility = 'listed'
JOIN clean.record r ON r.source = CASE i.scheme WHEN 'rokomari_id' THEN 'rokomari' ELSE i.scheme END AND r.source_id = i.value
WHERE i.entity_type = 'edition' AND i.scheme IN ('nanl', 'rokomari_id', 'ol_edition', 'purok')
"""
CREDITS_SQL = """
SELECT e.work_id::text, cs.role, cs.person_id::text, coalesce(p.name_bn, p.name_rom), cs.source, cs.source_id, cs.name
FROM catalog.credit_source cs JOIN catalog.edition e ON e.id = cs.edition_id JOIN catalog.person p ON p.id = cs.person_id
WHERE e.work_id = ANY(%s::uuid[]) AND cs.role IN ('author', 'translator', 'editor')
  AND EXISTS (SELECT 1 FROM catalog.contribution c WHERE c.edition_id = e.id AND c.person_id = cs.person_id AND c.role = cs.role)
"""
WORKS_SQL = """
SELECT w.id::text, w.title, w.title_rom, w.orig_lang, w.orig_title, w.first_year, b.popularity,
       b.cover_url IS NOT NULL,
       w.description IS NOT NULL OR EXISTS (SELECT 1 FROM catalog.description d WHERE d.work_id = w.id)
         OR EXISTS (SELECT 1 FROM catalog.enrichment x WHERE x.entity_type = 'work' AND x.entity_id = w.id
                    AND x.field = 'description' AND x.tier < 3 AND x.revoked_at IS NULL),
       (SELECT array_agg(s) FROM unnest(b.subjects) s WHERE s LIKE 'Boi-O genre: %%'),
       (SELECT min(i.value) FROM catalog.identifier i WHERE i.entity_type = 'work' AND i.entity_id = w.id AND i.scheme = 'wikidata'),
       ed.pages, ed.isbn
FROM catalog.work w JOIN serving.book_search b ON b.work_id = w.id
JOIN LATERAL (SELECT bool_or(e.pages IS NOT NULL) pages, bool_or(e.isbn13 IS NOT NULL) isbn
              FROM catalog.edition e WHERE e.work_id = w.id) ed ON true
WHERE w.id = ANY(%s::uuid[])
"""


def _bn(s):
    return bool(s) and any("ঀ" <= c <= "৿" for c in s)


def age(conn) -> str:
    """How old ref.book is, for whoever reads it: it is made by `session books`, not at every close."""
    s = get_state(conn, STATE)
    if not s:
        return "ref.book: when it was made is not known; make it new with `python -m boio_catalog session books`"
    n = conn.execute("SELECT count(*) FROM desk.change_set WHERE id > %s", (s["change_set"],)).fetchone()[0]
    return f"ref.book is of {s['at'][:16].replace('T', ' ')}" + (f", {n:,} changes ago: `python -m boio_catalog session books` makes it new" if n else ", up to date")


def cmd_books(conn, a):
    conn.execute((SQL_DIR / "020_ref.sql").read_text(encoding="utf-8"))
    recs: dict[str, list] = defaultdict(list)
    groups: dict[str, set] = defaultdict(set)
    for wid, src, sid, *rest in conn.execute(RECORDS_SQL):
        g = group_of(src, sid)
        if g:
            recs[wid].append((g, src, sid, *rest))
            groups[wid].add(g)
    ids = [w for w, g in groups.items() if len(g) >= 2]
    recs = {w: recs[w] for w in ids}
    credits: dict[str, dict] = defaultdict(lambda: defaultdict(list))
    for wid, role, pid, shown, src, sid, name in conn.execute(CREDITS_SQL, (ids,)):
        g = group_of(src, sid)
        if g:
            credits[wid][(role, pid, shown)].append((g, src, sid, name))
    years: dict[str, list] = defaultdict(list)       # named sources of a first year
    for wid, src, origin, grp, quote, y in conn.execute(
            """SELECT x.value, s.id, s.origin, s.grp, c.quote, (c.value #>> '{}')::int
               FROM ref.claim c JOIN ref.source s ON s.id = c.source_id JOIN ref.external x ON x.entity_id = c.entity_id AND x.scheme = 'catalog_work'
               WHERE c.prop = 'first_pub_year' AND c.revoked_at IS NULL"""):
        years[wid].append((grp, origin, src, quote, y))
    wd_item = {q: (y, langs) for q, y, langs in conn.execute(
        "SELECT source_id, (data->>'pub_year')::int, data->'langs' FROM raw.record WHERE source = 'wikidata_work'")}
    from .sources.wikidata import LANG_CODE
    wrote = {q: [LANG_CODE[x] for x in langs if x in LANG_CODE] for q, langs in conn.execute(
        """SELECT source_id, data->'languages' FROM raw.record
           WHERE source = 'wikidata_profile' AND jsonb_typeof(data->'languages') = 'array'""")}
    qid_of = dict(conn.execute("SELECT id::text, wikidata_qid FROM catalog.person WHERE wikidata_qid IS NOT NULL"))
    from .genres import load as load_genres
    genre_of = {w["id"]: w for w in load_genres(conn)[0]}      # the app's own category rules (scripts/catalog/genre-map.mjs)
    books, facts, n = [], [], Counter()
    for (wid, title, rom, olang, otitle, fyear, pop, cover, about, genres, qid, pages, isbn) in conn.execute(WORKS_SQL, (ids,)):
        mine: list[tuple] = []           # (prop, value, status, groups, said)

        def add(prop, value, said, disputed=False):
            gs = {s[0] for s in said}
            mine.append((prop, value, fact_status(gs, disputed), sorted(gs),
                         [{"source": s[1], "id": s[2], "words": s[3]} for s in said][:12]))
        said = [(g, s, i, t if same_title(title, t) else r) for g, s, i, t, r, _p, _y, _l in recs[wid]
                if same_title(title, t) or same_title(title, r)]
        add("title_bn" if _bn(title) else "title_latin", title, said)
        if rom and _bn(title):
            add("title_latin", rom, [(g, s, i, r) for g, s, i, _t, r, _p, _y, _l in recs[wid] if same_title(rom, r)])
        by_group: dict[str, set] = defaultdict(set)
        for (role, pid, _n), ss in credits[wid].items():
            if role == "author":
                for s in ss:
                    by_group[s[0]].add(pid)
        clash = authors_disputed(by_group)
        for (role, pid, shown), ss in credits[wid].items():
            add(role, {"person": pid, "name": shown}, ss, clash and role == "author")
        wd = [("wikimedia", "wikidata", qid, None)] if qid else []
        wy, wl = wd_item.get(qid) or (None, None)
        if olang:
            au = {pid for role, pid, _n in credits[wid] if role == "author"}
            aq = qid_of.get(next(iter(au))) if len(au) == 1 else None
            said = language_said(olang, [(g, s, i, lg) for g, s, i, _t, _r, _p, _y, lg in recs[wid]],
                                 any(role == "translator" for role, _p, _n in credits[wid]),
                                 [("wikimedia", "wikidata", aq, x) for x in wrote.get(aq, ())])
            add("orig_language", olang, said + ([("wikimedia", "wikidata", qid, olang)] if olang in (wl or ()) else []))
        if otitle:
            add("orig_title", otitle, wd + [(g, s, i, t) for g, s, i, t, _r, _p, _y, lg in recs[wid] if lg == olang and same_title(otitle, t)])
        if fyear:
            said, bad = year_said(fyear, years[wid] + ([("wikimedia", "wikidata", qid, None, wy)] if wy else []))
            # no named source: the earliest edition held, which says "by then", not "first"
            add("first_year" if said or bad else "earliest_edition", fyear,
                said or ([] if bad else [(g, s, i, y) for g, s, i, _t, _r, _p, y, _l in recs[wid] if y == str(fyear)]), bad)
        for g in sorted((genre_of.get(wid) or {}).get("known", set()) | {x.split(": ", 1)[1] for x in genres or ()}):
            add("genre", g, [("trade" if n_votes else "ai", "categories" if n_votes else "catalog.work_genre", wid, f"{n_votes} records" if n_votes else None)
                             for n_votes in [(genre_of.get(wid) or {"votes": {}})["votes"].get(g, 0)]])
        have = {m[0] for m in mine} | {k for k, v in (("cover", cover), ("about", about), ("pages", pages), ("isbn", isbn),
               ("publisher", any(r[5] for r in recs[wid])), ("year", any(r[6] for r in recs[wid]))) if v}
        want = WANTED_TRANSLATION if olang and olang != "bn" and _bn(title) else WANTED
        g = grade(mine[0][2], *([m[2] for m in mine if m[0] == role] for role in ("author", "editor")))
        n[g] += 1
        books.append((wid, title, g, sorted(groups[wid]), len(have & set(want)), len(want), pop,
                      seen_hash([(m[0], m[1]) for m in mine])))
        facts += [(wid, p, json.dumps(v, ensure_ascii=False), st, gs, json.dumps(sd, ensure_ascii=False)) for p, v, st, gs, sd in mine]
    conn.execute("DELETE FROM ref.book")
    cur = conn.cursor()
    with cur.copy("COPY ref.book (work_id, title, grade, groups, filled, wanted, popularity, seen) FROM STDIN") as cp:
        for b in books:
            cp.write_row(b)
    with cur.copy("COPY ref.book_fact (work_id, prop, value, status, groups, said) FROM STDIN") as cp:
        for f in {(f[0], f[1], f[2]): f for f in facts}.values():
            cp.write_row(f)
    n["books"], n["facts"] = len(books), len(facts)
    conn.execute("""INSERT INTO raw.crawl_state (source, state) SELECT %s, jsonb_build_object('change_set', coalesce(max(id), 0), 'at', now()::timestamp(0)) FROM desk.change_set
                    ON CONFLICT (source) DO UPDATE SET state = EXCLUDED.state, updated_at = now()""" if has_core(conn) else "SELECT %s", (STATE,))
    from .ref import _finish
    _finish(conn, a.apply, n)


def cmd_books_export(conn, a):
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    rows = conn.execute(
        """SELECT b.work_id::text, b.seen, b.title,
                  (SELECT jsonb_object_agg(prop, vals) FROM (SELECT f.prop, jsonb_agg(coalesce(f.value->'name', f.value)) vals
                     FROM ref.book_fact f WHERE f.work_id = b.work_id AND f.prop = ANY(%s) GROUP BY 1) x),
                  (SELECT (array_agg(DISTINCT s->>'words'))[1:12] FROM ref.book_fact f, jsonb_array_elements(f.said) s
                     WHERE f.work_id = b.work_id AND f.prop IN ('title_bn', 'title_latin', 'author', 'translator')),
                  (SELECT jsonb_object_agg(nm, langs) FROM (SELECT coalesce(p.name_bn, p.name_rom) nm, array_agg(DISTINCT e.lang) langs
                     FROM catalog.contribution c JOIN catalog.edition e ON e.id = c.edition_id JOIN catalog.person p ON p.id = c.person_id
                     WHERE e.work_id = b.work_id AND c.role = 'translator' GROUP BY 1) y)
           FROM ref.book b WHERE b.grade = 'confirmed'
             AND NOT EXISTS (SELECT 1 FROM ref.book_check c WHERE c.work_id = b.work_id AND c.seen = b.seen AND c.revoked_at IS NULL)
             AND NOT EXISTS (SELECT 1 FROM catalog.curation_action x WHERE x.entity_type = 'work' AND x.entity_id = b.work_id
                             AND x.revoked_at IS NULL AND x.at > (SELECT max(last_vacuum) FROM pg_stat_user_tables
                                         WHERE schemaname = 'catalog' AND relname = 'work'))   -- the build vacuums last; a fix waits for the build
           ORDER BY b.popularity DESC NULLS LAST, b.work_id LIMIT %s""", (list(READ), a.n)).fetchall()
    for i in range(0, len(rows), a.batch):
        with open(out / f"books-{i // a.batch:03d}.jsonl", "w", encoding="utf-8", newline="\n") as f:
            for wid, seen, title, facts, words, into in rows[i:i + a.batch]:
                if into:
                    facts["translator_editions"] = into      # an English edition of a Bangla book has a translator rightly
                facts["editor"] = facts.get("editor", [])[:4]
                f.write(json.dumps({"id": wid, "seen": seen, "title": title, **facts, "sources_say": words}, ensure_ascii=False) + "\n")
    print(len(rows), "books →", out)


def cmd_books_load(conn, a):
    """Answers {id, verdict, issues}: only for books in this export, with the facts it showed; one answer per reader."""
    out, n = Path(a.out), Counter()
    seen = {r["id"]: r["seen"] for f in sorted(out.glob("books-*.jsonl")) for r in map(json.loads, open(f, encoding="utf-8"))}
    for reader in ("a", "b"):
        for f in sorted(out.glob(f"{reader}-*.jsonl")):
            for line in open(f, encoding="utf-8"):
                r = json.loads(line)
                if r["id"] not in seen or r.get("verdict") not in ("ok", "wrong", "unknown"):
                    n["refused"] += 1
                    continue
                if r["verdict"] == "wrong" and not r.get("issues"):
                    n["refused"] += 1           # a complaint has to say what is wrong
                    continue
                c = conn.execute("""INSERT INTO ref.book_check (work_id, reader, seen, verdict, issues, tag)
                                    VALUES (%s, %s, %s, %s, %s, %s) ON CONFLICT (work_id, reader, seen) DO NOTHING""",
                                 (r["id"], f"ai:{a.round}:{reader}", seen[r["id"]], r["verdict"],
                                  json.dumps(r.get("issues") or [], ensure_ascii=False), f"books:{a.round}"))
                n[f"{reader} {r['verdict']}"] += c.rowcount
    from .ref import _finish
    _finish(conn, a.apply, n)


def cmd_books_stats(conn, _a):
    for q in ("SELECT grade, count(*), round(avg(filled::numeric / wanted), 2) FROM ref.book GROUP BY 1 ORDER BY 1",
              "SELECT prop, status, count(*) FROM ref.book_fact GROUP BY 1, 2 ORDER BY 1, 2",
              "SELECT 'verified', count(*) FROM ref.book_verified"):
        print("\n".join("  " + " · ".join(map(str, r)) for r in conn.execute(q)), "\n")
