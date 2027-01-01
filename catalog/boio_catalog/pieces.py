"""Notable pieces: poems, short stories, novellas and essays with their own page (docs/catalog/pieces.md "Pieces").

    python -m boio_catalog pieces fetch                     Wikidata → raw.record 'wikidata_piece'
    python -m boio_catalog pieces plan --out plan.json      dry run: selection, links, counts, samples
    python -m boio_catalog pieces apply --tag wd:pieces-1   write catalog.piece (with slugs) / piece_in
    python -m boio_catalog pieces revoke --tag wd:pieces-1  revoke a run (rows kept, revoked_at set)
    python -m boio_catalog pieces phon                      (re)fill catalog.piece.phon, the search keys
    python -m boio_catalog pieces pages                     public-domain text pages, fetched once (piece_text.py)
    python -m boio_catalog pieces texts --tag ws:texts-1    sanitized texts → catalog.piece_text ("Read here")
    python -m boio_catalog pieces audio --tag ws:audio-1    free Commons recordings → catalog.piece_audio ("Listen")
    python -m boio_catalog pieces revoke-media --tag <tag>  revoke a texts / audio run

Needs catalog/sql/010_pieces.sql (apply first, psql). Reads catalog.* and serving.book_search,
writes only catalog.piece and catalog.piece_in (slugs live on catalog.piece), so it never touches
what build rebuilds. Precision over recall: anything unclear is skipped and counted.

Selection (experimental scope, Bangla writers only):
  * the author is a catalog person with a Wikidata QID (one person per QID) who writes in Bangla
    (half or more of their author-credited editions are Bangla with no translator);
  * the item names them as its only catalog author (P50) and is a poem, short story, novella or
    essay (P31, or P7937 form of creative work, or P136 genre essay on a literary work); a novella
    that is also typed short story is a novella; other mixed kinds are skipped;
  * it is in Bangla (P407 / P364 Bengali; with no language stated, a Bangla label is enough since
    the author writes in Bangla and has a Bangla name) and has a Bangla label (the page title);
  * it is notable: a Bangla or English Wikipedia article, a Bangla Wikisource text, or a link to a
    catalog book (below);
  * it is NOT already a catalog work: a work matched to the item itself, or a work (not a
    collection) of the same title_key whose only main author is the author: its own book (দেবদাস,
    সোজন বাদিয়ার ঘাট) or a book named after it (বনলতা সেন). Those keep their book page; counted as `skipped: already a work`. A piece with a page
    whose book appears later gets catalog.piece.work_id: the page redirects to the book.
  * capped (--cap, most sitelinks first).
Links (catalog.piece_in), each needs the author to be a main author of the book:
  published_in  P1433 names a Wikidata item matched to exactly one visible catalog work;
  contents      catalog.work_content lists the title (title_key) in a collection.
  edition       a Wikidata edition of the piece (P629) printed in a book (P1433, its P629 work): the
                catalog book of that Bangla title whose only main author is the author (one; a single
                collection among several works of that title)
Read free: a Bangla Wikisource page that holds the text (an edition's page, never a "রচনা:" list
of editions), and the author died before 1955 (Bangladesh copyright: life +
60 years; a death year unknown is not public domain).
"""
from __future__ import annotations

import argparse
import json
import random
import re
import sys
import uuid
from collections import Counter

from .db import connect, upsert_raw, writing
from .slugs import slugify
from .text import title_phon_keys

SRC = "wikidata_piece"
SRC_ED = "wikidata_piece_edition"   # per piece item: its edition items (P629), their Wikisource text, their book
RACHANA = "/wiki/%E0%A6%B0%E0%A6%9A%E0%A6%A8%E0%A6%BE:"   # bn Wikisource "রচনা:" pages list editions, hold no text
SPARQL = "https://query.wikidata.org/sparql"
KINDS = {"Q5185279": "poem", "Q49084": "story", "Q149537": "novella", "Q35760": "essay"}
BENGALI = "Q9610"
PD_DIED_BEFORE = 1955          # author's life + 60 years (Bangladesh). Stays at 1955 until a lawyer looks (docs/catalog/pieces.md)
BANGLA_SHARE = 0.5
PIECE_PHON_MIN = 3             # short titles (বিদ্রোহী = btrh) still get a search key; search compares whole keys or prefixes
NS = uuid.UUID("6f1c2a52-6a0e-4c1e-9a43-0b0e5a1d7c11")


def piece_id(qid: str) -> str:
    """Stable id from the QID: the same piece keeps its id across revoke / re-apply."""
    return str(uuid.uuid5(NS, "piece:" + qid))


# ───────────────────────── authors ─────────────────────────

AUTHORS_SQL = """
WITH p AS (
  SELECT id, wikidata_qid AS q, coalesce(name_bn, name_rom) AS name, name_bn IS NOT NULL AS bn_name,
         coalesce(died, (profile->'died'->>'year')::int) AS died
  FROM catalog.person WHERE wikidata_qid ~ '^Q[0-9]+$'),
e AS (
  SELECT c.person_id, count(DISTINCT e.id) AS n,
         count(DISTINCT e.id) FILTER (WHERE e.lang = 'bn' AND NOT EXISTS (
           SELECT 1 FROM catalog.contribution t WHERE t.edition_id = e.id AND t.role = 'translator')) AS nbn
  FROM catalog.contribution c JOIN catalog.edition e ON e.id = c.edition_id
  WHERE c.role = 'author' AND c.person_id IN (SELECT id FROM p)
  GROUP BY c.person_id),
-- one QID, one author: of the people holding a QID exactly one has author credits (Q7241 is also on
-- two uncredited Tagores, a QID link error to fix in review)
one AS (SELECT p.q FROM p JOIN e ON e.person_id = p.id GROUP BY p.q HAVING count(*) = 1)
SELECT p.q, p.id::text, p.name, p.died, e.n, e.nbn, p.bn_name
FROM p JOIN one USING (q) JOIN e ON e.person_id = p.id
"""


def authors(conn) -> dict[str, dict]:
    """QID → {id, name, died, bangla} for catalog authors whose QID no other credited author holds."""
    out = {}
    for q, pid, name, died, n, nbn, bn_name in conn.execute(AUTHORS_SQL):
        out[q] = {"id": pid, "name": name, "died": died, "bn_name": bn_name,
                  "bangla": bool(n) and nbn >= BANGLA_SHARE * n}
    return out


# ───────────────────────── fetch ─────────────────────────

QUERY = """SELECT ?item ?a ?k ?sl ?bn ?en ?ws ?bnwiki ?enwiki ?lang ?pub ?date WHERE {{
  VALUES ?a {{ {authors} }} VALUES ?k {{ wd:Q5185279 wd:Q49084 wd:Q149537 wd:Q35760 }}
  ?item wdt:P50 ?a .
  {{ ?item wdt:P31 ?k }} UNION {{ ?item wdt:P7937 ?k }} UNION {{ ?item wdt:P136 ?k . ?item wdt:P31 wd:Q7725634 }}
  ?item wikibase:sitelinks ?sl .
  OPTIONAL {{ ?item rdfs:label ?bn FILTER(lang(?bn) = "bn") }}
  OPTIONAL {{ ?item rdfs:label ?en FILTER(lang(?en) = "en") }}
  OPTIONAL {{ ?ws schema:about ?item ; schema:isPartOf <https://bn.wikisource.org/> }}
  OPTIONAL {{ ?bnwiki schema:about ?item ; schema:isPartOf <https://bn.wikipedia.org/> }}
  OPTIONAL {{ ?enwiki schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> }}
  OPTIONAL {{ ?item wdt:P407|wdt:P364 ?lang }}
  OPTIONAL {{ ?item wdt:P1433 ?pub }}
  OPTIONAL {{ ?item wdt:P577|wdt:P571 ?date }}
}}"""


def _q(uri: str) -> str:
    return uri.rsplit("/", 1)[-1]


def fetch(conn, batch: int = 40, verbose: bool = True) -> int:
    """Pieces by Bangla-writing catalog authors with a QID → raw.record 'wikidata_piece' (one per item).
    WDQS, one query per `batch` authors (≈ 15 queries); the shared Client keeps ≤ 1 req/s, maxlag,
    Retry-After."""
    from .sources.wikipedia import Client
    a = authors(conn)
    qids = sorted(q for q, v in a.items() if v["bangla"])
    client = Client()
    items: dict[str, dict] = {}
    for i in range(0, len(qids), batch):
        vals = " ".join("wd:" + q for q in qids[i:i + batch])
        j = client.get(SPARQL, {"query": QUERY.format(authors=vals)})
        for b in j["results"]["bindings"]:
            v = {k: x["value"] for k, x in b.items()}
            it = items.setdefault(_q(v["item"]), {"authors": [], "kinds": [], "langs": [], "published_in": [],
                                                  "years": [], "sitelinks": int(v["sl"])})
            for key, val in (("authors", _q(v["a"])), ("kinds", KINDS.get(_q(v["k"]))),
                             ("langs", _q(v.get("lang", ""))), ("published_in", _q(v.get("pub", ""))),
                             ("years", v.get("date", "").lstrip("+")[:4])):
                if val and val not in it[key]:
                    it[key].append(val)
            for key in ("bn", "en", "ws", "bnwiki", "enwiki"):
                if v.get(key):
                    it[key] = v[key]
        if verbose:
            print(f"  fetch: {min(i + batch, len(qids))}/{len(qids)} authors, {len(items)} items", flush=True)
    seen, changed = upsert_raw(conn, SRC, sorted(items.items()))
    if verbose:
        print(f"fetch: {seen} items ({changed} new or changed) in raw '{SRC}', {client.requests} requests")
    return seen


ED_QUERY = """SELECT ?item ?ed ?ws ?pub ?pubL ?bw ?bwL WHERE {{
  VALUES ?item {{ {items} }}
  ?ed wdt:P629 ?item .
  OPTIONAL {{ ?ws schema:about ?ed ; schema:isPartOf <https://bn.wikisource.org/> }}
  OPTIONAL {{ ?ed wdt:P1433 ?pub .
             OPTIONAL {{ ?pub rdfs:label ?pubL FILTER(lang(?pubL) = "bn") }}
             OPTIONAL {{ ?pub wdt:P629 ?bw . OPTIONAL {{ ?bw rdfs:label ?bwL FILTER(lang(?bwL) = "bn") }} }} }}
}}"""


def fetch_editions(conn, batch: int = 150, verbose: bool = True) -> int:
    """Edition items of every fetched piece with a Bangla title → raw.record 'wikidata_piece_edition'.
    An edition's bn Wikisource page holds the text ("Read free"); its P1433 names the book it was
    printed in (P629 of that: the book as a work), which places the piece in catalog books."""
    from .sources.wikipedia import Client
    qids = [q for q, d in conn.execute("SELECT source_id, data FROM raw.record WHERE source = %s", (SRC,)) if d.get("bn")]
    conn.rollback()
    client = Client()
    eds: dict[str, list] = {q: [] for q in qids}
    for i in range(0, len(qids), batch):
        j = client.get(SPARQL, {"query": ED_QUERY.format(items=" ".join("wd:" + q for q in qids[i:i + batch]))})
        for b in j["results"]["bindings"]:
            v = {k: x["value"] for k, x in b.items()}
            e = {"ed": _q(v["ed"]), "ws": v.get("ws"), "pub": _q(v.get("pub", "")) or None, "pub_bn": v.get("pubL"),
                 "book": _q(v.get("bw", "")) or None, "book_bn": v.get("bwL")}
            if e not in eds[_q(v["item"])]:
                eds[_q(v["item"])].append(e)
        if verbose:
            print(f"  editions: {min(i + batch, len(qids))}/{len(qids)} items", flush=True)
    seen, changed = upsert_raw(conn, SRC_ED, sorted((q, {"editions": e}) for q, e in eds.items()))
    if verbose:
        print(f"editions: {seen} items ({changed} new or changed), {sum(map(len, eds.values()))} editions, {client.requests} requests")
    return seen


def book_title(e: dict) -> str | None:
    """The book an edition was printed in: the work's Bangla label, else the printed volume's
    label without its volume note ("গল্পগুচ্ছ (প্রথম খণ্ড)" → গল্পগুচ্ছ)."""
    t = e.get("book_bn") or e.get("pub_bn")
    if not t:
        return None
    t = re.sub(r"\s*\([^)]*\)\s*$", "", t).strip()
    return t or None


def read_free_url(item_ws: str | None, editions: list[dict]) -> str | None:
    """A page that holds the text: the item's own Wikisource page unless it is a "রচনা:" list of
    editions; else the first edition's page."""
    if item_ws and RACHANA not in item_ws:
        return item_ws
    for e in editions:
        if e.get("ws") and RACHANA not in e["ws"]:
            return e["ws"]
    return None


# ───────────────────────── plan ─────────────────────────


def _kind(kinds: list[str]) -> str | None:
    k = set(kinds)
    if k == {"novella", "story"}:
        return "novella"
    return k.pop() if len(k) == 1 else None


def plan(conn, cap: int = 3000) -> dict:
    """Selection and links, nothing written. Returns {pieces, links, stats, skipped}."""
    auth = authors(conn)
    stats: Counter = Counter()
    cands = []
    for qid, d in conn.execute("SELECT source_id, data FROM raw.record WHERE source = %s", (SRC,)):
        stats["items"] += 1
        mine = [q for q in d["authors"] if q in auth]
        if len(mine) != 1 or len(d["authors"]) != 1:
            stats["skipped: several authors" if len(d["authors"]) > 1 else "skipped: author not in catalog"] += 1
            continue
        a = auth[mine[0]]
        kind = _kind(d["kinds"])
        if not kind:
            stats["skipped: mixed kind"] += 1
            continue
        if not d.get("bn"):
            stats["skipped: no Bangla title"] += 1
            continue
        langs = [x for x in d["langs"] if x.startswith("Q")]
        # no language stated: the author must have a Bangla name too (কালিদাস's Sanskrit poems are read in
        # Bangla translation, so a Bangla share of editions alone is not enough)
        if (langs and BENGALI not in langs) or (not langs and not a["bn_name"]):
            stats["skipped: not in Bangla"] += 1
            continue
        if not a["bangla"]:
            stats["skipped: author not a Bangla writer"] += 1
            continue
        years = sorted(int(y[:4]) for y in d["years"] if y[:4].isdigit())
        cands.append({"qid": qid, "title_bn": d["bn"].strip(), "title_en": (d.get("en") or "").strip() or None,
                      "kind": kind, "person_id": a["id"], "author": a["name"], "died": a["died"],
                      "year": years[0] if years else None, "sitelinks": d["sitelinks"],
                      "ws": d.get("ws"), "wiki": bool(d.get("bnwiki") or d.get("enwiki")),
                      "published_in": d["published_in"]})
    if not cands:
        return {"pieces": [], "links": [], "stats": dict(stats)}
    eds = {q: d.get("editions", []) for q, d in conn.execute("SELECT source_id, data FROM raw.record WHERE source = %s", (SRC_ED,))}
    for c in cands:
        c["editions"] = eds.get(c["qid"], [])
        c["read_url"] = read_free_url(c["ws"], c["editions"])
        c["books"] = sorted({t for t in map(book_title, c["editions"]) if t})
        c["published_in"] = sorted(set(c["published_in"]) | {x for e in c["editions"] for x in (e.get("book"), e.get("pub")) if x})

    # Catalog facts for the candidates, in one temp table (session only; nothing shared is written).
    conn.execute("CREATE TEMP TABLE IF NOT EXISTS _pc (qid text, title text, person_id uuid, pubs text[]) ON COMMIT DROP")
    conn.execute("CREATE TEMP TABLE IF NOT EXISTS _pb (qid text, book text, person_id uuid) ON COMMIT DROP")
    with conn.cursor().copy("COPY _pc FROM STDIN") as cp:
        for c in cands:
            cp.write_row((c["qid"], c["title_bn"], c["person_id"], "{" + ",".join(c["published_in"]) + "}"))
    with conn.cursor().copy("COPY _pb FROM STDIN") as cp:
        for c in cands:
            for t in c["books"]:
                cp.write_row((c["qid"], t, c["person_id"]))
    conn.execute("ALTER TABLE _pc ADD COLUMN k text; UPDATE _pc SET k = catalog.title_key(title)")
    own = {}   # qid → work ids matched to the item itself
    for qid, wid in conn.execute(
            """SELECT _pc.qid, i.entity_id::text FROM _pc JOIN catalog.identifier i
               ON i.entity_type = 'work' AND i.scheme = 'wikidata' AND i.value = _pc.qid"""):
        own.setdefault(qid, []).append(wid)
    same = {}  # qid → [(work id, kind, title)] same title_key, the author the ONLY main author, visible
    for qid, wid, kind, title, verse in conn.execute(
            """SELECT _pc.qid, b.work_id::text, w.kind, b.title, NULL AS spare
               FROM _pc
               JOIN serving.book_search b ON b.title_key = _pc.k AND b.author_ids = ARRAY[_pc.person_id]
               JOIN catalog.work w ON w.id = b.work_id
               WHERE b.visibility <> 'hidden' AND w.kind <> 'periodical'"""):
        same.setdefault(qid, []).append((wid, kind, title, verse))
    pubs = {}  # qid → [(work id, item)] via P1433, the author a main author, visible
    for qid, wid, item in conn.execute(
            """SELECT _pc.qid, i.entity_id::text, i.value FROM _pc CROSS JOIN LATERAL unnest(_pc.pubs) AS x(item)
               JOIN catalog.identifier i ON i.entity_type = 'work' AND i.scheme = 'wikidata' AND i.value = x.item
               JOIN serving.book_search b ON b.work_id = i.entity_id AND _pc.person_id = ANY(b.author_ids)
               WHERE b.visibility <> 'hidden'"""):
        pubs.setdefault(qid, []).append((wid, item))
    books = {}  # qid → {book title: [(work id, kind)]}: catalog books titled as the book an edition was printed in,
    #             the author their ONLY main author, visible, not a periodical
    for qid, book, wid, kind in conn.execute(
            """SELECT _pb.qid, _pb.book, b.work_id::text, w.kind FROM _pb
               JOIN serving.book_search b ON b.title_key = catalog.title_key(_pb.book) AND b.author_ids = ARRAY[_pb.person_id]
               JOIN catalog.work w ON w.id = b.work_id
               WHERE b.visibility <> 'hidden' AND w.kind <> 'periodical'"""):
        books.setdefault(qid, {}).setdefault(book, []).append((wid, kind))
    conts = {}  # qid → [(work id, position)] in a collection's listed contents, the author a main author
    for qid, wid, pos in conn.execute(
            """SELECT _pc.qid, wc.work_id::text, wc.position::text FROM _pc
               JOIN catalog.work_content wc ON catalog.title_key(wc.title) = _pc.k
               JOIN serving.book_search b ON b.work_id = wc.work_id AND _pc.person_id = ANY(b.author_ids)
               WHERE b.visibility <> 'hidden'"""):
        conts.setdefault(qid, []).append((wid, pos))
    conn.rollback()

    pieces, links = [], []
    for c in cands:
        q = c["qid"]
        # Already a catalog work: the book page is the page (user decision 2026-12-11).
        # A book of the same title whose only main author wrote it: the piece's own book (দেবদাস) or a
        # book named after it (বনলতা সেন). Either way the book page stands for it.
        standalone = own.get(q) or [w for w, k, _, _ in same.get(q, []) if k != "collection"]
        if standalone:
            stats[f"skipped: already a work ({c['kind']})"] += 1
            c["work_id"] = standalone[0]
            continue
        ln = []
        by_item = {}
        for w, item in pubs.get(q, []):
            by_item.setdefault(item, []).append(w)
        for item, ws in by_item.items():
            if len(set(ws)) == 1:
                ln.append({"work_id": ws[0], "evidence": "published_in", "detail": None})
            else:
                stats["link skipped: published_in item on several works"] += 1
        # printed in a book (Wikidata edition → P1433): the catalog book of that title by the author,
        # when exactly one (a single collection among volumes and selections is that one)
        for book, ws in books.get(q, {}).items():
            uniq_w = {w: k for w, k in ws}
            colls = [w for w, k in uniq_w.items() if k == "collection"]
            pick = list(uniq_w)[0] if len(uniq_w) == 1 else colls[0] if len(colls) == 1 else None
            if pick:
                ln.append({"work_id": pick, "evidence": "edition", "detail": book})
            else:
                stats["link skipped: edition's book on several catalog works"] += 1
        for w, pos in conts.get(q, []):
            ln.append({"work_id": w, "evidence": "contents", "detail": pos})
        uniq = {}
        for x in ln:
            uniq.setdefault(x["work_id"], x)
        ln = list(uniq.values())
        # notable on its own: an article, a Wikisource text, or a source that lists it in a book
        if not (c["wiki"] or c["ws"] or ln):
            stats["skipped: not notable"] += 1
            continue
        c["links"] = ln
        pieces.append(c)
    pieces.sort(key=lambda c: (-c["sitelinks"], -len(c["links"]), c["qid"]))
    if len(pieces) > cap:
        stats["skipped: over the cap"] += len(pieces) - cap
        pieces = pieces[:cap]
    for c in pieces:
        c["public_domain"] = bool(c["read_url"] and c["died"] and c["died"] < PD_DIED_BEFORE)
        c["ws"] = c["read_url"]   # catalog.piece.wikisource_url: a page with the text, never a list of editions
        for x in c["links"]:
            links.append({"qid": c["qid"], **x})
    stats["pieces"] = len(pieces)
    stats.update({f"kind {k}": n for k, n in Counter(c["kind"] for c in pieces).items()})
    stats.update({f"links {k}": n for k, n in Counter(x["evidence"] for x in links).items()})
    stats["read free (public domain on Wikisource)"] = sum(c["public_domain"] for c in pieces)
    return {"pieces": pieces, "links": links, "stats": dict(stats),
            "by_author": Counter(c["author"] for c in pieces).most_common(),
            "already_works": [{"qid": c["qid"], "title": c["title_bn"], "author": c["author"], "work_id": c["work_id"]}
                              for c in cands if c.get("work_id")]}


# ───────────────────────── apply / revoke ─────────────────────────


def _slugs(conn, pieces: list[dict], pid_of=lambda c: piece_id(c["qid"])) -> list[tuple[str, str]]:
    """(piece id, slug) for pieces with no slug yet: the English label (often the romanized title), else the romanized title, then -<author surname>, then -2 …"""
    have = {r[0] for r in conn.execute("SELECT id::text FROM catalog.piece WHERE slug IS NOT NULL")}
    taken = {r[0] for r in conn.execute("SELECT slug FROM catalog.piece WHERE slug IS NOT NULL")}
    out = []
    for c in pieces:
        pid = pid_of(c)
        if pid in have:
            continue
        base = slugify(c["title_en"]) or slugify(c["title_bn"]) or c["qid"].lower()
        surname = slugify((c["author"] or "").split()[-1] if c["author"] else "")
        for s in [base, f"{base}-{surname}" if surname else None]:
            if s and s not in taken:
                break
        else:
            n = 2
            while f"{base}-{n}" in taken:
                n += 1
            s = f"{base}-{n}"
        taken.add(s)
        out.append((pid, s))
    return out


def apply(conn, p: dict, tag: str) -> dict:
    """Write a plan. Idempotent: pieces keep ids and slugs; links this run no longer makes are revoked."""
    pieces = p["pieces"]
    with conn.transaction():
        for c in pieces:
            conn.execute(
                """INSERT INTO catalog.piece (id, title_bn, title_en, kind, person_id, year, wikidata_qid, wikisource_url,
                                              public_domain, sitelinks, source)
                   VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                   ON CONFLICT (id) DO UPDATE SET title_bn = EXCLUDED.title_bn, title_en = EXCLUDED.title_en,
                     kind = EXCLUDED.kind, person_id = EXCLUDED.person_id, year = EXCLUDED.year,
                     wikisource_url = EXCLUDED.wikisource_url, public_domain = EXCLUDED.public_domain,
                     sitelinks = EXCLUDED.sitelinks, source = EXCLUDED.source, revoked_at = NULL, revoked_by = NULL
                   WHERE catalog.piece.source <> 'librarian'""",
                (piece_id(c["qid"]), c["title_bn"], c["title_en"], c["kind"], c["person_id"], c["year"], c["qid"],
                 c["ws"], c["public_domain"], c["sitelinks"], tag))
        # A live piece that is now a catalog work of its own: its page redirects to the book.
        moved = 0
        for a in p.get("already_works", []):
            moved += conn.execute("UPDATE catalog.piece SET work_id = %s WHERE wikidata_qid = %s AND revoked_at IS NULL",
                                  (a["work_id"], a["qid"])).rowcount
        ids = [piece_id(c["qid"]) for c in pieces]
        conn.execute("""UPDATE catalog.piece_in SET revoked_at = now() WHERE revoked_at IS NULL AND source LIKE 'wd:%%'
                        AND piece_id = ANY(%s::uuid[])""", (ids,))
        for x in p["links"]:
            conn.execute(
                """INSERT INTO catalog.piece_in (piece_id, work_id, evidence, detail, source) VALUES (%s, %s, %s, %s, %s)
                   ON CONFLICT (piece_id, work_id) DO UPDATE SET evidence = EXCLUDED.evidence, detail = EXCLUDED.detail,
                     source = EXCLUDED.source, revoked_at = NULL""",
                (piece_id(x["qid"]), x["work_id"], x["evidence"], x["detail"], tag))
        slugs = _slugs(conn, pieces)
        for pid, s in slugs:
            conn.execute("UPDATE catalog.piece SET slug = %s WHERE id = %s AND slug IS NULL", (s, pid))
    fill_phon(conn)
    return {"pieces": len(pieces), "links": len(p["links"]), "new_slugs": len(slugs), "redirected_to_books": moved}


def phon_keys(title_bn: str | None, title_en: str | None) -> list[str]:
    """Search keys of a piece: phonetic keys of its Bangla and English titles (Banglish search)."""
    return list(dict.fromkeys(k for t in (title_bn, title_en) for k in title_phon_keys(t, min_len=PIECE_PHON_MIN)))


def fill_phon(conn) -> dict:
    """(Re)compute catalog.piece.phon for every piece; cheap (a few thousand rows)."""
    rows = conn.execute("SELECT id, title_bn, title_en, phon FROM catalog.piece").fetchall()
    n = 0
    with conn.transaction():
        for pid, bn, en, old in rows:
            new = phon_keys(bn, en)
            if new != (old or []):
                conn.execute("UPDATE catalog.piece SET phon = %s WHERE id = %s", (new, pid))
                n += 1
    conn.commit()   # the SELECT above opened a transaction: conn.transaction() was only a savepoint
    return {"pieces": len(rows), "updated": n}


def revoke(conn, tag: str, by: str = "revoke") -> dict:
    with conn.transaction():
        n = conn.execute("UPDATE catalog.piece SET revoked_at = now(), revoked_by = %s WHERE source = %s AND revoked_at IS NULL",
                         (by, tag)).rowcount
        m = conn.execute("UPDATE catalog.piece_in SET revoked_at = now() WHERE source = %s AND revoked_at IS NULL", (tag,)).rowcount
    return {"pieces": n, "links": m}


def main(argv=None) -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(prog="boio_catalog pieces")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("fetch")
    sub.add_parser("editions")
    s = sub.add_parser("plan")
    s.add_argument("--out", required=True)
    s.add_argument("--cap", type=int, default=3000)
    s.add_argument("--sample", type=int, default=30)
    s = sub.add_parser("apply")
    s.add_argument("--tag", required=True)
    s.add_argument("--cap", type=int, default=3000)
    s = sub.add_parser("revoke")
    s.add_argument("--tag", required=True)
    sub.add_parser("phon")
    s = sub.add_parser("pages")
    s.add_argument("--refresh", action="store_true")
    for name in ("texts", "audio"):
        s = sub.add_parser(name)
        s.add_argument("--tag", help="write a run with this tag (none: dry run)")
        s.add_argument("--sample", type=int, default=0)
        s.add_argument("--out")
    s = sub.add_parser("revoke-media")
    s.add_argument("--tag", required=True)
    a = ap.parse_args(argv)
    conn = connect()
    if a.cmd in ("apply", "revoke", "phon", "revoke-media") or (a.cmd in ("texts", "audio") and a.tag):
        writing(conn, f"pieces {a.cmd}")
    if a.cmd == "fetch":
        fetch(conn)
    elif a.cmd == "editions":
        fetch_editions(conn)
    elif a.cmd == "plan":
        p = plan(conn, a.cap)
        with open(a.out, "w", encoding="utf-8") as f:
            json.dump(p, f, ensure_ascii=False, indent=1)
        print(json.dumps(p["stats"], ensure_ascii=False, indent=1))
        print("by author:", p.get("by_author", [])[:20])
        rnd = random.Random(7)
        for title, rows in (("pieces", p["pieces"]), ("links", p["links"])):
            print(f"\nsample of {title}:")
            for r in rnd.sample(rows, min(a.sample, len(rows))):
                print(" ", {k: v for k, v in r.items() if k not in ("links", "published_in", "editions")})
    elif a.cmd == "apply":
        print(apply(conn, plan(conn, a.cap), a.tag))
    elif a.cmd == "revoke":
        print(revoke(conn, a.tag))
    elif a.cmd == "phon":
        print(fill_phon(conn))
    elif a.cmd in ("pages", "texts", "audio", "revoke-media"):
        from . import piece_text as pt
        if a.cmd == "pages":
            print(pt.fetch_pages(conn, a.refresh))
        elif a.cmd == "revoke-media":
            print(pt.revoke_media(conn, a.tag))
        else:
            rows, stats = pt.plan_texts(conn) if a.cmd == "texts" else pt.plan_audio(conn)
            print(json.dumps(stats, ensure_ascii=False, indent=1))
            if a.cmd == "texts":
                print("sizes:", pt.size_report(rows))
            if a.out:
                with open(a.out, "w", encoding="utf-8") as f:
                    json.dump(rows, f, ensure_ascii=False, indent=1)
            for r in pt.sample(rows, a.sample):
                print(" ", {k: (v[:300] + " …" if isinstance(v, str) and len(v) > 300 else v) for k, v in r.items()})
            if a.tag:
                n = pt.apply_texts(conn, rows, a.tag) if a.cmd == "texts" else pt.apply_audio(conn, rows, a.tag)
                print(f"{a.cmd}: {n} rows written, tag {a.tag}")
