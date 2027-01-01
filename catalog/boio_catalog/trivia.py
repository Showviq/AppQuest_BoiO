""""Did you know?" / "জানেন কি?" facts for famous works (docs/catalog/pieces.md "Trivia").

    python -m boio_catalog trivia fetch                     Wikidata → raw 'wikidata_trivia_cand' / 'wikidata_trivia'
    python -m boio_catalog trivia plan --out plan.json      dry run: matches, facts, counts, a random sample
    python -m boio_catalog trivia apply --tag wd:trivia-1   write catalog.trivia
    python -m boio_catalog trivia revoke --tag wd:trivia-1  revoke a run (rows kept, revoked_at set)

Needs catalog/sql/011_trivia.sql (apply first, psql). Reads catalog.* and serving.book_search,
writes only catalog.trivia (and its own raw sources), so it never touches what build rebuilds.

Scope (famous works first): listed books (not academic, report, periodical or reference) whose
main author is a catalog person with a Wikidata QID (one person per QID), plus the most popular
listed books (--top) for catalog counts.

Matching a work to its Wikidata item (precision over recall):
  * a work already matched (catalog.identifier scheme 'wikidata'), or
  * an item whose author (P50) is the work's main author's QID, that is not an edition (P629), is a
    book-like written work (novel, play, poetry or story collection …; never a poem, a short story or
    a song: a book named after its title poem is not that poem), and whose Bangla or English label
    or alias has the work's title_key (title, romanized title or original title);
  * strictly one to one: an item matching two works of the author, or a work matching two items,
    is skipped and counted.

Facts: template sentences from data only (no free text), each with its basis and the QIDs it rests
on. Every kind has an interest score; the app shows only facts scoring INTEREST_MIN or more
(routine metadata already on the page, or plain counts, are stored but not shown). No plot facts,
no opinions, no quotes.
"""
from __future__ import annotations

import argparse
import json
import random
import re
import sys
import uuid
from collections import Counter, defaultdict

from .db import connect, upsert_raw, writing

SRC_CAND = "wikidata_trivia_cand"   # per author QID: their non-edition items with labels, classes
SRC = "wikidata_trivia"             # per matched work item: claims, derivatives, labels it needs
SPARQL = "https://query.wikidata.org/sparql"
WIKIDATA = "https://www.wikidata.org/w/api.php"
NS = uuid.UUID("3b8f6d1e-2c47-4f0a-9d6e-5a1c7e2b9f40")
INTEREST_MIN = 50
BN_DIGITS = str.maketrans("0123456789", "০১২৩৪৫৬৭৮৯")

# items that are a book (no subclass walking; a fixed list, like sources/wikipedia.WORK_CLASSES)
BOOKISH = {
    "Q7725634", "Q47461344", "Q571", "Q8261", "Q149537", "Q1279564", "Q12106333", "Q37484", "Q25379",
    "Q116476516", "Q1371849", "Q20540385", "Q1667921", "Q4184", "Q36279", "Q112983", "Q17518461",
    "Q1318295",
}
# never a book, even when also typed as one: a book named after its title poem or story is not it
NOT_BOOK = {
    "Q5185279",   # poem
    "Q49084",     # short story
    "Q7366",      # song
    "Q13442814",  # scholarly article
    "Q3331189", "Q57933693",  # edition
    "Q11424",     # film
    "Q482994",    # album
}
# derivative works (P144 based on → the work, or the work's P4969): medium of each class
MEDIUM = {
    "Q11424": "film", "Q202866": "film", "Q24862": "film", "Q24869": "film", "Q226730": "film",
    "Q229390": "film", "Q17123180": "film", "Q506240": "tv_film",
    "Q5398426": "tv", "Q1259759": "tv", "Q526877": "tv", "Q117467246": "tv", "Q581714": "tv", "Q15416": "tv",
    "Q25379": "play", "Q116476516": "play", "Q1344": "opera", "Q2743": "musical", "Q24634210": "radio",
    "Q725377": "comic", "Q1004": "comic", "Q8274": "comic",
}
MEDIUM_TEXT = {  # (en singular, en plural, bn)
    "film": ("film", "films", "চলচ্চিত্র"), "tv_film": ("TV film", "TV films", "টেলিছবি"),
    "tv": ("TV series", "TV series", "টিভি ধারাবাহিক"), "play": ("play", "plays", "নাটক"),
    "opera": ("opera", "operas", "অপেরা"), "musical": ("musical", "musicals", "গীতিনাট্য"),
    "radio": ("radio play", "radio plays", "বেতার নাটক"), "comic": ("comic", "comics", "কমিক্স"),
}
PERIODICAL = {"Q41298", "Q1002697", "Q11032", "Q1092563", "Q5633421", "Q737498", "Q35127", "Q14637321",
              "Q2031291", "Q1110794", "Q3297186"}  # magazine, periodical, newspaper, literary magazine …
# P793 significant event: censorship / ban
BAN_EVENTS = {"Q543": "censorship", "Q1149386": "book banning", "Q1196134": "book burning"}
INSPIRED_CLASSES = BOOKISH | set(MEDIUM)
# P166 values that are really "best books" lists: "Included in …", not "Won …"
LIST_AWARD = re.compile(r"\b100\b|\btop \d|notable books|vanguard|greatest|best novels|books of the century|\blist\b", re.I)
# P166 values given to a person or a production, never to a book: stated on a work they would be wrong
NOT_BOOK_AWARD = re.compile(r"nobel|jnanpith|goethe prize|bangla academy|ekushey|padma|independence day award|"
                            r"tony award|olivier|grammy|emmy|oscar|academy award", re.I)
# a character (P4584 first appearance): literary / fictional human / theatrical / film / TV character
CHARACTER = {"Q3658341", "Q15632617", "Q95074", "Q3375722", "Q15773347", "Q15773317"}

# interest per kind: what surprises or connects scores high; metadata already on the page scores low
INTEREST = {
    "adaptation": 90, "banned": 85, "award": 80, "first_appearance": 75, "serialised": 70, "listed": 55,
    "inspired": 65, "inspired_by": 60, "translations": 60,
    "publishers": 30, "setting": 30, "first_published": 20,
}
RANK = {k: i for i, k in enumerate(sorted(INTEREST, key=lambda k: -INTEREST[k]))}


def fact_id(key: str, kind: str, subject: str = "") -> str:
    return str(uuid.uuid5(NS, f"trivia:{key}:{kind}:{subject}"))


def bn_num(n) -> str:
    return str(n).translate(BN_DIGITS)


def _q(uri: str) -> str:
    return uri.rsplit("/", 1)[-1]


# ───────────────────────── scope ─────────────────────────

AUTHORS_SQL = """
WITH p AS (SELECT id, wikidata_qid AS q FROM catalog.person WHERE wikidata_qid ~ '^Q[0-9]+$'),
a AS (SELECT DISTINCT x.pid FROM serving.book_search b, unnest(b.author_ids) x(pid)
      WHERE b.visibility = 'listed' AND x.pid IN (SELECT id FROM p)),
one AS (SELECT p.q FROM p JOIN a ON a.pid = p.id GROUP BY p.q HAVING count(*) = 1)
SELECT p.q, p.id::text FROM p JOIN a ON a.pid = p.id JOIN one USING (q)
"""

BOOKS = "b.visibility = 'listed' AND coalesce(b.kind_hint, '') NOT IN ('academic', 'report', 'periodical', 'reference', 'scripture')"


def authors(conn) -> dict[str, str]:
    """QID → person id: catalog main authors of listed books whose QID no other such author holds."""
    return dict(conn.execute(AUTHORS_SQL).fetchall())


def scope(conn, top: int) -> list[dict]:
    """Works in scope: listed books by a QID author, plus the `top` most popular listed books."""
    rows = conn.execute(f"""
        WITH qa AS (SELECT id FROM catalog.person WHERE wikidata_qid ~ '^Q[0-9]+$'),
        pop AS (SELECT b.work_id FROM serving.book_search b WHERE {BOOKS}
                ORDER BY b.popularity DESC NULLS LAST LIMIT %(top)s)
        SELECT b.work_id::text, b.title, b.title_rom, b.orig_title, b.orig_lang, b.author_ids::text[],
               b.popularity::float, w.kind, b.work_id IN (SELECT work_id FROM pop)
        FROM serving.book_search b JOIN catalog.work w ON w.id = b.work_id
        WHERE {BOOKS} AND (b.author_ids && (SELECT array_agg(id) FROM qa) OR b.work_id IN (SELECT work_id FROM pop))""",
                        {"top": top}).fetchall()
    return [{"id": w, "title": t, "rom": r, "orig": o, "orig_lang": ol, "authors": a or [], "pop": p or 0,
             "kind": k, "top": bool(tp)} for w, t, r, o, ol, a, p, k, tp in rows]


# ───────────────────────── fetch ─────────────────────────

CAND_QUERY = """SELECT ?item ?a (GROUP_CONCAT(DISTINCT ?l; separator="\\u001f") AS ?ls)
  (GROUP_CONCAT(DISTINCT STRAFTER(STR(?c), "entity/"); separator=" ") AS ?cs)
  (GROUP_CONCAT(DISTINCT STRAFTER(STR(?f), "entity/"); separator=" ") AS ?fs) WHERE {{
  VALUES ?a {{ {authors} }}
  ?item wdt:P50 ?a .
  FILTER NOT EXISTS {{ ?item wdt:P629 [] }}
  FILTER NOT EXISTS {{ ?item wdt:P31 wd:Q13442814 }}
  ?item rdfs:label|skos:altLabel ?l . FILTER(lang(?l) = "bn" || lang(?l) = "en")
  OPTIONAL {{ ?item wdt:P31 ?c }}
  OPTIONAL {{ ?item wdt:P7937 ?f }}
}} GROUP BY ?item ?a"""

DERIV_QUERY = """SELECT ?item ?d ?rel (GROUP_CONCAT(DISTINCT STRAFTER(STR(?c), "entity/"); separator=" ") AS ?cs)
  (GROUP_CONCAT(DISTINCT ?bn; separator="\\u001f") AS ?dbn) (GROUP_CONCAT(DISTINCT ?en; separator="\\u001f") AS ?den)
  (GROUP_CONCAT(DISTINCT ?mul; separator="\\u001f") AS ?dmul) (MIN(?date) AS ?dd) (SAMPLE(?sl) AS ?dsl)
  (GROUP_CONCAT(DISTINCT ?dirbn; separator="\\u001f") AS ?dirbns)
  (GROUP_CONCAT(DISTINCT ?diren; separator="\\u001f") AS ?direns)
  (GROUP_CONCAT(DISTINCT ?dirmul; separator="\\u001f") AS ?dirmuls)
  (GROUP_CONCAT(DISTINCT STRAFTER(STR(?dir), "entity/"); separator=" ") AS ?dirs)
  (GROUP_CONCAT(DISTINCT STRAFTER(STR(?au), "entity/"); separator=" ") AS ?aus)
  (GROUP_CONCAT(DISTINCT ?aubn; separator="\\u001f") AS ?daubn) (GROUP_CONCAT(DISTINCT ?auen; separator="\\u001f") AS ?dauen)
  (GROUP_CONCAT(DISTINCT ?aumul; separator="\\u001f") AS ?daumul) WHERE {{
  VALUES ?item {{ {items} }}
  {{ ?d wdt:P144 ?item . BIND("derivative" AS ?rel) }} UNION {{ ?item wdt:P4969 ?d . BIND("derivative" AS ?rel) }}
  UNION {{ ?d wdt:P941 ?item . BIND("inspired" AS ?rel) }} UNION {{ ?item wdt:P941 ?d . BIND("inspired_by" AS ?rel) }}
  UNION {{ ?d wdt:P4584 ?item . BIND("first_appearance" AS ?rel) }}
  OPTIONAL {{ ?d wdt:P31 ?c }}
  OPTIONAL {{ ?d rdfs:label ?bn FILTER(lang(?bn) = "bn") }}
  OPTIONAL {{ ?d rdfs:label ?en FILTER(lang(?en) = "en") }}
  OPTIONAL {{ ?d rdfs:label ?mul FILTER(lang(?mul) = "mul") }}
  OPTIONAL {{ ?d wdt:P577|wdt:P580 ?date }}
  OPTIONAL {{ ?d wikibase:sitelinks ?sl }}
  OPTIONAL {{ ?d wdt:P57 ?dir . OPTIONAL {{ ?dir rdfs:label ?dirbn FILTER(lang(?dirbn) = "bn") }}
             OPTIONAL {{ ?dir rdfs:label ?diren FILTER(lang(?diren) = "en") }}
             OPTIONAL {{ ?dir rdfs:label ?dirmul FILTER(lang(?dirmul) = "mul") }} }}
  OPTIONAL {{ ?d wdt:P50 ?au . OPTIONAL {{ ?au rdfs:label ?aubn FILTER(lang(?aubn) = "bn") }}
             OPTIONAL {{ ?au rdfs:label ?auen FILTER(lang(?auen) = "en") }}
             OPTIONAL {{ ?au rdfs:label ?aumul FILTER(lang(?aumul) = "mul") }} }}
}} GROUP BY ?item ?d ?rel"""

EDLANG_QUERY = """SELECT ?item (GROUP_CONCAT(DISTINCT STRAFTER(STR(?lang), "entity/"); separator=" ") AS ?ls) WHERE {{
  VALUES ?item {{ {items} }} ?ed wdt:P629 ?item ; wdt:P407 ?lang .
}} GROUP BY ?item"""


def fetch_candidates(conn, client, batch: int = 25, verbose: bool = True) -> int:
    qids = sorted(authors(conn))
    conn.rollback()
    items: dict[str, dict] = {}
    for i in range(0, len(qids), batch):
        j = client.get(SPARQL, {"query": CAND_QUERY.format(authors=" ".join("wd:" + q for q in qids[i:i + batch]))})
        for b in j["results"]["bindings"]:
            v = {k: x["value"] for k, x in b.items()}
            it = items.setdefault(_q(v["item"]), {"authors": [], "labels": [], "classes": [], "forms": []})
            a = _q(v["a"])
            if a not in it["authors"]:
                it["authors"].append(a)
            for key, raw, sep in (("labels", "ls", "\u001f"), ("classes", "cs", " "), ("forms", "fs", " ")):
                for x in (v.get(raw) or "").split(sep):
                    if x and x not in it[key]:
                        it[key].append(x)
        if verbose:
            print(f"  candidates: {min(i + batch, len(qids))}/{len(qids)} authors, {len(items)} items", flush=True)
    seen, changed = upsert_raw(conn, SRC_CAND, sorted(items.items()))
    if verbose:
        print(f"candidates: {seen} items ({changed} new or changed) in raw '{SRC_CAND}'")
    return seen


def _one(s: str | None) -> str | None:
    """A GROUP_CONCAT of labels: the value when there is exactly one."""
    xs = [x for x in (s or "").split("\u001f") if x]
    return xs[0] if len(xs) == 1 else None


def _quals_year(c: dict, prop: str) -> int | None:
    for s in (c.get("qualifiers") or {}).get(prop, []):
        v = (s.get("datavalue") or {}).get("value") or {}
        t = v.get("time") or ""
        if s.get("snaktype") == "value" and t[:1] == "+" and (v.get("precision") or 0) >= 9:
            return int(t[1:5])
    return None


def _claims(e: dict) -> dict:
    from .sources.wikidata import claim_ids
    from .sources.wikiprofile import _time
    awards = []
    for c in (e.get("claims") or {}).get("P166", []):
        s = c.get("mainsnak") or {}
        v = (s.get("datavalue") or {}).get("value")
        if s.get("snaktype") == "value" and c.get("rank") != "deprecated" and isinstance(v, dict):
            awards.append({"award": v["id"], "year": _quals_year(c, "P585")})
    years = set()
    for c in (e.get("claims") or {}).get("P577", []):
        s = c.get("mainsnak") or {}
        v = (s.get("datavalue") or {}).get("value") or {}
        if s.get("snaktype") == "value" and c.get("rank") != "deprecated" and (v.get("time") or "")[:1] == "+":
            years.add(int(v["time"][1:5]))
    return {"p31": claim_ids(e, "P31"), "p50": claim_ids(e, "P50"), "awards": awards,
            "published": _time(e, "P577"), "p577_years": sorted(years),
            "published_in": claim_ids(e, "P1433"), "setting": claim_ids(e, "P840"),
            "events": claim_ids(e, "P793"), "lang": claim_ids(e, "P407") + claim_ids(e, "P364"),
            "labels": {k: v["value"] for k, v in (e.get("labels") or {}).items()},
            "sitelinks": len(e.get("sitelinks") or {})}


def fetch_details(conn, client, qids: list[str], verbose: bool = True) -> int:
    """Per matched work item: claims, derivatives / inspirations / first appearances, edition
    languages and the labels (+ P31) of every item a fact names → raw 'wikidata_trivia'."""
    out: dict[str, dict] = {}
    for i in range(0, len(qids), 50):
        j = client.get(WIKIDATA, {"action": "wbgetentities", "ids": "|".join(qids[i:i + 50]),
                                  "props": "labels|claims|sitelinks", "languages": "bn|en"})
        for q, e in (j.get("entities") or {}).items():
            if "missing" not in e:
                out[q] = {**_claims(e), "related": [], "edition_langs": []}
    if verbose:
        print(f"  details: {len(out)} items", flush=True)
    items = sorted(out)
    for i in range(0, len(items), 60):
        vals = " ".join("wd:" + q for q in items[i:i + 60])
        for b in client.get(SPARQL, {"query": DERIV_QUERY.format(items=vals)})["results"]["bindings"]:
            v = {k: x["value"] for k, x in b.items()}
            year = v.get("dd", "")
            out[_q(v["item"])]["related"].append({
                "rel": v["rel"], "q": _q(v["d"]), "classes": (v.get("cs") or "").split(),
                # GROUP_CONCAT, not SAMPLE: WDQS's SAMPLE can return an unbound label
                "bn": _one(v.get("dbn")), "en": _one(v.get("den")) or _one(v.get("dmul")),   # "mul": Wikidata's label for all languages
                "year": int(year[:4]) if year[:4].isdigit() and not year.startswith("-") else None,
                "sitelinks": int(v["dsl"]) if v.get("dsl") else 0,
                "directors": (v.get("dirs") or "").split(),
                "director_bn": [x for x in (v.get("dirbns") or "").split("\u001f") if x],
                "director_en": [x for x in (v.get("direns") or v.get("dirmuls") or "").split("\u001f") if x],
                "authors": (v.get("aus") or "").split(), "author_bn": _one(v.get("daubn")), "author_en": _one(v.get("dauen")) or _one(v.get("daumul"))})
        for b in client.get(SPARQL, {"query": EDLANG_QUERY.format(items=vals)})["results"]["bindings"]:
            out[_q(b["item"]["value"])]["edition_langs"] = b["ls"]["value"].split()
        if verbose:
            print(f"  related: {min(i + 60, len(items))}/{len(items)} items", flush=True)
    # labels (+ P31) of the items facts name: awards, places, periodicals, events, languages
    refs = sorted({x for d in out.values() for x in
                   [a["award"] for a in d["awards"]] + d["published_in"] + d["setting"] + d["edition_langs"] + d["lang"]})
    labels = {}
    for i in range(0, len(refs), 50):
        j = client.get(WIKIDATA, {"action": "wbgetentities", "ids": "|".join(refs[i:i + 50]),
                                  "props": "labels|claims", "languages": "bn|en|mul"})
        from .sources.wikidata import claim_ids
        for q, e in (j.get("entities") or {}).items():
            labels[q] = {"bn": ((e.get("labels") or {}).get("bn") or {}).get("value"),
                         # Wikidata's "mul" (default for all languages) label stands in for a missing English one
                         "en": ((e.get("labels") or {}).get("en") or (e.get("labels") or {}).get("mul") or {}).get("value"), "p31": claim_ids(e, "P31")}
    for d in out.values():
        mine = [a["award"] for a in d["awards"]] + d["published_in"] + d["setting"] + d["edition_langs"] + d["lang"]
        d["refs"] = {q: labels[q] for q in mine if q in labels}
    seen, changed = upsert_raw(conn, SRC, sorted(out.items()))
    if verbose:
        print(f"details: {seen} items ({changed} new or changed) in raw '{SRC}', {len(refs)} labels")
    return seen


def fetch(conn, top: int = 3000, verbose: bool = True, candidates: bool = True) -> dict:
    from .sources.wikipedia import Client
    client = Client()
    if candidates:
        fetch_candidates(conn, client, verbose=verbose)
    m = match(conn, scope(conn, top))
    conn.rollback()
    qids = sorted({x["qid"] for x in m["matches"].values()})
    fetch_details(conn, client, qids, verbose=verbose)
    print("fetch:", m["stats"], f"{client.requests} requests")
    return m["stats"]


# ───────────────────────── match ─────────────────────────


def bookish(classes: list[str], forms: list[str]) -> bool:
    k = set(classes) | set(forms)
    return bool(k & BOOKISH) and not (k & NOT_BOOK)


def match(conn, works: list[dict]) -> dict:
    """work id → {qid, how}: build's own matches, else a strict one-to-one label match by author."""
    from .text import Normalizer
    stats: Counter = Counter()
    a = authors(conn)
    by_person = {pid: q for q, pid in a.items()}
    have = {}
    for wid, q in conn.execute("""SELECT entity_id::text, min(value) FROM catalog.identifier
                                  WHERE entity_type = 'work' AND scheme = 'wikidata' GROUP BY 1 HAVING count(*) = 1"""):
        have[wid] = q
    # not_work_wikidata decisions: a person found the item is another work; never matched again
    rej: dict[str, set] = defaultdict(set)
    for wid, q in conn.execute("""SELECT coalesce(r.new_id, d.subject_id)::text, d.data->>'qid' FROM catalog.decision d
                                  LEFT JOIN catalog.redirect r ON r.entity_type = 'work' AND r.old_id = d.subject_id
                                  WHERE d.kind = 'not_work_wikidata' AND d.revoked_at IS NULL"""):
        rej[wid].add(q)
    have = {w: q for w, q in have.items() if q not in rej.get(w, ())}
    cands = {q: d for q, d in conn.execute("SELECT source_id, data FROM raw.record WHERE source = %s", (SRC_CAND,))}
    tk = Normalizer(conn, "catalog.title_key")
    tk.prime([x for w in works for x in (w["title"], w["rom"], w["orig"]) if x])
    tk.prime([l for d in cands.values() for l in d["labels"]])
    # (author QID, key) → items; only book-like items
    idx: dict[tuple, set] = defaultdict(set)
    for q, d in cands.items():
        if not bookish(d["classes"], d["forms"]):
            stats["items not a book (poem, story, song …)"] += 1
            continue
        for au in d["authors"]:
            for l in d["labels"]:
                k = tk(l)
                if k and len(k) >= 3:
                    idx[(au, k)].add(q)
    work_items: dict[str, set] = {}
    for w in works:
        if w["id"] in have:
            continue
        keys = {k for k in (tk(w["title"]), tk(w["rom"]), tk(w["orig"])) if k and len(k) >= 3}
        hits = set()
        for pid in w["authors"]:
            aq = by_person.get(pid)
            if aq:
                for k in keys:
                    hits |= idx.get((aq, k), set())
        hits -= rej.get(w["id"], set())
        if hits:
            work_items[w["id"]] = hits
    item_works: dict[str, set] = defaultdict(set)
    for wid, qs in work_items.items():
        for q in qs:
            item_works[q].add(wid)
    matches = {}
    for wid, q in have.items():
        matches[wid] = {"qid": q, "how": "build"}
    taken = set(have.values())
    in_scope = {w["id"] for w in works}
    stats["matched by build (in scope)"] = sum(1 for w in have if w in in_scope)
    for wid, qs in work_items.items():
        if len(qs) > 1:
            stats["skipped: work matches several items"] += 1
            continue
        q = next(iter(qs))
        if len(item_works[q]) > 1:
            stats["skipped: item matches several works"] += 1
            continue
        if q in taken:
            stats["skipped: item already on another work"] += 1
            continue
        matches[wid] = {"qid": q, "how": "label"}
        stats["matched by author + title"] += 1
    stats["works in scope"] = len(works)
    return {"matches": matches, "stats": dict(stats)}


# ───────────────────────── facts ─────────────────────────


# a disambiguation note some labels carry: "হ্যারি পটার (টেলিভিশন ধারাবাহিক)", "Hamlet (1948 film)"
DISAMBIG = re.compile(r"\s*\((?:[^()]*\b)?(?:film|series|TV|novel|play|opera|musical|miniseries|"
                      r"চলচ্চিত্র|ধারাবাহিক|উপন্যাস|নাটক|সিরিজ)[^()]*\)\s*$", re.I)


def _label(s: str | None) -> str | None:
    """A usable label: a Bangla one of 1–2 letters is a stub (a director labelled "বি"), disambiguation dropped."""
    if not s or (re.search(r"[\u0980-\u09ff]", s) and len(re.sub(r"[^\u0980-\u09ff]", "", s)) < 3):
        return None
    return DISAMBIG.sub("", s).strip() or None


def _name(d: dict | None, lang: str) -> str | None:
    if not d:
        return None
    return _label(d.get(lang)) or _label(d.get("en" if lang == "bn" else "bn"))


def _join(xs: list[str], lang: str) -> str:
    if len(xs) <= 1:
        return "".join(xs)
    return ", ".join(xs[:-1]) + (" ও " if lang == "bn" else " and ") + xs[-1]


def _fact(kind: str, bn: str, en: str, basis: str, data: dict, subject: str = "") -> dict:
    return {"kind": kind, "text_bn": bn, "text_en": en, "basis": basis, "data": data, "subject": subject,
            "interest": INTEREST[kind], "rank": RANK[kind]}


def _adaptations(rel: list[dict]) -> list[dict]:
    by: dict[str, list] = defaultdict(list)
    for r in rel:
        if r["rel"] != "derivative":
            continue
        meds = {MEDIUM[c] for c in r["classes"] if c in MEDIUM}
        if len(meds) != 1 or not (r["bn"] or r["en"]):
            continue
        by[meds.pop()].append(r)
    out = []
    for med, rs in by.items():
        rs = sorted(rs, key=lambda r: (r["year"] or 9999, r["q"]))
        one, many, bnm = MEDIUM_TEXT[med]

        def item(r, lang):
            name = _name(r, lang)
            bits = []
            dirs = [x for x in map(_label, r["director_bn"] if lang == "bn" else []) if x] or \
                [x for x in map(_label, r["director_en"]) if x]
            if len(r["directors"]) == 1 and dirs:
                bits.append(("পরিচালক " if lang == "bn" else "dir. ") + dirs[0])
            if r["year"]:
                bits.append(bn_num(r["year"]) if lang == "bn" else str(r["year"]))
            return f"{name} ({', '.join(bits)})" if bits else name
        data = {"medium": med, "items": [{"q": r["q"], "year": r["year"], "directors": r["directors"]} for r in rs]}
        if len(rs) <= 3:
            en = f"Adapted into the {one if len(rs) == 1 else many} {_join([item(r, 'en') for r in rs], 'en')}."
            bn = f"এ থেকে {bnm} হয়েছে: {_join([item(r, 'bn') for r in rs], 'bn')}।"
        else:
            # the two best known (most Wikimedia sitelinks), in order of year
            f, last = sorted(sorted(rs, key=lambda r: (-r["sitelinks"], r["year"] or 9999, r["q"]))[:2],
                             key=lambda r: (r["year"] or 9999, r["q"]))
            # "among them", not "from … to": Wikidata may miss an earlier or a later one
            en = f"Adapted into at least {len(rs)} {many}, among them {item(f, 'en')} and {item(last, 'en')}."
            bn = f"এ থেকে অন্তত {bn_num(len(rs))}টি {bnm} হয়েছে, যেমন {item(f, 'bn')} ও {item(last, 'bn')}।"
        out.append(_fact("adaptation", bn, en, "wikidata:P144", data, med))
    return out


def facts_for(d: dict) -> list[dict]:
    """Facts from one Wikidata work item (raw 'wikidata_trivia' record)."""
    out = _adaptations(d.get("related") or [])
    refs = d.get("refs") or {}
    # awards with a year when Wikidata dates it; one fact per award
    seen = set()
    pub_year = (d.get("published") or {}).get("year") if len(d.get("p577_years") or []) == 1 else None
    for a in d.get("awards") or []:
        lab = refs.get(a["award"])
        if not lab or not (lab.get("bn") or lab.get("en")) or a["award"] in seen:
            continue
        seen.add(a["award"])
        y = a.get("year")
        # an award decades after first publication went to an edition (an illustrated Alice), not the work
        if y and pub_year and not (pub_year - 1 <= y <= pub_year + 5):
            continue
        name_en = re.sub(r"^the\s+", "", _name(lab, "en").rstrip(". "), flags=re.I)
        name_bn = _name(lab, "bn").rstrip(". ")
        if NOT_BOOK_AWARD.search(lab.get("en") or "") or NOT_BOOK_AWARD.search(name_en):
            continue
        if LIST_AWARD.search(lab.get("en") or name_en):
            out.append(_fact("listed", f"{name_bn} তালিকায় স্থান পেয়েছে।", f"Included in {name_en}.", "wikidata:P166",
                             {"list": a["award"]}, a["award"]))
            continue
        en = f"Won the {name_en}" + (f" ({y})." if y else ".")
        bn = f"{name_bn} পেয়েছে" + (f" ({bn_num(y)})।" if y else "।")
        out.append(_fact("award", bn, en, "wikidata:P166", {"award": a["award"], "year": y}, a["award"]))
    for ev in d.get("events") or []:
        if ev in BAN_EVENTS:
            out.append(_fact("banned", "বইটি একসময় নিষিদ্ধ বা সেন্সর করা হয়েছিল।", "It was once banned or censored.",
                             "wikidata:P793", {"event": ev}, ev))
            break
    # serialised in a periodical (P1433 naming a magazine or newspaper)
    mags = [q for q in d.get("published_in") or [] if set((refs.get(q) or {}).get("p31") or []) & PERIODICAL
            and (refs[q].get("bn") or refs[q].get("en"))]
    if len(mags) == 1:
        lab = refs[mags[0]]
        out.append(_fact("serialised", f"প্রথমে {_name(lab, 'bn')} পত্রিকায় প্রকাশিত হয়েছিল।",
                         f"First appeared in the periodical {_name(lab, 'en')}.", "wikidata:P1433", {"periodical": mags[0]}))
    # translated into many languages (Wikidata edition items' languages, the original excluded)
    langs = sorted(set(d.get("edition_langs") or []) - set(d.get("lang") or []) - {"Q9610"})
    if len(langs) >= 10:
        out.append(_fact("translations", f"অন্তত {bn_num(len(langs))}টি ভাষায় অনূদিত হয়েছে।",
                         f"Translated into at least {len(langs)} languages.", "wikidata:P629+P407", {"languages": langs}))
    # characters that first appeared in this work and have their own Wikipedia articles somewhere
    own = {v.casefold() for v in (d.get("labels") or {}).values()}
    chars = sorted((r for r in d.get("related") or [] if r["rel"] == "first_appearance" and r["sitelinks"] >= 3
                    and set(r["classes"]) & CHARACTER and (r["bn"] or r["en"])
                    and not {(r["bn"] or "").casefold(), (r["en"] or "").casefold()} & own),
                   key=lambda r: (-r["sitelinks"], r["q"]))[:3]   # the best known three
    if chars:
        en = f"{_join([_name(r, 'en') for r in chars], 'en')} first appeared in this book."
        bn = f"{_join([_name(r, 'bn') for r in chars], 'bn')} প্রথম দেখা দেয় এই বইয়ে।"
        out.append(_fact("first_appearance", bn, en, "wikidata:P4584", {"characters": [r["q"] for r in chars]}))
    # inspired / inspired by another notable work (has a Wikipedia article: sitelinks)
    for rel, kind in (("inspired", "inspired"), ("inspired_by", "inspired_by")):
        rs = [r for r in d.get("related") or [] if r["rel"] == rel and (r["bn"] or r["en"]) and r["sitelinks"] >= 5
              and set(r["classes"]) & INSPIRED_CLASSES]
        if not 1 <= len(rs) <= 3:
            continue

        def w(r, lang):
            au = (_label(r["author_bn"]) if lang == "bn" else None) or _label(r["author_en"])
            if len(r["authors"]) != 1 or not au:
                return _name(r, lang)
            return f"{_name(r, lang)} ({au})"
        names_en, names_bn = _join([w(r, "en") for r in rs], "en"), _join([w(r, "bn") for r in rs], "bn")
        if kind == "inspired":
            en, bn = f"It inspired {names_en}.", f"এর অনুপ্রেরণায় তৈরি: {names_bn}।"
        else:
            en, bn = f"Inspired by {names_en}.", f"অনুপ্রেরণা: {names_bn}।"
        out.append(_fact(kind, bn, en, "wikidata:P941", {"works": [r["q"] for r in rs]}))
    # routine (stored, not shown): setting, first-publication year
    places = [refs[q] for q in d.get("setting") or [] if (refs.get(q) or {}).get("bn") or (refs.get(q) or {}).get("en")]
    if 1 <= len(places) <= 3:
        out.append(_fact("setting", f"কাহিনির পটভূমি: {_join([_name(p, 'bn') for p in places], 'bn')}।",
                         f"Set in {_join([_name(p, 'en') for p in places], 'en')}.", "wikidata:P840",
                         {"places": d["setting"]}))
    pub = d.get("published")
    if pub and len(d.get("p577_years") or []) == 1:
        y = pub["year"]
        out.append(_fact("first_published", f"প্রথম প্রকাশ {bn_num(y)} সালে।", f"First published in {y}.",
                         "wikidata:P577", {"year": y}))
    return out


PUBLISHERS_SQL = """SELECT e.work_id::text, count(DISTINCT e.publisher_id) FROM catalog.edition e
  JOIN catalog.publisher p ON p.id = e.publisher_id AND p.visibility <> 'hidden'
  WHERE e.work_id = ANY(%s::uuid[]) GROUP BY 1"""


def plan(conn, top: int = 3000) -> dict:
    works = scope(conn, top)
    m = match(conn, works)
    stats = Counter(m["stats"])
    raw = {q: d for q, d in conn.execute("SELECT source_id, data FROM raw.record WHERE source = %s", (SRC,))}
    in_scope = {w["id"]: w for w in works}
    facts = []
    for wid, x in m["matches"].items():
        if wid not in in_scope:
            continue
        d = raw.get(x["qid"])
        if not d:
            stats["matched, no details fetched"] += 1
            continue
        for f in facts_for(d):
            facts.append({"work_id": wid, "qid": x["qid"], "title": in_scope[wid]["title"], **f})
    # catalog count (routine: stored, not shown)
    top_ids = [w["id"] for w in works if w["top"]]
    for wid, n in conn.execute(PUBLISHERS_SQL, (top_ids,)):
        if n >= 5:
            facts.append({"work_id": wid, "qid": m["matches"].get(wid, {}).get("qid"), "title": in_scope[wid]["title"],
                          **_fact("publishers", f"{bn_num(n)}টি প্রকাশনী থেকে বেরিয়েছে।", f"Published by {n} different publishers.",
                                  "catalog:publishers", {"publishers": n})})
    conn.rollback()
    for f in facts:
        f["id"] = fact_id(f["qid"] or f["work_id"], f["kind"], f.pop("subject", ""))
    shown = [f for f in facts if f["interest"] >= INTEREST_MIN]
    stats["facts"] = len(facts)
    stats["facts shown (interest >= %d)" % INTEREST_MIN] = len(shown)
    stats["works with any fact"] = len({f["work_id"] for f in facts})
    stats["works with trivia shown"] = len({f["work_id"] for f in shown})
    stats.update({f"kind {k}": n for k, n in Counter(f["kind"] for f in facts).items()})
    return {"facts": facts, "stats": dict(stats), "matches": m["matches"]}


# ───────────────────────── apply / revoke ─────────────────────────


def apply(conn, p: dict, tag: str) -> dict:
    """Write a plan. Idempotent: facts keep ids; live run facts this plan no longer makes are revoked."""
    facts = p["facts"]
    with conn.transaction():
        for f in facts:
            conn.execute(
                """INSERT INTO catalog.trivia (id, work_id, wikidata_qid, kind, text_bn, text_en, data, basis, interest, rank, source)
                   VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                   ON CONFLICT (id) DO UPDATE SET work_id = EXCLUDED.work_id, wikidata_qid = EXCLUDED.wikidata_qid,
                     text_bn = EXCLUDED.text_bn, text_en = EXCLUDED.text_en, data = EXCLUDED.data, basis = EXCLUDED.basis,
                     interest = EXCLUDED.interest, rank = EXCLUDED.rank, source = EXCLUDED.source,
                     revoked_at = NULL, revoked_by = NULL
                   WHERE catalog.trivia.source <> 'librarian'""",
                (f["id"], f["work_id"], f["qid"], f["kind"], f["text_bn"], f["text_en"], json.dumps(f["data"], ensure_ascii=False),
                 f["basis"], f["interest"], f["rank"], tag))
        gone = conn.execute("""UPDATE catalog.trivia SET revoked_at = now(), revoked_by = 'superseded'
                               WHERE revoked_at IS NULL AND source LIKE 'wd:trivia-%%' AND NOT (id = ANY(%s::uuid[]))""",
                            ([f["id"] for f in facts],)).rowcount
    return {"facts": len(facts), "superseded": gone}


def revoke(conn, tag: str, by: str = "revoke") -> dict:
    with conn.transaction():
        n = conn.execute("UPDATE catalog.trivia SET revoked_at = now(), revoked_by = %s WHERE source = %s AND revoked_at IS NULL",
                         (by, tag)).rowcount
    return {"facts": n}


def main(argv=None) -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(prog="boio_catalog trivia")
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("fetch")
    s.add_argument("--top", type=int, default=3000)
    s.add_argument("--details-only", action="store_true", help="reuse the stored candidates (no per-author queries)")
    s = sub.add_parser("plan")
    s.add_argument("--out", required=True)
    s.add_argument("--top", type=int, default=3000)
    s.add_argument("--sample", type=int, default=30)
    s = sub.add_parser("apply")
    s.add_argument("--tag", required=True)
    s.add_argument("--top", type=int, default=3000)
    s = sub.add_parser("revoke")
    s.add_argument("--tag", required=True)
    a = ap.parse_args(argv)
    conn = connect()
    if a.cmd in ("apply", "revoke"):
        writing(conn, f"trivia {a.cmd}")
    if a.cmd == "fetch":
        fetch(conn, a.top, candidates=not a.details_only)
    elif a.cmd == "plan":
        p = plan(conn, a.top)
        with open(a.out, "w", encoding="utf-8") as f:
            json.dump(p, f, ensure_ascii=False, indent=1)
        print(json.dumps(p["stats"], ensure_ascii=False, indent=1))
        shown = [f for f in p["facts"] if f["interest"] >= INTEREST_MIN]
        print(f"\nsample of shown facts:")
        for f in random.Random(7).sample(shown, min(a.sample, len(shown))):
            print(f"  {f['title']} [{f['qid']}] {f['kind']}: {f['text_en']} | {f['text_bn']}")
    elif a.cmd == "apply":
        if not a.tag.startswith("wd:trivia-") and a.tag != "librarian":
            raise SystemExit("tag must look like wd:trivia-<n>")
        print(apply(conn, plan(conn, a.top), a.tag))
    elif a.cmd == "revoke":
        print(revoke(conn, a.tag))
