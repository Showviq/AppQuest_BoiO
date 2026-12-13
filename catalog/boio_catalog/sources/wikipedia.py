"""Wikipedia descriptions via Wikidata (CC BY-SA 4.0 text, attributed with a link).

For the most popular works: find the Wikidata item for the book, verify it, then fetch the
intro of its Bangla Wikipedia article (English as fallback).

Matching is strict, because a wrong article is worse than none:
  1. wbsearchentities on the work title (bn), then the romanized title (en)
  2. keep hits whose label/alias equals the title (catalog.title_key for Bangla,
     squashed Latin letters for English)
  3. the item must be a written work (P31 in WORK_CLASSES)
  4. one of its authors (P50, label or alias in bn/en) must match one of the work's main
     authors; without P50, the author's name must appear in the item's description
     (confidence 'medium')
Hits go to raw.record (source 'wikipedia', source_id = QID). Every attempt (hit or miss) is
remembered in raw.crawl_state['wikipedia'], so reruns skip it.

Politeness: sequential, at most 1 request/second per host, maxlag=5, Retry-After honoured.
"""
from __future__ import annotations

import datetime as dt
import os
import re
import time
import unicodedata
from difflib import SequenceMatcher
from urllib.parse import quote

import httpx

from ..db import get_state, set_state, upsert_raw
from ..text import Normalizer, is_bangla

UA = "BoiO-catalog/0.1 (Bangla book catalog)"
# Wikimedia's robot policy (https://w.wiki/4wJS) rejects (HTTP 403) any User-Agent without a
# way to contact the operator. Set WIKIMEDIA_CONTACT to a project URL or a role mailbox; the
# fetcher refuses to start without it.
CONTACT_ENV = "WIKIMEDIA_CONTACT"
WIKIDATA = "https://www.wikidata.org/w/api.php"
MIN_INTERVAL = 1.05  # seconds between requests to the same host
MAX_CHARS = 1200
LICENSE = "CC BY-SA 4.0"

# P31 classes accepted as "a book". Fixed list (no subclass walking): rejected classes are
# logged so the list can be extended by hand.
WORK_CLASSES = {
    "Q7725634",   # literary work
    "Q47461344",  # written work
    "Q571",       # book
    "Q8261",      # novel
    "Q149537",    # novella
    "Q49084",     # short story
    "Q1279564",   # short story collection
    "Q12106333",  # poetry collection
    "Q5185279",   # poem
    "Q37484",     # epic poem
    "Q25379",     # play
    "Q116476516", # dramatic work
    "Q1371849",   # anthology
    "Q20540385",  # non-fiction book
    "Q1667921",   # novel series
    "Q277759",    # book series
    "Q4184",      # autobiography
    "Q36279",     # biography
    "Q112983",    # memoir
}

_SUFFIX = re.compile(r"\s*\([^()]*\)\s*$")


def user_agent() -> str:
    contact = (os.environ.get(CONTACT_ENV) or "").strip()
    if not contact:
        raise SystemExit(f"wiki-fetch: set {CONTACT_ENV} (a project URL or role e-mail) first; "
                         "Wikimedia blocks requests whose User-Agent has no contact.")
    return f"{UA[:-1]}; {contact})"


class Client:
    def __init__(self):
        self.http = httpx.Client(headers={"User-Agent": user_agent()}, timeout=30, follow_redirects=True)
        self.last: dict[str, float] = {}
        self.requests = 0

    def get(self, url: str, params: dict, post: bool = False) -> dict:
        """post: send params as a form body (SPARQL queries longer than a URL allows)."""
        host = httpx.URL(url).host
        params = {**params, "format": "json", "formatversion": "2", "maxlag": "5"}
        for attempt in range(8):
            wait = self.last.get(host, 0) + MIN_INTERVAL - time.monotonic()
            if wait > 0:
                time.sleep(wait)
            self.last[host] = time.monotonic()
            self.requests += 1
            try:
                r = self.http.post(url, data=params) if post else self.http.get(url, params=params)
            except httpx.TransportError as e:
                time.sleep(min(120, 5 * 2**attempt))
                print(f"  ! {host}: {e!r}", flush=True)
                continue
            retry = r.headers.get("Retry-After")
            if r.status_code in (429, 500, 502, 503, 504):
                s = int(retry) if retry and retry.isdigit() else min(120, 5 * 2**attempt)
                print(f"  ~ {host}: HTTP {r.status_code}, waiting {s}s", flush=True)
                time.sleep(s)
                continue
            if r.status_code == 403:
                raise SystemExit(f"{host}: 403 {r.text[:200]}")
            r.raise_for_status()
            j = r.json()
            if isinstance(j, dict) and (j.get("error") or {}).get("code") == "maxlag":
                s = int(retry) if retry and retry.isdigit() else 5
                print(f"  ~ {host}: maxlag, waiting {s}s", flush=True)
                time.sleep(s)
                continue
            return j
        raise RuntimeError(f"giving up on {url} {params}")


# ───────────────────────── text helpers ─────────────────────────


def _squash(s: str | None) -> str:
    s = unicodedata.normalize("NFKD", s or "").lower()
    return re.sub(r"[^a-z]", "", s)


def _strip_suffix(s: str) -> str:
    return _SUFFIX.sub("", s).strip()


def clean_extract(s: str | None) -> str | None:
    """NFC, drop trivial clutter (pronunciation brackets, empty brackets), ≤ MAX_CHARS at a sentence end."""
    if not s:
        return None
    s = unicodedata.normalize("NFC", s)
    # parentheses holding only pronunciation / IPA / "listen" / empty leftovers from templates
    s = re.sub(r"\s*\((?:[^()]*?(?:উচ্চারণ|pronounced|pronunciation|listen|IPA|শুনুন|/[^/()]+/)[^()]*?|[\s;,:–-]*)\)", "", s)
    s = s.replace("​", "")
    s = "\n".join(re.sub(r"[ \t]+", " ", line).strip() for line in s.splitlines())
    s = re.sub(r"\n{2,}", "\n\n", s).strip()
    if len(s) > MAX_CHARS:
        cut = s[:MAX_CHARS]
        ends = [m.end() for m in re.finditer(r"[।.!?](?=\s|$)", cut)]
        ends = [e for e in ends if e >= 200]
        s = cut[: ends[-1]] if ends else cut.rsplit(" ", 1)[0] + " …"
    return s or None


# ───────────────────────── matching ─────────────────────────


class Matcher:
    def __init__(self, conn, client: Client):
        self.c = client
        self.tkey = Normalizer(conn, "catalog.title_key")
        self.labels: dict[str, dict] = {}   # QID → {"bn": [...], "en": [...], "desc": [...]}
        self.rejected_classes: dict[str, int] = {}

    # titles
    def title_ok(self, text: str | None, work: dict) -> bool:
        if not text:
            return False
        for t in {text, _strip_suffix(text)}:
            if is_bangla(t):
                k = self.tkey(t)
                if k and k in work["tkeys"]:
                    return True
            elif work["rom_sq"]:
                sq = _squash(t)
                if sq and (sq == work["rom_sq"] or
                           (len(sq) >= 6 and SequenceMatcher(None, sq, work["rom_sq"]).ratio() >= 0.88)):
                    return True
        return False

    # authors
    def name_match(self, wd_names: list[str], work: dict) -> str | None:
        for n in wd_names:
            if is_bangla(n):
                k = self.tkey(n)
                if not k:
                    continue
                for a in work["authors_bn"]:
                    ak = self.tkey(a)
                    if not ak:
                        continue
                    short, long_ = sorted((k, ak), key=len)
                    if k == ak or (len(short) >= 6 and short in long_) or \
                            SequenceMatcher(None, k, ak).ratio() >= 0.88:
                        return f"{n} = {a}"
            else:
                sq = _squash(n)
                for a in work["authors_rom"]:
                    asq = _squash(a)
                    if sq and asq and (sq == asq or (min(len(sq), len(asq)) >= 8 and
                                                     SequenceMatcher(None, sq, asq).ratio() >= 0.85)):
                        return f"{n} = {a}"
        return None

    def described_by(self, text: str, work: dict) -> str | None:
        """Author name inside a free-text description (title_key folding, space-insensitive)."""
        k = self.tkey(text) or ""
        for a in work["authors_bn"]:
            ak = self.tkey(a)
            if ak and len(ak) >= 6 and ak in k:
                return a
        sq = _squash(text)
        for a in work["authors_rom"]:
            asq = _squash(a)
            if len(asq) >= 8 and asq in sq:
                return a
        return None

    def entities(self, ids: list[str], props: str) -> dict:
        out = {}
        for i in range(0, len(ids), 50):
            j = self.c.get(WIKIDATA, {"action": "wbgetentities", "ids": "|".join(ids[i:i + 50]),
                                      "props": props, "languages": "bn|en"})
            out.update(j.get("entities") or {})
        return out

    def person_names(self, qids: list[str]) -> dict[str, list[str]]:
        todo = [q for q in qids if q not in self.labels]
        if todo:
            for q, e in self.entities(todo, "labels|aliases").items():
                names = [v["value"] for v in (e.get("labels") or {}).values()]
                names += [a["value"] for vs in (e.get("aliases") or {}).values() for a in vs]
                self.labels[q] = names
        return {q: self.labels.get(q, []) for q in qids}

    def search(self, text: str, lang: str) -> list[dict]:
        j = self.c.get(WIKIDATA, {"action": "wbsearchentities", "search": text[:250], "language": lang,
                                  "uselang": lang, "type": "item", "limit": "10"})
        return j.get("search") or []

    def match(self, work: dict) -> dict:
        """→ {"qid", "confidence", "reason", "sitelinks"} or {"qid": None, "reason"}."""
        queries = [("bn", work["title"])]
        if _strip_suffix(work["title"]) != work["title"]:
            queries.append(("bn", _strip_suffix(work["title"])))
        if work["title_rom"]:
            queries.append(("en", work["title_rom"]))
        tried: set[str] = set()
        reasons = []
        for lang, q in queries:
            hits = [h for h in self.search(q, lang)
                    if h.get("id") not in tried and
                    (self.title_ok(h.get("label"), work) or self.title_ok((h.get("match") or {}).get("text"), work)
                     or any(self.title_ok(a, work) for a in h.get("aliases") or []))]
            if not hits:
                continue
            ids = [h["id"] for h in hits]
            tried.update(ids)
            ents = self.entities(ids, "claims|sitelinks|descriptions")
            ok = []
            for qid in ids:
                e = ents.get(qid) or {}
                claims = e.get("claims") or {}
                p31 = {c["mainsnak"].get("datavalue", {}).get("value", {}).get("id")
                       for c in claims.get("P31", []) if c.get("mainsnak", {}).get("snaktype") == "value"}
                if not p31 & WORK_CLASSES:
                    for c in p31:
                        self.rejected_classes[c] = self.rejected_classes.get(c, 0) + 1
                    reasons.append(f"{qid}: not a written work {sorted(p31)}")
                    continue
                p50 = [c["mainsnak"]["datavalue"]["value"]["id"] for c in claims.get("P50", [])
                       if c.get("mainsnak", {}).get("snaktype") == "value"]
                sitelinks = {k: v.get("title") for k, v in (e.get("sitelinks") or {}).items()
                             if k in ("bnwiki", "enwiki")}
                if p50:
                    names = [n for ns in self.person_names(p50).values() for n in ns]
                    m = self.name_match(names, work)
                    if m:
                        ok.append({"qid": qid, "confidence": "high", "reason": f"P31 ok, author {m}",
                                   "sitelinks": sitelinks})
                    else:
                        reasons.append(f"{qid}: author mismatch {names[:4]}")
                    continue
                descs = [d.get("value", "") for d in (e.get("descriptions") or {}).values()]
                m = next((self.described_by(d, work) for d in descs if self.described_by(d, work)), None)
                if m:
                    ok.append({"qid": qid, "confidence": "medium", "reason": f"P31 ok, no P50, description names {m}",
                               "sitelinks": sitelinks})
                else:
                    reasons.append(f"{qid}: no P50, author not in description")
            if ok:
                ok.sort(key=lambda x: (x["confidence"] != "high", "bnwiki" not in x["sitelinks"],
                                       "enwiki" not in x["sitelinks"]))
                if len(ok) > 1:
                    ok[0]["reason"] += f" (also {', '.join(o['qid'] for o in ok[1:])})"
                return ok[0]
        return {"qid": None, "reason": "; ".join(reasons[:4]) or "no title match"}


def fetch_extract(client: Client, lang: str, title: str) -> dict | None:
    url = f"https://{lang}.wikipedia.org/w/api.php"
    j = client.get(url, {"action": "query", "prop": "extracts|info", "exintro": "1", "explaintext": "1",
                         "redirects": "1", "titles": title})
    pages = (j.get("query") or {}).get("pages") or []
    if not pages or pages[0].get("missing"):
        return None
    p = pages[0]
    text = clean_extract(p.get("extract"))
    if not text:
        return None
    t = p.get("title") or title
    return {"lang": lang, "title": t, "revid": p.get("lastrevid"), "extract": text,
            "url": f"https://{lang}.wikipedia.org/wiki/{quote(t.replace(' ', '_'))}"}


# ───────────────────────── candidates + run ─────────────────────────

CANDIDATES_SQL = """
WITH sel AS (
  (SELECT work_id FROM serving.book_search WHERE authors IS NOT NULL
   ORDER BY popularity DESC NULLS LAST, edition_count DESC, work_id LIMIT %(top)s)
  UNION
  SELECT work_id FROM serving.book_search WHERE authors IS NOT NULL AND edition_count >= 5
)
SELECT b.work_id::text, w.title, w.title_rom, b.popularity
FROM sel JOIN serving.book_search b USING (work_id) JOIN catalog.work w ON w.id = b.work_id
ORDER BY b.popularity DESC NULLS LAST, b.edition_count DESC, b.work_id
"""

AUTHORS_SQL = """
SELECT e.work_id::text, p.name_bn, p.name_rom, count(DISTINCT e.id) AS n
FROM catalog.edition e
JOIN catalog.contribution c ON c.edition_id = e.id AND c.role = 'author'
JOIN catalog.person p ON p.id = c.person_id
WHERE e.work_id = ANY(%s::uuid[])
GROUP BY 1, 2, 3, p.id
"""


def _works(conn, top: int, done: set[str]) -> list[dict]:
    rows = [r for r in conn.execute(CANDIDATES_SQL, {"top": top}).fetchall() if r[0] not in done]
    ids = [r[0] for r in rows]
    authors: dict[str, list] = {}
    for wid, bn, rom, n in conn.execute(AUTHORS_SQL, (ids,)):
        authors.setdefault(wid, []).append((bn, rom, n))
    eds: dict[str, list] = {}
    for wid, eid, t in conn.execute(
        "SELECT work_id::text, id::text, title FROM catalog.edition WHERE work_id = ANY(%s::uuid[])", (ids,)
    ):
        eds.setdefault(wid, []).append((eid, t))
    tkey = Normalizer(conn, "catalog.title_key")
    out = []
    for wid, title, rom, pop in rows:
        al = authors.get(wid, [])
        if not al:
            continue
        top_n = max(n for *_, n in al)
        total = len(eds.get(wid, []))
        # main authors only (same rule as serving.work_author): not a minority credit
        main = [a for a in al if a[2] == top_n or a[2] * 2 >= total]
        titles = {title} | {t for _, t in eds.get(wid, []) if t}
        out.append({
            "work_id": wid, "title": title, "title_rom": rom, "popularity": float(pop or 0),
            "edition_ids": [e for e, _ in eds.get(wid, [])][:50],
            "tkeys": {k for t in titles for k in (tkey(t), tkey(_strip_suffix(t))) if k},
            "rom_sq": _squash(rom) if rom else "",
            "authors_bn": [a[0] for a in main if a[0]],
            "authors_rom": [a[1] for a in main if a[1]],
        })
    return out


def fetch(conn, top: int = 3000, limit: int | None = None, verbose: bool = True) -> None:
    state = get_state(conn, "wikipedia")
    attempted: dict = state.setdefault("attempted", {})
    works = _works(conn, top, set(attempted))
    if limit:
        works = works[:limit]
    print(f"wikipedia: {len(works)} works to try ({len(attempted)} attempted before)", flush=True)
    client = Client()
    m = Matcher(conn, client)
    hits = misses = 0
    t0 = time.monotonic()
    for i, w in enumerate(works, 1):
        today = dt.date.today().isoformat()
        try:
            res = m.match(w)
        except Exception as e:  # network trouble: leave unattempted, try again next run
            print(f"  ! {w['title']}: {e!r}", flush=True)
            continue
        page = None
        if res["qid"]:
            for lang in ("bn", "en"):
                t = res["sitelinks"].get(f"{lang}wiki")
                if t:
                    page = fetch_extract(client, lang, t)
                    if page:
                        break
            ref = {"work_id": w["work_id"], "title": w["title"], "title_rom": w["title_rom"],
                   "authors": w["authors_bn"] + w["authors_rom"], "edition_ids": w["edition_ids"]}
            old = conn.execute("SELECT data FROM raw.record WHERE source = 'wikipedia' AND source_id = %s",
                               (res["qid"],)).fetchone()
            works_ref = [x for x in (old[0].get("works") if old else []) if x.get("work_id") != w["work_id"]] + [ref]
            data = {"qid": res["qid"], "works": works_ref,
                    "match": {"confidence": res["confidence"], "reason": res["reason"]},
                    "fetched": today, **(page or {"lang": None, "title": None, "url": None, "extract": None, "revid": None})}
            upsert_raw(conn, "wikipedia", [(res["qid"], data)])
            hits += 1
            if verbose:
                print(f"  ✓ {w['title']} — {', '.join(w['authors_bn'][:2])}  →  {res['qid']} "
                      f"{page['url'] if page else '(no article)'}  [{res['confidence']}: {res['reason']}]", flush=True)
        else:
            misses += 1
            if verbose:
                print(f"  · {w['title']} — {', '.join(w['authors_bn'][:2])}: {res['reason'][:160]}", flush=True)
        attempted[w["work_id"]] = {"at": today, "qid": res["qid"], "article": bool(page)}
        if i % 10 == 0 or i == len(works):
            set_state(conn, "wikipedia", state)
            rate = (time.monotonic() - t0) / i
            print(f"  [{i}/{len(works)}] {hits} matched, {misses} missed, {client.requests} requests, "
                  f"~{rate * (len(works) - i) / 60:.0f} min left", flush=True)
    set_state(conn, "wikipedia", state)
    if m.rejected_classes:
        top_rej = sorted(m.rejected_classes.items(), key=lambda x: -x[1])[:15]
        print("  rejected P31 classes (extend WORK_CLASSES if any is a book type):", top_rej)
    print(f"wikipedia: {hits} matched, {misses} missed", flush=True)
