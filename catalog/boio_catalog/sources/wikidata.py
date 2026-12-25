"""Wikidata work + author enrichment (`wikidata-fetch`).

For the most popular works, plus translated / foreign works (capped), find the Wikidata item of
the WORK (not an edition) and store what build() needs from it:

  * the work item: labels + aliases (bn, en, the original language), P407 / P364 language,
    P1476 title, P50 authors, P577 publication date, P18 image (+ its Commons licence, stored
    only), bnwiki / enwiki sitelinks           → raw.record source 'wikidata_work'  (id = QID)
  * its authors: labels + aliases (bn, en, native language), P1559 native name
                                               → raw.record source 'wikidata_person' (id = QID)

Matching (precision over recall; same rules as sources/wikipedia.py, plus):
  1. existing matches in raw 'wikipedia' are re-checked first (no search);
  2. otherwise a full-text search of labels + aliases (CirrusSearch `inlabel:`, only items with
     P50, P629 or a written-work class; the label search wbsearchentities as well when there are
     50+ hits) on the Bangla title, the romanized title and up to two Latin edition titles
     (translations: Crime and Punishment); a hit counts only if a bn/en label or alias equals
     one of the work's titles;
  3. an edition / translation item (P629 "edition or translation of", e.g. the Bangla
     translation item of Gorky's Mother) is followed to its work item;
  4. the work item must be a written work (P31 in WORK_CLASSES) and one of its P50 authors
     must match a main author of the work (label/alias, title_key folding, or the phonetic
     name key across scripts); without P50 the item description must name the author
     (confidence 'medium'). Two different high-confidence work items → no match, logged as
     ambiguous (build() puts it in catalog.review_queue).
Every attempt is remembered in raw.crawl_state['wikidata'] (resumable); matches keep their work
refs there, and the detail records are re-fetched in batches of 50 at the end of each run.

Politeness: sequential, ≤ 1 request/second per host, maxlag=5, Retry-After honoured, batch
endpoints (wbgetentities / Commons imageinfo: 50 per call). The contact is the repository URL (D-069).
"""
from __future__ import annotations

import datetime as dt
import re
import time
from collections import Counter

from ..db import get_state, set_state, upsert_raw
from ..text import Normalizer, is_bangla, name_keys
from .wikipedia import WIKIDATA, WORK_CLASSES, Client, Matcher, _squash, _strip_suffix

STATE = "wikidata"
SRC_WORK = "wikidata_work"
SRC_PERSON = "wikidata_person"
COMMONS = "https://commons.wikimedia.org/w/api.php"
# "version, edition or translation" (+ "edition"): never the work itself; followed via P629
EDITION_CLASSES = {"Q3331189", "Q57933693"}
# label languages kept: Bangla, English and the usual original languages of translated books
LANGS = "bn|en|fr|ru|pt|es|de|it|ja|zh|ar|ur|hi|fa|tr|el|la|sv|nb|no|da|nl|pl|cs|ko|he|sa|uk|hu|fi|ro|sq|ta|te|mr|pa"
LANG_CODE = {  # language item → code (anything else is looked up: P218 ISO 639-1, else P424)
    "Q1860": "en", "Q9610": "bn", "Q5146": "pt", "Q150": "fr", "Q7737": "ru", "Q1321": "es",
    "Q188": "de", "Q652": "it", "Q5287": "ja", "Q7850": "zh", "Q13955": "ar", "Q1617": "ur",
    "Q1568": "hi", "Q9168": "fa", "Q256": "tr", "Q9129": "el", "Q397": "la", "Q9027": "sv",
    "Q25167": "nb", "Q9043": "no", "Q9035": "da", "Q7411": "nl", "Q809": "pl", "Q9056": "cs",
    "Q9176": "ko", "Q9288": "he", "Q11059": "sa", "Q8798": "uk", "Q9067": "hu", "Q1412": "fi",
    "Q7913": "ro", "Q8748": "sq", "Q5885": "ta", "Q8097": "te", "Q1571": "mr", "Q58635": "pa",
    "Q35497": "grc", "Q36510": "grc", "Q727694": "zh", "Q37041": "zh", "Q7979": "en",
}
# Cirrus filter: an author, "edition or translation of", or a written-work class
BOOKISH = "|".join(["P50", "P629"] + [f"P31={q}" for q in sorted(WORK_CLASSES)])
FREE_LICENSE = re.compile(r"^(?:cc[ -]?by|cc[ -]?zero|cc0|cc[ -]?pd|public domain|pd\b|pd-|gfdl|attribution|"
                          r"no restrictions)", re.I)


def claim_ids(e: dict, prop: str) -> list[str]:
    out = []
    for c in (e.get("claims") or {}).get(prop, []):
        s = c.get("mainsnak") or {}
        if s.get("snaktype") == "value" and c.get("rank") != "deprecated":
            v = (s.get("datavalue") or {}).get("value")
            if isinstance(v, dict) and v.get("id"):
                out.append(v["id"])
    return list(dict.fromkeys(out))


def claim_values(e: dict, prop: str) -> list:
    out = []
    for c in (e.get("claims") or {}).get(prop, []):
        s = c.get("mainsnak") or {}
        if s.get("snaktype") == "value" and c.get("rank") != "deprecated":
            out.append((s.get("datavalue") or {}).get("value"))
    return [v for v in out if v is not None]


def is_free(lic: str | None, copyrighted: str | None = None) -> bool:
    """Commons licence short name → free to reuse (with attribution) or not."""
    return (copyrighted or "").strip().lower() == "false" or bool(FREE_LICENSE.match((lic or "").strip()))


def year_of(time_value: str | None) -> int | None:
    m = re.match(r"^[+]?(\d{3,4})-", time_value or "")
    return int(m.group(1)) if m else None


def _names(e: dict) -> dict:
    return {
        "labels": {k: v["value"] for k, v in (e.get("labels") or {}).items()},
        "aliases": {k: [a["value"] for a in vs] for k, vs in (e.get("aliases") or {}).items()},
    }


# ───────────────────────── matching ─────────────────────────


class WorkMatcher(Matcher):
    def __init__(self, conn, client: Client):
        super().__init__(conn, client)
        self.cache: dict[str, dict] = {}   # QID → entity (labels/aliases bn+en, claims, sitelinks, descriptions)
        self.rejected_editions = 0

    def title_ok(self, text, work):
        if super().title_ok(text, work):
            return True
        if not text or is_bangla(text):
            return False
        for t in {text, _strip_suffix(text)}:
            if self.tkey(t) in work["tkeys"] or _squash(t) in work["lat_sq"]:
                return True
        return False

    def name_match(self, wd_names, work):
        m = super().name_match(wd_names, work)
        if m:
            return m
        # across scripts: phonetic skeleton (ফিওদোর দস্তয়েভস্কি = Fyodor Dostoevsky), long keys only
        for n in wd_names:
            ks = {k for k in name_keys(n) if len(k) >= 6}
            hit = ks & set(work["author_keys"])
            if hit:
                return f"{n} ~ {work['author_keys'][next(iter(hit))]}"
        return None

    def ents(self, ids: list[str]) -> dict:
        todo = [q for q in dict.fromkeys(ids) if q not in self.cache]
        if todo:
            got = self.entities(todo, "labels|aliases|claims|sitelinks|descriptions")
            for q in todo:
                self.cache[q] = got.get(q) or {}
        return {q: self.cache[q] for q in ids}

    def prewarm(self, qids: list[str]) -> None:
        ents = self.ents(qids)
        follow = [w for e in ents.values() for w in claim_ids(e, "P629")]
        ents.update(self.ents(follow))
        self.person_names([p for e in ents.values() for p in claim_ids(e, "P50")])

    def verify(self, ids: list[str], work: dict, reasons: list) -> list[dict]:
        """Title-matched item ids → accepted work items [{qid, confidence, reason, via}]."""
        ents = self.ents(ids)
        cands = []   # (work qid, via edition qid or None)
        for qid in ids:
            e = ents.get(qid) or {}
            p31, p629 = set(claim_ids(e, "P31")), claim_ids(e, "P629")
            if p629:   # an edition or translation: the work is what it points to
                cands += [(w, qid) for w in p629]
            elif p31 & WORK_CLASSES and not p31 & EDITION_CLASSES:
                cands.append((qid, None))
            else:
                for c in p31:
                    self.rejected_classes[c] = self.rejected_classes.get(c, 0) + 1
                reasons.append(f"{qid}: not a written work {sorted(p31)}")
        if any(v for _, v in cands):
            self.ents([w for w, v in cands if v])
        ok, seen = [], set()
        for wq, via in cands:
            if wq in seen:
                continue
            seen.add(wq)
            e = self.cache.get(wq) or {}
            p31 = set(claim_ids(e, "P31"))
            if not p31 & WORK_CLASSES or p31 & EDITION_CLASSES:
                if via:
                    self.rejected_editions += 1
                reasons.append(f"{wq}{' via ' + via if via else ''}: work not a written work {sorted(p31)}")
                continue
            p50 = claim_ids(e, "P50") or (claim_ids(self.cache.get(via) or {}, "P50") if via else [])
            tag = f" via edition {via}" if via else ""
            if p50:
                names = [n for ns in self.person_names(p50).values() for n in ns]
                m = self.name_match(names, work)
                if m:
                    ok.append({"qid": wq, "confidence": "high", "reason": f"P31 ok, author {m}{tag}", "via": via})
                else:
                    reasons.append(f"{wq}: author mismatch {names[:4]}")
                continue
            descs = [d.get("value", "") for d in (e.get("descriptions") or {}).values()]
            m = next((self.described_by(d, work) for d in descs if self.described_by(d, work)), None)
            if m:
                ok.append({"qid": wq, "confidence": "medium", "reason": f"P31 ok, no P50, description names {m}{tag}",
                           "via": via})
            else:
                reasons.append(f"{wq}: no P50, author not in description")
        return ok

    def pick(self, ok: list[dict]) -> dict | None:
        """One work item, or None when two different items are equally good (ambiguous)."""
        if not ok:
            return None
        best = [o for o in ok if o["confidence"] == "high"] or ok
        if len({o["qid"] for o in best}) > 1:
            return {"qid": None, "ambiguous": sorted({o["qid"] for o in best}),
                    "reason": "ambiguous: " + "; ".join(f"{o['qid']} ({o['reason']})" for o in best[:3])}
        return best[0]

    def cirrus(self, text: str, lang: str) -> tuple[list[str], int]:
        """Full-text search in labels AND aliases (wbsearchentities only prefix-matches the label,
        so the alias মা of Gorky's novel মাহ্‌ত is missed), restricted to items that look like
        books: an author, an "edition of", or a written-work class."""
        text = re.sub(r'["\\]', " ", text).strip()
        if not text:
            return [], 0
        j = self.c.get(WIKIDATA, {"action": "query", "list": "search", "srprop": "", "srlimit": "50",
                                  "srsearch": f'inlabel:"{text}"@{lang} haswbstatement:{BOOKISH}'})
        q = j.get("query") or {}
        return [h["title"] for h in q.get("search") or []], (q.get("searchinfo") or {}).get("totalhits", 0)

    def labels_ok(self, qid: str, work: dict) -> bool:
        e = self.cache.get(qid) or {}
        names = [v.get("value") for v in (e.get("labels") or {}).values()]
        names += [a.get("value") for vs in (e.get("aliases") or {}).values() for a in vs]
        return any(self.title_ok(n, work) for n in names)

    def match_work(self, work: dict) -> dict:
        reasons: list[str] = []
        if work.get("seed"):
            res = self.pick(self.verify([work["seed"]], work, reasons))
            if res:
                res["reason"] = "wikipedia match re-checked: " + res["reason"]
                return res
        queries, seen_q = [], set()
        for lang, t in [("bn", work["title"]), ("bn", _strip_suffix(work["title"])),
                        ("en", work["title_rom"])] + [("en", _strip_suffix(t)) for t in work["lat_titles"][:2]]:
            k = (lang, self.tkey(t) if t else None)
            if t and k[1] and k not in seen_q and (lang == "en") != is_bangla(t):
                seen_q.add(k)
                queries.append((lang, t))
        tried: set[str] = set()
        for lang, q in queries:
            ids, total = self.cirrus(q, lang)
            ids = [i for i in ids if i not in tried]
            if ids:
                self.ents(ids)
                ids = [i for i in ids if self.labels_ok(i, work)]
            if total > len(ids) and total >= 50:  # too many full-text hits: also try the label search
                ids += [h["id"] for h in self.search(q, lang)
                        if h.get("id") not in tried and h.get("id") not in ids and
                        (self.title_ok(h.get("label"), work) or self.title_ok((h.get("match") or {}).get("text"), work))]
            if not ids:
                continue
            tried.update(ids)
            res = self.pick(self.verify(ids, work, reasons))
            if res:
                return res
        return {"qid": None, "reason": "; ".join(reasons[:4]) or "no title match"}


# ───────────────────────── candidates ─────────────────────────

CANDIDATES_SQL = """
WITH top AS (
  SELECT work_id, 0 AS tier FROM serving.book_search WHERE authors IS NOT NULL
  ORDER BY popularity DESC NULLS LAST, edition_count DESC, work_id LIMIT %(top)s
), tr AS (
  SELECT DISTINCT e.work_id FROM catalog.edition e
  JOIN catalog.contribution c ON c.edition_id = e.id AND c.role = 'translator'
), foreign_ AS (
  SELECT b.work_id, 1 AS tier FROM serving.book_search b
  WHERE b.authors IS NOT NULL AND b.work_id NOT IN (SELECT work_id FROM top)
    AND (b.work_id IN (SELECT work_id FROM tr) OR (b.orig_lang IS NOT NULL AND b.orig_lang <> 'bn'))
  ORDER BY b.popularity DESC NULLS LAST, b.edition_count DESC, b.work_id
  LIMIT greatest(%(cap)s - %(top)s, 0)
)
SELECT b.work_id::text, w.title, w.title_rom, b.popularity, s.tier
FROM (SELECT * FROM top UNION ALL SELECT * FROM foreign_) s
JOIN serving.book_search b USING (work_id) JOIN catalog.work w ON w.id = b.work_id
ORDER BY s.tier, b.popularity DESC NULLS LAST, b.edition_count DESC, b.work_id
"""

AUTHORS_SQL = """
SELECT e.work_id::text, p.name_bn, p.name_rom, count(DISTINCT e.id) AS n
FROM catalog.edition e
JOIN catalog.contribution c ON c.edition_id = e.id AND c.role = 'author'
JOIN catalog.person p ON p.id = c.person_id
WHERE e.work_id = ANY(%s::uuid[])
GROUP BY 1, 2, 3, p.id
"""


def _seeds(conn) -> tuple[dict, dict]:
    """Existing raw 'wikipedia' matches: work id → QID and edition id → QID (through redirects)."""
    redirect = {str(o): str(n) for o, n in conn.execute(
        "SELECT old_id, new_id FROM catalog.redirect WHERE entity_type IN ('work', 'edition')")}
    by_work, by_ed = {}, {}
    for qid, d in conn.execute("SELECT source_id, data FROM raw.record WHERE source = 'wikipedia'"):
        for ref in d.get("works") or []:
            if ref.get("work_id"):
                by_work.setdefault(redirect.get(ref["work_id"], ref["work_id"]), qid)
            for e in ref.get("edition_ids") or []:
                by_ed.setdefault(redirect.get(e, e), qid)
    return by_work, by_ed


def candidates(conn, top: int, cap: int, done: set[str]) -> list[dict]:
    rows = [r for r in conn.execute(CANDIDATES_SQL, {"top": top, "cap": cap}).fetchall() if r[0] not in done]
    ids = [r[0] for r in rows]
    authors: dict[str, list] = {}
    for wid, bn, rom, n in conn.execute(AUTHORS_SQL, (ids,)):
        authors.setdefault(wid, []).append((bn, rom, n))
    eds: dict[str, list] = {}
    for wid, eid, t in conn.execute(
        "SELECT work_id::text, id::text, title FROM catalog.edition WHERE work_id = ANY(%s::uuid[])", (ids,)
    ):
        eds.setdefault(wid, []).append((eid, t))
    seed_work, seed_ed = _seeds(conn)
    tkey = Normalizer(conn, "catalog.title_key")
    tkey.prime([t for es in eds.values() for _, t in es])
    out = []
    for wid, title, rom, pop, tier in rows:
        al = authors.get(wid, [])
        if not al:
            continue
        top_n = max(n for *_, n in al)
        total = len(eds.get(wid, []))
        main = [a for a in al if a[2] == top_n or a[2] * 2 >= total]   # as serving.work_author
        titles = {title} | {t for _, t in eds.get(wid, []) if t}
        latin = Counter(t for _, t in eds.get(wid, []) if t and not is_bangla(t))
        lat_titles = []
        for t, _ in latin.most_common():
            if _squash(t) and _squash(t) not in {_squash(x) for x in lat_titles}:
                lat_titles.append(t)
        akeys = {}
        for a in main:
            for n in (a[0], a[1]):
                for k in name_keys(n):
                    if len(k) >= 6:
                        akeys.setdefault(k, n)
        seed = seed_work.get(wid) or Counter(
            seed_ed[e] for e, _ in eds.get(wid, []) if e in seed_ed).most_common(1)
        if isinstance(seed, list):
            seed = seed[0][0] if seed else None
        out.append({
            "work_id": wid, "title": title, "title_rom": rom, "popularity": float(pop or 0), "tier": tier,
            "edition_ids": [e for e, _ in eds.get(wid, [])][:50],
            "tkeys": {k for t in titles for k in (tkey(t), tkey(_strip_suffix(t))) if k},
            "rom_sq": _squash(rom) if rom else "",
            "lat_titles": lat_titles,
            "lat_sq": {_squash(t) for t in lat_titles} | ({_squash(rom)} if rom else set()),
            "authors_bn": [a[0] for a in main if a[0]],
            "authors_rom": [a[1] for a in main if a[1]],
            "author_keys": akeys,
            "seed": seed,
        })
    return out


# ───────────────────────── details (batch) ─────────────────────────


def _lang_codes(m: WorkMatcher, qids: set[str]) -> dict[str, str]:
    codes = {q: LANG_CODE[q] for q in qids if q in LANG_CODE}
    todo = [q for q in qids if q not in codes]
    if todo:
        for q, e in m.entities(todo, "claims").items():
            v = [x for x in claim_values(e, "P218") if isinstance(x, str)] or \
                [x for x in claim_values(e, "P424") if isinstance(x, str)]
            if v:
                codes[q] = v[0]
    return codes


def _commons(client: Client, files: list[str]) -> dict[str, dict]:
    out = {}
    for i in range(0, len(files), 50):
        chunk = files[i:i + 50]
        j = client.get(COMMONS, {"action": "query", "prop": "imageinfo", "iiprop": "extmetadata|url",
                                 "iiextmetadatafilter": "LicenseShortName|LicenseUrl|License|Artist|Credit|"
                                                        "UsageTerms|Copyrighted|AttributionRequired",
                                 "titles": "|".join("File:" + f for f in chunk)})
        q = j.get("query") or {}
        back = {n["to"]: n["from"] for n in q.get("normalized") or []}
        for p in q.get("pages") or []:
            name = back.get(p["title"], p["title"])
            name = name[5:] if name.startswith("File:") else name
            ii = (p.get("imageinfo") or [{}])[0]
            md = {k: (v or {}).get("value") for k, v in (ii.get("extmetadata") or {}).items()}
            strip = (lambda s: re.sub(r"<[^>]+>", "", s).strip() if isinstance(s, str) else s)
            out[name] = {"file": name, "missing": bool(p.get("missing")),
                         "url": (ii.get("url") or "").split("?")[0] or None, "page": ii.get("descriptionurl"),
                         "license": md.get("LicenseShortName"), "license_url": md.get("LicenseUrl"),
                         "artist": strip(md.get("Artist")), "credit": strip(md.get("Credit")),
                         "copyrighted": md.get("Copyrighted"),
                         "free": not p.get("missing") and is_free(md.get("LicenseShortName") or md.get("License"),
                                                                  md.get("Copyrighted"))}
    return out


def fetch_details(conn, m: WorkMatcher, matches: dict) -> dict:
    """matches: work_id → match (qid, confidence, reason, via, ref). Re-fetches every matched work
    item and its authors in batches and upserts the raw records."""
    today = dt.date.today().isoformat()
    by_qid: dict[str, list] = {}
    for wid, mt in matches.items():
        by_qid.setdefault(mt["qid"], []).append(mt)
    qids = sorted(by_qid)
    ents = {}
    for i in range(0, len(qids), 50):
        j = m.c.get(WIKIDATA, {"action": "wbgetentities", "ids": "|".join(qids[i:i + 50]),
                               "props": "labels|aliases|claims|sitelinks", "languages": LANGS})
        ents.update(j.get("entities") or {})
    lang_q = {q for e in ents.values() for p in ("P407", "P364") for q in claim_ids(e, p)}
    codes = _lang_codes(m, lang_q)
    files = sorted({f for e in ents.values() for f in claim_values(e, "P18") if isinstance(f, str)})
    images = _commons(m.c, files) if files else {}
    work_rows, persons = [], set()
    for q in qids:
        e = ents.get(q) or {}
        authors = claim_ids(e, "P50")
        persons.update(authors)
        langs_q = claim_ids(e, "P407") or claim_ids(e, "P364")
        refs = by_qid[q]
        best = min(refs, key=lambda r: r["confidence"] != "high")
        work_rows.append((q, {
            "qid": q, **_names(e),
            "p31": claim_ids(e, "P31"),
            "title": [{"text": v.get("text"), "lang": v.get("language")} for v in claim_values(e, "P1476")
                      if isinstance(v, dict)],
            "lang_qids": langs_q, "langs": [codes[x] for x in langs_q if x in codes],
            "authors": authors,
            "pub_year": min((y for y in (year_of(v.get("time")) for v in claim_values(e, "P577")
                                         if isinstance(v, dict)) if y), default=None),
            "images": [images.get(f, {"file": f}) for f in claim_values(e, "P18") if isinstance(f, str)],
            "sitelinks": {k: v.get("title") for k, v in (e.get("sitelinks") or {}).items()
                          if k in ("bnwiki", "enwiki")},
            "editions": sorted({r["via"] for r in refs if r.get("via")}),
            "match": {"confidence": best["confidence"], "reason": best["reason"]},
            "works": [{**r["ref"], "confidence": r["confidence"], "reason": r["reason"]} for r in refs],
            "fetched": today,
        }))
    pq = sorted(persons)
    person_rows = []
    for i in range(0, len(pq), 50):
        j = m.c.get(WIKIDATA, {"action": "wbgetentities", "ids": "|".join(pq[i:i + 50]),
                               "props": "labels|aliases|claims", "languages": LANGS})
        for q, e in (j.get("entities") or {}).items():
            native = [v.get("text") for v in claim_values(e, "P1559") if isinstance(v, dict) and v.get("text")]
            person_rows.append((q, {"qid": q, **_names(e), "native": native, "fetched": today}))
    upsert_raw(conn, SRC_WORK, work_rows)
    upsert_raw(conn, SRC_PERSON, person_rows)
    return {"works": len(work_rows), "persons": len(person_rows), "images": len(images),
            "free_images": sum(1 for x in images.values() if x.get("free"))}


def fetch_decided(conn) -> dict:
    """The items people or readers tied to a work (work_wikidata decisions) and this database does not have yet: the
    build takes a work's original title and language from them. `works` stays empty: the decision makes the link."""
    qids = [q for (q,) in conn.execute(
        """SELECT DISTINCT d.data->>'qid' FROM catalog.decision d WHERE d.kind = 'work_wikidata' AND d.revoked_at IS NULL
           AND NOT EXISTS (SELECT 1 FROM raw.record r WHERE r.source = %s AND r.source_id = d.data->>'qid')""",
        (SRC_WORK,)).fetchall()]
    m = WorkMatcher(conn, Client())
    res = fetch_details(conn, m, {q: {"qid": q, "confidence": "high", "reason": "chosen by a decision", "ref": {}} for q in qids})
    conn.execute("UPDATE raw.record SET data = jsonb_set(data, '{works}', '[]') WHERE source = %s AND source_id = ANY(%s)",
                 (SRC_WORK, qids))
    conn.commit()
    return res


# ───────────────────────── run ─────────────────────────


def fetch(conn, top: int = 3000, cap: int = 5000, limit: int | None = None, verbose: bool = True,
          details: bool = True) -> None:
    state = get_state(conn, STATE)
    attempted: dict = state.setdefault("attempted", {})
    matches: dict = state.setdefault("matches", {})
    ambiguous: dict = state.setdefault("ambiguous", {})
    works = candidates(conn, top, cap, set(attempted))
    if limit:
        works = works[:limit]
    print(f"wikidata: {len(works)} works to try ({len(attempted)} attempted before, "
          f"{sum(1 for w in works if w['seed'])} with a wikipedia match to re-check)", flush=True)
    client = Client()
    m = WorkMatcher(conn, client)
    if works:
        m.prewarm(sorted({w["seed"] for w in works if w["seed"]}))
    hits = misses = 0
    t0 = time.monotonic()
    for i, w in enumerate(works, 1):
        today = dt.date.today().isoformat()
        try:
            res = m.match_work(w)
        except Exception as e:  # network trouble: leave unattempted, try again next run
            print(f"  ! {w['title']}: {e!r}", flush=True)
            continue
        if res.get("qid"):
            hits += 1
            matches[w["work_id"]] = {
                "qid": res["qid"], "confidence": res["confidence"], "reason": res["reason"], "via": res.get("via"),
                "ref": {"work_id": w["work_id"], "title": w["title"], "title_rom": w["title_rom"],
                        "authors": w["authors_bn"] + w["authors_rom"], "edition_ids": w["edition_ids"]}}
            if verbose:
                print(f"  ✓ {w['title']} — {', '.join((w['authors_bn'] or w['authors_rom'])[:2])}  →  {res['qid']} "
                      f"[{res['confidence']}: {res['reason']}]", flush=True)
        else:
            misses += 1
            if res.get("ambiguous"):
                ambiguous[w["work_id"]] = {"title": w["title"], "qids": res["ambiguous"], "reason": res["reason"]}
            if verbose:
                print(f"  · {w['title']} — {', '.join((w['authors_bn'] or w['authors_rom'])[:2])}: "
                      f"{res['reason'][:160]}", flush=True)
        attempted[w["work_id"]] = {"at": today, "qid": res.get("qid")}
        if i % 10 == 0 or i == len(works):
            set_state(conn, STATE, state)
            rate = (time.monotonic() - t0) / i
            print(f"  [{i}/{len(works)}] {hits} matched, {misses} missed, {client.requests} requests, "
                  f"~{rate * (len(works) - i) / 60:.0f} min left", flush=True)
    state["requests_total"] = state.get("requests_total", 0) + client.requests
    set_state(conn, STATE, state)
    if m.rejected_classes:
        top_rej = sorted(m.rejected_classes.items(), key=lambda x: -x[1])[:15]
        print("  rejected P31 classes (extend WORK_CLASSES if any is a book type):", top_rej)
    print(f"wikidata: {hits} matched ({m.rejected_editions} edition items whose work failed), {misses} missed; "
          f"{client.requests} search/verify requests", flush=True)
    if details and matches:
        n0 = client.requests
        r = fetch_details(conn, m, matches)
        state["requests_total"] = state.get("requests_total", 0) + client.requests - n0
        set_state(conn, STATE, state)
        print(f"wikidata details: {r} ({client.requests - n0} requests; {state['requests_total']} total ever)",
              flush=True)
