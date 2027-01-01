"""Author profiles and Boi-O summaries (`enrich`; docs/catalog/abouts.md "Author profiles and AI summaries").

    python -m boio_catalog enrich select [--authors 700] [--works 500]   candidates → raw.crawl_state['enrich']
    python -m boio_catalog enrich link [--tag ai:enrich-1] [--limit N]   people → Wikidata (strict; ambiguous → review)
    python -m boio_catalog enrich fetch                                  profiles, intros, award lists (Wikimedia)
    python -m boio_catalog enrich facts --out DIR                        fact lists for the writers (JSON)
    python -m boio_catalog enrich boxes --tag open:enrich-1              tier-2 facts boxes + photos → catalog.enrichment
    python -m boio_catalog enrich quotes DRAFTS --facts DIR --out FILE   drop facts whose quote is not in its source
    python -m boio_catalog enrich load FILE --tag ai:enrich-1            checked texts → catalog.enrichment
    python -m boio_catalog enrich apply                                  enrichment (+ overrides) → catalog.person / work
    python -m boio_catalog enrich revoke --tag TAG                       undo one run (texts, boxes, Wikidata links)
    python -m boio_catalog enrich stats

Storage (sql/008_profiles.sql): `catalog.enrichment` keeps every text, facts box and photo with its
tier, fact list, check result and run tag (`source`); it is persistent (never truncated) and rows
are revoked, never deleted. `apply` (and every `build`, on its staging tables) copies the live
tier-1/2 rows into catalog.person (bio_bn, bio_en, bio_source 'boio', profile) and catalog.work
(description, description_en, description_source 'boio' unless a person's text is there: a Boi-O
summary replaces a Wikipedia description, D-038); field
overrides (people's edits, owners' bios) are applied after it and always win. Tier 3 rows are
stored only. Wikidata links made here are `catalog.override` rows on person.wikidata_qid with
source = the run tag, so `revoke` reverts them like any other undo.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

from .db import connect, get_state, set_state, writing
from .text import Normalizer, is_bangla, is_generic_title, is_selection_title, name_keys, names_compatible

STATE = "enrich"
ACTOR = "ai-enricher"
HUMAN = "Q5"
# Occupations that make a namesake plausible as a book author (only used for "name only" review items)
WRITERISH = {
    "Q36180", "Q6625963", "Q49757", "Q482980", "Q11774202", "Q1930187", "Q333634", "Q214917", "Q4853732",
    "Q201788", "Q28389", "Q4263842", "Q1650915", "Q1622272", "Q1086863", "Q822146", "Q1114448", "Q1607826",
    "Q4964182", "Q1999841", "Q18939491", "Q15949613", "Q3589290", "Q12144794", "Q1234713", "Q2526255",
    "Q11900058", "Q13418253", "Q4773904", "Q18844224", "Q1371925", "Q16533",
}
PD_LICENSE = re.compile(r"^(?:public domain|pd\b|pd-|cc0|cc[ -]?zero|no restrictions)", re.I)
BIO_MAX = 420          # characters per language (target ~350; hard cap for a load)
DESC_MAX = 600
TIERS = {1, 2, 3}
COLLECTION_NAME = re.compile(r"সমগ্র|রচনা|সংকলন|অমনিবাস|শ্রেষ্ঠ|সংগ্রহ|গুচ্ছ|collection|omnibus", re.I)


def tkey_ok(k: str | None) -> bool:
    return bool(k) and len(k) >= 5


# ───────────────────────── select ─────────────────────────

AUTHORS_SQL = """
WITH top AS (
  SELECT b.work_id, b.author_ids FROM serving.book_search b
  WHERE b.visibility = 'listed' AND b.author_ids IS NOT NULL
  ORDER BY b.popularity DESC NULLS LAST, b.edition_count DESC, b.work_id LIMIT %(top)s
), cand AS (SELECT DISTINCT unnest(author_ids) AS pid FROM top),
score AS (
  SELECT x.pid, sum(b.popularity) AS pop, count(*) AS works
  FROM serving.book_search b, unnest(b.author_ids) x(pid)
  WHERE b.visibility = 'listed' GROUP BY 1
)
SELECT p.id::text, p.name_bn, p.name_rom, p.wikidata_qid, s.pop::float, s.works
FROM cand JOIN score s USING (pid) JOIN catalog.person p ON p.id = s.pid
ORDER BY s.pop DESC, s.works DESC, p.id
"""

# Work descriptions a Boi-O summary may replace (D-038): its own earlier text and Wikipedia's.
# People's texts (owner, librarian: catalog.override) always win and are never replaced.
SUMMARY_REPLACES = ("boio", "wikipedia")

WORKS_SQL = """
SELECT b.work_id::text, b.title, b.authors, b.popularity::float
FROM serving.book_search b JOIN catalog.work w ON w.id = b.work_id
WHERE b.visibility = 'listed' AND b.author_ids IS NOT NULL AND w.kind_hint IS DISTINCT FROM 'scripture'   -- facts only (docs/catalog/abouts.md)
  AND (w.description IS NULL OR w.description_source = ANY(%(replaceable)s))
  AND (%(only)s::text IS NULL OR w.description_source = %(only)s)
  AND (NOT %(new)s OR (w.description_source IS DISTINCT FROM 'boio'
       -- a build clears description_source until `enrich apply`: the live rows are the record
       AND NOT EXISTS (SELECT 1 FROM catalog.enrichment e WHERE e.entity_id = w.id
                       AND e.field = 'description' AND e.revoked_at IS NULL)))
  AND (NOT %(sourced)s OR EXISTS (SELECT 1 FROM catalog.description d WHERE d.work_id = w.id)
       OR EXISTS (SELECT 1 FROM catalog.identifier i WHERE i.entity_type = 'work' AND i.entity_id = w.id AND i.scheme = 'wikidata'))
ORDER BY b.popularity DESC NULLS LAST, b.edition_count DESC, b.work_id
LIMIT %(n)s
"""


def split_flagged(conn) -> set[str]:
    """People an open review item says may be several people (person_split): never profiled."""
    rows = conn.execute("""SELECT k.id::text FROM catalog.review_queue r
                           JOIN catalog.key_map k ON k.entity_type = 'person'
                            AND k.natural_key = split_part(substr(r.dedupe_key, length('person_split:') + 1), '|', 1)
                           WHERE r.kind = 'person_split' AND r.status IN ('open', 'skipped', 'accepted')""").fetchall()
    return {r[0] for r in rows}


def cmd_select(conn, n_authors: int, n_works: int, top: int = 3000, works_only: bool = False,
               only_source: str | None = None, new: bool = False, sourced: bool = False) -> dict:
    """works_only keeps the selected authors (a works-only run); only_source picks works whose
    displayed description comes from that source (e.g. wikipedia). new: skip works with a Boi-O
    summary and people with a Boi-O bio (a follow-up run); sourced: only works with a description
    or a Wikidata item (a bare work gets no text, docs/catalog/abouts.md "Writing")."""
    state = get_state(conn, STATE)
    wp = {"n": n_works, "replaceable": list(SUMMARY_REPLACES), "only": only_source, "new": new, "sourced": sourced}
    if works_only:
        works = [{"id": w, "title": t, "authors": a, "pop": p} for w, t, a, p in conn.execute(
            WORKS_SQL, wp)]
        state["works"] = works
        set_state(conn, STATE, state)
        print(f"select: {len(works)} works" + (f" (description from {only_source})" if only_source else "") + "; authors kept")
        return {"works": len(works)}
    flagged = split_flagged(conn)
    rows = conn.execute(AUTHORS_SQL, {"top": top}).fetchall()
    # a build clears bio_source until `enrich apply`, so live enrichment rows count too
    done = {r[0] for r in conn.execute(
        """SELECT id::text FROM catalog.person WHERE bio_source IS NOT NULL
           UNION SELECT entity_id::text FROM catalog.enrichment WHERE field = 'bio' AND revoked_at IS NULL""")} if new else set()
    authors = []
    for pid, bn, rom, qid, pop, works in rows:
        if pid in flagged or pid in done:
            continue
        authors.append({"id": pid, "name_bn": bn, "name_rom": rom, "qid": qid, "pop": pop, "works": works})
        if len(authors) >= n_authors:
            break
    # classics: award winners (wikipedia_award_list, fetched by `enrich fetch --awards`) whose
    # Wikidata label spells a catalog author with 3+ listed works (popularity 10+); linking still needs work evidence
    extra = [a for a in classic_candidates(conn, {a["id"] for a in authors})
             if a["id"] not in flagged and a["id"] not in done]   # --new holds for award winners too
    works = [{"id": w, "title": t, "authors": a, "pop": p} for w, t, a, p in conn.execute(
        WORKS_SQL, wp)]
    state["authors"] = authors + extra
    state["works"] = works
    set_state(conn, STATE, state)
    print(f"select: {len(authors)} popular authors (+{len(extra)} award winners), {len(works)} works; "
          f"{sum(1 for a in authors if a['qid'])} already have a QID; {len(flagged)} person_split people skipped")
    return {"authors": len(authors) + len(extra), "works": len(works)}


def classic_candidates(conn, have: set[str]) -> list[dict]:
    rows = conn.execute("SELECT data FROM raw.record WHERE source = 'wikipedia_award_list'").fetchall()
    qids = sorted({w["qid"] for (d,) in rows for w in d.get("winners") or [] if w.get("qid")})
    if not qids:
        return []
    labels = {q: d for q, d in conn.execute(
        "SELECT source_id, data FROM raw.record WHERE source IN ('wikidata_label', 'wikidata_profile') AND source_id = ANY(%s)",
        (qids,))}
    names = {}
    for q, d in labels.items():
        if HUMAN not in (d.get("p31") or [HUMAN]):
            continue
        for lang in ("bn", "en"):
            v = (d.get("labels") or {}).get(lang)
            if v:
                names.setdefault(v, set()).add(q)
    if not names:
        return []
    tk = Normalizer(conn, "catalog.title_key")
    tk.prime(list(names))
    keys = {tk(n): qs for n, qs in names.items() if tk(n)}
    out = conn.execute("""
        WITH sc AS (SELECT x.pid, sum(b.popularity) AS pop, count(*) AS works
                    FROM serving.book_search b, unnest(b.author_ids) x(pid) WHERE b.visibility = 'listed' GROUP BY 1)
        SELECT p.id::text, p.name_bn, p.name_rom, p.wikidata_qid, sc.pop::float, sc.works, catalog.title_key(a.text)
        FROM catalog.alias a JOIN catalog.person p ON p.id = a.entity_id JOIN sc ON sc.pid = p.id
        WHERE a.entity_type = 'person' AND sc.works >= 3 AND sc.pop >= 10 AND catalog.title_key(a.text) = ANY(%s)""",
                       (list(keys),)).fetchall()
    res, seen = [], set(have)
    for pid, bn, rom, qid, pop, works, k in sorted(out, key=lambda r: -r[4]):
        if pid in seen:
            continue
        seen.add(pid)
        res.append({"id": pid, "name_bn": bn, "name_rom": rom, "qid": qid, "pop": pop, "works": works,
                    "seed_qids": sorted(keys.get(k, ())), "classic": True})
    return res


# ───────────────────────── link ─────────────────────────


def person_titles(conn, pid: str) -> list[dict]:
    """Main-author listed works: title, romanized title, Latin edition titles."""
    return [{"id": w, "title": t, "rom": r, "latin": lat or []} for w, t, r, lat in conn.execute(
        """SELECT b.work_id::text, b.title, b.title_rom,
                  (SELECT array_agg(DISTINCT e.title) FROM catalog.edition e WHERE e.work_id = b.work_id AND e.title !~ '[ঀ-৿]')
           FROM serving.book_search b WHERE %s::uuid = ANY(b.author_ids) AND b.visibility <> 'hidden'
           ORDER BY b.popularity DESC LIMIT 400""", (pid,))]


def person_names(conn, pid: str) -> list[str]:
    return [r[0] for r in conn.execute(
        "SELECT text FROM catalog.alias WHERE entity_type = 'person' AND entity_id = %s", (pid,))]


def _words(s: str) -> str:
    s = unicodedata.normalize("NFKD", s or "").lower()
    s = "".join(ch for ch in s if not unicodedata.combining(ch))
    return " " + " ".join(re.findall(r"[a-z0-9]+", s)) + " "


class Linker:
    def __init__(self, conn, client):
        from .sources.wikipedia import Matcher
        self.conn, self.c = conn, client
        self.m = Matcher(conn, client)
        self.tk = Normalizer(conn, "catalog.title_key")
        self.ents: dict[str, dict] = {}
        self.wd_work_authors = self._wd_work_authors()

    def _wd_work_authors(self) -> dict[str, set]:
        """work id → P50 QIDs of its matched Wikidata work item (raw wikidata_work, high confidence)."""
        out: dict[str, set] = defaultdict(set)
        redirect = {str(o): str(n) for o, n in self.conn.execute(
            "SELECT old_id, new_id FROM catalog.redirect WHERE entity_type = 'work'")}
        for q, d in self.conn.execute("SELECT source_id, data FROM raw.record WHERE source = 'wikidata_work'"):
            for ref in d.get("works") or []:
                if ref.get("confidence") == "high" and ref.get("work_id"):
                    out[redirect.get(ref["work_id"], ref["work_id"])].update(d.get("authors") or [])
        for wid, q in self.conn.execute("""SELECT i.entity_id::text, i.value FROM catalog.identifier i
                                            WHERE i.entity_type = 'work' AND i.scheme = 'wikidata'"""):
            d = self.conn.execute("SELECT data FROM raw.record WHERE source = 'wikidata_work' AND source_id = %s",
                                  (q,)).fetchone()
            if d:
                out[wid].update(d[0].get("authors") or [])
        return out

    def entities(self, qids: list[str]) -> dict:
        from .sources.wikipedia import WIKIDATA
        todo = [q for q in dict.fromkeys(qids) if q not in self.ents]
        for i in range(0, len(todo), 50):
            j = self.c.get(WIKIDATA, {"action": "wbgetentities", "ids": "|".join(todo[i:i + 50]),
                                      "props": "labels|aliases|claims|sitelinks|descriptions", "languages": "bn|en"})
            for q, e in (j.get("entities") or {}).items():
                self.ents[q] = e
        return {q: self.ents.get(q) or {} for q in qids}

    def name_ok(self, e: dict, names: list[str]) -> str | None:
        wd = [v["value"] for v in (e.get("labels") or {}).values()]
        wd += [a["value"] for vs in (e.get("aliases") or {}).values() for a in vs]
        bn_keys = {self.tk(n) for n in names if is_bangla(n)} - {None}
        lat = [n for n in names if not is_bangla(n)]
        for w in wd:
            if is_bangla(w):
                if self.tk(w) in bn_keys:
                    return w
            else:
                ws = _words(w)
                for n in lat:
                    if _words(n) == ws or (len(ws) >= 10 and names_compatible(w, n)):
                        return w
        return None

    def distinctive(self, title: str | None, k: str | None, names: list[str]) -> bool:
        """A title that can identify its author inside an article: several words or a long
        single word (7+ letters folded), not generic or a selection, not the author's own name."""
        if not title or is_generic_title(title) or is_selection_title(title) or COLLECTION_NAME.search(title):
            return False
        if is_bangla(title):
            if not k or not (len(k) >= 7 or (len(title.split()) >= 2 and len(k) >= 5)):
                return False
        nk = {self.tk(n) for n in names} - {None}
        tk = self.tk(title) or ""
        return not any(n and (n in tk or tk in n) for n in nk) and \
            not any(_words(n).strip() and _words(n) in _words(title) for n in names if not is_bangla(n))

    def article_titles(self, e: dict, titles: list[dict], names: list[str]) -> list[str]:
        """Catalog titles named in the person's bn/en Wikipedia article (full wikitext)."""
        found = []
        sl = e.get("sitelinks") or {}
        for lang in ("bn", "en"):
            t = (sl.get(f"{lang}wiki") or {}).get("title")
            if not t:
                continue
            j = self.c.get(f"https://{lang}.wikipedia.org/w/api.php",
                           {"action": "query", "titles": t, "redirects": "1", "prop": "revisions",
                            "rvprop": "content", "rvslots": "main"})
            pages = (j.get("query") or {}).get("pages") or []
            text = ((((pages[0].get("revisions") or [{}])[0].get("slots") or {}).get("main") or {}).get("content")
                    if pages else None) or ""
            if not text:
                continue
            if lang == "bn":
                ak = self.conn.execute("SELECT catalog.title_key(%s)", (text,)).fetchone()[0] or ""
                for w in titles:
                    k = self.tk(w["title"])
                    if self.distinctive(w["title"], k, names) and k in ak:
                        found.append(w["title"])
            else:
                aw = _words(text)
                for w in titles:
                    for lt in [w["rom"], *w["latin"]]:
                        lw = _words(lt or "")
                        if len(lw.split()) >= 2 and len(lw.strip()) >= 8 and self.distinctive(lt, None, names) and lw in aw:
                            found.append(w["title"])
                            break
        return sorted(set(found))

    def evidence(self, q: str, e: dict, pid: str, titles: list[dict], names: list[str]) -> list[str]:
        ev = []
        wids = {w["id"] for w in titles}
        hits = [w for w in wids if q in self.wd_work_authors.get(w, ())]
        if hits:
            ev.append(f"author (P50) of {len(hits)} matched work item(s)")
        notable = [((x.get("mainsnak") or {}).get("datavalue") or {}).get("value", {}).get("id")
                   for x in (e.get("claims") or {}).get("P800", [])]
        notable = [n for n in notable if n]
        if notable:
            ne = self.entities(notable)
            keys = {self.tk(w["title"]) for w in titles} - {None}
            lat = {_words(x) for w in titles for x in [w["rom"], *w["latin"]] if x}
            for n, ent in ne.items():
                for v in list((ent.get("labels") or {}).values()) + [a for vs in (ent.get("aliases") or {}).values() for a in vs]:
                    s = v.get("value") or ""
                    if (is_bangla(s) and tkey_ok(self.tk(s)) and self.tk(s) in keys) or \
                            (not is_bangla(s) and len(_words(s).strip()) >= 6 and _words(s) in lat):
                        ev.append(f"notable work (P800) {s}")
                        break
        arts = self.article_titles(e, titles, names)
        if len(arts) >= 2:
            ev.append("article names " + ", ".join(arts[:5]))
        return ev

    def link(self, a: dict) -> dict:
        names = sorted(set(person_names(self.conn, a["id"])) | {a.get("name_bn"), a.get("name_rom")} - {None})
        titles = person_titles(self.conn, a["id"])
        cands: list[str] = list(a.get("seed_qids") or [])
        queries = [(n, "bn") for n in names if is_bangla(n)][:3] + [(n, "en") for n in names if not is_bangla(n)][:2]
        for n, lang in queries:
            for h in self.m.search(re.sub(r"\(.*?\)", "", n).strip(), lang):
                if h.get("id") and h["id"] not in cands:
                    cands.append(h["id"])
        if not cands:
            return {"qid": None, "reason": "no search hit"}
        ents = self.entities(cands)
        ok, name_only, notes = [], [], []
        for q in cands:
            e = ents.get(q) or {}
            p31 = {((c.get("mainsnak") or {}).get("datavalue") or {}).get("value", {}).get("id")
                   for c in (e.get("claims") or {}).get("P31", [])}
            if HUMAN not in p31:
                continue
            nm = self.name_ok(e, names)
            if not nm:
                continue
            ev = self.evidence(q, e, a["id"], titles, names)
            occ = {((c.get("mainsnak") or {}).get("datavalue") or {}).get("value", {}).get("id")
                   for c in (e.get("claims") or {}).get("P106", [])}
            if ev:
                ok.append({"qid": q, "name": nm, "evidence": ev})
            elif occ & WRITERISH:
                name_only.append(q)
            notes.append(f"{q} {nm}: {'; '.join(ev) or 'no work evidence'}")
        if len(ok) == 1:
            return {"qid": ok[0]["qid"], "reason": f"name {ok[0]['name']}; " + "; ".join(ok[0]["evidence"])}
        if len(ok) > 1:
            return {"qid": None, "ambiguous": sorted(o["qid"] for o in ok), "reason": "; ".join(notes[:4])}
        if name_only:
            return {"qid": None, "ambiguous": sorted(name_only), "reason": "name matches a writer, no work evidence",
                    "weak": True}
        return {"qid": None, "reason": "; ".join(notes[:3]) or "no human with this name"}


def cmd_link(conn, tag: str, limit: int | None, verbose: bool = True) -> dict:
    from .curate import set_field
    from .sources.wikipedia import Client
    state = get_state(conn, STATE)
    attempted = state.setdefault("link_attempted", {})
    ambiguous = state.setdefault("ambiguous", {})
    todo = [a for a in state.get("authors") or [] if not a.get("qid") and a["id"] not in attempted]
    if limit:
        todo = todo[:limit]
    client = Client()
    lk = Linker(conn, client)
    made = amb = 0
    for i, a in enumerate(todo, 1):
        cur = conn.execute("SELECT wikidata_qid FROM catalog.person WHERE id = %s", (a["id"],)).fetchone()
        if not cur:
            attempted[a["id"]] = {"qid": None, "reason": "person gone"}
            continue
        if cur[0]:
            attempted[a["id"]] = {"qid": cur[0], "reason": "already linked"}
            continue
        try:
            res = lk.link(a)
        except Exception as e:   # network trouble: try again next run
            print(f"  ! {a.get('name_bn') or a.get('name_rom')}: {e!r}", flush=True)
            continue
        name = a.get("name_bn") or a.get("name_rom")
        if res.get("qid"):
            # a QID already on another person: never two people with one QID → review instead
            other = conn.execute("SELECT id::text FROM catalog.person WHERE wikidata_qid = %s AND id <> %s",
                                 (res["qid"], a["id"])).fetchone()
            if other:
                res = {"qid": None, "ambiguous": [res["qid"]], "reason": f"QID already on person {other[0]}; " + res["reason"]}
        if res.get("qid"):
            set_field(conn, "person", a["id"], "wikidata_qid", res["qid"], ACTOR, tag, res["reason"][:300])
            conn.commit()
            made += 1
            if verbose:
                print(f"  ✓ {name} → {res['qid']}  [{res['reason'][:150]}]", flush=True)
        else:
            if res.get("ambiguous"):
                node = conn.execute("SELECT natural_key FROM catalog.key_map WHERE entity_type = 'person' AND id = %s "
                                    "ORDER BY natural_key LIMIT 1", (a["id"],)).fetchone()
                ambiguous[a["id"]] = {"name": name, "qids": res["ambiguous"], "node": node[0] if node else None,
                                      "rule": "enrich: " + res["reason"][:300]}
                amb += 1
            if verbose:
                print(f"  · {name}: {res['reason'][:150]}", flush=True)
        attempted[a["id"]] = {"qid": res.get("qid"), "reason": res["reason"][:300]}
        if i % 10 == 0 or i == len(todo):
            set_state(conn, STATE, state)
            print(f"  [{i}/{len(todo)}] {made} linked, {amb} to review, {client.requests} requests", flush=True)
    set_state(conn, STATE, state)
    queue_ambiguous(conn, state)
    return {"linked": made, "review": amb}


def review_items(state: dict) -> list[tuple]:
    """(kind, dedupe_key, payload) for ambiguous links; build re-produces them so they survive."""
    out = []
    for pid, a in (state.get("ambiguous") or {}).items():
        if a.get("node"):
            out.append(("person_wikidata", f"person_wikidata:{a['node']}|enrich",
                        {"name": a["name"], "qids": a["qids"], "rule": a["rule"]}))
    return out


def queue_ambiguous(conn, state: dict) -> None:
    for kind, key, payload in review_items(state):
        conn.execute("INSERT INTO catalog.review_queue (kind, dedupe_key, payload) VALUES (%s, %s, %s) "
                     "ON CONFLICT (dedupe_key) DO NOTHING", (kind, key, json.dumps(payload, ensure_ascii=False)))
    conn.commit()


# ───────────────────────── fetch ─────────────────────────


def selected_qids(conn) -> dict[str, str]:
    """person id → QID for the selected authors (after link)."""
    state = get_state(conn, STATE)
    ids = [a["id"] for a in state.get("authors") or []]
    rows = conn.execute("""SELECT coalesce(r.new_id, x.id)::text, p.wikidata_qid FROM unnest(%s::uuid[]) x(id)
                           LEFT JOIN catalog.redirect r ON r.old_id = x.id
                           JOIN catalog.person p ON p.id = coalesce(r.new_id, x.id)
                           WHERE p.wikidata_qid IS NOT NULL""", (ids,)).fetchall()
    return dict(rows)


def cmd_fetch(conn, awards: bool = True, works: bool = True, profiles: bool = True) -> dict:
    from .sources import wikiprofile as wp
    from .sources.wikipedia import Client
    client = Client()
    res = {}
    if awards:
        res["awards"] = wp.fetch_awards(conn, client)
    qmap = selected_qids(conn) if profiles else {}
    if qmap:
        res["profiles"] = wp.fetch_profiles(conn, client, sorted(set(qmap.values())))
        sl = {q: d.get("sitelinks") or {} for q, d in conn.execute(
            "SELECT source_id, data FROM raw.record WHERE source = 'wikidata_profile' AND source_id = ANY(%s)",
            (sorted(set(qmap.values())),))}
        res["intros"] = wp.fetch_intros(conn, client, sl)
    if works:
        res["works"] = fetch_work_sources(conn, client)
    print("fetch:", res, f"{client.requests} requests")
    return res


def fetch_work_facts(conn, client, qids: list[str]) -> tuple[list, set]:
    """Wikidata items of works → raw 'wikidata_work_facts', 50 at a time (a stopped run keeps what it has).
    → (rows, the QIDs their claims point at)."""
    import datetime as dt

    from .db import upsert_raw
    from .sources.wikidata import claim_ids
    from .sources.wikipedia import WIKIDATA
    from .sources.wikiprofile import _time
    today = dt.date.today().isoformat()
    rows, refs = [], set()
    for i in range(0, len(qids), 50):
        j = client.get(WIKIDATA, {"action": "wbgetentities", "ids": "|".join(qids[i:i + 50]),
                                  "props": "labels|claims|sitelinks|descriptions", "languages": "bn|en"})
        ents, batch = j.get("entities") or {}, []
        for q in qids[i:i + 50]:
            e = ents.get(q) or {}
            d = {p: claim_ids(e, p) for p in ("P31", "P136", "P921", "P674", "P840", "P50", "P407", "P144", "P155", "P156", "P179")}
            refs.update(x for k, v in d.items() if k != "P31" for x in v)
            batch.append((q, {"qid": q, "labels": {k: v["value"] for k, v in (e.get("labels") or {}).items()},
                              "descriptions": {k: v["value"] for k, v in (e.get("descriptions") or {}).items()},
                              "claims": d, "published": _time(e, "P577"),
                              "sitelinks": {k: v.get("title") for k, v in (e.get("sitelinks") or {}).items()
                                            if k in ("bnwiki", "enwiki")}, "fetched": today}))
        upsert_raw(conn, "wikidata_work_facts", batch)
        conn.commit()
        rows += batch
    return rows, refs


def fetch_missing_facts(conn) -> dict:
    """Facts of every work with a Wikidata item (held or chosen by a decision) that has none yet: its first publication reaches
    work.first_year when the page is remade (build.first_year)."""
    from .sources.wikipedia import Client
    qids = [q for (q,) in conn.execute(
        """SELECT q FROM (SELECT value FROM catalog.identifier WHERE entity_type = 'work' AND scheme = 'wikidata'
                          UNION SELECT data->>'qid' FROM catalog.decision WHERE kind = 'work_wikidata' AND revoked_at IS NULL) x(q)
           WHERE NOT EXISTS (SELECT 1 FROM raw.record r WHERE r.source = 'wikidata_work_facts' AND r.source_id = q)
           ORDER BY 1""").fetchall()]
    rows, _ = fetch_work_facts(conn, Client(), qids)
    res = {"items": len(rows), "with a publication date": sum(1 for _q, d in rows if d["published"])}
    print("facts:", res)
    return res


def fetch_work_sources(conn, client) -> dict:
    """Selected works with a Wikidata item: the item's genre/subject/characters/setting claims
    (raw 'wikidata_work_facts') and its bn/en Wikipedia intro (raw 'wikipedia_work')."""
    import datetime as dt

    from .db import upsert_raw
    from .sources.wikipedia import clean_extract
    from .sources.wikiprofile import fetch_labels
    state = get_state(conn, STATE)
    ids = [w["id"] for w in state.get("works") or []]
    wq = dict(conn.execute("""SELECT entity_id::text, min(value) FROM catalog.identifier
                              WHERE entity_type = 'work' AND scheme = 'wikidata' AND entity_id = ANY(%s::uuid[])
                              GROUP BY 1""", (ids,)).fetchall())
    qids = sorted(set(wq.values()))
    today = dt.date.today().isoformat()
    rows, refs = fetch_work_facts(conn, client, qids)
    n_lab = fetch_labels(conn, client, sorted(refs))
    intros = []
    for q, d in rows:
        page = {}
        for lang in ("bn", "en"):
            t = d["sitelinks"].get(f"{lang}wiki")
            if not t:
                continue
            j = client.get(f"https://{lang}.wikipedia.org/w/api.php",
                           {"action": "query", "prop": "extracts|info", "exintro": "1", "explaintext": "1",
                            "redirects": "1", "titles": t})
            pages = (j.get("query") or {}).get("pages") or []
            if pages and not pages[0].get("missing"):
                txt = clean_extract(pages[0].get("extract"))
                if txt:
                    page[lang] = {"title": pages[0]["title"], "revid": pages[0].get("lastrevid"), "extract": txt,
                                  "url": f"https://{lang}.wikipedia.org/wiki/{pages[0]['title'].replace(' ', '_')}"}
        if page:
            intros.append((q, {"qid": q, **page, "license": "CC BY-SA 4.0", "fetched": today}))
    upsert_raw(conn, "wikipedia_work", intros)
    # series intros (the configured series pages): context for a series member
    return {"items": len(rows), "labels": n_lab, "intros": len(intros)}


# ───────────────────────── facts ─────────────────────────


def _label(labels: dict, q: str) -> dict | None:
    d = labels.get(q)
    if not d:
        return None
    lb = d.get("labels") or {}
    return {"qid": q, "bn": lb.get("bn"), "en": lb.get("en")} if (lb.get("bn") or lb.get("en")) else None


def load_labels(conn, qids) -> dict:
    qids = sorted(set(qids))
    return {q: d for q, d in conn.execute(
        "SELECT source_id, data FROM raw.record WHERE source = 'wikidata_label' AND source_id = ANY(%s)", (qids,))}


def award_winners(conn) -> dict[str, list[dict]]:
    """person QID → [{award_qid, year, page}] from the winner lists."""
    out: dict[str, list] = defaultdict(list)
    for (d,) in conn.execute("SELECT data FROM raw.record WHERE source = 'wikipedia_award_list'"):
        for w in d.get("winners") or []:
            if w.get("qid") and d.get("award_qid"):
                out[w["qid"]].append({"award": d["award_qid"], "year": w["year"], "page": d["title"]})
    return out


def is_living(p: dict, died_elsewhere: bool = False) -> bool:
    """died_elsewhere: another source gives a death (death_elsewhere), so no dates in the profile
    record does not make the person living."""
    if p.get("died") or died_elsewhere:
        return False
    b = (p.get("born") or {}).get("year")
    return b is None or b >= 1906   # no death date and born within ~120 years: treat as living


BN_DIGITS = str.maketrans("০১২৩৪৫৬৭৮৯", "0123456789")
YEAR = re.compile(r"(?<!\d)(1[5-9]\d\d|20\d\d)(?!\d)")


def _years(text: str) -> list[int]:
    return [int(y) for y in YEAR.findall(text.translate(BN_DIGITS))]


def intro_life_years(text: str) -> tuple[int | None, int | None]:
    """Birth and death years an intro's lead states: '(10 March 1944 – 8 May 2023)', 'born 1940', '(জন্ম: ...)'."""
    t = text.translate(BN_DIGITS)[:400]
    m = re.search(r"\(([^()]*)\)", t)
    if m and _years(m.group(1)):
        ys = _years(m.group(1))
        span = re.search(r"[–—-]", m.group(1))
        if span and len(ys) >= 2:
            return ys[0], ys[1]
        if re.search(r"born|b\.|জন্ম", m.group(1)) or len(ys) == 1:
            return ys[0], None
    m = re.search(r"(?:born|জন্ম)[^.।]{0,40}?(1[5-9]\d\d|20\d\d)", t)
    return (int(m.group(1)), None) if m else (None, None)


_Y = r"(?<!\d)(1[5-9]\d\d|20\d\d)(?!\d)"
# '1926 – 2003', '১৯৬৪,ঢাকা — ১১ সেপ্টেম্বর ২০২৬', '১৯৪৭- ১ অক্টোবর ২০১৩': a hyphen counts only with a
# space beside it, and no ';' or bracket between the years (a '; পুরস্কার-১৯৯০' is no death)
DEATH_SPAN = re.compile(_Y + r"[^;()\d]{0,30}?(?:\s-|-\s|[–—―])[^;()]{0,30}?" + _Y)
DEATH_WORD = re.compile(r"(?:মৃত্যু|\bdied|\bd\.)\s*:?[^.;()]{0,30}?" + _Y)


def intro_death_year(text: str) -> int | None:
    """The death year an intro's first sentence states for its subject: a span in the bracket right
    after the name '(1959 – 2021)', or 'মৃত্যু: ১৬ ফেব্রুয়ারি, ২০০৩' where that bracket closed before it
    (আবু ইসহাক). A span later in the sentence is a term of office ('served during 2000–2001'); a
    later sentence's 'his father died in 1971' is someone else; none past a 120-year life."""
    lead = re.split(r"।|(?<=[a-z]{2})\.\s+(?=[A-Z])", text.translate(BN_DIGITS)[:400])[0]
    m, name_len = None, 0   # brackets right after the name: '(ইংরেজি: …) (1947 – 2013)' counts both
    for br in re.finditer(r"\(([^()]*)\)|[^()]+", lead):
        if br.group(1) is None:
            name_len += len(br.group(0).strip())
            if name_len > 60:
                break
        elif (m := DEATH_SPAN.search(br.group(1))):
            break
    if m:
        b, d = int(m.group(1)), int(m.group(2))
        return d if 0 < d - b <= 120 else None
    m = DEATH_WORD.search(lead)
    if not m:
        return None
    d, b = int(m.group(1)), (_years(lead) or [None])[0]
    return d if b is None or b == d or 0 < d - b <= 120 else None


def intro_says_living(text: str) -> bool:
    """The lead gives a birth date only: '(জন্ম ২ জানুয়ারি ১৯৬০)', '(born 2 November 1935)'."""
    m = re.search(r"\(([^()]*)\)", text.translate(BN_DIGITS)[:400])
    return bool(m and re.search(r"^\s*(?:born|b\.|জন্ম)", m.group(1)) and len(_years(m.group(1))) == 1
                and not re.search(r"[–—]", m.group(1)) and intro_death_year(text) is None)


def death_elsewhere(author: dict | None, intros) -> str | None:
    """Why someone the Wikidata profile record gives no death is dead anyway, else None.
    The profile drops BCE and coarser-than-year dates (Plato, Virgil, Aesop: born/died null); the
    author record (raw 'wikidata_author', same item) keeps any death claim's year. Recent deaths
    reach Wikipedia before Wikidata: an intro's lead stating a death year (intro_death_year)."""
    if author and author.get("died"):
        return "Wikidata gives a death date (before the Common Era or only to the century: no year stated here)"
    ys = sorted({intro_death_year(t) for t in intros if t} - {None})
    if ys:
        return f"{ys[-1]} (a Wikipedia lead; Wikidata has no death date)"
    return None


def cross_check(box: dict, intros: dict) -> list[str]:
    """Remove box years that a Wikipedia intro contradicts (precision first). Returns what was withdrawn."""
    out = []
    # a death from Wikidata or from another source (box not living, no died: death_elsewhere)
    dead = box.get("died") or box.get("living") is False
    if dead and any(intro_says_living(t) for t in intros.values() if t):
        out.append(f"died {(box.get('died') or {}).get('year')} vs intro gives a birth date only")
        box["died"] = None
        box["living"] = True              # privacy rules of the living apply (no birthplace, no photo)…
        box["living_uncertain"] = True    # …but the death date is only disputed, so texts claim neither
        if box.get("born"):
            box["born"] = {"date": None, "year": box["born"].get("year")}   # living: year only, no place
    for k, idx in (("born", 0), ("died", 1)):
        v = box.get(k)
        if not v or not v.get("year"):
            continue
        said = {intro_life_years(t)[idx] for t in intros.values() if t} - {None}
        if said and said != {v["year"]}:
            out.append(f"{k} {v['year']} vs {sorted(said)}")
            box[k] = None
    for a in box.get("awards") or []:
        if not a.get("year"):
            continue
        said = set()
        for lang, t in intros.items():
            name = a.get(lang)
            if not t or not name:
                continue
            core = " ".join(name.split()[:2])
            for sent in re.split(r"(?<=[.।])\s+", t):
                if core in sent:
                    said.update(_years(sent))
        if said and a["year"] not in said:
            out.append(f"award {a.get('en')} {a['year']} vs {sorted(said)}")
            a["year"], a["disputed"] = None, True
    return out


def person_profile(conn, pid: str, prof: dict, labels: dict, winners: dict, died_elsewhere: bool = False) -> dict:
    """Tier-2 facts box for one person (display-ready, CC0 / list facts only)."""
    living = is_living(prof, died_elsewhere)
    box: dict = {"qid": prof["qid"], "living": living}
    for k in ("born", "died"):
        v = prof.get(k)
        if v:
            box[k] = {"year": v["year"], "date": v["date"] if v["precision"] >= 11 and not living else None}
            place = prof.get("birth_place" if k == "born" else "death_place") or []
            if place and not living:
                lab = _label(labels, place[0])
                if lab:
                    box[k]["place"] = {"bn": lab.get("bn"), "en": lab.get("en")}
    aw: dict[tuple, dict] = {}
    for a in prof.get("awards") or []:
        lab = _label(labels, a["qid"])
        if lab:
            aw[(a["qid"], a["year"])] = {**lab, "year": a["year"]}
    dated = {a["qid"] for a in prof.get("awards") or [] if a["year"]}
    for a in winners.get(prof["qid"], []):
        lab = _label(labels, a["award"])
        if not lab or a["award"] in dated:   # Wikidata dates this award: its years only (lists disagreed 20 of 130)
            continue
        if (a["award"], None) in aw:   # Wikidata says it without a year: the list gives the year
            del aw[(a["award"], None)]
        aw.setdefault((a["award"], a["year"]), {**lab, "year": a["year"]})
    # one award under two items in one year ("Sahitya Akademi Award" / "… in Bengali"): keep the longer name
    vals = list(aw.values())
    vals = [a for a in vals if not any(b is not a and b["year"] == a["year"] and (b.get("en") or "") != (a.get("en") or "")
                                       and (b.get("en") or "").startswith(a.get("en") or "\0") for b in vals)]
    box["awards"] = sorted(vals, key=lambda x: (x["year"] or 9999, x.get("en") or x.get("bn") or ""))
    box["genres"] = [g for g in (_label(labels, q) for q in prof.get("genres") or []) if g and g.get("bn") and g.get("en")]
    box["movements"] = [g for g in (_label(labels, q) for q in prof.get("movements") or []) if g and g.get("en")]
    # notable works → catalog works by the Wikidata work item, else a main-author work of that title
    notable = []
    for q in prof.get("notable") or []:
        lab = _label(labels, q)
        if not lab:
            continue
        w = conn.execute("""SELECT i.entity_id::text FROM catalog.identifier i JOIN serving.book_search b ON b.work_id = i.entity_id
                            WHERE i.entity_type = 'work' AND i.scheme = 'wikidata' AND i.value = %s
                              AND b.visibility = 'listed' AND %s::uuid = ANY(b.author_ids) LIMIT 1""", (q, pid)).fetchone()
        if not w and lab.get("bn"):
            ws = conn.execute("""SELECT b.work_id::text FROM serving.book_search b
                                 WHERE b.title_key = catalog.title_key(%s) AND %s::uuid = ANY(b.author_ids)
                                   AND b.visibility = 'listed'""", (lab["bn"], pid)).fetchall()
            w = ws[0] if len(ws) == 1 else None
        notable.append({**lab, "work_id": w[0] if w else None})
    box["notable"] = notable
    return box


# Wikimedia serves thumbnails only at its standard widths (120, 250, 330, 500, 960 …); any other
# width returns HTTP 400 (the 240 px links stored before 2026-12-11 all broke).
THUMB_WIDTH = 330


def thumb(url: str, width: int = THUMB_WIDTH) -> str:
    """A Commons file URL → its standard-width thumbnail (jpg/png/gif/tiff); other types keep the original."""
    m = re.match(r"^(https://upload\.wikimedia\.org/wikipedia/commons)/([0-9a-f])/([0-9a-f]{2})/([^/]+)$", url or "")
    if m and re.search(r"\.tiff?$", m.group(4), re.I):   # browsers show no TIFF: Commons' own JPEG of it
        return f"{m.group(1)}/thumb/{m.group(2)}/{m.group(3)}/{m.group(4)}/lossy-page1-{width}px-{m.group(4)}.jpg"
    if not m or not re.search(r"\.(?:jpe?g|png|gif)$", m.group(4), re.I):
        return url
    return f"{m.group(1)}/thumb/{m.group(2)}/{m.group(3)}/{m.group(4)}/{width}px-{m.group(4)}"


def photo_of(prof: dict) -> tuple[int, dict] | None:
    """(tier, photo) for the first P18 image: tier 2 = public domain / CC0, tier 3 = other free licence."""
    for im in prof.get("images") or []:
        if im.get("missing") or not im.get("url"):
            continue
        lic = im.get("license") or ""
        ph = {"url": thumb(im["url"]), "original": im["url"], "page": im.get("page"), "license": lic,
              "license_url": im.get("license_url"), "artist": im.get("artist"), "file": im.get("file")}
        if PD_LICENSE.match(lic.strip()):
            return 2, ph
        if im.get("free"):
            return 3, ph
    return None


_PAREN = re.compile(r"^(.+?)\s*\(([^()]{2,40})\)\s*$")


def pen_names(conn, pid: str, profile: dict | None = None) -> list[str]:
    """A person's pen names: Wikidata P742 (Latin or Bangla, not one of their own labels), and a name the
    sources write in brackets after theirs ("সুনীল গঙ্গোপাধ্যায় (নীললোহিত)") when that bracketed name is
    itself credited as an author elsewhere in the catalog (descriptors such as (কবি) and honorifics are not)."""
    names = [r[0] for r in conn.execute("SELECT text FROM catalog.alias WHERE entity_type = 'person' AND entity_id = %s",
                                        (pid,))]
    fold = lambda v: unicodedata.normalize("NFC", re.sub(r"[.\s]+", " ", v)).strip().casefold()
    own = {fold(v) for v in [*((profile or {}).get("labels") or {}).values(), *names] if v}
    out = []
    for v in (profile or {}).get("pseudonyms") or []:
        v = v.strip()
        if (fold(v) not in own and len(v) <= 40 and ":" not in v and not v[:1].islower()
                and not re.fullmatch(r"(?i)(edited by|editors?|n\.? ?n\.?|anonymous|anon\.?)", v)
                and all(ch.isascii() or "\u0980" <= ch <= "\u09ff" or not ch.isalpha() for ch in v)):
            out.append(v)
    inner = {m.group(2).strip() for n in names if (m := _PAREN.match(n or ""))}
    if inner:
        credited = {r[0] for r in conn.execute(
            """SELECT a.text FROM catalog.alias a WHERE a.entity_type = 'person' AND a.entity_id <> %(p)s
               AND a.text = ANY(%(n)s)
               UNION SELECT x FROM catalog.person, unnest(ARRAY[name_bn, name_rom]) x
               WHERE id <> %(p)s AND x = ANY(%(n)s)""", {"p": pid, "n": sorted(inner)})}
        out += sorted(inner & credited)
    return list(dict.fromkeys(out))


def catalog_facts(conn, pid: str) -> dict:
    """What the catalog says about a person: counts per role, top listed works, series, genres."""
    roles = dict(conn.execute("""SELECT c.role, count(DISTINCT e.work_id) FROM catalog.contribution c
                                 JOIN catalog.edition e ON e.id = c.edition_id WHERE c.person_id = %s GROUP BY 1""", (pid,)))
    top = [{"title": t, "year": y, "editions": n} for t, y, n in conn.execute(
        """SELECT b.title, b.year, b.edition_count FROM serving.book_search b
           WHERE %s::uuid = ANY(b.author_ids) AND b.visibility = 'listed'
           ORDER BY b.popularity DESC, b.edition_count DESC LIMIT 8""", (pid,))]
    series = [r[0] for r in conn.execute(
        """SELECT s.title FROM catalog.series s JOIN catalog.series_entry se ON se.series_id = s.id
           JOIN serving.book_search b ON b.work_id = se.work_id
           WHERE %s::uuid = ANY(b.author_ids) GROUP BY s.title HAVING count(*) >= 3 ORDER BY count(*) DESC LIMIT 3""", (pid,))]
    return {"roles": roles, "top_works": top, "series": series}


def cmd_facts(conn, out: str, people: str | None = None) -> dict:
    """Write authors.json and works.json: per item a fact list (id, text, source) and source texts.
    people: a file of person ids (one a line) to redo instead of the selected round (no works then),
    e.g. bios to rewrite after a new kind of fact (pen names)."""
    state = get_state(conn, STATE)
    if people:
        ids = [x.strip() for x in Path(people).read_text(encoding="utf-8").split() if x.strip()]
        qmap = dict(conn.execute("SELECT id::text, wikidata_qid FROM catalog.person WHERE id = ANY(%s::uuid[]) "
                                 "AND wikidata_qid IS NOT NULL", (ids,)).fetchall())
        state = {**state, "works": []}
    else:
        qmap = selected_qids(conn)
    profs = {q: d for q, d in conn.execute(
        "SELECT source_id, data FROM raw.record WHERE source = 'wikidata_profile' AND source_id = ANY(%s)",
        (sorted(set(qmap.values())),))}
    intros = {q: d for q, d in conn.execute(
        "SELECT source_id, data FROM raw.record WHERE source = 'wikipedia_person' AND source_id = ANY(%s)",
        (sorted(set(qmap.values())),))}
    wd_auth = {q: d for q, d in conn.execute(
        "SELECT source_id, data FROM raw.record WHERE source = 'wikidata_author' AND source_id = ANY(%s)",
        (sorted(set(qmap.values())),))}
    bn_lead = dict(conn.execute(
        "SELECT source_id, data->>'text' FROM raw.record WHERE source = 'wikipedia_author' AND source_id = ANY(%s)",
        ([f"bn:{d['bnwiki']}" for d in wd_auth.values() if d.get("bnwiki")],)).fetchall())
    ref = {x for p in profs.values() for k in ("birth_place", "death_place", "genres", "movements", "occupations",
                                               "notable", "languages", "citizenship") for x in p.get(k) or []}
    ref |= {a["qid"] for p in profs.values() for a in p.get("awards") or []}
    winners = award_winners(conn)
    ref |= {a["award"] for ws in winners.values() for a in ws}
    labels = load_labels(conn, ref)
    authors = []
    skipped: Counter = Counter()
    tk = Normalizer(conn, "catalog.title_key")
    common = common_names(conn)
    for pid, q in qmap.items():
        p = profs.get(q)
        if not p or HUMAN not in (p.get("p31") or []):
            skipped["not a human item"] += 1
            continue
        name = conn.execute("SELECT name_bn, name_rom FROM catalog.person WHERE id = %s", (pid,)).fetchone()
        names = person_names(conn, pid) + [x for x in name if x]
        if not profile_name_ok(tk, p, names):
            skipped["Wikidata name does not fit"] += 1
            print(f"  skip (name): {name} {q} {p.get('labels')}")
            continue
        why = (state.get("link_attempted") or {}).get(pid, {}).get("reason") or ""
        if q in (state.get("namesakes_exact") or {}) and why and "P50" not in why and "P800" not in why:
            skipped["namesake in Wikidata, linked by article titles only"] += 1
            print(f"  skip (namesake): {name} {q}")
            continue
        if name[0] and common.get(tk(name[0]), 0) >= 3:
            skipped["common name (homonyms in one record possible)"] += 1
            print(f"  skip (common name): {name} {q}")
            continue
        it = intros.get(q) or {}
        texts = {k: it[k]["extract"] for k in ("bn", "en") if it.get(k)}
        au = wd_auth.get(q) or {}
        dead = None if p.get("died") else death_elsewhere(au, [*texts.values(), bn_lead.get(f"bn:{au.get('bnwiki')}")])
        box = person_profile(conn, pid, p, labels, winners, died_elsewhere=bool(dead))
        withdrawn = cross_check(box, texts)
        if withdrawn:
            skipped["box years withdrawn (sources disagree)"] += len(withdrawn)
            print(f"  disputed: {name[1] or name[0]}: " + "; ".join(withdrawn))
        living = box["living"]
        uncertain = bool(box.get("living_uncertain"))
        facts = []

        def add(text, src):
            facts.append({"id": f"f{len(facts) + 1}", "fact": text, "src": src})
        lab = p.get("labels") or {}
        add(f"Name: {lab.get('en') or name[1]} / {lab.get('bn') or name[0]}", "wikidata labels")
        if uncertain:
            add("Living or dead: uncertain (a source gives a death date, a Wikipedia lead gives a birth date only); "
                "write without tense-dependent claims: no 'is', no 'was', no present roles", "cross-check")
        for k, word in (("born", "Born"), ("died", "Died")):
            v = p.get(k)
            if v and any(w.startswith(k + " ") for w in withdrawn):
                add(f"{word}: (withdrawn: sources disagree on this date; do not state it)", "cross-check")
                continue
            if v:
                d = v["date"] if not living else str(v["year"])
                place = p.get("birth_place" if k == "born" else "death_place") or []
                pl = _label(labels, place[0]) if place and not living else None
                add(f"{word}: {d}" + (f" in {pl.get('en')} / {pl.get('bn')}" if pl else ""), f"wikidata {('P569' if k == 'born' else 'P570')}")
        if dead and not living:
            add(f"Died: {dead}", "cross-check")
        pens = pen_names(conn, pid, p)   # told in the bio, never joined as the same person
        if pens:
            add("Pen names: " + "; ".join(pens), "wikidata P742 / catalog spellings")
        occ = [_label(labels, x) for x in p.get("occupations") or []]
        occ = [o for o in occ if o]
        if occ:
            add("Occupations: " + "; ".join(f"{o.get('en')} / {o.get('bn')}" for o in occ[:6]), "wikidata P106")
        for k, word, prop in (("genres", "Genres", "P136"), ("movements", "Movements", "P135"),
                              ("languages", "Writing languages", "P1412"), ("citizenship", "Citizenship", "P27")):
            ls = [_label(labels, x) for x in p.get(k) or []]
            ls = [x for x in ls if x]
            if ls:
                add(f"{word}: " + "; ".join(f"{x.get('en')} / {x.get('bn')}" for x in ls[:6]), f"wikidata {prop}")
        for a in box["awards"]:
            add(f"Award: {a.get('en')} / {a.get('bn')}" + (f", {a['year']}" if a.get("year") else ""), "wikidata P166 / winner list")
            if a.get("year") is None and a.get("disputed"):
                facts[-1]["fact"] += " (year withdrawn: sources disagree; do not state a year)"
        for n in box["notable"]:
            add(f"Notable work: {n.get('en')} / {n.get('bn')}", "wikidata P800")
        cf = catalog_facts(conn, pid)
        # series named like a collection (উপন্যাস সমগ্র) say nothing; translator credits and seller
        # categories are too noisy to state as facts
        series = [x for x in cf["series"] if not COLLECTION_NAME.search(x)]
        if series:
            add("Author of the book series (catalog): " + ", ".join(series), "catalog")
        add("Their books with the most editions in the catalog: " + "; ".join(w["title"] for w in cf["top_works"][:6]), "catalog")
        it = intros.get(q) or {}
        authors.append({
            "id": pid, "qid": q, "name_bn": name[0], "name_rom": name[1], "living": living,
            "living_uncertain": uncertain, "facts": facts,
            "sources": {k: it[k]["extract"] for k in ("bn", "en") if it.get(k)},
            "box": box,
        })
    works = []
    wq = dict(conn.execute("""SELECT entity_id::text, min(value) FROM catalog.identifier
                              WHERE entity_type = 'work' AND scheme = 'wikidata' AND entity_id = ANY(%s::uuid[]) GROUP BY 1""",
                           ([w["id"] for w in state.get("works") or []],)).fetchall())
    wfacts = {q: d for q, d in conn.execute("SELECT source_id, data FROM raw.record WHERE source = 'wikidata_work_facts'")}
    wintro = {q: d for q, d in conn.execute("SELECT source_id, data FROM raw.record WHERE source = 'wikipedia_work'")}
    wlabels = load_labels(conn, {x for d in wfacts.values() for v in (d.get("claims") or {}).values() for x in v})
    for w in state.get("works") or []:
        wid = w["id"]
        r = conn.execute("""SELECT w.title, w.title_rom, w.orig_title, w.orig_lang, w.kind, b.authors, b.subjects,
                                   (SELECT description FROM catalog.work x WHERE x.id = w.id)
                            FROM catalog.work w JOIN serving.book_search b ON b.work_id = w.id WHERE w.id = %s""", (wid,)).fetchone()
        if not r:
            continue
        title, rom, ot, ol_, kind, auth, subj, cur = r
        if cur and conn.execute("SELECT description_source FROM catalog.work WHERE id = %s", (wid,)).fetchone()[0] not in SUMMARY_REPLACES:
            continue
        facts = []

        def add(text, src):
            facts.append({"id": f"f{len(facts) + 1}", "fact": text, "src": src})
        add(f"Title: {title}" + (f" (romanized {rom})" if rom else ""), "catalog")
        au = conn.execute("""SELECT p.name_bn, p.name_rom FROM serving.work_author wa JOIN catalog.person p ON p.id = wa.person_id
                             WHERE wa.work_id = %s AND wa.main ORDER BY wa.rank""", (wid,)).fetchall()
        add("Main author(s): " + "; ".join(" / ".join(x for x in r_ if x) for r_ in au), "catalog")
        if ot and ol_ and ol_ != "bn":
            add(f"Original title: {ot} (language {ol_}); the Bangla editions are translations", "catalog / wikidata")
        if kind and kind != "single":
            add(f"Kind: {kind}", "catalog")
        # Translators are not stated (docs/catalog/abouts.md): the book page lists every translation with its
        # language and translator, and this list covers every language, not only Bangla.
        ser = conn.execute("""SELECT s.title, se.position FROM catalog.series_entry se JOIN catalog.series s ON s.id = se.series_id
                              WHERE se.work_id = %s LIMIT 2""", (wid,)).fetchall()
        for s, pos in ser:
            if COLLECTION_NAME.search(s):
                continue
            add(f"Series: {s}" + (f", number {pos}" if pos else ""), "catalog")
        # seller categories are not stated (often wrong: পদ্মানদীর মাঝি filed as "Humor Novel")
        q = wq.get(wid)
        texts = {}
        if q and q in wfacts:
            d = wfacts[q]
            pub = d.get("published")
            if pub:
                add(f"Published (Wikidata P577): {pub['date']}", "wikidata P577")
            for prop, word in (("P136", "Genre"), ("P921", "Main subject"), ("P674", "Characters"),
                               ("P840", "Setting"), ("P144", "Based on"), ("P155", "Follows"), ("P156", "Followed by"),
                               ("P179", "Part of the series")):
                ls = [_label(wlabels, x) for x in (d.get("claims") or {}).get(prop) or []]
                ls = [x for x in ls if x]
                if ls:
                    add(f"{word}: " + "; ".join(f"{x.get('en')} / {x.get('bn')}" for x in ls[:6]), f"wikidata {prop}")
            it = wintro.get(q) or {}
            for k in ("bn", "en"):
                if it.get(k):
                    texts[f"wikipedia_{k}"] = it[k]["extract"]
        # the Wikipedia text the build matched (fact source only, never copied: docs/catalog/abouts.md "Writing")
        if not any(k.startswith("wikipedia_") for k in texts):
            wd = conn.execute("SELECT lang, text FROM catalog.description WHERE work_id = %s AND source = 'wikipedia'", (wid,)).fetchone()
            if wd:
                texts[f"wikipedia_{wd[0] or 'bn'}"] = wd[1]
        old = conn.execute("SELECT text FROM catalog.description WHERE work_id = %s AND source = 'openlibrary'", (wid,)).fetchone()
        if old:
            texts["openlibrary"] = old[0][:1500]
        works.append({"id": wid, "title": title, "authors": auth, "facts": facts, "sources": texts,
                      "bare": not texts and not (q and q in wfacts)})
    print("facts: authors skipped", dict(skipped))
    Path(out).mkdir(parents=True, exist_ok=True)
    Path(out, "authors.json").write_text(json.dumps(authors, ensure_ascii=False, indent=1), encoding="utf-8")
    Path(out, "works.json").write_text(json.dumps(works, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"facts: {len(authors)} authors ({sum(1 for a in authors if a['sources'])} with an intro, "
          f"{sum(1 for a in authors if a['living'])} living); {len(works)} works "
          f"({sum(1 for w in works if not w['bare'])} with a source beyond the catalog) → {out}")
    return {"authors": len(authors), "works": len(works)}


def common_names(conn) -> dict[str, int]:
    """title_key of a Bangla name → how many catalog people carry it (3+ = a common name)."""
    return dict(conn.execute("""SELECT k, count(*) FROM (SELECT catalog.title_key(name_bn) k FROM catalog.person
                                WHERE name_bn IS NOT NULL) x WHERE k IS NOT NULL GROUP BY k HAVING count(*) >= 2"""))


def profile_name_ok(tk, prof: dict, names: list[str]) -> bool:
    """The Wikidata labels/aliases spell one of the person's catalog names (pre-existing QIDs come
    from Open Library and earlier matches: checked again before a profile is written)."""
    wd = list((prof.get("labels") or {}).values()) + [a for vs in (prof.get("aliases") or {}).values() for a in vs]
    wd += prof.get("native") or []
    bn = {tk(n) for n in names if is_bangla(n)} - {None}
    lat = [n for n in names if not is_bangla(n)]
    for w in wd:
        if is_bangla(w):
            if tk(w) in bn:
                return True
        elif any(_words(w) == _words(n) or names_compatible(w, n) for n in lat):
            return True
    return False


# ───────────────────────── store ─────────────────────────


def insert(conn, et, eid, field, lang, value, tier, tag, facts=None, check=None) -> None:
    assert tier in TIERS
    conn.execute("""INSERT INTO catalog.enrichment (entity_type, entity_id, field, lang, value, tier, facts, check_result, source)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)""",
                 (et, eid, field, lang, json.dumps(value, ensure_ascii=False), tier,
                  json.dumps(facts, ensure_ascii=False) if facts is not None else None,
                  json.dumps(check, ensure_ascii=False) if check is not None else None, tag))


def cmd_boxes(conn, facts_dir: str, tag: str) -> dict:
    """Tier-2 facts boxes and photos (PD/CC0 = tier 2, other free licences = tier 3, stored only)."""
    authors = json.loads(Path(facts_dir, "authors.json").read_text(encoding="utf-8"))
    profs = {q: d for q, d in conn.execute("SELECT source_id, data FROM raw.record WHERE source = 'wikidata_profile'")}
    n = Counter()
    for a in authors:
        box = dict(a["box"])
        if not (box.get("born") or box.get("died") or box.get("awards") or box.get("genres") or box.get("notable")):
            continue
        insert(conn, "person", a["id"], "facts", None, box, 2, tag)
        n["facts"] += 1
        n["awards"] += len(box.get("awards") or [])
        ph = photo_of(profs.get(a["qid"]) or {})
        if ph:
            tier = 3 if a["living"] else ph[0]   # living people: no photo shown
            insert(conn, "person", a["id"], "photo", None, ph[1], tier, tag)
            n[f"photo tier {tier}"] += 1
        it = conn.execute("SELECT data FROM raw.record WHERE source = 'wikipedia_person' AND source_id = %s", (a["qid"],)).fetchone()
        if it:
            for lang in ("bn", "en"):
                x = it[0].get(lang)
                if x:   # tier 3: Wikipedia intro (CC BY-SA), stored as a candidate, never shown
                    insert(conn, "person", a["id"], "wikipedia_intro", lang,
                           {"text": x["extract"], "url": x["url"], "license": "CC BY-SA 4.0"}, 3, tag)
                    n["wikipedia intros (tier 3)"] += 1
    conn.commit()
    print("boxes:", dict(n))
    return dict(n)


def _fold(t: str) -> str:
    """Quote matching: Unicode NFC, any run of whitespace as one space."""
    return re.sub(r"\s+", " ", unicodedata.normalize("NFC", t or "")).strip()


def cmd_quotes(drafts_path: str, facts_dir: str, out: str) -> dict:
    """Writers' drafts → the same drafts with every source fact (one with a "quote") kept only when
    its quote appears word for word in the source text it names (works.json / authors.json "sources").
    Texts are untouched: the independent checker, given only the kept facts, drops claims that rested
    on a withheld one (docs/catalog/abouts.md "Writing")."""
    src = {}
    for name in ("works.json", "authors.json"):
        f = Path(facts_dir, name)
        if f.exists():
            for it in json.loads(f.read_text(encoding="utf-8")):
                src[it["id"]] = ({x["id"]: x for x in it["facts"]}, {k: _fold(v) for k, v in (it.get("sources") or {}).items()})
    drafts = json.loads(Path(drafts_path).read_text(encoding="utf-8"))
    n: Counter = Counter()
    for d in drafts:
        listed, texts = src.get(d["id"], ({}, {}))
        kept = []
        for f in d.get("facts") or []:
            if "quote" not in f:
                if f.get("id") in listed:   # a listed fact: take the list's wording, never the writer's
                    kept.append(listed[f["id"]])
                    n["listed facts"] += 1
                else:
                    n["unlisted fact without a quote (withheld)"] += 1
                continue
            q = _fold(f.get("quote"))
            if f.get("src") == "notes":   # knowledge notes (notes.py): both blind readers must state it
                qb = _fold(f.get("quote_b"))
                ok = len(q) >= 12 and len(qb) >= 12 and q in texts.get("notes_a", "") and qb in texts.get("notes_b", "")
                n["notes facts in both readers" if ok else "notes facts not in both readers (withheld)"] += 1
                if ok:
                    kept.append(f)
                continue
            where = [texts[f["src"]]] if f.get("src") in texts else list(texts.values())
            if len(q) >= 12 and any(q in t for t in where):
                kept.append(f)
                n["quotes found"] += 1
            else:
                n["quotes not in the source (withheld)"] += 1
        # the record's own facts (title, author, kind) are never in question: the checker always gets them,
        # so a text naming the catalog author is not cut because the writer forgot to cite f2
        have = {f.get("id") for f in kept if "quote" not in f}
        for f in listed.values():
            if f.get("src") == "catalog" and f["id"] not in have:
                kept.append(f)
                n["catalog facts added"] += 1
        d["facts"] = kept
    Path(out).write_text(json.dumps(drafts, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"quotes: {len(drafts)} drafts;", dict(n), "→", out)
    return dict(n)


_EN_SENT = re.compile(r"(?<=[.!?])\s+")
_ABBR = re.compile(r"(?:\b(?:Dr|Mr|Mrs|Ms|Md|Mt|St|Jr|Sr|Prof|No|Vol|ed|eds|c|ca|vs)|\b[A-Z])\.$")


def _en_sentences(en: str) -> list[str]:
    out: list[str] = []
    for piece in _EN_SENT.split(en.strip()):
        if out and _ABBR.search(out[-1]):
            out[-1] += " " + piece
        elif piece.strip():
            out.append(piece)
    return out
_BN_SENT = re.compile(r"(?<=[।.!?])\s+")
# a full stop after a short Bangla word is an abbreviation or initial (ডা., ড., মো., এ. এফ.), not a sentence end
_BN_ABBR = re.compile(r"(?:^|\s)[\u0980-\u09FF]{1,3}\.$")


def _bn_sentences(bn: str) -> list[str]:
    out: list[str] = []
    for piece in _BN_SENT.split(bn.strip()):
        if out and _BN_ABBR.search(out[-1]):
            out[-1] += " " + piece
        elif piece.strip():
            out.append(piece)
    return out


def shape_problem(bn: str, en: str) -> str | None:
    """Checks a deleting checker can leave undone: a text cut down to one sentence, a sentence that lost its
    start ("is professor emeritus…"), a library romanization or Bangla script in the English text."""
    es = _en_sentences(en)
    bs = _bn_sentences(bn)
    if len(es) < 2 or len(bs) < 2:
        return "one sentence"
    if any(s[0].islower() for s in es) or re.search(r"\b(?:an?|the)\s*[.,]", en):
        return "fragment"
    if re.search(r"[āīūṛṣṇñśṃ]", en):
        return "library romanization"
    if re.search(r"[\u0980-\u09FF]", en):
        return "Bangla script in English"
    return None


def cmd_load(conn, path: str, tag: str) -> dict:
    """Checked texts (JSON list): {"type": "person"|"work", "id", "bn", "en", "facts": [...], "check": {...}}.
    Only items whose check passed ("ok": true) are loaded; lengths are capped."""
    items = json.loads(Path(path).read_text(encoding="utf-8"))
    n = Counter()
    for it in items:
        et = it["type"]
        field = "bio" if et == "person" else "description"
        cap = BIO_MAX if et == "person" else DESC_MAX
        if not (it.get("check") or {}).get("ok"):
            n["skipped (check failed)"] += 1
            continue
        held = shape_problem(it.get("bn") or "", it.get("en") or "")
        if held:
            n[f"held ({held})"] += 1
            continue
        if not conn.execute(f"SELECT 1 FROM catalog.{et} WHERE id = %s", (it["id"],)).fetchone():
            n["skipped (gone)"] += 1
            continue
        for lang in ("bn", "en"):
            t = (it.get(lang) or "").strip()
            if not t or len(t) > cap:
                n[f"skipped {lang} (empty/too long)"] += 1
                continue
            conn.execute("""UPDATE catalog.enrichment SET revoked_at = now(), revoked_by = %s
                            WHERE entity_type = %s AND entity_id = %s AND field = %s AND lang = %s AND revoked_at IS NULL""",
                         (ACTOR + ":superseded", et, it["id"], field, lang))
            insert(conn, et, it["id"], field, lang, {"text": t}, 1, tag, it.get("facts"), it.get("check"))
            n[f"{field} {lang}"] += 1
    conn.commit()
    print("load:", dict(n))
    return dict(n)


# ───────────────────────── apply / revoke ─────────────────────────

LIVE = """SELECT DISTINCT ON (coalesce(r.new_id, e.entity_id), e.field, coalesce(e.lang, ''))
                 coalesce(r.new_id, e.entity_id) AS id, e.field, e.lang, e.value
          FROM catalog.enrichment e LEFT JOIN catalog.redirect r ON r.old_id = e.entity_id
          WHERE e.revoked_at IS NULL AND e.tier IN (1, 2) AND e.entity_type = %s
          ORDER BY coalesce(r.new_id, e.entity_id), e.field, coalesce(e.lang, ''), e.created_at DESC, r.new_id NULLS FIRST, e.id DESC"""


# Tier-3 photos shown with a credit line (D-061): Creative Commons Attribution licences allow any use that
# names the author and licence. Only for people the facts box says are not living (the privacy rule).
CREDIT_LICENSE = re.compile(r"(?i)^CC BY(-SA)? \d(\.\d)?( [a-z]{2})?$")
CREDITED = """SELECT DISTINCT ON (coalesce(r.new_id, e.entity_id)) coalesce(r.new_id, e.entity_id) AS id, e.value
              FROM catalog.enrichment e LEFT JOIN catalog.redirect r ON r.old_id = e.entity_id
              WHERE e.revoked_at IS NULL AND e.tier = 3 AND e.entity_type = 'person' AND e.field = 'photo'
              ORDER BY coalesce(r.new_id, e.entity_id), e.created_at DESC, r.new_id NULLS FIRST, e.id DESC"""


# Fact sources that name the author themselves: a publisher's author page (docs/catalog/abouts.md "Publisher author pages").
AUTHOR_PAGES = ("kathaprokash",)
# People whose live bio rests on such a page
OWN_PAGE_BIOS = """SELECT id FROM (SELECT DISTINCT ON (coalesce(r.new_id, e.entity_id), e.lang)
                                           coalesce(r.new_id, e.entity_id)::text AS id, e.facts
                                    FROM catalog.enrichment e LEFT JOIN catalog.redirect r ON r.old_id = e.entity_id
                                    WHERE e.revoked_at IS NULL AND e.tier = 1 AND e.entity_type = 'person' AND e.field = 'bio'
                                    ORDER BY coalesce(r.new_id, e.entity_id), e.lang, e.created_at DESC, r.new_id NULLS FIRST, e.id DESC) b
                   WHERE EXISTS (SELECT 1 FROM jsonb_array_elements(b.facts) f WHERE f->>'src' = ANY(%s))"""


SHOWN = "enrich apply"      # raw.crawl_state: until when the pages have what catalog.enrichment says


def changed(conn, since: str) -> tuple[set[str], set[str]]:
    """(works, people) whose texts were written or revoked since; an id merged meanwhile is the one it went to."""
    out: dict = {"work": set(), "person": set()}
    for kind, i in conn.execute("""SELECT DISTINCT e.entity_type, coalesce(r.new_id, e.entity_id)::text FROM catalog.enrichment e LEFT JOIN catalog.redirect r ON r.old_id = e.entity_id
            WHERE e.created_at >= %s OR e.revoked_at >= %s""", (since, since)):
        if kind in out:
            out[kind].add(i)
    return out["work"], out["person"]


def apply_changed(conn, every: bool = False) -> dict:
    """The pages whose texts changed since the last apply. An hour is taken again each time: a row carries the time its transaction began."""
    from .desk import finish
    from .pages import remake
    last = get_state(conn, SHOWN).get("until")
    until = conn.execute("SELECT (now() - interval '1 hour')::text").fetchone()[0]
    finish(conn, [])        # what was edited in the app goes in first
    if every or not last:
        n = remake(conn)
    else:
        works, people = changed(conn, last)
        print(f"texts changed since {last[:16]}: {len(works)} books, {len(people)} people")
        n = remake(conn, works, people) if works or people else {}
    print("pages:", dict(n))
    set_state(conn, SHOWN, {"until": until})        # commits
    return dict(n)


def row_shown(pid: str, field: str, linked: set, own_page: set) -> bool:
    """A facts box, a photo or a bio written from a Wikidata item goes when the link to that item goes.
    A bio written from the author's page at their publisher never rested on the link."""
    return pid in linked or (field == "bio" and pid in own_page)


def apply(conn, schema: str = "catalog", verbose: bool = True) -> dict:
    """Live tier-1/2 enrichment → `schema`.person (bio_bn, bio_en, bio_source, profile) and
    `schema`.work (description, description_en, description_source 'boio' where the pipeline shows
    nothing). People's overrides are applied by the caller afterwards (build) or here (live)."""
    n = Counter()
    conn.execute(f"UPDATE {schema}.person SET bio_bn = NULL, bio_en = NULL, bio_source = NULL, profile = '{{}}'::jsonb "
                 "WHERE bio_source = 'boio' OR profile <> '{}'::jsonb")
    conn.execute(f"UPDATE {schema}.work SET description = NULL, description_en = NULL, description_source = NULL, "
                 "description_url = NULL WHERE description_source = 'boio'")
    # the Wikipedia text a summary had replaced comes back when that summary is gone (revoked)
    conn.execute(f"""UPDATE {schema}.work w SET description = d.text, description_source = 'wikipedia', description_url = d.url
                     FROM {schema}.description d WHERE d.work_id = w.id AND d.source = 'wikipedia' AND w.description IS NULL""")
    # a profile belongs to one Wikidata item: show it only while the person still carries that QID
    # (newest override, else the column), so reverting a wrong link hides the profile at once
    cur = dict(conn.execute(f"SELECT id::text, wikidata_qid FROM {schema}.person WHERE wikidata_qid IS NOT NULL").fetchall())
    for pid, v in conn.execute("""SELECT DISTINCT ON (entity_id) entity_id::text, value #>> '{}' FROM catalog.override
                                  WHERE entity_type = 'person' AND field = 'wikidata_qid'
                                  ORDER BY entity_id, created_at DESC""").fetchall():
        cur[pid] = v
    rows = conn.execute(LIVE, ("person",)).fetchall()
    box_qid = {str(pid): value.get("qid") for pid, field, _l, value in rows if field == "facts"}
    keep = {str(pid) for pid, *_ in rows if cur.get(str(pid)) and box_qid.get(str(pid), cur.get(str(pid))) == cur.get(str(pid))}
    own_page = {i for i, in conn.execute(OWN_PAGE_BIOS, (list(AUTHOR_PAGES),))}
    n["person rows without their QID (skipped)"] = len({str(pid) for pid, field, *_ in rows if not row_shown(str(pid), field, keep, own_page)})
    bios: dict = defaultdict(dict)
    # row by row, but without waiting for each answer (conn.pipeline)
    with conn.pipeline():
        _apply_people(conn, schema, rows, keep, own_page, bios, n)
    descs: dict = defaultdict(dict)
    for wid, field, lang, value in conn.execute(LIVE, ("work",)).fetchall():
        if field == "description" and lang in ("bn", "en"):
            descs[wid][lang] = value.get("text")
    with conn.cursor() as c:
        c.executemany(f"UPDATE {schema}.work SET description = %s, description_en = %s, description_source = 'boio', "
                      "description_url = NULL WHERE id = %s AND (description IS NULL OR description_source = ANY(%s))",
                      [(d.get("bn") or d.get("en"), d.get("en"), wid, list(SUMMARY_REPLACES)) for wid, d in descs.items()])
        n["description"] += max(c.rowcount, 0)
    if schema == "catalog":
        from .build import apply_overrides
        from .covers import apply_photos, ensure as ensure_covers
        n["overrides re-applied"] = apply_overrides(conn, schema)
        ensure_covers(conn)
        n["publisher photos"], n["photo copies"] = apply_photos(conn)   # profiles were written anew above
    conn.commit()
    if verbose:
        print(f"enrich apply ({schema}):", dict(n))
    return dict(n)


def _apply_people(conn, schema, rows, keep, own_page, bios, n) -> None:
    for pid, field, lang, value in rows:
        if not row_shown(str(pid), field, keep, own_page):
            continue
        if field == "bio" and lang in ("bn", "en"):
            bios[pid][lang] = value.get("text")
        elif field in ("facts", "photo"):
            key = "photo" if field == "photo" else None
            if key:
                if value.get("original"):
                    value = {**value, "url": thumb(value["original"])}   # the width in force today
                conn.execute(f"UPDATE {schema}.person SET profile = profile || jsonb_build_object('photo', %s::jsonb) WHERE id = %s",
                             (json.dumps(value), pid))
            else:
                conn.execute(f"UPDATE {schema}.person SET profile = %s::jsonb || profile WHERE id = %s",
                             (json.dumps(value, ensure_ascii=False), pid))
            n[field] += 1
    shown = {str(pid) for pid, field, *_ in rows if field == "photo"}
    living = {str(pid): value.get("living") for pid, field, _l, value in rows if field == "facts"}
    for pid, value in conn.execute(CREDITED).fetchall():
        pid = str(pid)
        if (pid in keep and pid not in shown and living.get(pid) is False
                and CREDIT_LICENSE.match((value.get("license") or "").strip()) and value.get("page")):
            if value.get("original"):
                value = {**value, "url": thumb(value["original"])}
            conn.execute(f"UPDATE {schema}.person SET profile = profile || jsonb_build_object('photo', %s::jsonb) WHERE id = %s",
                         (json.dumps({**value, "credit": True}, ensure_ascii=False), pid))
            n["photo (credited)"] += 1
    for pid, b in bios.items():
        if b.get("bn") or b.get("en"):
            conn.execute(f"UPDATE {schema}.person SET bio_bn = %s, bio_en = %s, bio_source = 'boio' WHERE id = %s",
                         (b.get("bn"), b.get("en"), pid))
            n["bio"] += 1


def cmd_revoke(conn, tag: str) -> dict:
    from .curate import undo_effects
    r = conn.execute("UPDATE catalog.enrichment SET revoked_at = now(), revoked_by = %s WHERE source = %s AND revoked_at IS NULL",
                     (ACTOR, tag)).rowcount
    u = undo_effects(conn, tag, ACTOR)
    conn.commit()
    res = {"enrichment_revoked": r, **u}
    print("revoke:", res, "— now `enrich apply`, then `session close`")
    return res


def cmd_stats(conn) -> dict:
    rows = conn.execute("""SELECT source, entity_type, field, tier, count(*) FILTER (WHERE revoked_at IS NULL),
                                  count(*) FILTER (WHERE revoked_at IS NOT NULL)
                           FROM catalog.enrichment GROUP BY 1, 2, 3, 4 ORDER BY 1, 2, 3, 4""").fetchall()
    for r in rows:
        print(f"{r[0]:16} {r[1]:7} {r[2]:16} tier {r[3]}  live {r[4]:5}  revoked {r[5]}")
    shown = conn.execute("""SELECT (SELECT count(*) FROM catalog.person WHERE bio_source = 'boio'),
                                   (SELECT count(*) FROM catalog.person WHERE profile <> '{}'::jsonb),
                                   (SELECT count(*) FROM catalog.work WHERE description_source = 'boio')""").fetchone()
    print(f"on pages: {shown[0]} bios, {shown[1]} facts boxes, {shown[2]} work summaries")
    return {"rows": len(rows)}


def main(argv=None) -> None:
    sys.stdout.reconfigure(encoding="utf-8", line_buffering=True)
    p = argparse.ArgumentParser(prog="boio_catalog enrich")
    sub = p.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("select")
    s.add_argument("--authors", type=int, default=700)
    s.add_argument("--works", type=int, default=500)
    s.add_argument("--works-only", action="store_true", help="keep the selected authors; select works only")
    s.add_argument("--only-source", help="works whose shown description comes from this source (wikipedia)")
    s.add_argument("--top", type=int, default=3000, help="authors come from the main authors of the top N works")
    s.add_argument("--new", action="store_true", help="skip works and people that already have a Boi-O text")
    s.add_argument("--sourced", action="store_true", help="only works with a description or a Wikidata item")
    s = sub.add_parser("link")
    s.add_argument("--tag", default="ai:enrich-1")
    s.add_argument("--limit", type=int)
    s = sub.add_parser("fetch")
    s.add_argument("--no-awards", action="store_true")
    s.add_argument("--no-works", action="store_true")
    s.add_argument("--works-only", action="store_true", help="work items and intros only (no awards, no profiles)")
    s.add_argument("--facts-only", action="store_true", help="only the Wikidata facts of every work that has none yet")
    s = sub.add_parser("facts")
    s.add_argument("--out", required=True)
    s.add_argument("--people", help="file of person ids: redo these people's facts only (no works)")
    s = sub.add_parser("boxes")
    s.add_argument("--facts", required=True, help="directory with authors.json (enrich facts)")
    s.add_argument("--tag", default="open:enrich-1")
    s = sub.add_parser("quotes")
    s.add_argument("drafts")
    s.add_argument("--facts", required=True, help="directory with works.json / authors.json (enrich facts)")
    s.add_argument("--out", required=True)
    s = sub.add_parser("load")
    s.add_argument("file")
    s.add_argument("--tag", default="ai:enrich-1")
    s = sub.add_parser("apply", help="the pages of the books and people whose texts changed since the last apply")
    s.add_argument("--all", action="store_true", help="every page (about 6 minutes)")
    s = sub.add_parser("revoke")
    s.add_argument("--tag", required=True)
    sub.add_parser("stats")
    sub.add_parser("queue", help="(re)insert the ambiguous links into review_queue")
    a = p.parse_args(argv)
    conn = connect()
    if a.cmd == "select":
        cmd_select(conn, a.authors, a.works, top=a.top, works_only=a.works_only, only_source=a.only_source,
                   new=a.new, sourced=a.sourced)
    elif a.cmd == "link":
        cmd_link(conn, a.tag, a.limit)
    elif a.cmd == "fetch":
        fetch_missing_facts(conn) if a.facts_only else cmd_fetch(conn, not (a.no_awards or a.works_only), not a.no_works, profiles=not a.works_only)
    elif a.cmd == "facts":
        cmd_facts(conn, a.out, a.people)
    elif a.cmd == "boxes":
        cmd_boxes(conn, a.facts, a.tag)
    elif a.cmd == "quotes":
        cmd_quotes(a.drafts, a.facts, a.out)
    elif a.cmd == "load":
        cmd_load(conn, a.file, a.tag)
    elif a.cmd == "apply":
        from .db import has_core
        writing(conn, "enrich apply")
        if has_core(conn):      # the pages take bios, summaries and photos from catalog.enrichment themselves
            apply_changed(conn, a.all)
            return
        apply(conn)
    elif a.cmd == "revoke":
        cmd_revoke(conn, a.tag)
    elif a.cmd == "stats":
        cmd_stats(conn)
    elif a.cmd == "queue":
        queue_ambiguous(conn, get_state(conn, STATE))
