"""Boi-O reference registry (`ref.*`, docs/catalog/reference.md): sources, entities and claims with quotes.

    python -m boio_catalog ref init                         create the ref schema (020_ref.sql only)
    python -m boio_catalog ref seed [--apply]               award lists + Wikidata facts for award winners and
                                                            catalog authors with a Wikidata item
    python -m boio_catalog ref link                         catalog person ids ↔ registry people (close_session.sh runs it)
    python -m boio_catalog ref extract-export --out DIR [--n 400] [--batch 50] [--offset 0]
                                                            Bangla Wikipedia intros for AI readers (popular first)
    python -m boio_catalog ref extract-load --out DIR --tag extract:bnwiki-1 [--apply]
                                                            readers' claims; every quote checked in the stored text
    python -m boio_catalog ref verify [--out FILE]          catalog vs registry: disputed facts, shown values the
                                                            registry contradicts, award winners missing
    python -m boio_catalog ref authorship [--apply]        named books ↔ catalog works: confirmed credits become
                                                            registry works; credited elsewhere / missing reported
    python -m boio_catalog ref review                      verify + authorship findings → REVIEW.md checklist
    python -m boio_catalog ref fetch-winners [--apply]     Wikidata items of award winners never fetched (network)
    python -m boio_catalog ref credit-names [--apply]      NANL (library) and Rokomari (trade) spellings of linked
                                                            people, from their own editions' author credits
    python -m boio_catalog ref life-dates [--apply]        library life dates (Open Library's bare years) and the
                                                            English Wikipedia lead's dates; mixed / split people listed
    python -m boio_catalog ref revoke --tag TAG             revoke a run's claims (never deleted)
    python -m boio_catalog ref stats
    python -m boio_catalog ref booklists [--apply]          first years from the book lists in writers' Wikipedia articles
    python -m boio_catalog ref books …                      our own books and their checks (ref_books.py)

The registry is internal: never shipped, never read by the app. A fact is worth something only with its source:
every claim names a ref.source (one Wikidata item, one Wikipedia revision, one award list, one reader run) and,
for text sources, the source's own words. Status (ref.claim_status): two origins agreeing = corroborated, two
source groups = confirmed, two values of a single-valued fact = disputed.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

from .db import DATA_DIR, SQL_DIR, connect, writing

BN_DIGITS = str.maketrans("০১২৩৪৫৬৭৮৯", "0123456789")
YEAR_PROPS = {"born_year", "died_year", "first_pub_year"}
EXTRACT_PROPS = {"born_year", "died_year", "pen_name", "notable_work", "name_bn"}


# ---------------------------------------------------------------- pure checks (tested)

def norm_space(s: str) -> str:
    return re.sub(r"\s+", " ", (s or "").replace("\u200c", "").replace("\u200d", "")).strip()


def quote_in_text(quote: str, text: str) -> bool:
    """The quote is the source's own words: present in the stored text (spaces and zero-width joiners ignored)."""
    q = norm_space(quote)
    return len(q) >= 4 and q in norm_space(text)


def year_in_quote(year: int, quote: str) -> bool:
    """A year claim must show that year in its quote, Latin or Bangla digits, as a Gregorian year: a year
    followed by বঙ্গাব্দ (or সন without খ্রি) is the Bengali calendar, never the claimed year."""
    q = (quote or "").translate(BN_DIGITS)
    for m in re.finditer(r"(?<!\d)(\d{4})(?!\d)", q):
        if int(m.group(1)) != year:
            continue
        after = q[m.end():m.end() + 12]
        if "বঙ্গাব্দ" in after or re.match(r"\s*(বাংলা\s*)?সন", after):
            continue
        return True
    return False


def plausible_year(prop: str, year) -> bool:
    if not isinstance(year, int) or isinstance(year, bool):
        return False
    return 1000 <= year <= 2026 if prop != "first_pub_year" else 1400 <= year <= 2026


def check_extract_claim(c: dict, text: str) -> str | None:
    """Why a reader's claim is refused, or None when it can be stored."""
    prop, value, quote = c.get("prop"), c.get("value"), c.get("quote") or ""
    if prop not in EXTRACT_PROPS:
        return "prop"
    if not quote_in_text(quote, text):
        return "quote not in text"
    if prop in YEAR_PROPS:
        if not plausible_year(prop, value):
            return "implausible year"
        if not year_in_quote(value, quote):
            return "year not in quote"
    else:
        if not isinstance(value, str) or not norm_space(value):
            return "empty value"
        if norm_space(value) not in norm_space(quote):
            return "value not in quote"
    return None


def status_of(single: bool, n_values: int, origins: int, groups: int) -> str:
    """Mirror of the ref.claim_status view, for tests and reports."""
    if single and n_values > 1:
        return "disputed"
    if groups >= 2:
        return "confirmed"
    if origins >= 2:
        return "corroborated"
    return "single"


def award_quote(wikitext: str, title: str) -> str | None:
    """The award list's own line linking the winner: `[[Title` or `[[Title|`."""
    pat = "[[" + title
    for line in (wikitext or "").splitlines():
        i = line.find(pat)
        if i >= 0 and line[i + len(pat):i + len(pat) + 1] in ("]", "|"):
            return line.strip()[:300]
    return None


# ---------------------------------------------------------------- db helpers

def _source(conn, sid, origin, grp, title=None, url=None, licence=None, revision=None, retrieved=None,
            raw_source=None, raw_id=None):
    conn.execute(
        """INSERT INTO ref.source (id, origin, grp, title, url, licence, revision, retrieved, raw_source, raw_id)
           VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) ON CONFLICT (id) DO NOTHING""",
        (sid, origin, grp, title, url, licence, revision, retrieved, raw_source, raw_id))
    return sid


def _entity_by_external(conn, scheme, value):
    r = conn.execute("""SELECT x.entity_id FROM ref.external x JOIN ref.entity e ON e.id = x.entity_id
                        WHERE x.scheme = %s AND x.value = %s AND e.retired_at IS NULL LIMIT 1""",
                     (scheme, value)).fetchone()
    return r[0] if r else None


def _entity(conn, kind, scheme, value, tag, label_bn=None, label_en=None):
    eid = _entity_by_external(conn, scheme, value)
    if eid:
        return eid, False
    eid = conn.execute("INSERT INTO ref.entity (kind, label_bn, label_en, added_by) VALUES (%s,%s,%s,%s) RETURNING id",
                       (kind, label_bn, label_en, tag)).fetchone()[0]
    conn.execute("INSERT INTO ref.external (entity_id, scheme, value, added_by) VALUES (%s,%s,%s,%s)",
                 (eid, scheme, value, tag))
    return eid, True


def _claim(conn, eid, prop, value, source_id, tag, locator=None, quote=None) -> bool:
    r = conn.execute(
        """INSERT INTO ref.claim (entity_id, prop, value, source_id, locator, quote, tag)
           VALUES (%s,%s,%s,%s,%s,%s,%s) ON CONFLICT (entity_id, prop, value, source_id) DO NOTHING""",
        (eid, prop, json.dumps(value, ensure_ascii=False), source_id, locator, quote, tag))
    return r.rowcount == 1


# ---------------------------------------------------------------- commands

def cmd_init(conn, _a):
    conn.execute((SQL_DIR / "020_ref.sql").read_text(encoding="utf-8"))
    conn.commit()
    print("ref schema ready")


SCOPE_SQL = """
SELECT DISTINCT p.wikidata_qid FROM catalog.person p
WHERE p.wikidata_qid IS NOT NULL
  AND EXISTS (SELECT 1 FROM serving.work_author wa JOIN serving.book_search b ON b.work_id = wa.work_id
              WHERE wa.person_id = p.id AND wa.main AND b.visibility = 'listed')
"""


def seed_year(prop: str, year: int | None) -> bool:
    """May a stored Wikidata year become a claim? wikidata_author keeps BCE years without their sign
    (Plato 427), so nothing before 1000; nor does it keep the precision ("20th century" is stored as
    2000), so no century-round year either."""
    return bool(year) and plausible_year(prop, year) and year % 100 != 0


def cmd_seed(conn, a):
    tag = "seed:" + a.tag
    n = Counter()
    # 1. awards and their winners, each award claim quoting the list's own line
    winners: dict[str, list] = defaultdict(list)
    for sid, d, fetched in conn.execute(
            "SELECT source_id, data, fetched_at FROM raw.record WHERE source = 'wikipedia_award_list'").fetchall():
        src = _source(conn, f"award:enwiki:{d['title']}@{d.get('revid')}", "wikipedia_en", "wikimedia",
                      d["title"], d.get("url"), d.get("license"), str(d.get("revid")), d.get("fetched") or fetched.date(),
                      "wikipedia_award_list", sid)
        award_key = d.get("award_qid") or d["award"]
        aid, new = _entity(conn, "award", "wikidata" if d.get("award_qid") else "award_name", award_key, tag,
                           None, d["award"])
        n["award entities"] += new
        _claim(conn, aid, "name", d["award"], src, tag, locator="title")
        for w in d.get("winners") or []:
            if not w.get("qid") or not w.get("year"):
                n["winners without qid/year"] += 1
                continue
            winners[w["qid"]].append((aid, w["year"], src, w["title"], award_quote(d.get("wikitext"), w["title"])))
    # 2. people: award winners + catalog main authors with a Wikidata item (listed works)
    qids = set(winners) | {r[0] for r in conn.execute(SCOPE_SQL)}
    wd = {q: (d, f) for q, d, f in conn.execute(
        "SELECT source_id, data, fetched_at FROM raw.record WHERE source = 'wikidata_author' AND source_id = ANY(%s)",
        (sorted(qids),))}
    for q in sorted(qids):
        d, fetched = wd.get(q, (None, None))
        names = (d or {}).get("names") or {}
        bn, en = (names.get("bn") or [None])[0], (names.get("en") or names.get("mul") or [None])[0]
        pid, new = _entity(conn, "person", "wikidata", q, tag, bn, en)
        n["people new"] += new
        for aid, year, src, title, quote in winners.get(q, []):
            n["award claims"] += _claim(conn, pid, "award", {"award": str(aid), "year": year}, src, tag,
                                        locator=title, quote=quote)
        if not d:
            n["people without wikidata record"] += 1
            continue
        src = _source(conn, f"wd:{q}", "wikidata", "wikimedia", en or bn, f"https://www.wikidata.org/wiki/{q}",
                      "CC0", None, fetched.date() if fetched else None, "wikidata_author", q)
        for lang in ("bn", "en"):
            for i, nm in enumerate(names.get(lang) or []):
                n[f"name claims"] += _claim(conn, pid, f"name_{lang}" if i == 0 else "alias", nm, src, tag,
                                            locator="label" if i == 0 else f"alias.{lang}")
        for prop, key in (("born_year", "born"), ("died_year", "died")):
            if seed_year(prop, d.get(key)):
                n["life claims"] += _claim(conn, pid, prop, d[key], src, tag, locator="P569" if key == "born" else "P570")
        for occ in d.get("occupation") or []:
            _claim(conn, pid, "occupation", occ, src, tag, locator="P106")
        for wq in d.get("notable_work") or []:
            _claim(conn, pid, "notable_work", {"wikidata": wq}, src, tag, locator="P800")
    n["people in scope"] = len(qids)
    seed_works(conn, tag, n)
    _finish(conn, a.apply, n)
    if a.apply:
        cmd_link(conn, a)


def seed_works(conn, tag, n: Counter):
    """Works Wikidata describes (wikidata_work_facts): titles, first publication, original language, authors.
    A language only when the item gives exactly one; a year only at year precision or finer."""
    from .sources.wikidata import LANG_CODE
    for q, d, fetched in conn.execute(
            "SELECT source_id, data, fetched_at FROM raw.record WHERE source = 'wikidata_work_facts'").fetchall():
        labels, cl = d.get("labels") or {}, d.get("claims") or {}
        wid, new = _entity(conn, "work", "wikidata", q, tag, labels.get("bn"), labels.get("en"))
        n["works new"] += new
        src = _source(conn, f"wd:{q}", "wikidata", "wikimedia", labels.get("en") or labels.get("bn"),
                      f"https://www.wikidata.org/wiki/{q}", "CC0", None,
                      d.get("fetched") or (fetched.date() if fetched else None), "wikidata_work_facts", q)
        for lang in ("bn", "en"):
            if labels.get(lang):
                _claim(conn, wid, f"title_{lang}", labels[lang], src, tag, locator="label")
        pub = d.get("published") or {}
        if isinstance(pub.get("year"), int) and (pub.get("precision") or 0) >= 9 and pub.get("calendar") == "gregorian":
            n["work year claims"] += _claim(conn, wid, "first_pub_year", pub["year"], src, tag, locator="P577")
        langs = cl.get("P407") or []
        if len(langs) == 1 and LANG_CODE.get(langs[0]):
            n["work language claims"] += _claim(conn, wid, "orig_language", LANG_CODE[langs[0]], src, tag, locator="P407")
        for aq in cl.get("P50") or []:
            pid = _entity_by_external(conn, "wikidata", aq)
            if pid:
                n["work author claims"] += _claim(conn, wid, "author", str(pid), src, tag, locator="P50")
            else:
                n["work authors not in registry"] += 1


def cmd_link(conn, _a):
    """catalog_person / catalog_work externals follow this build's ids, through Wikidata."""
    conn.execute("DELETE FROM ref.external WHERE scheme IN ('catalog_person', 'catalog_work')")
    r = conn.execute("""INSERT INTO ref.external (entity_id, scheme, value, added_by)
                        SELECT x.entity_id, 'catalog_person', p.id::text, 'link'
                        FROM ref.external x JOIN ref.entity e ON e.id = x.entity_id AND e.kind = 'person'
                        JOIN catalog.person p ON p.wikidata_qid = x.value
                        WHERE x.scheme = 'wikidata' ON CONFLICT DO NOTHING""")
    w = conn.execute("""INSERT INTO ref.external (entity_id, scheme, value, added_by)
                        SELECT DISTINCT x.entity_id, 'catalog_work', i.entity_id::text, 'link'
                        FROM ref.external x JOIN ref.entity e ON e.id = x.entity_id AND e.kind = 'work'
                        JOIN catalog.identifier i ON i.entity_type = 'work' AND i.scheme = 'wikidata' AND i.value = x.value
                        WHERE x.scheme = 'wikidata' ON CONFLICT DO NOTHING""")
    conn.commit()
    print(f"linked {r.rowcount} catalog people, {w.rowcount} catalog works")


EXPORT_SQL = """
WITH pop AS (
  SELECT wa.person_id, sum(coalesce(b.popularity, 0)) AS pop, count(*) AS works
  FROM serving.work_author wa JOIN serving.book_search b ON b.work_id = wa.work_id
  WHERE wa.main AND b.visibility = 'listed' GROUP BY 1)
SELECT e.id::text, x.value AS qid, w.data->>'bnwiki' AS bnwiki, t.data->>'text' AS text, t.source_id, t.fetched_at,
       max(pop.pop) AS pop
FROM ref.entity e
JOIN ref.external x ON x.entity_id = e.id AND x.scheme = 'wikidata'
JOIN raw.record w ON w.source = 'wikidata_author' AND w.source_id = x.value
JOIN raw.record t ON t.source = 'wikipedia_author' AND t.source_id = 'bn:' || (w.data->>'bnwiki')
LEFT JOIN ref.external c ON c.entity_id = e.id AND c.scheme = 'catalog_person'
LEFT JOIN pop ON pop.person_id::text = c.value
WHERE e.kind = 'person' AND e.retired_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM ref.claim k JOIN ref.source s ON s.id = k.source_id
                  WHERE k.entity_id = e.id AND s.origin = 'wikipedia_bn' AND k.revoked_at IS NULL)
GROUP BY 1, 2, 3, 4, 5, 6
ORDER BY 7 DESC NULLS LAST, 1
OFFSET %(off)s LIMIT %(n)s
"""

READER_BRIEF = """Each line of input.jsonl is a person and the opening of their Bangla Wikipedia article (`text`).
Write output.jsonl: one line per input line, {"id": <id>, "claims": [...]}, claims only for what the text itself
states about THIS person:
  born_year / died_year  Gregorian year (int). quote must contain that year. Never a বঙ্গাব্দ year.
  pen_name              a pen name the text calls ছদ্মনাম or writes as "<name> নামে লিখতেন" (string)
  name_bn               the person's full name as the text's first words give it (string)
  notable_work          a book the text says the person wrote (string: the title as written)
Each claim: {"prop": ..., "value": ..., "quote": "<exact words copied from text, 4-200 characters, containing the value>"}.
Copy quotes character for character. If unsure, leave the claim out: a missing claim costs nothing, a wrong one
does. At most 8 notable_work claims. Output nothing else."""


def cmd_extract_export(conn, a):
    out = Path(a.out)
    rows = conn.execute(EXPORT_SQL, {"off": a.offset, "n": a.n}).fetchall()
    for b in range(0, len(rows), a.batch):
        d = out / f"batch-{b // a.batch + 1:02d}"
        d.mkdir(parents=True, exist_ok=True)
        with open(d / "input.jsonl", "w", encoding="utf-8") as f:
            for eid, qid, title, text, rid, fetched, pop in rows[b:b + a.batch]:
                f.write(json.dumps({"id": eid, "qid": qid, "title": title, "text": text[:a.chars]},
                                   ensure_ascii=False) + "\n")
    (out / "BRIEF.md").write_text(READER_BRIEF, encoding="utf-8")
    print(f"{len(rows)} people in {(len(rows) + a.batch - 1) // a.batch} batches → {out}")


def cmd_extract_load(conn, a):
    out = Path(a.out)
    tag = a.tag
    n, why = Counter(), Counter()
    refused = []
    for d in sorted(p for p in out.iterdir() if (p / "input.jsonl").exists()):
        inputs = {j["id"]: j for j in map(json.loads, open(d / "input.jsonl", encoding="utf-8"))}
        if not (d / "output.jsonl").exists():
            n["batches without output"] += 1
            continue
        for line in open(d / "output.jsonl", encoding="utf-8"):
            if not line.strip():
                continue
            try:
                o = json.loads(line)
            except json.JSONDecodeError:
                why["bad json"] += 1
                continue
            inp = inputs.get(o.get("id"))
            if not inp:
                why["unknown id"] += 1
                continue
            r = conn.execute("""SELECT t.source_id, t.data->>'text', t.fetched_at FROM raw.record t
                                WHERE t.source = 'wikipedia_author' AND t.source_id = %s""",
                             ("bn:" + inp["title"],)).fetchone()
            if not r:
                why["text gone"] += 1
                continue
            rid, text, fetched = r
            src = _source(conn, f"bnwiki:{inp['title']}@{fetched.date()}", "wikipedia_bn", "wikimedia", inp["title"],
                          f"https://bn.wikipedia.org/wiki/{inp['title'].replace(' ', '_')}", "CC BY-SA 4.0", None,
                          fetched.date(), "wikipedia_author", rid)
            for c in o.get("claims") or []:
                bad = check_extract_claim(c, text)
                if bad:
                    why[bad] += 1
                    refused.append({"id": o["id"], "title": inp["title"], **c, "why": bad})
                    continue
                v = c["value"] if c["prop"] in YEAR_PROPS else norm_space(c["value"])
                if c["prop"] == "notable_work":
                    v = {"title": v}
                n[c["prop"]] += _claim(conn, o["id"], c["prop"], v, src, tag, locator="intro",
                                       quote=norm_space(c["quote"]))
    (out / "refused.jsonl").write_text("\n".join(json.dumps(x, ensure_ascii=False) for x in refused), encoding="utf-8")
    print("refused:", dict(why))
    _finish(conn, a.apply, n)


VERIFY_SQL = {
    # facts two sources disagree on, for people the catalog shows
    "disputed": """
        SELECT e.label_bn, e.label_en, x.value AS qid, s.prop,
               json_agg(json_build_object('value', s.value, 'origins', s.origin_list) ORDER BY s.origins DESC)
        FROM ref.claim_status s JOIN ref.entity e ON e.id = s.entity_id
        JOIN ref.external x ON x.entity_id = e.id AND x.scheme = 'wikidata'
        WHERE s.status = 'disputed' AND EXISTS (SELECT 1 FROM ref.external c WHERE c.entity_id = e.id AND c.scheme = 'catalog_person')
        GROUP BY 1, 2, 3, 4 ORDER BY 3, 4""",
    # the page shows a life year that a corroborated registry value contradicts
    "shown_contradicted": """
        SELECT p.name_bn, p.name_rom, p.wikidata_qid, k.prop, k.shown, s.value, s.origin_list, s.status
        FROM catalog.person p
        JOIN ref.external c ON c.scheme = 'catalog_person' AND c.value = p.id::text
        CROSS JOIN LATERAL (VALUES ('born_year', (p.profile->'born'->>'year')::int),
                                   ('died_year', (p.profile->'died'->>'year')::int)) AS k(prop, shown)
        JOIN ref.claim_status s ON s.entity_id = c.entity_id AND s.prop = k.prop
        WHERE k.shown IS NOT NULL AND s.value <> to_jsonb(k.shown) AND s.origins >= 1
          AND s.origin_list <> ARRAY['wikidata']
        ORDER BY p.wikidata_qid""",
    # a page says living, the registry has a death year
    "shown_living_but_died": """
        SELECT p.name_bn, p.name_rom, p.wikidata_qid, s.value, s.origin_list
        FROM catalog.person p
        JOIN ref.external c ON c.scheme = 'catalog_person' AND c.value = p.id::text
        JOIN ref.claim_status s ON s.entity_id = c.entity_id AND s.prop = 'died_year' AND s.status <> 'disputed'
        WHERE (p.profile->>'living')::boolean IS TRUE""",
    # a work's shown first year or original language that a registry value contradicts
    "work_contradicted": """
        SELECT w.title, w.title_rom, x.value AS qid, k.prop, k.shown, s.value, s.origin_list, s.status
        FROM catalog.work w
        JOIN ref.external c ON c.scheme = 'catalog_work' AND c.value = w.id::text
        JOIN ref.external x ON x.entity_id = c.entity_id AND x.scheme = 'wikidata'
        CROSS JOIN LATERAL (VALUES ('first_pub_year', to_jsonb(w.first_year)),
                                   ('orig_language', to_jsonb(w.orig_lang))) AS k(prop, shown)
        JOIN ref.claim_status s ON s.entity_id = c.entity_id AND s.prop = k.prop
        WHERE w.visibility = 'listed' AND k.shown IS NOT NULL AND k.shown <> 'null'::jsonb AND s.value <> k.shown
        ORDER BY k.prop, x.value""",
    # award winners in the registry the catalog has no page for (catalog gaps)
    "award_winner_not_in_catalog": """
        SELECT e.label_bn, e.label_en, x.value, count(*) AS awards
        FROM ref.entity e JOIN ref.external x ON x.entity_id = e.id AND x.scheme = 'wikidata'
        JOIN ref.claim k ON k.entity_id = e.id AND k.prop = 'award' AND k.revoked_at IS NULL
        WHERE NOT EXISTS (SELECT 1 FROM ref.external c WHERE c.entity_id = e.id AND c.scheme = 'catalog_person')
        GROUP BY 1, 2, 3 ORDER BY 4 DESC, 3""",
}


def cmd_review(_conn, a):
    """verify.json + authorship.json → one markdown list for a person to work through (internal, .data)."""
    v = json.loads(Path(a.verify).read_text(encoding="utf-8"))
    au = json.loads(Path(a.authorship).read_text(encoding="utf-8")) if Path(a.authorship).exists() else {}
    L = ["# Registry review", "", "Each line: what the catalog shows, what the sources say. Fix through the usual paths "
         "(clean patches, decisions, curation) with the registry claim as evidence.", ""]

    def sec(title, rows, fmt):
        L.extend([f"## {title} ({len(rows)})", ""] + [f"- [ ] {fmt(r)}" for r in rows] + [""])

    sec("Shown living, a source records a death", v.get("shown_living_but_died", []),
        lambda r: f"{r[0]} ({r[2]}): died {r[3]} per {', '.join(r[4])}")
    sec("Shown year contradicted", v.get("shown_contradicted", []),
        lambda r: f"{r[0]} ({r[2]}): {r[3]} shown {r[4]}, {', '.join(r[6])} says {r[5]}")
    sec("Disputed between sources", v.get("disputed", []),
        lambda r: f"{r[0]} ({r[2]}) {r[3]}: " + " vs ".join(f"{x['value']} ({', '.join(x['origins'])})" for x in r[4]))
    sec("Named book credited to someone else (one catalog work)", au.get("wrong_credit_candidate", []),
        lambda r: f"{r['title']}: Wikipedia names {r['person']}; catalog credits "
                  f"{', '.join(x['name'] or '?' for x in r['catalog_authors'])} (work {r['catalog_works'][0]})")
    sec("Same person split in two?", au.get("same_person_candidate", []),
        lambda r: f"{r['person']} ↔ {', '.join(x['name'] or '?' for x in r['catalog_authors'])} on {r['title']}")
    sec("Shown name fits no source", v.get("shown_name_unknown", []),
        lambda r: f"{r[0]} ({r[1]}): sources say {', '.join(r[3])}")
    Path(a.out).write_text("\n".join(L), encoding="utf-8")
    print("→", a.out)


def cmd_fetch_winners(conn, a):
    """Wikidata items of award winners the author pass never fetched (raw 'wikidata_author', same shape), so the
    next seed gives them names and dates. Network: Wikidata API, ≤ 1 request/second (sources/wikipedia.Client)."""
    from .sources import wd_authors
    from .sources.wikipedia import Client
    want = {w["qid"] for (d,) in conn.execute("SELECT data FROM raw.record WHERE source = 'wikipedia_award_list'")
            for w in d.get("winners") or [] if w.get("qid")}
    have = {r[0] for r in conn.execute("SELECT source_id FROM raw.record WHERE source = 'wikidata_author'")}
    todo = want - have
    print(f"{len(want)} winners with a Wikidata item, {len(todo)} not fetched")
    if a.apply and todo:
        print(wd_authors.entities(conn, Client(), qids=todo))


CREDIT_ORIGINS = {"nanl": "library", "rokomari": "trade"}   # credit_source.source → registry group
CREDIT_MIN_RECORDS = 2      # a spelling counts once it is on this many of the person's records in one source
CREDIT_MAX_PER_NAME = 5     # records kept as evidence per spelling


def credit_name_prop(name: str) -> str | None:
    """name_bn for a Bangla spelling, name_en for a Latin one; mixed or empty → None."""
    from .text import is_bangla
    if not name or re.search(r"\d", name):
        return None
    if is_bangla(name):
        return None if re.search(r"[A-Za-z]", name) else "name_bn"
    return "name_en" if re.fullmatch(r"[A-Za-z .'\-]+", name) else None


def cmd_credit_names(conn, a):
    """How the national library (NANL) and Rokomari spell each linked person, from the author credits of the
    person's own editions (catalog.credit_source). One source per record; a spelling needs CREDIT_MIN_RECORDS."""
    tag, n = a.tag, Counter()
    rows = conn.execute(
        """SELECT x.entity_id::text, cs.source, cs.source_id, cs.name, cs.edition_id::text
           FROM catalog.credit_source cs
           JOIN ref.external x ON x.scheme = 'catalog_person' AND x.value = cs.person_id::text
           WHERE cs.role = 'author' AND cs.source = ANY(%s) AND cs.name IS NOT NULL
           ORDER BY 1, 2, 4, 3""", (list(CREDIT_ORIGINS),)).fetchall()
    grouped: dict[tuple, list] = defaultdict(list)
    for eid, src, sid, name, ed in rows:
        name = norm_space(name).strip(" .,")
        prop = credit_name_prop(name)
        if not prop:
            n["skipped spelling"] += 1
            continue
        grouped[(eid, src, prop, name)].append((sid, ed))
    for (eid, src, prop, name), recs in grouped.items():
        recs = sorted(set(recs))
        if len(recs) < CREDIT_MIN_RECORDS:
            n["too few records"] += 1
            continue
        for sid, ed in recs[:CREDIT_MAX_PER_NAME]:
            source_id = _source(conn, f"{src}:{sid}", src, CREDIT_ORIGINS[src], raw_source=src, raw_id=sid)
            n[f"{src} {prop}"] += _claim(conn, eid, prop, name, source_id, tag, locator=f"edition {ed}", quote=name)
    _finish(conn, a.apply, n)


MONTH = r"(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)"
DATE = rf"(?:\d{{1,2}}(?:st|nd|rd|th)? {MONTH},? |{MONTH} \d{{1,2}}(?:st|nd|rd|th)?, |{MONTH},? )?(?P<%s>[12]\d{{3}})"
LEAD_BOTH = re.compile(rf"{DATE % 'b'}\s*[–—-]\s*{DATE % 'd'}(?!\d)")
LEAD_BORN = re.compile(rf"\bborn (?:on )?{DATE % 'b'}(?!\d)")
VAGUE = re.compile(r"\bc\.|\bca\b|circa|\bor\b|\?|/|\bBC|\bAH\b|\bfl\b|\breign|\bactive|before|after|between|baptis", re.I)


def exact_year(s: str | None) -> int | None:
    """The year of a library date that is a plain date ("1930", "8 May 1970", "1867-01-19"); None for a guess
    ("ca. 1253", "1409?", "1948 or 1949"), a century or a floruit date."""
    s = re.sub(r"\s+", " ", (s or "").strip().rstrip("."))
    m = re.fullmatch(DATE % "y", s) or re.fullmatch(r"(?P<y>[12]\d{3})-\d{2}-\d{2}", s)
    return int(m.group("y")) if m and int(m.group("y")) <= 2026 else None


def lead_life(text: str) -> tuple[int | None, int | None, str] | None:
    """(born, died, quote) from the first brackets of an English Wikipedia lead, when they give plain dates."""
    line = norm_space((text or "").split("\n", 1)[0])[:500]
    for m in re.finditer(r"\(([^()]*)\)", line[:350]):
        inner = m.group(1)
        if VAGUE.search(inner):
            if re.search(r"\d{3}", inner):
                return None                       # the lead's own dates are a guess
            continue
        both, born = LEAD_BOTH.search(inner), LEAD_BORN.search(inner)
        if both:
            b, d = int(both.group("b")), int(both.group("d"))
            return (b, d, both.group(0)) if 8 <= d - b <= 115 and d <= 2026 else None
        if born:
            return int(born.group("b")), None, born.group(0)
        if re.search(r"[12]\d{3}", inner):
            return None
    return None


def cmd_life_dates(conn, a):
    """Life years from two stored sources nobody read before, no network.
    Library: an Open Library author record's bare year ("1930") comes from library authority files, so it is an
    independent group; a full date there may be copied from Wikipedia and is never claimed. A record that names the
    person's Wikidata item is claimed as it stands. A record joined by name only is claimed only when it repeats a
    known birth year (same name and same year); one that differs is not a fact about this person but a sign of two people.
    Reports people to check: `mixed` (one catalog person, birth years 2+ apart), `split` (two catalog people, one
    name, one exact birth year)."""
    from .text import name_keys, names_compatible
    tag, n = a.tag, Counter()
    ent = {}      # catalog person → registry entity
    qent = {}     # Wikidata item → registry entity
    for eid, scheme, v in conn.execute("""SELECT x.entity_id::text, x.scheme, x.value FROM ref.external x JOIN ref.entity e
            ON e.id = x.entity_id AND e.kind = 'person' AND e.retired_at IS NULL WHERE x.scheme IN ('catalog_person', 'wikidata')"""):
        (ent if scheme == "catalog_person" else qent)[v] = eid
    known: dict[str, set] = defaultdict(set)
    for eid, v in conn.execute("""SELECT k.entity_id::text, (k.value #>> '{}')::int FROM ref.claim k JOIN ref.source s ON s.id = k.source_id
            WHERE k.prop = 'born_year' AND k.revoked_at IS NULL AND s.origin <> 'openlibrary'"""):
        known[eid].add(v)
    # 1. English Wikipedia leads of registry people
    for eid, title, text, rid, fetched in conn.execute("""
            SELECT DISTINCT ON (x.entity_id) x.entity_id::text, w.data->>'enwiki', left(t.data->>'text', 1200), t.source_id, t.fetched_at
            FROM ref.external x JOIN raw.record w ON w.source = 'wikidata_author' AND w.source_id = x.value
            JOIN raw.record t ON t.source = 'wikipedia_author' AND t.source_id = 'en:' || (w.data->>'enwiki')
            WHERE x.scheme = 'wikidata'""").fetchall():
        n["enwiki leads"] += 1
        life = lead_life(text)
        if not life:
            continue
        src = _source(conn, f"enwiki:{title}@{fetched.date()}", "wikipedia_en", "wikimedia", title,
                      f"https://en.wikipedia.org/wiki/{title.replace(' ', '_')}", "CC BY-SA 4.0", None, fetched.date(),
                      "wikipedia_author", rid)
        for prop, y in (("born_year", life[0]), ("died_year", life[1])):
            if y:
                n[f"enwiki {prop}"] += _claim(conn, eid, prop, y, src, tag, locator="lead", quote=life[2])
        if life[0]:
            known[eid].add(life[0])
    # 2. Open Library author records
    of_ol = defaultdict(set)
    for pid, k in conn.execute("SELECT entity_id::text, value FROM catalog.identifier WHERE scheme = 'ol_author' AND entity_type = 'person'"):
        of_ol[k.rsplit("/", 1)[-1]].add(pid)
    people = {i: (bn, rom, born, qid) for i, bn, rom, born, qid in conn.execute(
        "SELECT id::text, name_bn, name_rom, born, wikidata_qid FROM catalog.person")}
    dated: dict[str, list] = defaultdict(list)     # catalog person → [(OL id, name, year)]
    for sid, d in conn.execute("SELECT source_id, data - 'bio' FROM raw.record WHERE source = 'ol_author' AND data ? 'birth_date'"):
        y, key = exact_year(d.get("birth_date")), (d.get("key") or sid).rsplit("/", 1)[-1]
        if not y:
            n["OL birth date not plain"] += 1
            continue
        pids = of_ol.get(key, ())
        for pid in pids:
            dated[pid].append((key, d.get("name"), y))
        direct = qent.get((d.get("remote_ids") or {}).get("wikidata"))
        eid = direct or next((ent[p] for p in pids if p in ent), None)
        if not eid:
            continue
        bare = {p: d.get(f, "").strip() for p, f in (("born_year", "birth_date"), ("died_year", "death_date"))}
        if not re.fullmatch(r"[12]\d{3}", bare["born_year"]):
            n["OL full date, not claimed"] += 1
            continue
        if not direct and y not in known[eid]:
            n["OL year differs or unknown, not claimed"] += 1
            continue
        src = _source(conn, f"ol:{key}", "openlibrary", "library", d.get("name"), f"https://openlibrary.org/authors/{key}", "CC0",
                      str(d.get("revision") or ""), None, "ol_author", sid)
        for prop, v in bare.items():
            if re.fullmatch(r"[12]\d{3}", v) and plausible_year(prop, int(v)):
                n[f"openlibrary {prop}"] += _claim(conn, eid, prop, int(v), src, tag, locator="birth_date" if prop == "born_year" else "death_date", quote=v)
    # 3. people to check
    report = {"mixed": [], "split": []}
    by_year = defaultdict(list)
    for pid, recs in dated.items():
        if pid not in people:
            continue
        bn, rom, born, qid = people[pid]
        eid = ent.get(pid)
        ref_years = {y for y in ({born} | known.get(eid, set())) if y} if qid else set()
        years = {y for *_, y in recs} | ref_years
        if max(years) - min(years) >= 2:
            report["mixed"].append({"person": pid, "name": bn or rom, "rom": rom, "qid": qid, "reference_years": sorted(ref_years),
                                    "records": sorted(recs, key=lambda r: r[2])})
        else:
            for y in years:
                by_year[y].append(pid)
    for pid, (bn, rom, born, qid) in people.items():
        if born and pid not in dated:
            by_year[born].append(pid)
    for y, pids in by_year.items():
        pids = sorted(set(pids))
        keys = {p: {k for nm in people[p][:2] if nm for k in name_keys(nm)} for p in pids}
        for i, p in enumerate(pids):
            for r in pids[i + 1:]:
                if people[p][3] and people[r][3]:
                    continue
                same = bool(keys[p] & keys[r])
                if same or any(names_compatible(x, z) for x in people[p][:2] for z in people[r][:2] if x and z):
                    report["split"].append({"year": y, "a": p, "b": r, "a_name": people[p][:2], "b_name": people[r][:2],
                                            "qid": people[p][3] or people[r][3], "names": "key" if same else "compat"})
    for k, v in report.items():
        n[f"report {k}"] = len(v)
    Path(a.out).parent.mkdir(parents=True, exist_ok=True)
    Path(a.out).write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    print("→", a.out)
    _finish(conn, a.apply, n)


def title_key(t: str | None) -> str:
    """Exact-match key for a Bangla or Latin title: NFC, nukta forms folded, tags, punctuation, spaces and
    joiners dropped. Same script only; a title in another script is never matched by this key."""
    import unicodedata
    from .text import strip_title_tags
    t = unicodedata.normalize("NFC", strip_title_tags(t) or "")
    t = t.replace("য়", "য়").replace("ড়", "ড়").replace("ঢ়", "ঢ়").translate(BN_DIGITS).lower()
    # \W takes Bangla vowel signs and hasanta for punctuation (রাশা = রাশি): the block is kept whole, joiners go
    return re.sub(r"[^\w\u0980-\u09fe]+|_+|\u09f7", "", t)


AUTHORSHIP_SQL = """
SELECT k.id, k.entity_id::text, k.value->>'title', k.source_id, k.quote, array_agg(DISTINCT c.value)
FROM ref.claim k JOIN ref.source s ON s.id = k.source_id
JOIN ref.external c ON c.entity_id = k.entity_id AND c.scheme = 'catalog_person'
WHERE k.prop = 'notable_work' AND k.revoked_at IS NULL AND k.value ? 'title'
GROUP BY 1, 2, 3, 4, 5
"""


def cmd_authorship(conn, a):
    """Named books (readers' notable_work titles) against catalog works and their credited authors.
    Title key + the same person credited = a registry work with an author claim (title and author evidence,
    docs/catalog/people.md). Same title credited only to others, or no such title: reported, never acted on."""
    tag = a.tag
    works_of: dict[str, list] = defaultdict(list)    # person id → [(work id, title)]
    works: dict[str, list] = defaultdict(list)       # title key → [(work id, title, [person ids], qid)]
    for wid, title, pids, qid in conn.execute(
            """SELECT w.id::text, w.title, array_agg(DISTINCT wa.person_id::text) FILTER (WHERE wa.main),
                      min(i.value)
               FROM catalog.work w LEFT JOIN serving.work_author wa ON wa.work_id = w.id
               LEFT JOIN catalog.identifier i ON i.entity_type = 'work' AND i.entity_id = w.id AND i.scheme = 'wikidata'
               WHERE w.visibility = 'listed' GROUP BY 1, 2"""):
        k = title_key(title)
        if len(k) >= 2:
            works[k].append((wid, title, pids or [], qid))
        for p in pids or ():
            works_of[p].append((wid, title))
    from .text import names_compatible, title_phon_keys
    names_of: dict[str, list] = {}
    n = Counter()
    out = {k: [] for k in ("confirmed", "confirmed_variant", "same_person_candidate", "wrong_credit_candidate",
                           "common_title", "missing")}
    for cid, eid, title, src, quote, cpids in conn.execute(AUTHORSHIP_SQL).fetchall():
        k = title_key(title)
        hits = works.get(k, [])
        mine = [h for h in hits if set(h[2]) & set(cpids)]
        if mine:
            n["confirmed"] += 1
            for wid, wtitle, _p, qid in mine:
                # catalog ids change with each build (link drops them): a work with no Wikidata item is keyed
                # by its registry author and title key, and its catalog id is (re)attached on every run
                wk, new = (_entity(conn, "work", "wikidata", qid, tag, wtitle) if qid
                           else _entity(conn, "work", "author_title", f"{eid}:{k}", tag, wtitle))
                n["work entities new"] += new
                conn.execute("""INSERT INTO ref.external (entity_id, scheme, value, added_by)
                                VALUES (%s, 'catalog_work', %s, %s) ON CONFLICT DO NOTHING""", (wk, wid, tag))
                _claim(conn, wk, "title_bn", title, src, tag, locator="intro", quote=quote)
                n["author claims"] += _claim(conn, wk, "author", eid, src, tag, locator="intro", quote=quote)
            out["confirmed"].append([title, len(mine)])
        else:
            who = names_of.get(eid) or names_of.setdefault(eid, [r[0] for r in conn.execute(
                """SELECT DISTINCT value->>0 FROM (SELECT to_jsonb(ARRAY[value #>> '{}']) AS value FROM ref.claim
                   WHERE entity_id = %s AND prop IN ('name_bn', 'name_en', 'alias', 'pen_name') AND revoked_at IS NULL) x""",
                (eid,))])
            label = who[0] if who else eid
            # the person's own catalog works, by sound: a spelling variant of the same book
            pk = set(title_phon_keys(title))
            own = [(wid, t) for p in cpids for wid, t in works_of.get(p, ())
                   if pk and pk & set(title_phon_keys(t))]
            if own:
                n["confirmed_variant"] += 1
                out["confirmed_variant"].append({"person": label, "title": title, "catalog": [r[1] for r in own]})
            elif hits:
                others = conn.execute(
                    """SELECT DISTINCT p.id::text, coalesce(p.name_bn, p.name_rom), p.name_rom, p.wikidata_qid
                       FROM catalog.person p WHERE p.id = ANY(%s::uuid[])""",
                    ([p for h in hits for p in h[2]],)).fetchall()
                same = [o for o in others if not o[3] and any(
                    names_compatible(w, o[1]) or (o[2] and names_compatible(w, o[2])) for w in who)]
                if same:
                    kind = "same_person_candidate"
                elif len(hits) == 1 and len(others) == 1:
                    kind = "wrong_credit_candidate"
                else:
                    kind = "common_title"
                n[kind] += 1
                out[kind].append({"person": label, "person_catalog_ids": cpids, "title": title, "quote": quote,
                                  "catalog_works": [h[0] for h in hits],
                                  "catalog_authors": [{"id": o[0], "name": o[1], "qid": o[3]} for o in others]})
            else:
                n["missing"] += 1
                out["missing"].append({"person": label, "title": title})
    Path(a.out).parent.mkdir(parents=True, exist_ok=True)
    Path(a.out).write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print("→", a.out)
    _finish(conn, a.apply, n)


def shown_name_unknown(conn) -> list:
    """Linked people whose shown Bangla name fits none of the registry's Bangla names, loosely, while the registry
    has a confirmed or corroborated Bangla name: a wrong link, or a shown name no source uses."""
    from .text import names_compatible
    rows = conn.execute(
        """SELECT p.id::text, p.name_bn, p.wikidata_qid, s.entity_id::text,
                  array_agg(DISTINCT s.value #>> '{}') FILTER (WHERE s.status IN ('confirmed', 'corroborated')),
                  array_agg(DISTINCT s.value #>> '{}')
           FROM catalog.person p
           JOIN ref.external x ON x.scheme = 'catalog_person' AND x.value = p.id::text
           JOIN ref.claim_status s ON s.entity_id = x.entity_id AND s.prop IN ('name_bn', 'alias', 'pen_name')
           WHERE p.name_bn IS NOT NULL
           GROUP BY 1, 2, 3, 4""").fetchall()
    out = []
    for pid, shown, qid, eid, strong, every in rows:
        if not strong:
            continue
        if any(title_key(shown) == title_key(v) or names_compatible(shown, v, loose=True) for v in every if v):
            continue
        out.append([shown, qid, pid, strong])
    return out


def cmd_verify(conn, a):
    out = Path(a.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    report = {}
    for name, sql in VERIFY_SQL.items():
        report[name] = [list(r) for r in conn.execute(sql).fetchall()]
        print(f"{name}: {len(report[name])}")
    report["shown_name_unknown"] = shown_name_unknown(conn)
    print(f"shown_name_unknown: {len(report['shown_name_unknown'])}")
    out.write_text(json.dumps(report, ensure_ascii=False, indent=1, default=str), encoding="utf-8")
    print("→", out)


def cmd_revoke(conn, a):
    r = conn.execute("UPDATE ref.claim SET revoked_at = now() WHERE tag = %s AND revoked_at IS NULL", (a.tag,))
    conn.commit()
    print(f"revoked {r.rowcount} claims tagged {a.tag}")


def cmd_stats(conn, _a):
    for q in ("SELECT kind, count(*) FROM ref.entity WHERE retired_at IS NULL GROUP BY 1 ORDER BY 1",
              "SELECT origin, grp, count(*) FROM ref.source GROUP BY 1, 2 ORDER BY 1",
              "SELECT prop, count(*) FROM ref.claim WHERE revoked_at IS NULL GROUP BY 1 ORDER BY 1",
              "SELECT prop, status, count(*) FROM ref.claim_status GROUP BY 1, 2 ORDER BY 1, 2"):
        print("\n".join("  " + " · ".join(map(str, r)) for r in conn.execute(q)))
        print()


def _finish(conn, apply: bool, n: Counter):
    print(json.dumps(dict(n), ensure_ascii=False))
    if apply:
        conn.commit()
        print("applied")
    else:
        conn.rollback()
        print("dry run (pass --apply to store)")


def main(argv=None, conn=None):
    ap = argparse.ArgumentParser(prog="boio_catalog ref")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("init")
    s = sub.add_parser("seed"); s.add_argument("--apply", action="store_true"); s.add_argument("--tag", default="1")
    sub.add_parser("link")
    s = sub.add_parser("extract-export"); s.add_argument("--out", required=True); s.add_argument("--n", type=int, default=400)
    s.add_argument("--batch", type=int, default=50); s.add_argument("--offset", type=int, default=0)
    s.add_argument("--chars", type=int, default=2500)
    s = sub.add_parser("extract-load"); s.add_argument("--out", required=True); s.add_argument("--tag", required=True)
    s.add_argument("--apply", action="store_true")
    s = sub.add_parser("verify"); s.add_argument("--out", default=str(DATA_DIR / "ref" / "verify.json"))
    s = sub.add_parser("revoke"); s.add_argument("--tag", required=True)
    s = sub.add_parser("review")
    s.add_argument("--verify", default=str(DATA_DIR / "ref" / "verify.json"))
    s.add_argument("--authorship", default=str(DATA_DIR / "ref" / "authorship.json"))
    s.add_argument("--out", default=str(DATA_DIR / "ref" / "REVIEW.md"))
    s = sub.add_parser("fetch-winners"); s.add_argument("--apply", action="store_true")
    s = sub.add_parser("credit-names"); s.add_argument("--tag", default="credit:1")
    s.add_argument("--apply", action="store_true")
    s = sub.add_parser("life-dates"); s.add_argument("--tag", default="life:1"); s.add_argument("--apply", action="store_true")
    s.add_argument("--out", default=str(DATA_DIR / "ref" / "life-dates.json"))
    s = sub.add_parser("authorship"); s.add_argument("--tag", default="authorship:1")
    s.add_argument("--apply", action="store_true")
    s.add_argument("--out", default=str(DATA_DIR / "ref" / "authorship.json"))
    sub.add_parser("stats")
    s = sub.add_parser("books"); s.add_argument("--apply", action="store_true")
    s = sub.add_parser("books-export"); s.add_argument("--out", required=True); s.add_argument("--n", type=int, default=500)
    s.add_argument("--batch", type=int, default=100)
    s = sub.add_parser("books-load"); s.add_argument("--out", required=True); s.add_argument("--round", required=True)
    s.add_argument("--apply", action="store_true")
    sub.add_parser("books-stats")
    from . import ref_booklists as rl
    rl.add_parser(sub)
    a = ap.parse_args(argv)
    conn = conn or connect()
    if a.cmd == "link" or getattr(a, "apply", False):
        writing(conn, f"ref {a.cmd}")
    from . import ref_books as rb
    {"books": rb.cmd_books, "books-export": rb.cmd_books_export, "books-load": rb.cmd_books_load,
     "books-stats": rb.cmd_books_stats, "booklists": rl.cmd_booklists, "init": cmd_init, "seed": cmd_seed, "link": cmd_link, "extract-export": cmd_extract_export,
     "extract-load": cmd_extract_load, "verify": cmd_verify, "authorship": cmd_authorship, "credit-names": cmd_credit_names, "life-dates": cmd_life_dates, "fetch-winners": cmd_fetch_winners, "review": cmd_review, "revoke": cmd_revoke, "stats": cmd_stats}[a.cmd](conn, a)


if __name__ == "__main__":
    sys.exit(main())
