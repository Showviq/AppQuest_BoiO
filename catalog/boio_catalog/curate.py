"""Continuous curation: tools an AI curator (or a person) drives to review the catalog.

    python -m boio_catalog curate <command> ...      (JSON out; playbook: internal/catalog-curation/README.md)

  run start --mode notes|queue|probe|rules|mixed     open a catalog.curation_run → {"run_id"}
  run finish <id> --journal <path>                   close it, store counts per action
  notes [--limit N]                                  open staff notes + reader reports, with evidence
  queue --kind K [--n 25] [--seed S]                 a batch of open review items, with evidence
  probe --top N | --title "…" | --author "…"         neighbourhood of popular works not yet audited
  show --work ID | --person ID | --publisher ID      evidence for one entity
  apply <decisions.jsonl> --run ID [--dry-run]       write decisions (identical to the admin UI)
  revoke --run ID | --action ID                      undo
  report [--since YYYY-MM-DD]                        what was done, what is left

Writes mirror src/server/catalog/review.ts (decideReview / decideSuggestion / decideOwnerEdit,
setField, revertOverride, undoEffects) row for row, with decided_by 'ai-curator', so the admin
panel shows and can undo them; plus catalog.curation_action / curation_audit (sql/006). Direct
actions (no queue item: merges found by probe …) write catalog.decision with source
'curation:<action id>'. `desk intake` carries the answers into the core; field overrides are
also applied to catalog.* at once, as in the app. Direct corrections go to `desk apply`.

apply input, one JSON object per line (the same lines as desk.py):
  {"action": "decide", "ref": "review:123", "verdict": "approve|reject|skip|open",
   "choice": "<work uuid|QID>", "field": "...", "value": ..., "reason": "...", "confidence": "high", "pattern": "..."}
  {"action": "merge_work", "from": W1, "into": W2, ...}   not_same_work {a, b}
  {"action": "same_person" | "not_same_person" | "same_publisher" | "not_same_publisher", "a": ID, "b": ID}
  {"action": "translator_credit", "work": S, "into": T [, "people": [ids]]}   drop_credit {work, person, role}
  {"action": "about_person", "work": W, "person": P}       a book about P by others (a memorial volume): "About them" on P's page
  {"action": "work_relation", "work": A, "original": O, "detail": "..."}
  {"action": "work_wikidata", "work": W, "qid": Q}         person_wikidata {person, qid}
  {"action": "not_work_wikidata", "work": W, "qid": Q}     a wrong item (another work of that name): never
      matched again; at once its identifier, Wikipedia text and facts leave the work
  {"action": "cover_block", "work": W, "url": U}           a confirmed wrong cover: never stored again
  {"action": "patch", "source": "rokomari", "source_id": "123", "op": "set|drop", "field": "title", "value": ...}
      one correction to one source record (clean.patch; `clean show <source> <id>` shows the fields)
  {"action": "split_person", "person": P, "works": [W, ...], "label": "poet"}
  {"action": "split_edition", "work": W, "editions": [E | "rokomari:174128" | "OL5400053M", ...], "into": W2 (optional)}
      editions that are another book: one new work together, or part of W2
      two people under one name: every record of those works crediting P gets a clean.patch `tag`, and those
      credits become a person of their own, kept apart from P (`curate person-groups --person P`
      gathers the evidence). Give the new person a Wikidata item afterwards with person_wikidata, if any.
drop_credit / cover_block (and approving wrong_author / wrong_cover) write clean.patch rows on the
source records that carry the credit or cover (tag = this action's source), and a decision only
when no record can be traced (docs/catalog/overview.md).
  {"action": "series_add" | "series_drop", "series": S, "work": W [, "pos": 5]}   same_series {series, into}
  {"action": "holds", "work": W, "items": [{"title": "…", "work": W2 or null}, …]}   all a collection holds, in order
  {"action": "series_name", "series": S, "title": "…"}     series_kind {series, kind: story|set|parts|list}
      applied when the series are computed (`series`, `build`; series.series_fixes)
  {"action": "set", "entity_type": "work", "id": ID, "field": "visibility", "value": "hidden"}
  {"action": "audited_ok", "entity_type": "work", "id": ID}
  {"action": "rule_change" | "note", "reason": "...", "pattern": "..."}
Every line: "reason" (one line) and "confidence" (high|medium|low); optional "pattern",
"ref" (a suggestion/review item this direct action belongs to; stored, not used as source),
"audit": [[type, id], ...] extra entities to mark audited.
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import random
import re
import sys
import time
from collections import Counter, defaultdict
from pathlib import Path

import psycopg
from psycopg.rows import dict_row

from . import clean
from .db import DATA_DIR, connect, has_core

ACTOR = "ai-curator"
CONFIDENCE = ("high", "medium", "low")
UUID_RE = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", re.I)
QID_RE = re.compile(r"^Q\d{1,12}$")
TYPES = ("work", "person", "publisher", "edition")
TABLE = {"work": "catalog.work", "edition": "catalog.edition", "person": "catalog.person", "publisher": "catalog.publisher"}
# review.ts COLUMNS (+ work.kind and title_rom: build OVERRIDABLE accepts them)
COLUMNS = {
    "work": {"title", "subtitle", "first_year", "series", "series_pos", "visibility", "description", "contents", "kind",
             "orig_lang", "orig_title", "title_rom"},
    "person": {"name_bn", "name_rom", "born", "died", "wikidata_qid"},
    # publisher profile (sql/009_publisher_profile.sql) and an edition's publisher (build OVERRIDABLE; no UI form yet)
    "publisher": {"name_bn", "name_en", "kind", "country", "city", "distributor", "website", "visibility"},
    "edition": {"publisher_id"},
}
FIX_FIELDS = {  # src/lib/catalog-review.ts: what a report's approval may set
    "work": ["title", "subtitle", "first_year", "series", "series_pos", "visibility"],
    "person": ["name_bn", "name_rom", "born", "died"],
    "publisher": ["name_bn", "name_en"],
}
INTS = {"first_year", "born", "died"}
KINDS = ("single", "collection", "part")
DIRECT = {"merge_work", "not_same_work", "same_person", "not_same_person", "same_publisher", "not_same_publisher",
          "translator_credit", "drop_credit", "about_person", "cover_block", "work_relation", "work_wikidata", "not_work_wikidata", "person_wikidata", "set",
          "hide", "unlist", "set_kind", "audited_ok", "rule_change", "note", "patch", "split_person", "split_edition",
          "series_add", "series_drop", "series_name", "series_kind", "same_series", "holds"}

# Confidence policy (playbook): which effects each confidence may have. Effects not listed under
# medium/low need high. Medium = reversible and low impact (blocks a merge, leaves things apart).
MEDIUM_OK = {"reject", "keep_apart", "not_same_person", "not_same_publisher", "not_same_work", "unlist",
             "set_kind", "accept", "note_resolved", "audited_ok", "owner_ok", "skip", "leave_open", "note", "rule_change"}
LOW_OK = {"skip", "leave_open", "note", "rule_change"}

# Review queue kinds: what approve / reject mean (labels from review.ts), for the driver.
VERDICTS = {
    "person_link": ("same person → same_person decision", "different people → not_same_person decision"),
    "publisher_link": ("same publisher → same_publisher", "different publishers → not_same_publisher"),
    "isbn_conflict": ("keep apart (no decision: build already splits)", "same book → isbn_same_edition"),
    "translator_author": ("translator · join work (choice = target work id, people = the credited person ids who are really "
                          "translators, or \"all\") → translator_credit", "really the author (no decision)"),
    "person_dup": ("same person → same_person (as person_link)", "different people → not_same_person"),
    "publisher_dup": ("same publisher → same_publisher (as publisher_link)", "different publishers → not_same_publisher"),
    "person_split": ("several people: record only; add not_same_person lines for the spellings that differ", "one person (record only)"),
    "work_relation": ("adaptation of (choice = original work id) → work_relation", "none of these (no decision)"),
    "wikidata_match": ("this item (choice = QID) → work_wikidata", "none (no decision)"),
    "person_wikidata": ("this item (choice = QID) → person_wikidata + override", "none (no decision)"),
}


class CurateError(Exception):
    pass


# ───────────────────────── small helpers ─────────────────────────


def q(conn, sql: str, params=()) -> list[dict]:
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(sql, params if params else None)
        return cur.fetchall() if cur.description else []


def q1(conn, sql: str, params=()) -> dict | None:
    r = q(conn, sql, params)
    return r[0] if r else None


def is_uuid(s) -> bool:
    return isinstance(s, str) and bool(UUID_RE.match(s))


def jdump(obj, out: str | None = None) -> None:
    s = json.dumps(obj, ensure_ascii=False, indent=1, default=str)
    if out:
        Path(out).parent.mkdir(parents=True, exist_ok=True)
        Path(out).write_text(s, encoding="utf-8")
        print(json.dumps({"written": out, "bytes": len(s.encode())}))
    else:
        print(s)


def pair_keys(dedupe: str) -> list[str]:
    """review.ts pairKeys: "kind:a|b" → [a, b]."""
    rest = dedupe[dedupe.index(":") + 1:] if ":" in dedupe else dedupe
    i = rest.find("|")
    return [rest] if i < 0 else [rest[:i], rest[i + 1:]]


def isbn_dedupe(dedupe: str) -> tuple[str, str, str]:
    """isbn_conflict dedupe "isbn:<isbn>:<source>:<source_id>" → (isbn, source, source_id)."""
    _, isbn, source, *rest = dedupe.split(":")
    return isbn, source, ":".join(rest)


_BN_DIGITS = str.maketrans("০১২৩৪৫৬৭৮৯", "0123456789")
_BN_ORD = {"প্রথম": "1", "দ্বিতীয়": "2", "তৃতীয়": "3", "চতুর্থ": "4", "পঞ্চম": "5", "ষষ্ঠ": "6", "সপ্তম": "7",
           "অষ্টম": "8", "নবম": "9", "দশম": "10"}


def title_numbers(title: str | None) -> set[str]:
    """Numbers in a title (Bangla digits and ordinal words folded): volume/part tells."""
    t = (title or "").translate(_BN_DIGITS)
    out = {n.lstrip("0") or "0" for n in re.findall(r"\d+", t) if int(n) < 1000}   # years are not volume numbers
    out |= {v for k, v in _BN_ORD.items() if k in t}
    return out


_BUNDLE = re.compile(r"(\s\+\s|একত্রে|সেট\b|বক্স|combo|কম্বো|bundle|বান্ডেল|প্যাকেজ|\bset\b|\bbox\b|"
                     r"\d+\s*(?:টি|খানা)\s*বই|\d+\s*books?\b|\bও\b.*\bও\b)", re.I)
_NOT_BOOK = re.compile(r"\b(sticker|stickers|mug|t-?shirt|keychain|key ring|pen|pencil|poster|calendar|toy|puzzle|"
                       r"bag|laptop|mouse pad|notebook|খাতা|স্টিকার|ক্যালেন্ডার|পোস্টার|খেলনা)\b", re.I)


def _text():
    """Rule helpers from text.py (owned by the rules agent): imported lazily, failures tolerated."""
    from . import text as T
    return T


def names_close(a: str | None, b: str | None) -> bool:
    try:
        return bool(a and b and _text().names_compatible(a, b))
    except Exception:
        return False


def name_keys(a: str | None) -> list[str]:
    try:
        return _text().name_keys(a)
    except Exception:
        return []


def phon_keys(t: str | None) -> list[str]:
    try:
        return _text().title_phon_keys(t)
    except Exception:
        return []


def rom_close(a, b) -> bool:
    try:
        return _text().title_rom_close(a, b)
    except Exception:
        return False


def is_latin(t: str | None) -> bool:
    return bool(t) and bool(re.search(r"[A-Za-z]", t)) and not re.search(r"[ঀ-৿]", t)


# ───────────────────────── ids ─────────────────────────


def follow(conn, ids) -> dict[str, str]:
    """ids → current ids through catalog.redirect (chains followed)."""
    ids = [i for i in {str(x) for x in ids if x} if is_uuid(i)]
    out = {i: i for i in ids}
    cur = set(ids)
    for _ in range(6):
        if not cur:
            break
        rows = q(conn, "SELECT old_id::text a, new_id::text b FROM catalog.redirect WHERE old_id = ANY(%s::uuid[])", (sorted(cur),))
        m = {r["a"]: r["b"] for r in rows if r["a"] != r["b"]}
        if not m:
            break
        for k, v in out.items():
            if v in m:
                out[k] = m[v]
        cur = set(m.values())
    return out


def fw(conn, i) -> str | None:
    return follow(conn, [i]).get(str(i)) if i else None


def key_ids(conn, etype: str, keys: list[str]) -> dict[str, str]:
    """review.ts keyIds: key_map natural keys → current ids."""
    if not keys:
        return {}
    rows = q(conn, """SELECT k.natural_key k, coalesce(r.new_id, k.id)::text id FROM catalog.key_map k
                      LEFT JOIN catalog.redirect r ON r.old_id = k.id WHERE k.entity_type = %s AND k.natural_key = ANY(%s)""",
             (etype, keys))
    return {r["k"]: r["id"] for r in rows}


def exists(conn, etype: str, i: str | None) -> bool:
    return bool(i) and is_uuid(i) and bool(q1(conn, f"SELECT 1 x FROM {TABLE[etype]} WHERE id = %s", (i,)))


# ───────────────────────── evidence: cards ─────────────────────────


def raw_summary(source: str, d: dict) -> dict:
    """The facts a reviewer needs from one raw source record."""
    d = d or {}
    if source == "nanl":
        return {k: d.get(f) for k, f in (("title", "Book Name (BN)"), ("title_en", "Book Name (EN)"), ("author", "Author"),
                                          ("translator", "Translator"), ("publisher", "Publisher Name"), ("year", "Year"),
                                          ("isbn", "ISBN"), ("price", "Price")) if d.get(f)}
    if source == "rokomari":
        sp = d.get("spec") or {}
        out = {"title": d.get("name"), "category": d.get("category")}
        for k in ("Author", "Translator", "Editor", "Publisher", "ISBN", "Edition", "Number of Pages", "Language", "Country"):
            if sp.get(k):
                out[k.lower().replace("number of ", "")] = sp[k]
        return {k: v for k, v in out.items() if v}
    if source == "ol_edition":
        out = {k: d.get(k) for k in ("title", "subtitle", "by_statement", "publishers", "publish_date", "isbn_13", "isbn_10",
                                     "number_of_pages") if d.get(k)}
        if d.get("languages"):
            out["languages"] = [x.get("key", "").rsplit("/", 1)[-1] for x in d["languages"]]
        if d.get("works"):
            out["works"] = [x.get("key") for x in d["works"]]
        return out
    out = {}
    for k, v in list(d.items())[:10]:
        out[k] = v if isinstance(v, (int, float)) or v is None else (v if len(json.dumps(v, ensure_ascii=False)) < 200
                                                                     else json.dumps(v, ensure_ascii=False)[:200] + "…")
    return out


def raw_records(conn, srcs: list[str]) -> list[dict]:
    """key_map 'src:<source>:<id>' keys → summaries of the raw records."""
    pairs = [s.split(":", 2)[1:] for s in srcs if s.startswith("src:") and s.count(":") >= 2]
    if not pairs:
        return []
    rows = q(conn, """SELECT r.source, r.source_id, r.data FROM raw.record r
                      JOIN unnest(%s::text[], %s::text[]) x(s, i) ON r.source = x.s AND r.source_id = x.i""",
             ([p[0] for p in pairs], [p[1] for p in pairs]))
    return [{"source": r["source"], "source_id": r["source_id"], **raw_summary(r["source"], r["data"])} for r in rows]


EDITION_SQL = """
SELECT e.id::text, e.work_id::text, e.title, e.subtitle, e.lang, e.isbn13, e.pub_year, e.pages,
       e.publisher_id::text, coalesce(pb.name_bn, pb.name_en) AS publisher,
       (SELECT json_agg(json_build_object('id', p.id, 'name', coalesce(p.name_bn, p.name_rom), 'rom', p.name_rom, 'role', c.role)
                        ORDER BY c.role, c.position)
          FROM catalog.contribution c JOIN catalog.person p ON p.id = c.person_id WHERE c.edition_id = e.id) AS credits,
       (SELECT array_agg(i.value) FROM catalog.identifier i
         WHERE i.entity_type = 'edition' AND i.entity_id = e.id AND i.scheme = 'isbn_claimed') AS claimed,
       (SELECT array_agg(k.natural_key) FROM catalog.key_map k
         WHERE k.entity_type = 'edition' AND k.id = e.id AND k.natural_key LIKE 'src:%%') AS srcs
FROM catalog.edition e LEFT JOIN catalog.publisher pb ON pb.id = e.publisher_id
"""


def _ed(r: dict, raw: bool, conn=None) -> dict:
    cr = r.get("credits") or []
    out = {"id": r["id"], "work_id": r["work_id"], "title": r["title"], "subtitle": r.get("subtitle"), "lang": r.get("lang"),
           "isbn": r.get("isbn13"), "isbn_claimed": r.get("claimed"), "year": r.get("pub_year"), "pages": r.get("pages"),
           "publisher": r.get("publisher"), "publisher_id": r.get("publisher_id"),
           "authors": [f"{c['name']} [{c['id'][:8]}]" for c in cr if c["role"] == "author"],
           "translators": [f"{c['name']} [{c['id'][:8]}]" for c in cr if c["role"] == "translator"],
           "others": [f"{c['role']}: {c['name']}" for c in cr if c["role"] not in ("author", "translator")],
           "sources": r.get("srcs") or []}
    if raw and conn is not None:
        out["raw"] = raw_records(conn, out["sources"])
    return {k: v for k, v in out.items() if v not in (None, [], "")}


def editions(conn, *, work: str | None = None, ids: list[str] | None = None, isbn: str | None = None,
             limit: int = 12, raw: bool = False) -> list[dict]:
    if work:
        rows = q(conn, EDITION_SQL + " WHERE e.work_id = %s ORDER BY e.pub_year NULLS LAST, e.id LIMIT %s", (work, limit))
    elif isbn:
        rows = q(conn, EDITION_SQL + """ WHERE e.isbn13 = %s OR e.id IN (SELECT entity_id FROM catalog.identifier
                 WHERE entity_type = 'edition' AND scheme = 'isbn_claimed' AND value = %s) LIMIT %s""", (isbn, isbn, limit))
    else:
        rows = q(conn, EDITION_SQL + " WHERE e.id = ANY(%s::uuid[]) LIMIT %s", ([i for i in ids or [] if is_uuid(i)], limit))
    return [_ed(r, raw, conn) for r in rows]


def work_card(conn, wid: str, n_eds: int = 10, raw: bool = False, lite: bool = False) -> dict | None:
    wid = fw(conn, wid)
    w = q1(conn, """SELECT w.id::text, w.title, w.title_rom, w.subtitle, w.orig_lang, w.orig_title, w.first_year, w.kind,
                           w.kind_hint, w.visibility, w.series, w.series_pos, b.authors, b.contributors, b.edition_count,
                           b.popularity, b.verified, b.title_key, b.author_ids::text[] AS author_ids,
                           (SELECT slug FROM catalog.slug s WHERE s.entity_type = 'work' AND s.entity_id = w.id AND s.is_primary) slug
                    FROM catalog.work w LEFT JOIN serving.book_search b ON b.work_id = w.id WHERE w.id = %s""", (wid,))
    if not w:
        return None
    w = {k: v for k, v in w.items() if v not in (None, [], "")}
    if w.get("slug"):
        w["href"] = f"/book/{w['slug']}"
    if lite:
        eds = q(conn, """SELECT DISTINCT e.title FROM catalog.edition e WHERE e.work_id = %s LIMIT 6""", (wid,))
        w["edition_titles"] = [e["title"] for e in eds]
        tr = q(conn, """SELECT DISTINCT coalesce(p.name_bn, p.name_rom) n FROM catalog.edition e JOIN catalog.contribution c
                        ON c.edition_id = e.id JOIN catalog.person p ON p.id = c.person_id WHERE e.work_id = %s AND c.role = 'translator'
                        LIMIT 6""", (wid,))
        if tr:
            w["translators"] = [t["n"] for t in tr]
        return w
    w["editions"] = editions(conn, work=wid, limit=n_eds, raw=raw)
    ser = q(conn, """SELECT s.title, se.position, se.is_collection FROM catalog.series_entry se JOIN catalog.series s ON s.id = se.series_id
                     WHERE se.work_id = %s""", (wid,))
    if ser:
        w["series_entries"] = ser
    rel = q(conn, """SELECT r.kind, r.detail, r.related_work_id::text other, w2.title FROM catalog.work_relation r
                     JOIN catalog.work w2 ON w2.id = r.related_work_id WHERE r.work_id = %s
                     UNION ALL SELECT r.kind || ' (of this)', r.detail, r.work_id::text, w2.title FROM catalog.work_relation r
                     JOIN catalog.work w2 ON w2.id = r.work_id WHERE r.related_work_id = %s LIMIT 12""", (wid, wid))
    if rel:
        w["relations"] = rel
    dec = live_decisions(conn, [wid])
    if dec:
        w["decisions"] = dec
    au = q1(conn, "SELECT audited_at, result, run_id FROM catalog.curation_audit WHERE entity_type = 'work' AND entity_id = %s", (wid,))
    if au:
        w["audited"] = au
    return w


def person_card(conn, pid: str, lite: bool = False) -> dict | None:
    pid = fw(conn, pid)
    p = q1(conn, """SELECT p.id::text, p.name_bn, p.name_rom, p.born, p.died, p.wikidata_qid,
                           (SELECT slug FROM catalog.slug s WHERE s.entity_type = 'person' AND s.entity_id = p.id AND s.is_primary) slug
                    FROM catalog.person p WHERE p.id = %s""", (pid,))
    if not p:
        return None
    p = {k: v for k, v in p.items() if v is not None}
    p["name_keys"] = name_keys(p.get("name_bn") or p.get("name_rom"))
    p["roles"] = {r["role"]: r["n"] for r in q(conn, """SELECT c.role, count(DISTINCT e.work_id)::int n FROM catalog.contribution c
                     JOIN catalog.edition e ON e.id = c.edition_id WHERE c.person_id = %s GROUP BY c.role""", (pid,))}
    p["top_works"] = [f"{r['title']} ({r['role']}, {r['n']} ed.) [{r['id'][:8]}]" for r in q(conn, """
        SELECT w.id::text, w.title, c.role, count(*)::int n FROM catalog.contribution c JOIN catalog.edition e ON e.id = c.edition_id
        JOIN catalog.work w ON w.id = e.work_id WHERE c.person_id = %s GROUP BY 1, 2, 3 ORDER BY 4 DESC, 2 LIMIT %s""",
        (pid, 5 if lite else 10))]
    if not lite:
        p["aliases"] = [r["text"] for r in q(conn, "SELECT text FROM catalog.alias WHERE entity_type = 'person' AND entity_id = %s LIMIT 15", (pid,))]
        p["name_nodes"] = [r["natural_key"] for r in q(conn, "SELECT natural_key FROM catalog.key_map WHERE entity_type = 'person' AND id = %s LIMIT 15", (pid,))]
        dec = live_decisions(conn, [pid])
        if dec:
            p["decisions"] = dec
    if p.get("slug"):
        p["href"] = f"/author/{p['slug']}"
    return p


def publisher_card(conn, pid: str, lite: bool = False) -> dict | None:
    pid = fw(conn, pid)
    p = q1(conn, """SELECT p.id::text, p.name_bn, p.name_en, (SELECT count(*)::int FROM catalog.edition e WHERE e.publisher_id = p.id) eds,
                           (SELECT slug FROM catalog.slug s WHERE s.entity_type = 'publisher' AND s.entity_id = p.id AND s.is_primary) slug
                    FROM catalog.publisher p WHERE p.id = %s""", (pid,))
    if not p:
        return None
    p = {k: v for k, v in p.items() if v is not None}
    p["sample_titles"] = [r["title"] for r in q(conn, """SELECT DISTINCT w.title FROM catalog.edition e JOIN catalog.work w ON w.id = e.work_id
                                                         WHERE e.publisher_id = %s LIMIT %s""", (pid, 5 if lite else 10))]
    if not lite:
        p["aliases"] = [r["text"] for r in q(conn, "SELECT text FROM catalog.alias WHERE entity_type = 'publisher' AND entity_id = %s LIMIT 15", (pid,))]
        dec = live_decisions(conn, [pid])
        if dec:
            p["decisions"] = dec
    if p.get("slug"):
        p["href"] = f"/publisher/{p['slug']}"
    return p


def card(conn, etype: str, i: str, **kw) -> dict | None:
    if etype == "work":
        return work_card(conn, i, **kw)
    if etype == "person":
        return person_card(conn, i, lite=kw.get("lite", False))
    if etype == "publisher":
        return publisher_card(conn, i, lite=kw.get("lite", False))
    if etype == "edition":
        e = editions(conn, ids=[i], raw=True)
        return e[0] if e else None
    if etype == "series":
        return series_card(conn, i)
    return None


def series_card(conn, sid: str) -> dict | None:
    s = q1(conn, "SELECT id::text, title, title_rom FROM catalog.series WHERE id = %s", (sid,))
    if not s:
        return None
    s["entries"] = [f"{r['position'] or '—'}{' (collection)' if r['is_collection'] else ''}: {r['title']} — {r['authors'] or '?'} "
                    f"[{r['id'][:8]}]" for r in q(conn, """
        SELECT se.position, se.is_collection, w.id::text, w.title, b.authors FROM catalog.series_entry se
        JOIN catalog.work w ON w.id = se.work_id LEFT JOIN serving.book_search b ON b.work_id = w.id
        WHERE se.series_id = %s ORDER BY se.sort_key NULLS LAST, w.title LIMIT 80""", (sid,))]
    return s


def live_decisions(conn, ids: list[str]) -> list[dict]:
    return [{k: v for k, v in r.items() if v not in (None, {}, "")} for r in q(conn, """
        SELECT id, kind, subject_id::text subject, object_id::text object, data, source, decided_by, note FROM catalog.decision
        WHERE revoked_at IS NULL AND (subject_id = ANY(%s::uuid[]) OR object_id = ANY(%s::uuid[])) ORDER BY id LIMIT 20""", (ids, ids))]


# ───────────────────────── evidence: neighbourhoods ─────────────────────────

_PHON: dict | None = None


def phon_index(conn) -> dict:
    """Phonetic title key → {work id: has a Latin title}, over every edition title. Cached in
    .data/catalog/curation/phon_index.json, rebuilt when the editions' work ids change (a build)."""
    global _PHON
    if _PHON is not None:
        return _PHON
    sig = q1(conn, "SELECT count(*) n, sum(hashtext(work_id::text))::text h FROM catalog.edition")
    sig = f"{sig['n']}:{sig['h']}"
    path = DATA_DIR / "curation" / "phon_index.json"
    if path.exists():
        try:
            cached = json.loads(path.read_text(encoding="utf-8"))
            if cached.get("sig") == sig:
                _PHON = cached["idx"]
                return _PHON
        except Exception:
            pass
    t = time.monotonic()
    idx: dict = defaultdict(dict)
    with conn.transaction(), conn.cursor(name="phon") as cur:
        cur.itersize = 20000
        cur.execute("SELECT work_id::text, title FROM catalog.edition UNION SELECT id::text, title_rom FROM catalog.work WHERE title_rom IS NOT NULL")
        for wid, title in cur:
            lat = is_latin(title)
            for k in phon_keys(title):
                idx[k][wid] = idx[k].get(wid, False) or lat
    _PHON = dict(idx)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({"sig": sig, "idx": _PHON}, ensure_ascii=False), encoding="utf-8")
    print(f"phon index: {len(_PHON)} keys in {time.monotonic() - t:.0f}s", file=sys.stderr)
    return _PHON


def _signals(t_main: str, t_titles: set, t_keys: set, t_authors: dict, t_phon: dict, c: dict, c_titles: set, c_authors: dict, idx_hit: bool) -> dict:
    """Title + author evidence between a target work and a candidate (docs/catalog/matching.md: both kinds needed)."""
    s = {}
    if c.get("title_key") and c["title_key"] in t_keys:
        s["same_title_key"] = True
    if idx_hit:
        s["phonetic_title"] = True
    if any(rom_close(a, b) for a in t_titles for b in c_titles):
        s["romanized_close"] = True
    if c.get("sim") is not None:
        s["title_similarity"] = round(float(c["sim"]), 2)
    if c.get("rsim"):
        s["rom_similarity"] = round(float(c["rsim"]), 2)
    shared = set(t_authors) & set(c_authors)
    if shared:
        s["shared_author"] = [t_authors[x] for x in shared][:3]
    else:
        comp = [f"{t_authors[a]} ~ {c_authors[b]}" for a in t_authors for b in c_authors if names_close(t_authors[a], c_authors[b])]
        if comp:
            s["compatible_author"] = comp[:3]
    tn, cn = title_numbers(t_main), title_numbers(c.get("title"))
    if tn != cn:
        s["different_numbers"] = [sorted(tn), sorted(cn)]
    if (c.get("kind") or "single") != "single":
        s["kind"] = c.get("kind")
    try:
        T = _text()
        ad = [T.adaptation(x) for x in c_titles] + [T.adaptation(x) for x in t_titles]
        if any(ad):
            s["adaptation"] = True
    except Exception:
        pass
    return s


def classify(s: dict) -> str:
    ts = s.get("title_similarity", 0)
    title_ev = s.get("same_title_key") or s.get("phonetic_title") or ts >= 0.8 or s.get("rom_similarity", 0) >= 0.9 \
        or (s.get("romanized_close") and ts >= 0.5)
    author_ev = s.get("shared_author") or s.get("compatible_author")
    if s.get("different_numbers") or s.get("adaptation") or s.get("kind"):
        return "related"           # volumes, adaptations, collections: never a plain merge
    if title_ev and author_ev:
        return "likely_duplicate"
    if title_ev:
        return "same_title_other_author"
    if author_ev and s.get("title_similarity", 0) >= 0.5:
        return "similar_title_same_author"
    return "weak"


CLASS_ORDER = {"likely_duplicate": 0, "same_title_other_author": 1, "similar_title_same_author": 2, "related": 3, "weak": 4}


def _authors_of(conn, wid: str) -> dict:
    return {r["id"]: r["n"] for r in q(conn, """SELECT DISTINCT p.id::text id, coalesce(p.name_bn, p.name_rom) n FROM catalog.edition e
                    JOIN catalog.contribution c ON c.edition_id = e.id JOIN catalog.person p ON p.id = c.person_id
                    WHERE e.work_id = %s AND c.role = 'author'""", (wid,))}


def neighbourhood(conn, wid: str, limit: int = 12, use_phon: bool = True) -> dict:
    """Candidate duplicates and related works around one work, each with its evidence."""
    w = work_card(conn, wid, n_eds=8)
    if not w:
        return {"error": f"work {wid} not found"}
    wid = w["id"]
    t_titles = {e["title"] for e in w.get("editions", [])} | {w["title"]} | ({w["title_rom"]} if w.get("title_rom") else set())
    t_keys = {r["k"] for r in q(conn, "SELECT DISTINCT catalog.title_key(t) k FROM unnest(%s::text[]) t", (sorted(t_titles),)) if r["k"]}
    t_authors = _authors_of(conn, wid)
    t_phon = {k: is_latin(t) for t in t_titles for k in phon_keys(t)}
    cands: dict[str, dict] = {}

    def add(rows, src):
        for r in rows:
            if r["work_id"] != wid:
                c = cands.setdefault(r["work_id"], dict(r, found_by=[]))
                c["found_by"].append(src)
                if r.get("rsim") and float(r["rsim"]) > float(c.get("rsim") or 0):
                    c["rsim"] = r["rsim"]

    base = "SELECT work_id::text, title, title_key, kind_hint, edition_count, popularity, visibility"
    add(q(conn, base + " FROM serving.book_search WHERE title_key = ANY(%s) LIMIT 40", (sorted(t_keys),)), "title_key")
    add(q(conn, base + """, similarity(title_norm, catalog.norm(%s)) sim FROM serving.book_search
                          WHERE title_norm %% catalog.norm(%s) ORDER BY sim DESC LIMIT 25""", (w["title"], w["title"])), "trigram")
    if w.get("title_rom"):
        add(q(conn, base + """, similarity(rom_norm, catalog.norm(%s)) rsim FROM serving.book_search
                              WHERE rom_norm %% catalog.norm(%s) ORDER BY rsim DESC LIMIT 15""", (w["title_rom"], w["title_rom"])), "trigram_rom")
    if t_authors:
        add(q(conn, base + """, similarity(title_norm, catalog.norm(%s)) sim FROM serving.book_search
                              WHERE author_ids && %s::uuid[] AND similarity(title_norm, catalog.norm(%s)) >= 0.35
                              ORDER BY sim DESC LIMIT 25""", (w["title"], list(t_authors), w["title"])), "same_author")
    if use_phon and t_phon:
        idx = phon_index(conn)
        hits = set()
        for k, lat in t_phon.items():
            for cw, clat in idx.get(k, {}).items():
                if cw != wid and (lat or clat):
                    hits.add(cw)
        if hits and len(hits) <= 60:
            add(q(conn, base + " FROM serving.book_search WHERE work_id = ANY(%s::uuid[])", (sorted(hits),)), "phonetic")
    else:
        hits = set()
    # kinds of candidates, and every candidate's display-title similarity to this title
    kinds = {r["id"]: r["kind"] for r in q(conn, "SELECT id::text, kind FROM catalog.work WHERE id = ANY(%s::uuid[])", (list(cands),))}
    for r in q(conn, """SELECT b.work_id::text id, similarity(b.title_norm, catalog.norm(%s)) sim FROM serving.book_search b
                        WHERE b.work_id = ANY(%s::uuid[])""", (w["title"], list(cands))):
        cands[r["id"]]["sim"] = r["sim"]
    out = []
    for cw, c in cands.items():
        c["kind"] = kinds.get(cw)
        c_titles = {r["title"] for r in q(conn, "SELECT DISTINCT title FROM catalog.edition WHERE work_id = %s LIMIT 8", (cw,))} | {c["title"]}
        c_auth = _authors_of(conn, cw)
        s = _signals(w["title"], t_titles, t_keys, t_authors, t_phon, c, c_titles, c_auth, cw in hits)
        cls = classify(s)
        if cls == "weak" and "title_key" not in c["found_by"]:
            continue
        out.append({"work_id": cw, "title": c["title"], "other_titles": sorted(c_titles - {c["title"]})[:4],
                    "authors": list(c_auth.values())[:4], "edition_count": c.get("edition_count"), "kind": c.get("kind"),
                    "visibility": c.get("visibility"), "class": cls, "signals": s, "found_by": c["found_by"]})
    out.sort(key=lambda x: (CLASS_ORDER[x["class"]], -(x.get("edition_count") or 0)))
    res = {"work": w, "candidates": out[:limit]}
    # bundles: other works whose title contains this one's title and says it is a set
    tn = q1(conn, "SELECT catalog.norm(%s) n", (w["title"],))["n"]
    if tn and len(tn) >= 4:
        bs = q(conn, """SELECT work_id::text, title, authors, edition_count FROM serving.book_search
                        WHERE title_norm LIKE %s AND work_id <> %s ORDER BY edition_count DESC LIMIT 30""", (f"%{tn}%", wid))
        bs = [b for b in bs if _BUNDLE.search(b["title"] or "")]
        if bs:
            res["bundles"] = bs[:8]
    # near-duplicate authors: other people whose names sound like this work's authors
    near = []
    for pid, name in list(t_authors.items())[:4]:
        rows = q(conn, """SELECT a.entity_id::text id, max(a.text) txt, max(similarity(a.norm, catalog.norm(%s))) sim FROM catalog.alias a
                          WHERE a.entity_type = 'person' AND a.norm %% catalog.norm(%s) AND a.entity_id <> %s
                          GROUP BY a.entity_id ORDER BY sim DESC LIMIT 12""", (name, name, pid))
        for r in rows:
            if any(_text().keys_close(x, y) for x in name_keys(name) for y in name_keys(r["txt"])):
                n = q1(conn, """SELECT count(DISTINCT e.work_id)::int n FROM catalog.contribution c JOIN catalog.edition e ON e.id = c.edition_id
                                WHERE c.person_id = %s""", (r["id"],))["n"]
                near.append({"author": f"{name} [{pid[:8]}]", "person_id": r["id"], "name": r["txt"], "works": n,
                             "few_works": n <= 3, "similarity": round(float(r["sim"]), 2)})
    if near:
        res["near_dup_authors"] = near[:10]
    flags = []
    if not t_authors:
        flags.append("no_author")
    if _NOT_BOOK.search(" ".join(t_titles)):
        flags.append("not_a_book_word")
    if any(_BUNDLE.search(t) for t in t_titles):
        flags.append("bundle_or_set_title")
    if flags:
        res["flags"] = flags
    return res


# ───────────────────────── queue evidence per kind ─────────────────────────


def _hints_titles(a: str | None, b: str | None, conn) -> dict:
    if not a or not b:
        return {}
    tk = q1(conn, "SELECT catalog.title_key(%s) = catalog.title_key(%s) eq, similarity(catalog.norm(%s), catalog.norm(%s)) sim", (a, b, a, b))
    return {"same_title_key": tk["eq"], "title_similarity": round(float(tk["sim"]), 2), "romanized_close": rom_close(a, b),
            "phonetic_equal": bool(set(phon_keys(a)) & set(phon_keys(b)))}


def ev_isbn_conflict(conn, r: dict) -> dict:
    isbn, source, sid = isbn_dedupe(r["dedupe_key"])
    p = r["payload"] or {}
    split_ed = key_ids(conn, "edition", [f"src:{source}:{sid}"]).get(f"src:{source}:{sid}")
    real = isbn
    if isbn == "?" and split_ed:   # build bug: keeper had already moved its ISBN to claimed → "?" in the payload
        row = q1(conn, """SELECT coalesce(e.isbn13, (SELECT min(value) FROM catalog.identifier i WHERE i.entity_type = 'edition'
                          AND i.entity_id = e.id AND i.scheme = 'isbn_claimed')) v FROM catalog.edition e WHERE e.id = %s""", (split_ed,))
        real = row["v"] if row else "?"
    eds = editions(conn, isbn=real, raw=True) if real and real != "?" else []
    if split_ed and not any(e["id"] == split_ed for e in eds):
        eds += editions(conn, ids=[split_ed], raw=True)
    for e in eds:
        e["role"] = "split" if e["id"] == split_ed else "kept/other"
    kept_t = next(iter((p.get("kept") or {}).values()), None)
    split_t = next(iter((p.get("split") or {}).values()), None)
    hints = _hints_titles(kept_t, split_t, conn)
    ka = [a for e in eds if e["role"] != "split" for a in e.get("authors", [])]
    sa = [a for e in eds if e["role"] == "split" for a in e.get("authors", [])]
    strip = lambda s: re.sub(r"\s*\[[0-9a-f]{8}\]$", "", s)  # noqa: E731
    hints["authors_compatible"] = any(names_close(strip(a), strip(b)) or strip(a) == strip(b) for a in ka for b in sa)
    return {"isbn": real, "isbn_in_payload": isbn, "split_record": f"{source}:{sid}", "kept": p.get("kept"), "split": p.get("split"),
            "editions": eds, "hints": hints}


def ev_link(conn, r: dict, etype: str) -> dict:
    keys = pair_keys(r["dedupe_key"])
    km = key_ids(conn, etype, keys)
    p = r["payload"] or {}
    sides = []
    for k, nm in zip(keys, [p.get("a"), p.get("b")]):
        i = km.get(k)
        sides.append({"key": k, "name": nm, "id": i, "card": card(conn, etype, i) if i else None, "name_keys": name_keys(nm)})
    out = {"payload": p, "sides": sides}
    hints = {"names_compatible": names_close(p.get("a"), p.get("b"))}
    ids = [s["id"] for s in sides if s["id"]]
    if len(ids) == 2 and ids[0] == ids[1]:
        hints["already_one_entity"] = True
    elif len(ids) == 2 and etype == "person":
        shared = q(conn, """SELECT e.id::text, e.title, e.isbn13 FROM catalog.contribution a JOIN catalog.contribution b ON a.edition_id = b.edition_id
                            JOIN catalog.edition e ON e.id = a.edition_id WHERE a.person_id = %s AND b.person_id = %s LIMIT 8""", tuple(ids))
        if shared:
            hints["editions_crediting_both"] = shared
        ta = {x["title_key"] for x in q(conn, "SELECT DISTINCT title_key FROM serving.book_search WHERE %s::uuid = ANY(author_ids)", (ids[0],))}
        tb = {x["title_key"] for x in q(conn, "SELECT DISTINCT title_key FROM serving.book_search WHERE %s::uuid = ANY(author_ids)", (ids[1],))}
        hints["shared_title_keys"] = sorted(ta & tb)[:8]
    elif len(ids) == 2:
        shared = q(conn, """SELECT catalog.title_key(a.title) k FROM catalog.edition a WHERE a.publisher_id = %s
                            INTERSECT SELECT catalog.title_key(b.title) FROM catalog.edition b WHERE b.publisher_id = %s LIMIT 8""", tuple(ids))
        hints["shared_title_keys"] = [x["k"] for x in shared]
    out["hints"] = hints
    return out


def ev_translator_author(conn, r: dict) -> dict:
    p = r["payload"] or {}
    ed = editions(conn, ids=[p.get("edition")], raw=True)
    if not ed:
        return {"payload": p, "missing": "edition not in the current build"}
    sw = ed[0]["work_id"]
    S = work_card(conn, sw, n_eds=8)
    titles = {e["title"] for e in S.get("editions", [])} | {S["title"]}
    keys = {x["k"] for x in q(conn, "SELECT DISTINCT catalog.title_key(t) k FROM unnest(%s::text[]) t", (sorted(titles),)) if x["k"] and len(x["k"]) >= 4}
    cands = {x["work_id"] for x in q(conn, "SELECT work_id::text FROM serving.book_search WHERE title_key = ANY(%s) LIMIT 30", (sorted(keys),))}
    idx = phon_index(conn)
    for t in titles:
        for k in phon_keys(t):
            cands |= {w for w, lat in idx.get(k, {}).items() if lat or is_latin(t)}
    cands.discard(sw)
    Ts = [work_card(conn, c, n_eds=4) for c in list(cands)[:20]]
    Ts = sorted([t for t in Ts if t], key=lambda t: -(t.get("edition_count") or 0))[:8]
    people = [person_card(conn, pid, lite=True) for pid in _authors_of(conn, sw)]
    hints = []
    for t in Ts:
        trs = {c.split(" [")[0] for e in t.get("editions", []) for c in e.get("translators", [])}
        aus = {c.split(" [")[0] for e in t.get("editions", []) for c in e.get("authors", [])}
        for pp in people:
            nm = pp.get("name_bn") or pp.get("name_rom")
            hints.append({"target": t["id"], "person": nm,
                          "sounds_like_translator": sorted(x for x in trs if names_close(nm, x) or x == nm)[:3],
                          "sounds_like_author": sorted(x for x in aus if names_close(nm, x) or x == nm)[:3]})
    return {"payload": p, "edition": ed[0], "S": S, "credited_people": people, "targets": Ts, "hints": hints}


def ev_candidates(conn, r: dict, main_key: str, cand_key: str = "candidates") -> dict:
    p = r["payload"] or {}
    main = work_card(conn, p.get(main_key), n_eds=6) if p.get(main_key) else None
    cands = [work_card(conn, c, n_eds=4) for c in p.get(cand_key) or []]
    return {"payload": p, main_key: main, "candidates": [c for c in cands if c]}


def ev_wikidata(conn, r: dict, etype: str) -> dict:
    p = r["payload"] or {}
    qids = p.get("qids") or [x for x in (p.get("qid"), p.get("other_qid")) if x]
    src = "wikidata_work" if etype == "work" else "wikidata_person"
    items = [{"qid": x["source_id"], **raw_summary("", x["data"])} for x in
             q(conn, "SELECT source_id, data FROM raw.record WHERE source = %s AND source_id = ANY(%s)", (src, qids))]
    out = {"payload": p, "qids": qids, "fetched_items": items, "links": [f"https://www.wikidata.org/wiki/{x}" for x in qids]}
    if etype == "work":
        out["work"] = work_card(conn, p.get("work"), n_eds=6)
    else:
        node = pair_keys(r["dedupe_key"])[0]
        pid = key_ids(conn, "person", [node]).get(node)
        out["person"] = person_card(conn, pid) if pid else {"key": node, "name": p.get("name"), "missing": True}
    return out


def ev_generic(conn, payload) -> dict:
    """Unknown kinds: the payload, with every uuid resolved to whatever entity it is, and every
    name node ("n:…") to its person/publisher."""
    found, ids, nodes = {}, set(), set()

    def walk(v):
        if isinstance(v, dict):
            for x in v.values():
                walk(x)
        elif isinstance(v, list):
            for x in v:
                walk(x)
        elif isinstance(v, str) and is_uuid(v):
            ids.add(v)
        elif isinstance(v, str) and v.startswith("n:"):
            nodes.add(v)
    walk(payload)
    for i in sorted(ids)[:12]:
        for t in ("work", "person", "publisher", "edition"):
            c = card(conn, t, i, lite=True) if t != "edition" else card(conn, t, i)
            if c:
                found[i] = {"type": t, **c}
                break
    for t in ("person", "publisher"):
        for k, i in key_ids(conn, t, sorted(nodes)).items():
            found[k] = {"type": t, **(card(conn, t, i, lite=True) or {})}
    return {"payload": payload, "resolved": found}


def review_evidence(conn, r: dict) -> dict:
    k = r["kind"]
    if k == "isbn_conflict":
        ev = ev_isbn_conflict(conn, r)
    elif k in ("person_link", "publisher_link", "person_dup", "publisher_dup"):
        ev = ev_link(conn, r, "person" if k.startswith("person") else "publisher")
    elif k == "person_split":
        node = pair_keys(r["dedupe_key"])[0]
        pid = key_ids(conn, "person", [node]).get(node)
        ev = {"payload": r["payload"], "person": person_card(conn, pid) if pid else {"key": node, "missing": True}}
    elif k == "translator_author":
        ev = ev_translator_author(conn, r)
    elif k in ("work_relation", "part_of"):
        ev = ev_candidates(conn, r, "work")
    elif k == "contains_link":
        ev = ev_candidates(conn, r, "collection")
    elif k == "wikidata_match":
        ev = ev_wikidata(conn, r, "work")
    elif k == "person_wikidata":
        ev = ev_wikidata(conn, r, "person")
    else:
        ev = ev_generic(conn, r["payload"])
    item = {"ref": f"review:{r['id']}", "kind": k, "status": r["status"], "rule": (r["payload"] or {}).get("rule"),
            "dedupe_key": r["dedupe_key"], "note": r.get("note"), "evidence": ev}
    if k in VERDICTS:
        item["verdicts"] = {"approve": VERDICTS[k][0], "reject": VERDICTS[k][1]}
    else:
        item["verdicts"] = {"approve": "record the decision only (build has no effect for this kind)", "reject": "same"}
    return item


def suggestion_evidence(conn, r: dict) -> dict:
    t = r["entity_type"]
    item = {"ref": f"suggestion:{r['id']}", "kind": "staff_note" if r.get("is_staff") else "user_report", "reason": r["reason"],
            "note": r.get("note"), "is_staff": r.get("is_staff"), "created_at": r["created_at"], "status": r["status"],
            "entity_type": t}
    if r["reason"] in ("add_work", "owner_add_work"):   # a book we lack (D-088): no page yet
        item["request"] = r.get("data")
        item["entity"] = None if r["reason"] == "add_work" else card(conn, t, r["entity_id"], lite=True)
        item["verdicts"] = {"approve": "added (its source is in the catalog, or it is here already)", "reject": "not added", "skip": "status skipped"}
        return item
    if t == "work":
        item["entity"] = neighbourhood(conn, str(r["entity_id"]), limit=10)
    else:
        item["entity"] = card(conn, t, r["entity_id"])
        if t == "person" and item["entity"]:
            nm = item["entity"].get("name_bn") or item["entity"].get("name_rom")
            rows = q(conn, """SELECT a.entity_id::text id, max(a.text) txt FROM catalog.alias a WHERE a.entity_type = 'person'
                              AND a.norm %% catalog.norm(%s) AND a.entity_id <> %s GROUP BY a.entity_id LIMIT 15""", (nm, item["entity"]["id"]))
            item["similar_people"] = [person_card(conn, x["id"], lite=True) for x in rows if names_close(nm, x["txt"])][:6]
    if r["reason"] == "wrong_cover" and (r.get("data") or {}).get("url"):
        item["reported_cover"] = r["data"]["url"]  # the cover the reader picked: look at it, then give it as choice
    if r.get("target_id"):
        tid = str(r["target_id"])
        item["target"] = (card(conn, t, tid, **({"n_eds": 6} if t == "work" else {}))
                          or next((c for c in (card(conn, x, tid, lite=True) for x in ("work", "person", "publisher", "series")) if c), None))
    if r["reason"] == "staff_note" or t == "series":
        item["verdicts"] = {"approve": "resolved (fix it with field/value, choice, or direct action lines; then approve)",
                            "reject": "won't fix", "skip": "status skipped"}
        return item
    item["verdicts"] = {"approve": {"duplicate": "merge into target / choice (merge_work or same_<type>)",
                                    "not_a_book": "hide (visibility override)",
                                    "wrong_author": "drop_credit of the chosen person (choice = person id)",
                                    "wrong_cover": "cover_block of the wrong cover (choice = its URL; optional when the work has one cover)"}.get(r["reason"], "accept; with field+value sets an override"),
                        "reject": "no change", "skip": "status skipped"}
    return item


QUEUE_SQL = """SELECT * FROM catalog.review_queue WHERE kind = %s AND status = ANY(%s)
  AND (%s OR NOT EXISTS (SELECT 1 FROM catalog.curation_action a WHERE a.queue_id = review_queue.id AND a.revoked_at IS NULL))"""


def cmd_queue(conn, kind: str, n: int, seed: str | None, include_seen: bool, status: list[str]) -> dict:
    if kind == "user_report":
        rows = q(conn, "SELECT * FROM catalog.suggestion WHERE status = ANY(%s) AND NOT is_staff AND reason <> 'remove_cover' ORDER BY id LIMIT %s", (status, n))
        return {"kind": kind, "items": [suggestion_evidence(conn, r) for r in rows]}
    if kind == "claim":
        rows = q(conn, "SELECT * FROM catalog.claim WHERE status = ANY(%s) ORDER BY id LIMIT %s", (status, n))
        return {"kind": kind, "note": "claims are verified by people only; the curator may skip or note them",
                "items": [{"ref": f"claim:{r['id']}", **{k: r[k] for k in ("entity_type", "user_id", "evidence", "link", "status")},
                           "entity": card(conn, r["entity_type"], str(r["entity_id"]), lite=True)} for r in rows]}
    if kind == "owner_edit":
        st = ["pending"] if status == ["open"] else status
        rows = q(conn, "SELECT * FROM catalog.override WHERE check_status = ANY(%s) ORDER BY id LIMIT %s", (st, n))
        return {"kind": kind, "items": [{"ref": f"override:{r['id']}", "field": r["field"], "was": r["old_value"], "now": r["value"],
                                         "editor": r["editor"], "source": r["source"],
                                         "entity": card(conn, r["entity_type"], str(r["entity_id"]), lite=True),
                                         "verdicts": {"approve": "looks right (check_status ok)", "reject": "revert the edit"}} for r in rows]}
    order = "ORDER BY md5(id::text || %s)" if seed else "ORDER BY id"
    params = (kind, status, include_seen) + ((seed,) if seed else ()) + (n,)
    rows = q(conn, QUEUE_SQL + f" {order} LIMIT %s", params)
    total = q1(conn, "SELECT count(*)::int n FROM catalog.review_queue WHERE kind = %s AND status = 'open'", (kind,))["n"]
    return {"kind": kind, "open_total": total, "seed": seed, "items": [review_evidence(conn, r) for r in rows]}


def cmd_notes(conn, limit: int, include_skipped: bool) -> dict:
    st = ["open", "skipped"] if include_skipped else ["open"]
    rows = q(conn, "SELECT * FROM catalog.suggestion WHERE status = ANY(%s) AND reason <> 'remove_cover' ORDER BY is_staff DESC, created_at, id LIMIT %s", (st, limit))
    counts = q1(conn, """SELECT count(*) FILTER (WHERE is_staff)::int staff, count(*) FILTER (WHERE NOT is_staff)::int readers
                         FROM catalog.suggestion WHERE status = 'open' AND reason <> 'remove_cover'""")
    return {"open": counts, "items": [suggestion_evidence(conn, r) for r in rows]}


def cmd_probe(conn, top: int | None, title: str | None, author: str | None, include_audited: bool, offset: int) -> dict:
    if title:
        rows = q(conn, """SELECT work_id::text FROM serving.book_search WHERE title_norm %% catalog.norm(%s) OR title_key = catalog.title_key(%s)
                          ORDER BY (title_key = catalog.title_key(%s)) DESC, similarity(title_norm, catalog.norm(%s)) DESC, popularity DESC NULLS LAST
                          LIMIT %s""", (title, title, title, title, top or 5))
    elif author:
        rows = q(conn, """SELECT b.work_id::text FROM serving.book_search b WHERE b.author_ids && (
                            SELECT array_agg(DISTINCT entity_id) FROM (SELECT entity_id FROM catalog.alias WHERE entity_type = 'person'
                            AND norm %% catalog.norm(%s) ORDER BY similarity(norm, catalog.norm(%s)) DESC LIMIT 5) a)
                          ORDER BY b.popularity DESC NULLS LAST LIMIT %s""", (author, author, top or 10))
    else:
        rows = q(conn, """SELECT b.work_id::text FROM serving.book_search b WHERE b.visibility <> 'hidden'
                          -- re-audit a work when it changed since (editions, title, authors) or after 6 months
                          AND (%s OR NOT EXISTS (SELECT 1 FROM catalog.curation_audit a WHERE a.entity_type = 'work' AND a.entity_id = b.work_id
                               AND a.audited_at > now() - interval '6 months'
                               AND a.fingerprint IS NOT DISTINCT FROM md5(b.edition_count::text || '|' || b.built_title || '|'
                                                                          || coalesce(array_to_string(b.author_ids, ','), ''))))
                          ORDER BY b.popularity DESC NULLS LAST, b.work_id OFFSET %s LIMIT %s""", (include_audited, offset, top or 25))
    groups = [neighbourhood(conn, r["work_id"]) for r in rows]
    summary = Counter(c["class"] for g in groups for c in g.get("candidates", []))
    return {"probed": len(groups), "candidate_classes": dict(summary), "groups": groups}


# ───────────────────────── runs ─────────────────────────


def run_start(conn, mode: str, actor: str = ACTOR) -> dict:
    if mode not in ("notes", "queue", "probe", "rules", "mixed"):
        raise CurateError("mode: notes|queue|probe|rules|mixed")
    r = q1(conn, "INSERT INTO catalog.curation_run (actor, mode) VALUES (%s, %s) RETURNING id, started_at", (actor, mode))
    return {"run_id": r["id"], "started_at": r["started_at"], "mode": mode}


def run_summary(conn, run_id: int) -> dict:
    acts = q(conn, """SELECT a.action, a.confidence, rq.kind qkind, (a.revoked_at IS NOT NULL) revoked FROM catalog.curation_action a
                      LEFT JOIN catalog.review_queue rq ON rq.id = a.queue_id WHERE a.run_id = %s""", (run_id,))
    live = [a for a in acts if not a["revoked"]]
    return {"actions": len(live), "revoked": len(acts) - len(live),
            "by_action": dict(Counter(a["action"] for a in live)),
            "by_confidence": dict(Counter(a["confidence"] for a in live)),
            "queue_kinds": dict(Counter(a["qkind"] for a in live if a["qkind"])),
            "audited": q1(conn, "SELECT count(*)::int n FROM catalog.curation_audit WHERE run_id = %s", (run_id,))["n"]}


def run_finish(conn, run_id: int, journal: str | None, extra: dict | None = None) -> dict:
    if not q1(conn, "SELECT 1 x FROM catalog.curation_run WHERE id = %s", (run_id,)):
        raise CurateError(f"no run {run_id}")
    s = run_summary(conn, run_id)
    if extra:
        s.update(extra)
    q(conn, "UPDATE catalog.curation_run SET finished_at = now(), summary = %s, journal = coalesce(%s, journal) WHERE id = %s",
      (json.dumps(s, ensure_ascii=False, default=str), journal, run_id))
    return {"run_id": run_id, "journal": journal, "summary": s}


# ───────────────────────── writing (ports of review.ts) ─────────────────────────


def coerce(field: str, raw):
    """review.ts coerce: a form value → the stored JSON value, validated per field."""
    if field == "contents":
        lst = raw if isinstance(raw, list) else str(raw or "").split("\n")
        lst = [str(s).strip() for s in lst if str(s).strip()]
        if len(lst) > 300:
            raise CurateError("too many lines")
        return [s[:300] for s in lst]
    if field == "description" and isinstance(raw, dict):
        return raw
    s = str(raw if raw is not None else "").strip()
    if not s:
        return None
    if field in INTS:
        try:
            n = int(s.translate(_BN_DIGITS))
        except ValueError:
            raise CurateError(f"bad {field}")
        if n < 0 or n > dt.date.today().year + 2:
            raise CurateError(f"bad {field}")
        return n
    if field == "series_pos":
        try:
            n = float(s)
        except ValueError:
            raise CurateError("bad series number")
        if not 0 <= n <= 10000:
            raise CurateError("bad series number")
        return int(n) if n.is_integer() else n
    if field == "visibility" and s not in ("listed", "unlisted", "hidden"):
        raise CurateError("bad visibility")
    if field == "kind" and s not in KINDS:
        raise CurateError("bad kind")
    if field == "orig_lang" and not re.fullmatch(r"[a-z]{2,3}", s):
        raise CurateError("bad language code")
    if field == "wikidata_qid" and not QID_RE.match(s):
        raise CurateError("bad Wikidata id")
    return s[:4000 if field == "description" else 300]


def _current(conn, et, i, field):
    sel = ("coalesce(extra->'contents', '[]'::jsonb)" if field == "contents" else
           "jsonb_build_object('text', description, 'source', description_source, 'url', description_url)" if field == "description"
           else f"to_jsonb({field})")
    r = q1(conn, f"SELECT {sel} AS v FROM {TABLE[et]} WHERE id = %s", (i,))
    if not r:
        raise CurateError(f"{et} {i} not found")
    return r["v"]


def _write(conn, et, i, field, v):
    if field == "contents":
        q(conn, "UPDATE catalog.work SET extra = jsonb_set(coalesce(extra, '{}'), '{contents}', coalesce(%s::jsonb, '[]')) WHERE id = %s",
          (json.dumps(v or []), i))
    elif field == "description":
        d = v or {}
        q(conn, "UPDATE catalog.work SET description = %s, description_source = %s, description_url = %s WHERE id = %s",
          (d.get("text"), d.get("source") if d.get("text") else None, d.get("url"), i))
    else:
        val = v
        if isinstance(v, (dict, list)):
            val = json.dumps(v)
        q(conn, f"UPDATE {TABLE[et]} SET {field} = %s WHERE id = %s", (val, i))


def set_field(conn, et, i, field, value, editor, source, note=None, check=False) -> int | None:
    """review.ts setField: catalog.override (+ old value) and the change applied now. None = no change."""
    if field not in COLUMNS.get(et, ()):
        raise CurateError(f"field {field} cannot be edited")
    old = _current(conn, et, i, field)
    if json.dumps(old, sort_keys=True) == json.dumps(value, sort_keys=True):
        return None
    r = q1(conn, """INSERT INTO catalog.override (entity_type, entity_id, field, value, editor, note, source, old_value, check_status)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s) RETURNING id""",
           (et, i, field, json.dumps(value), editor, note, source, json.dumps(old), "pending" if check else None))
    _write(conn, et, i, field, value)
    return r["id"]


def revert_override(conn, oid) -> bool:
    """review.ts revertOverride: delete it; restore the old value unless a newer edit of that field exists."""
    o = q1(conn, "DELETE FROM catalog.override WHERE id = %s RETURNING *", (oid,))
    if not o:
        return False
    newer = q1(conn, """SELECT 1 x FROM catalog.override WHERE entity_type = %s AND entity_id = %s AND field = %s AND created_at > %s LIMIT 1""",
               (o["entity_type"], o["entity_id"], o["field"], o["created_at"]))
    if not newer and o["field"] in COLUMNS.get(o["entity_type"], ()):
        _write(conn, o["entity_type"], str(o["entity_id"]), o["field"], o["old_value"])
    return True


def write_decision(conn, kind, st, sid, ot=None, oid=None, data=None, source=None, by=ACTOR, note=None) -> int:
    r = q1(conn, """INSERT INTO catalog.decision (kind, subject_type, subject_id, object_type, object_id, data, source, decided_by, note)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s) RETURNING id""",
           (kind, st, sid, ot, oid, json.dumps(data or {}, ensure_ascii=False), source, by, note))
    return r["id"]


def edit_log(conn, actor, action, ref, detail=None):
    q(conn, "INSERT INTO catalog.edit_log (actor, action, ref, detail) VALUES (%s, %s, %s, %s)",
      (actor, action, ref, json.dumps(detail or {}, ensure_ascii=False, default=str)))


def undo_effects(conn, ref, actor) -> dict:
    """review.ts undoEffects: revoke the decisions with this source, revert its overrides."""
    d = q(conn, "UPDATE catalog.decision SET revoked_at = now(), revoked_by = %s WHERE source = %s AND revoked_at IS NULL RETURNING id", (actor, ref))
    ov = q(conn, "SELECT id FROM catalog.override WHERE source = %s ORDER BY created_at DESC", (ref,))
    for o in ov:
        revert_override(conn, o["id"])
    return {"decisions_revoked": len(d), "overrides_reverted": len(ov),
            "patches_revoked": clean.revoke_patches(conn, ref, actor, commit=False)}


# ───────────────────────── apply: one line ─────────────────────────


def parse_line(obj) -> dict:
    """Validate one decision line; returns it normalised. Raises CurateError."""
    if not isinstance(obj, dict):
        raise CurateError("line is not an object")
    a = obj.get("action")
    if a != "decide" and a not in DIRECT:
        raise CurateError(f"unknown action {a!r}")
    reason = str(obj.get("reason") or "").strip()
    if not reason:
        raise CurateError("reason required")
    if "\n" in reason or len(reason) > 400:
        raise CurateError("reason must be one line (≤ 400 chars)")
    conf = obj.get("confidence")
    if conf not in CONFIDENCE:
        raise CurateError("confidence must be high|medium|low")
    o = dict(obj, reason=reason)
    if a == "decide":
        ref = str(obj.get("ref") or "")
        m = re.match(r"^(review|suggestion|claim|override):(\d+)$", ref)
        if not m:
            raise CurateError("decide needs ref review:<id> | suggestion:<id> | claim:<id> | override:<id>")
        if obj.get("verdict") not in ("approve", "reject", "skip", "open"):
            raise CurateError("verdict must be approve|reject|skip|open")
    elif a in ("hide", "unlist", "set_kind"):   # shorthands for set
        o["action"] = "set"
        o["entity_type"] = obj.get("entity_type", "work")
        o["field"] = "visibility" if a != "set_kind" else "kind"
        o["value"] = {"hide": "hidden", "unlist": "unlisted"}.get(a, obj.get("value"))
    need = {"merge_work": ("from", "into"), "not_same_work": ("a", "b"), "same_person": ("a", "b"), "not_same_person": ("a", "b"),
            "same_publisher": ("a", "b"), "not_same_publisher": ("a", "b"), "translator_credit": ("work", "into"),
            "drop_credit": ("work", "person"), "about_person": ("work", "person"), "cover_block": ("work", "url"), "work_relation": ("work", "original"), "work_wikidata": ("work", "qid"),
            "not_work_wikidata": ("work", "qid"), "person_wikidata": ("person", "qid"), "set": ("entity_type", "id", "field"), "audited_ok": ("entity_type", "id"),
            "patch": ("source", "source_id", "op", "field"),
            "series_add": ("series", "work"), "series_drop": ("series", "work"), "same_series": ("series", "into"),
            "series_name": ("series", "title"), "series_kind": ("series", "kind"), "holds": ("work", "items")}
    if o["action"] in ("not_same_person", "not_same_publisher") and o.get("a_key"):
        # a name variant (key_map node, "n:<norm>") wrongly inside the cluster b: split it out
        if not re.match(r"^n:\S", str(o["a_key"])):
            raise CurateError("a_key must be a name node 'n:<normalized name>' (key_map)")
        need = {o["action"]: ("b",)}
    for k in need.get(o["action"], ()):
        if not o.get(k):
            raise CurateError(f"{o['action']} needs {k}")
        if k in ("from", "into", "a", "b", "work", "person", "original", "id", "series") and not is_uuid(str(o[k])):
            raise CurateError(f"{k} must be a uuid")
        if k == "qid" and not QID_RE.match(str(o[k])):
            raise CurateError("bad QID")
    if o["action"] == "holds":
        its = o["items"]
        if not (isinstance(its, list) and 2 <= len(its) <= 120 and all(isinstance(x, dict) and str(x.get("title") or "").strip()
                and (x.get("work") is None or is_uuid(str(x["work"]))) for x in its)):
            raise CurateError("holds needs items: 2 to 120 of {title, work (a uuid or null)}")
    if o["action"] == "series_kind" and o["kind"] not in ("story", "set", "parts", "list"):
        raise CurateError("series kind: story|set|parts|list")
    if o["action"] == "series_add" and o.get("pos") is not None and not (isinstance(o["pos"], (int, float)) and 0 < o["pos"] <= 5000):
        raise CurateError("bad pos")
    if o["action"] == "patch" and (o["op"] not in ("set", "drop") or "value" not in o):
        raise CurateError("patch needs op set|drop and a value (null allowed for set)")
    if o["action"] == "split_person":
        if not is_uuid(str(o.get("person") or "")):
            raise CurateError("split_person needs person (a uuid)")
        ws = o.get("works")
        if not isinstance(ws, list) or not ws or not all(is_uuid(str(w)) for w in ws):
            raise CurateError("split_person needs works: a list of work uuids")
        if not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,23}", str(o.get("label") or "")):
            raise CurateError("split_person needs label: a short lowercase tag (a-z, 0-9, -), e.g. poet, orchid")
    if o["action"] == "split_edition":
        es = o.get("editions")
        if not is_uuid(str(o.get("work") or "")) or (o.get("into") and not is_uuid(str(o["into"]))):
            raise CurateError("split_edition needs work (a uuid); into, when given, is a uuid")
        if not isinstance(es, list) or not es or not all(isinstance(e, str) and (is_uuid(e) or EDITION_REF.match(e)) for e in es):
            raise CurateError("split_edition needs editions: a list of edition uuids or rokomari:<id> | nanl:<isbn> | OL…M")
    if o["action"] in ("set", "audited_ok") and o["entity_type"] not in TYPES:
        raise CurateError("bad entity_type")
    return o


EDITION_REF = re.compile(r"^(?:(rokomari|nanl|ol_edition|purok):(\S+)|(OL\d+M))$")
EDITION_SCHEME = {"rokomari": "rokomari_id", "nanl": "nanl", "ol_edition": "ol_edition", "purok": "purok"}


def edition_id(conn, ref: str) -> str:
    """An edition uuid, or the edition holding a source record ("rokomari:174128", "OL5400053M")."""
    if is_uuid(ref):
        i = fw(conn, ref)
    else:
        src, sid, ol = EDITION_REF.match(ref).groups()
        r = q1(conn, """SELECT entity_id::text i FROM catalog.identifier WHERE entity_type = 'edition' AND scheme = %s AND value = %s""",
               (EDITION_SCHEME[src or "ol_edition"], sid or "/books/" + ol))
        i = r and r["i"]
    if not i or not exists(conn, "edition", i):
        raise CurateError(f"edition {ref} not found")
    return i


def effect_of_set(field, value) -> str:
    if field == "visibility":
        return {"hidden": "hide", "unlisted": "unlist", "listed": "list"}.get(value, "set_visibility")
    if field == "kind":
        return "set_kind"
    return f"set_{field}"


def check_policy(confidence: str, effects: list[str]) -> None:
    ok = LOW_OK if confidence == "low" else MEDIUM_OK if confidence == "medium" else None
    if ok is None:
        return
    bad = [e for e in effects if e not in ok]
    if bad:
        raise CurateError(f"{', '.join(bad)} needs {'high' if confidence == 'medium' else 'medium/high'} confidence "
                          f"(low: leave open / skip; medium: only reversible low-impact actions)")


def _decide_review(conn, rid, o, by) -> dict:
    r = q1(conn, "SELECT * FROM catalog.review_queue WHERE id = %s FOR UPDATE", (rid,))
    if not r:
        raise CurateError(f"review:{rid} not found")
    ref, v, note = f"review:{rid}", o["verdict"], o["reason"]
    res = {"ref": ref, "kind": r["kind"], "effects": [], "decisions": [], "overrides": [], "entities": [], "old_note": r["note"],
           "old_status": r["status"]}

    def set_status(status, n=None):
        q(conn, """UPDATE catalog.review_queue SET status = %s, decided_by = %s,
                   decided_at = CASE WHEN %s = 'open' THEN NULL ELSE now() END, note = %s WHERE id = %s""",
          (status, None if status == "open" else by, status, n if n is not None else (note or r["note"]), rid))

    if r["status"] in ("accepted", "rejected"):
        if r["decided_by"] == by:
            res["noop"] = f"already {r['status']} by {by}"
            return res
        raise CurateError(f"{ref} already {r['status']} by {r['decided_by']}: undo it in the admin panel first")
    if v == "open":
        res["effects"].append("leave_open")
        if r["status"] == "open" and r["note"] == f"[{by}, {o['confidence']}] {note}":
            res["noop"] = "already left open with this note"
            return res
        q(conn, "UPDATE catalog.review_queue SET note = %s WHERE id = %s", (f"[{by}, {o['confidence']}] {note}", rid))
        return res
    if v == "skip":
        set_status("skipped")
        res["effects"].append("skip")
        return res
    p = r["payload"] or {}
    k = r["kind"]
    common = dict(source=ref, by=by, note=note)
    if k in ("person_link", "publisher_link", "person_dup", "publisher_dup"):
        # *_dup (dups.py) are not in the admin panel yet: treated like *_link (same dedupe "kind:a|b")
        t = "person" if k.startswith("person") else "publisher"
        ak, bk = pair_keys(r["dedupe_key"])
        km = key_ids(conn, t, [ak, bk])
        kind = ("same_" if v == "approve" else "not_same_") + t
        res["decisions"].append(write_decision(conn, kind, t, km.get(ak), t, km.get(bk), {"a_key": ak, "b_key": bk}, **common))
        res["effects"].append(kind)
        res["entities"] = [(t, km.get(ak)), (t, km.get(bk))]
    elif k == "isbn_conflict":
        if v == "reject":
            isbn, source, sid = isbn_dedupe(r["dedupe_key"])
            if isbn == "?":   # resolve the real ISBN (the build's payload lost it); the UI would store "?" and never match
                isbn = ev_isbn_conflict(conn, r)["isbn"]
                if not isbn or isbn == "?":
                    raise CurateError("cannot resolve the ISBN of this conflict")
            kept = q1(conn, "SELECT id::text FROM catalog.edition WHERE isbn13 = %s", (isbn,))
            if not kept:   # no registry record: the keeper holds it as claimed
                split_ed = key_ids(conn, "edition", [f"src:{source}:{sid}"]).get(f"src:{source}:{sid}")
                kept = q1(conn, """SELECT entity_id::text id FROM catalog.identifier WHERE entity_type = 'edition' AND scheme = 'isbn_claimed'
                                   AND value = %s AND entity_id IS DISTINCT FROM %s::uuid ORDER BY entity_id LIMIT 1""", (isbn, split_ed))
            res["decisions"].append(write_decision(conn, "isbn_same_edition", "edition", kept["id"] if kept else None,
                                                   data={"isbn": isbn, "source": source, "source_id": sid}, **common))
            res["effects"].append("isbn_same_edition")
            res["entities"] = [("edition", kept["id"] if kept else None)]
        else:
            res["effects"].append("keep_apart")
    elif k == "translator_author":
        if v == "approve":
            target = fw(conn, o.get("choice")) if is_uuid(str(o.get("choice"))) else None
            if not target or not exists(conn, "work", target):
                raise CurateError("translator_author approve needs choice = target work id")
            ed = q1(conn, "SELECT work_id::text FROM catalog.edition WHERE id = %s", (p.get("edition"),))
            sw = ed["work_id"] if ed else None
            if sw == target:
                raise CurateError("that is the same work")
            credited = [x["id"] for x in q(conn, """SELECT DISTINCT c.person_id::text id FROM catalog.edition e JOIN catalog.contribution c
                                                    ON c.edition_id = e.id WHERE e.work_id = %s AND c.role = 'author'""", (sw,))]
            # review.ts: only the people staff ticked become translators (b.people); "all" = every credited author
            picked = credited if o.get("people") == "all" else list(dict.fromkeys(o.get("people") or []))
            if not picked:
                raise CurateError("tick who is the translator (people: [person ids] or \"all\")")
            if any(x not in credited for x in picked):
                raise CurateError("not a credited person")
            res["decisions"].append(write_decision(conn, "translator_credit", "work", sw, "work", target,
                                                   {"edition_id": p.get("edition"), "person_ids": picked}, **common))
            res["effects"].append("translator_credit")
            res["entities"] = [("work", sw), ("work", target)]
        else:
            res["effects"].append("reject")
    elif k == "work_relation":
        if v == "approve":
            target = fw(conn, o.get("choice")) if is_uuid(str(o.get("choice"))) else None
            if not target:
                raise CurateError("pick one first (choice)")
            res["decisions"].append(write_decision(conn, "work_relation", "work", p.get("work"), "work", target,
                                                   {"kind": "adaptation_of", "detail": p.get("kind")}, **common))
            res["effects"].append("work_relation")
            res["entities"] = [("work", p.get("work")), ("work", target)]
        else:
            res["effects"].append("reject")
    elif k == "wikidata_match":
        if v == "approve":
            if not QID_RE.match(str(o.get("choice") or "")):
                raise CurateError("pick one first (choice = QID)")
            res["decisions"].append(write_decision(conn, "work_wikidata", "work", p.get("work"), data={"qid": o["choice"]}, **common))
            res["effects"].append("work_wikidata")
            res["entities"] = [("work", p.get("work"))]
        else:
            res["effects"].append("reject")
    elif k == "person_wikidata":
        if v == "approve":
            if not QID_RE.match(str(o.get("choice") or "")):
                raise CurateError("pick one first (choice = QID)")
            node = pair_keys(r["dedupe_key"])[0]
            pid = key_ids(conn, "person", [node]).get(node)
            res["decisions"].append(write_decision(conn, "person_wikidata", "person", pid, data={"qid": o["choice"], "key": node}, **common))
            if pid:
                oid = set_field(conn, "person", pid, "wikidata_qid", o["choice"], by, ref, note)
                if oid:
                    res["overrides"].append(oid)
            res["effects"].append("person_wikidata")
            res["entities"] = [("person", pid)]
        else:
            res["effects"].append("reject")
    else:   # kinds the build does not act on: the decision is recorded only (as in the UI)
        res["effects"].append("accept" if v == "approve" else "reject")
    set_status("accepted" if v == "approve" else "rejected")
    return res


def _decide_suggestion(conn, sid, o, by) -> dict:
    r = q1(conn, "SELECT * FROM catalog.suggestion WHERE id = %s FOR UPDATE", (sid,))
    if not r:
        raise CurateError(f"suggestion:{sid} not found")
    if r["reason"] == "remove_cover":   # D-078: someone has to check who asked, and the row holds their contact
        raise CurateError("a rights holder's cover removal is decided by people only")
    ref, v, note = f"suggestion:{sid}", o["verdict"], o["reason"]
    res = {"ref": ref, "kind": "staff_note" if r["is_staff"] else "user_report", "effects": [], "decisions": [], "overrides": [],
           "entities": [], "old_note": r["decision_note"], "old_status": r["status"]}

    def set_status(status):
        q(conn, """UPDATE catalog.suggestion SET status = %s, decided_by = %s, decided_at = CASE WHEN %s = 'open' THEN NULL ELSE now() END,
                   decision_note = %s, pattern = coalesce(%s, pattern) WHERE id = %s""",
          (status, None if status == "open" else by, status, note or r["decision_note"], o.get("pattern"), sid))

    if r["status"] in ("accepted", "rejected"):
        if r["decided_by"] == by:
            res["noop"] = f"already {r['status']} by {by}"
            return res
        raise CurateError(f"{ref} already {r['status']} by {r['decided_by']}")
    if v == "open":
        res["effects"].append("leave_open")
        if r["status"] == "open" and r["decision_note"] == f"[{by}, {o['confidence']}] {note}":
            res["noop"] = "already left open with this note"
            return res
        q(conn, "UPDATE catalog.suggestion SET decision_note = %s WHERE id = %s", (f"[{by}, {o['confidence']}] {note}", sid))
        return res
    if v == "skip":
        set_status("skipped")
        res["effects"].append("skip")
        return res
    if v == "reject":
        set_status("rejected")
        res["effects"].append("reject")
        return res
    t = r["entity_type"]
    if t == "series":   # review.ts: a staff note on a series is only resolved (the fix is in the build)
        res["effects"].append("note_resolved")
        res["entities"] = [("series", str(r["entity_id"]))]
        set_status("accepted")
        return res
    if r["reason"] == "add_work":   # entity_id is no page: only the request is closed
        res["effects"].append("note_resolved")
        set_status("accepted")
        return res
    eid = fw(conn, str(r["entity_id"])) or str(r["entity_id"])
    common = dict(source=ref, by=by, note=note)
    res["entities"] = [(t, eid)]
    if o.get("field"):
        if o["field"] not in FIX_FIELDS[t]:
            raise CurateError("field not allowed")
        val = coerce(o["field"], o.get("value"))
        oid = set_field(conn, t, eid, o["field"], val, by, ref, note)
        if oid:
            res["overrides"].append(oid)
        res["effects"].append(effect_of_set(o["field"], val))
    if r["reason"] == "duplicate":
        target = o.get("choice") or (str(r["target_id"]) if r["target_id"] else None)
        if not is_uuid(str(target)):
            raise CurateError("pick the other page first (choice)")
        tid = fw(conn, target)
        if tid == eid:
            raise CurateError("that is the same page")
        kind = "merge_work" if t == "work" else f"same_{t}"
        res["decisions"].append(write_decision(conn, kind, t, eid, t, tid, **common))
        res["effects"].append(kind)
        res["entities"].append((t, tid))
    elif r["reason"] == "not_a_book" and t == "work" and not o.get("field"):
        oid = set_field(conn, "work", eid, "visibility", "hidden", by, ref, note)
        if oid:
            res["overrides"].append(oid)
        res["effects"].append("hide")
    elif r["reason"] == "wrong_author" and t == "work" and o.get("choice"):
        if not is_uuid(str(o["choice"])):
            raise CurateError("bad person")
        _drop_credit(conn, res, eid, fw(conn, o["choice"]), "author", **common)
        res["effects"].append("drop_credit")
        res["entities"].append(("person", o["choice"]))
    elif r["reason"] == "wrong_cover" and t == "work":
        url = o.get("choice") or _only_cover(conn, eid)
        if url:
            _cover_block(conn, res, eid, url, **common)
            res["effects"].append("cover_block")
    if not res["effects"]:
        res["effects"].append("note_resolved")
    set_status("accepted")
    return res


def _decide_owner_edit(conn, oid, o, by) -> dict:
    r = q1(conn, "SELECT * FROM catalog.override WHERE id = %s FOR UPDATE", (oid,))
    if not r or not r["check_status"]:
        raise CurateError("not an owner edit")
    res = {"ref": f"override:{oid}", "kind": "owner_edit", "effects": [], "decisions": [], "overrides": [],
           "entities": [(r["entity_type"], str(r["entity_id"]))], "old_status": r["check_status"]}
    v = o["verdict"]
    if v == "reject":
        revert_override(conn, oid)
        res["effects"].append("owner_revert")
        return res
    if v == "open":
        res["effects"].append("leave_open")
        if r["note"] == f"[{by}, {o['confidence']}] {o['reason']}":
            res["noop"] = "already left open with this note"
            return res
        q(conn, "UPDATE catalog.override SET note = %s WHERE id = %s", (f"[{by}, {o['confidence']}] {o['reason']}", oid))
        return res
    status = "ok" if v == "approve" else "skipped"
    q(conn, "UPDATE catalog.override SET check_status = %s, checked_by = %s, checked_at = now(), note = coalesce(%s, note) WHERE id = %s",
      (status, by, o["reason"], oid))
    res["effects"].append("owner_ok" if v == "approve" else "skip")
    return res


def _work_covers(conn, wid: str) -> list[str]:
    return [x["url"] for x in q(conn, """SELECT DISTINCT cv.url FROM catalog.cover cv JOIN catalog.edition e ON e.id = cv.edition_id
                                         WHERE e.work_id = %s ORDER BY cv.url""", (wid,))]


def _only_cover(conn, wid: str) -> str | None:
    """The work's cover when it has exactly one (else the decision needs the URL as choice)."""
    urls = _work_covers(conn, wid)
    if len(urls) != 1:
        raise CurateError(f"wrong_cover: the work has {len(urls)} covers; give the wrong one's URL as choice")
    return urls[0]


def _cover_block(conn, res: dict, wid: str, url: str, source=None, by=ACTOR, note=None) -> None:
    """A confirmed wrong cover (docs/catalog/covers.md "Covers"): `set cover = null` patches on the source records that
    carry it (clean.patch, tag = source), or a cover_block decision when none is found. The stored row
    goes now; lists drop it at the next serving refresh. Undo brings the cover back when the page is remade."""
    if url not in _work_covers(conn, wid):
        raise CurateError("that URL is not a cover of this work")
    ids, found = clean.patch_cover(conn, wid, url, note or "wrong cover", source, by)
    res.setdefault("patches", []).extend(ids)
    if not found:
        res["decisions"].append(write_decision(conn, "cover_block", "work", wid, None, None, {"url": url},
                                               source=source, by=by, note=note))
    q(conn, """DELETE FROM catalog.cover cv USING catalog.edition e
               WHERE e.id = cv.edition_id AND e.work_id = %s AND cv.url = %s""", (wid, url))


def _drop_credit(conn, res: dict, wid: str, pid: str, role: str, source=None, by=ACTOR, note=None) -> None:
    """A wrong credit: a drop_credit decision, which the desk takes in (desk.intake). Pages read who made a book from core.credit, so a
    patch on the record would say nothing to them. Without a core: `drop` patches on the records naming that person, where there are any."""
    ids, found = ([], 0) if has_core(conn) else clean.patch_credit(conn, wid, pid, role, note or f"wrong {role}", source, by)
    res.setdefault("patches", []).extend(ids)
    if not found:
        res["decisions"].append(write_decision(conn, "drop_credit", "work", wid, "person", pid, {"role": role},
                                               source=source, by=by, note=note))


def _same_live(conn, kind, a, b, data_match: dict | None = None, symmetric=False) -> dict | None:
    rows = q(conn, """SELECT id, data, decided_by FROM catalog.decision WHERE kind = %s AND revoked_at IS NULL
                      AND ((subject_id = %s AND object_id IS NOT DISTINCT FROM %s) OR (%s AND subject_id = %s AND object_id = %s))""",
             (kind, a, b, symmetric, b, a))
    for r in rows:
        if not data_match or all((r["data"] or {}).get(k) == v for k, v in data_match.items()):
            return r
    return None


def _direct(conn, o, by, aid) -> dict:
    a = o["action"]
    src = f"curation:{aid}"
    note = o["reason"]
    res = {"effects": [], "decisions": [], "overrides": [], "entities": []}
    if a in ("rule_change", "note"):
        res["effects"].append(a)
        if q1(conn, """SELECT 1 x FROM catalog.curation_action WHERE action = %s AND reason = %s AND revoked_at IS NULL
                       AND run_id IS NOT DISTINCT FROM (SELECT run_id FROM catalog.curation_action WHERE id = %s)""", (a, note, aid)):
            res["noop"] = "already logged in this run"
        return res
    if a == "audited_ok":
        i = fw(conn, o["id"])
        if not exists(conn, o["entity_type"], i):
            raise CurateError(f"{o['entity_type']} {o['id']} not found")
        res["effects"].append("audited_ok")
        res["entities"] = [(o["entity_type"], i)]
        if q1(conn, """SELECT 1 x FROM catalog.curation_action WHERE action = 'audited_ok' AND entity_type = %s AND entity_id = %s
                       AND reason = %s AND revoked_at IS NULL AND id <> %s
                       AND run_id IS NOT DISTINCT FROM (SELECT run_id FROM catalog.curation_action WHERE id = %s)""",
              (o["entity_type"], i, note, aid, aid)):
            res["noop"] = "already audited in this run"
        return res
    if a == "set":
        et, i = o["entity_type"], fw(conn, o["id"])
        if not exists(conn, et, i):
            raise CurateError(f"{et} {o['id']} not found")
        val = coerce(o["field"], o.get("value"))
        oid = set_field(conn, et, i, o["field"], val, by, src, note)
        res["effects"].append(effect_of_set(o["field"], val))
        res["entities"] = [(et, i)]
        if oid is None:
            res["noop"] = "value already set"
        else:
            res["overrides"].append(oid)
        return res
    if a in ("merge_work", "not_same_work"):
        x, y = (o["from"], o["into"]) if a == "merge_work" else (o["a"], o["b"])
        x, y = fw(conn, x), fw(conn, y)
        for i in (x, y):
            # a set left out of the catalog keeps its id and keys: two spellings of one set can be joined
            if not exists(conn, "work", i) and not q1(conn, "SELECT 1 x FROM catalog.set_bundle WHERE work_id = %s", (i,)):
                raise CurateError(f"work {i} not found")
        if x == y:
            raise CurateError("already one work" if a == "merge_work" else "these are one work now: not_same_work cannot split it")
        if a == "merge_work" and _same_live(conn, "not_same_work", x, y, symmetric=True):
            raise CurateError("a live not_same_work decision forbids this merge")
        if a == "not_same_work" and _same_live(conn, "merge_work", x, y, symmetric=True):
            raise CurateError("a live merge_work decision says the opposite: revoke it first")
        res["entities"] = [("work", x), ("work", y)]
        res["effects"].append(a)
        if _same_live(conn, a, x, y, symmetric=(a == "not_same_work")):
            res["noop"] = "same decision already live"
            return res
        res["decisions"].append(write_decision(conn, a, "work", x, "work", y, source=src, by=by, note=note))
        return res
    if a == "holds":
        c = fw(conn, o["work"])
        items = [{"title": str(x["title"]).strip(), "work": fw(conn, x["work"]) if x.get("work") else None} for x in o["items"]]
        for i in (c, *(x["work"] for x in items if x["work"])):
            if not exists(conn, "work", i):
                raise CurateError(f"work {i} not found")
        ids = [x["work"] for x in items if x["work"]]
        if c in ids or len(set(ids)) != len(ids):
            raise CurateError("a collection holds each book once, and never itself")
        res["effects"].append(a)
        res["entities"] = [("work", c)]
        if q1(conn, "SELECT 1 x FROM catalog.decision WHERE kind = 'holds' AND subject_id = %s AND data = %s::jsonb AND revoked_at IS NULL",
              (c, json.dumps({"items": items}, ensure_ascii=False))):
            res["noop"] = "same decision already live"
            return res
        res["decisions"].append(write_decision(conn, a, "work", c, None, None, {"items": items}, source=src, by=by, note=note))
        return res
    if a == "same_series" or a.startswith("series_"):
        s = o["series"]
        ot, oid = ("series", o["into"]) if a == "same_series" else ("work", fw(conn, o["work"])) if o.get("work") else (None, None)
        if a == "same_series" and s == oid:
            raise CurateError("already one series")
        for et, i in [("series", s), *([(ot, oid)] if oid else [])]:
            if not q1(conn, f"SELECT 1 x FROM catalog.{et} WHERE id = %s", (i,)):
                raise CurateError(f"{et} {i} not found")
        keys = lambda i: [r["natural_key"] for r in q(conn, "SELECT natural_key FROM catalog.key_map WHERE entity_type = 'series' AND id = %s ORDER BY 1", (i,))]
        data = {k: o[k] for k in ("pos", "title", "kind") if o.get(k) is not None} | {"keys": keys(s)}
        if a == "same_series":
            data["into_keys"] = keys(oid)
        res["effects"].append(a)
        if q1(conn, """SELECT 1 x FROM catalog.decision WHERE kind = %s AND subject_id = %s AND object_id IS NOT DISTINCT FROM %s
                       AND data = %s::jsonb AND revoked_at IS NULL""", (a, s, oid, json.dumps(data, ensure_ascii=False))):
            res["noop"] = "same decision already live"
            return res
        res["decisions"].append(write_decision(conn, a, "series", s, ot, oid, data, source=src, by=by, note=note))
        return res
    if a in ("not_same_person", "not_same_publisher") and o.get("a_key"):
        # cannot-link between one name node and every other node of the cluster b:
        # that spelling stays out of b (decisions.parse: data.a_key + data.b_keys)
        t = a.rsplit("_", 1)[1]
        key, y = o["a_key"], fw(conn, o["b"])
        if not exists(conn, t, y):
            raise CurateError(f"{t} {o['b']} not found")
        x = key_ids(conn, t, [key]).get(key)
        if not x:
            raise CurateError(f"no {t} name node {key!r} in key_map")
        b_keys = sorted(r["natural_key"] for r in q(conn, """SELECT natural_key FROM catalog.key_map
                        WHERE entity_type = %s AND id = %s AND natural_key <> %s""", (t, y, key)))
        if not b_keys:
            raise CurateError(f"{t} {y} has no other name node")
        res["entities"] = [(t, x), (t, y)]
        res["effects"].append(a)
        if x != y and _same_live(conn, a[4:], x, y, symmetric=True):
            raise CurateError(f"a live {a[4:]} decision says the opposite: revoke it first")
        if _same_live(conn, a, x, y, {"a_key": key}):
            res["noop"] = "same decision already live"
            return res
        res["decisions"].append(write_decision(conn, a, t, x, t, y, {"a_key": key, "b_keys": b_keys},
                                               source=src, by=by, note=note))
        return res
    if a in ("same_person", "not_same_person", "same_publisher", "not_same_publisher"):
        t = a.rsplit("_", 1)[1]
        x, y = fw(conn, o["a"]), fw(conn, o["b"])
        for i in (x, y):
            if not exists(conn, t, i):
                raise CurateError(f"{t} {i} not found")
        if x == y and a.startswith("same"):
            raise CurateError(f"already one {t}")
        opposite = a[4:] if a.startswith("not_") else "not_" + a
        if _same_live(conn, opposite, x, y, symmetric=True):
            raise CurateError(f"a live {opposite} decision says the opposite: revoke it first")
        res["entities"] = [(t, x), (t, y)]
        res["effects"].append(a)
        if _same_live(conn, a, x, y, symmetric=True):
            res["noop"] = "same decision already live"
            return res
        res["decisions"].append(write_decision(conn, a, t, x, t, y, source=src, by=by, note=note))
        return res
    if a == "translator_credit":
        s, t = fw(conn, o["work"]), fw(conn, o["into"])
        for i in (s, t):
            if not exists(conn, "work", i):
                raise CurateError(f"work {i} not found")
        if s == t:
            raise CurateError("that is the same work")
        res["entities"] = [("work", s), ("work", t)]
        res["effects"].append(a)
        if _same_live(conn, a, s, t):
            res["noop"] = "same decision already live"
            return res
        people = [x["id"] for x in q(conn, """SELECT DISTINCT c.person_id::text id FROM catalog.edition e JOIN catalog.contribution c
                                              ON c.edition_id = e.id WHERE e.work_id = %s AND c.role = 'author'""", (s,))]
        if o.get("people"):   # only these credited authors are really translators (the original author stays)
            if any(x not in people for x in o["people"]):
                raise CurateError("not a credited author of that work")
            people = list(dict.fromkeys(o["people"]))
        ed = q1(conn, "SELECT id::text FROM catalog.edition WHERE work_id = %s ORDER BY id LIMIT 1", (s,))
        res["decisions"].append(write_decision(conn, a, "work", s, "work", t, {"edition_id": ed["id"] if ed else None, "person_ids": people},
                                               source=src, by=by, note=note))
        return res
    if a == "cover_block":
        w = fw(conn, o["work"])
        if not exists(conn, "work", w):
            raise CurateError("work not found")
        res["entities"] = [("work", w)]
        res["effects"].append(a)
        if _same_live(conn, a, w, None, {"url": o["url"]}):
            res["noop"] = "same decision already live"
            return res
        _cover_block(conn, res, w, o["url"], source=src, by=by, note=note)
        if not res["decisions"] and not res["patches"]:
            res["noop"] = "patches already live"
        return res
    if a == "drop_credit":
        w, p = fw(conn, o["work"]), fw(conn, o["person"])
        if not exists(conn, "work", w) or not exists(conn, "person", p):
            raise CurateError("work or person not found")
        role = o.get("role") or "author"
        res["entities"] = [("work", w), ("person", p)]
        res["effects"].append(a)
        if _same_live(conn, a, w, p, {"role": role}):
            res["noop"] = "same decision already live"
            return res
        _drop_credit(conn, res, w, p, role, source=src, by=by, note=note)
        if not res["decisions"] and not res["patches"]:
            res["noop"] = "patches already live"
        return res
    if a == "about_person":   # read by the app as it stands (db.ts booksAbout), no build step
        w, p = fw(conn, o["work"]), fw(conn, o["person"])
        if not exists(conn, "work", w) or not exists(conn, "person", p):
            raise CurateError("work or person not found")
        res["entities"] = [("work", w), ("person", p)]
        res["effects"].append(a)
        if _same_live(conn, a, w, p):
            res["noop"] = "same decision already live"
            return res
        res["decisions"].append(write_decision(conn, a, "work", w, "person", p, source=src, by=by, note=note))
        return res
    if a == "split_person":
        pid = fw(conn, o["person"])
        if not exists(conn, "person", pid):
            raise CurateError("person not found")
        works = [fw(conn, w) for w in dict.fromkeys(o["works"])]
        if any(not exists(conn, "work", w) for w in works):
            raise CurateError("a work was not found")
        mine = {r["w"] for r in q(conn, """SELECT DISTINCT e.work_id::text w FROM catalog.contribution c
                                           JOIN catalog.edition e ON e.id = c.edition_id WHERE c.person_id = %s""", (pid,))}
        if not set(works) < mine:
            raise CurateError("works must be some, not all, of the person's works (all: nothing to split from)")
        res["entities"] = [("person", pid)] + [("work", w) for w in works]
        res["effects"].append(a)
        res["patches"] = []
        found = 0
        for w in works:
            for role, fld in clean.CREDIT_FIELD.items():
                for src_, sid, name in clean.credit_targets(conn, w, pid, role):
                    found += 1
                    val = {"name": name, "tag": o["label"]}
                    if not clean._live(conn, src_, sid, "tag", fld, val):
                        res["patches"].append(clean.add_patch(conn, src_, sid, "tag", fld, val,
                                                              note or f"split person {pid}", src, by, commit=False))
        if not found:
            raise CurateError("no source record of those works credits the person (catalog.credit_source)")
        if not res["patches"]:
            res["noop"] = "tags already live"
        return res
    if a == "split_edition":
        w, into = fw(conn, o["work"]), fw(conn, o["into"]) if o.get("into") else None
        for i in filter(None, (w, into)):
            if not exists(conn, "work", i):
                raise CurateError(f"work {i} not found")
        if w == into:
            raise CurateError("into is the work the editions are in")
        eds = list(dict.fromkeys(edition_id(conn, e) for e in o["editions"]))
        mine = {r["e"] for r in q(conn, "SELECT id::text e FROM catalog.edition WHERE work_id = %s", (w,))}
        if not set(eds) <= mine:
            raise CurateError("an edition is not in that work")
        if set(eds) == mine:
            raise CurateError("these are all its editions: use merge_work, or fix the work itself")
        res["entities"] = [("work", w)] + ([("work", into)] if into else [])
        res["effects"].append(a)
        live = {r["e"] for r in q(conn, """SELECT subject_id::text e FROM catalog.decision WHERE kind = 'split_edition'
                                            AND revoked_at IS NULL AND subject_id = ANY(%s::uuid[])""", (eds,))}
        if live == set(eds):
            res["noop"] = "same decision already live"
            return res
        if live:
            raise CurateError(f"already split by a live decision: {sorted(live)}")
        for e in eds:
            res["decisions"].append(write_decision(conn, a, "edition", e, "work", w,
                                                   {"group": eds[0], **({"into": into} if into else {})}, src, by, note))
        return res
    if a == "patch":
        try:
            res["patches"] = [clean.add_patch(conn, o["source"], str(o["source_id"]), o["op"], o["field"], o["value"],
                                              note, src, by, commit=False)]
        except ValueError as e:
            raise CurateError(f"patch: {e}") from None
        res["effects"].append("patch")
        return res
    if a == "work_relation":
        w, orig = fw(conn, o["work"]), fw(conn, o["original"])
        if not exists(conn, "work", w) or not exists(conn, "work", orig) or w == orig:
            raise CurateError("works not found or the same")
        res["entities"] = [("work", w), ("work", orig)]
        res["effects"].append(a)
        if _same_live(conn, a, w, orig):
            res["noop"] = "same decision already live"
            return res
        res["decisions"].append(write_decision(conn, a, "work", w, "work", orig, {"kind": "adaptation_of", "detail": o.get("detail")},
                                               source=src, by=by, note=note))
        return res
    if a == "not_work_wikidata":
        w = fw(conn, o["work"])
        if not exists(conn, "work", w):
            raise CurateError("work not found")
        res["entities"] = [("work", w)]
        res["effects"].append(a)
        if _same_live(conn, a, w, None, {"qid": o["qid"]}):
            res["noop"] = "same decision already live"
            return res
        res["decisions"].append(write_decision(conn, a, "work", w, data={"qid": o["qid"]}, source=src, by=by, note=note))
        # At once: the item, its article's text and the facts built on it go.
        q(conn, "DELETE FROM catalog.identifier WHERE entity_type = 'work' AND entity_id = %s AND scheme = 'wikidata' AND value = %s", (w, o["qid"]))
        q(conn, """UPDATE catalog.work SET description = NULL, description_source = NULL, description_url = NULL
                   WHERE id = %s AND description_source = 'wikipedia'""", (w,))
        q(conn, "DELETE FROM catalog.description WHERE work_id = %s AND source = 'wikipedia'", (w,))
        q(conn, """UPDATE catalog.trivia SET revoked_at = now(), revoked_by = %s
                   WHERE work_id = %s AND wikidata_qid = %s AND revoked_at IS NULL""", (src, w, o["qid"]))
        return res
    if a in ("work_wikidata", "person_wikidata"):
        t = "work" if a == "work_wikidata" else "person"
        i = fw(conn, o[t])
        if not exists(conn, t, i):
            raise CurateError(f"{t} not found")
        res["entities"] = [(t, i)]
        res["effects"].append(a)
        if _same_live(conn, a, i, None, {"qid": o["qid"]}):
            res["noop"] = "same decision already live"
            return res
        data = {"qid": o["qid"]}
        if t == "person":
            node = q1(conn, "SELECT natural_key FROM catalog.key_map WHERE entity_type = 'person' AND id = %s ORDER BY natural_key LIMIT 1", (i,))
            if node:
                data["key"] = node["natural_key"]
        res["decisions"].append(write_decision(conn, a, t, i, data=data, source=src, by=by, note=note))
        if t == "person":
            oid = set_field(conn, "person", i, "wikidata_qid", o["qid"], by, src, note)
            if oid:
                res["overrides"].append(oid)
        return res
    raise CurateError(f"unhandled action {a}")


AUDIT_RESULT = {"audited_ok": "ok", "keep_apart": "ok", "reject": "ok", "leave_open": "queued", "skip": "queued",
                "note": None, "rule_change": None}


def line_hash(obj: dict) -> str:
    """sha1 of a decision line (canonical JSON): the same line applied twice is one action."""
    return hashlib.sha1(json.dumps(obj, sort_keys=True, ensure_ascii=False, separators=(",", ":")).encode()).hexdigest()


def apply_line(conn, obj, run_id: int | None, by: str = ACTOR) -> dict:
    """Apply one decision line in its own transaction (a savepoint when already inside one).
    Idempotent: a line whose hash already has a live action is a no-op; so is an `open` that would
    write the note the item already has, and an `audited_ok` already logged in this run (lines
    applied before line_hash existed)."""
    o = parse_line(obj)
    h = line_hash(obj)
    with conn.transaction():
        q(conn, "SET LOCAL lock_timeout = '5s'")
        if q1(conn, "SELECT 1 x FROM catalog.curation_action WHERE line_hash = %s AND revoked_at IS NULL", (h,)):
            return {"ok": True, "noop": "line already applied", "effects": [], "ref": o.get("ref")}
        ref = o.get("ref") if o["action"] == "decide" else None
        queue_id = suggestion_id = None
        reason = o["reason"]
        if ref and ref.startswith("review:"):
            queue_id = int(ref.split(":")[1])
        elif ref and ref.startswith("suggestion:"):
            suggestion_id = int(ref.split(":")[1])
        elif o.get("ref"):   # a direct action found through a note / item: linked in the reason only, so
            reason = f"{reason} (re {o['ref']})"   # revoking it does not reopen that note (admin revoke)
        act = q1(conn, """INSERT INTO catalog.curation_action (run_id, action, confidence, reason, pattern, queue_id, suggestion_id, line_hash)
                          VALUES (%s, 'pending', %s, %s, %s, %s, %s, %s) RETURNING id""",
                 (run_id, o["confidence"], reason, o.get("pattern"), queue_id, suggestion_id, h))
        aid = act["id"]
        if ref:
            src, n = ref.split(":")
            fn = {"review": _decide_review, "suggestion": _decide_suggestion, "override": _decide_owner_edit}.get(src)
            if src == "claim":
                if o["verdict"] not in ("skip", "open"):
                    raise CurateError("claims are verified by people: the curator may only skip or note them")
                r = q1(conn, "SELECT * FROM catalog.claim WHERE id = %s FOR UPDATE", (int(n),))
                if not r:
                    raise CurateError(f"{ref} not found")
                res = {"ref": ref, "effects": ["skip" if o["verdict"] == "skip" else "leave_open"], "decisions": [], "overrides": [],
                       "entities": [(r["entity_type"], str(r["entity_id"]))], "old_note": r["note"], "old_status": r["status"]}
                if o["verdict"] == "skip":
                    q(conn, "UPDATE catalog.claim SET status = 'skipped', decided_by = %s, decided_at = now(), note = %s WHERE id = %s",
                      (by, o["reason"], int(n)))
                elif r["note"] == f"[{by}, {o['confidence']}] {o['reason']}":
                    res["noop"] = "already left open with this note"
                else:
                    q(conn, "UPDATE catalog.claim SET note = %s WHERE id = %s", (f"[{by}, {o['confidence']}] {o['reason']}", int(n)))
            else:
                res = fn(conn, int(n), o, by)
            if not res.get("noop"):
                edit_log(conn, by, {"open": "note"}.get(o["verdict"], o["verdict"]), ref,
                         {"choice": o.get("choice"), "field": o.get("field"), "value": o.get("value"), "note": o["reason"],
                          "old_note": res.get("old_note"), "old_status": res.get("old_status"), "curation_action": aid})
        else:
            res = _direct(conn, o, by, aid)
            if res["decisions"] or res["overrides"] or res.get("patches"):
                edit_log(conn, by, o["action"], f"curation:{aid}", {"note": o["reason"], "line": o})
        check_policy(o["confidence"], res["effects"])
        if res.get("noop"):
            q(conn, "DELETE FROM catalog.curation_action WHERE id = %s", (aid,))
            return {"ok": True, "noop": res["noop"], "effects": res["effects"], "ref": ref}
        ents = [e for e in res["entities"] if e[1]]
        q(conn, """UPDATE catalog.curation_action SET action = %s, entity_type = %s, entity_id = %s, object_id = %s,
                   decision_id = %s, override_id = %s WHERE id = %s""",
          (res["effects"][0], ents[0][0] if ents else None, ents[0][1] if ents else None, ents[1][1] if len(ents) > 1 else None,
           res["decisions"][0] if res["decisions"] else None, res["overrides"][0] if res["overrides"] else None, aid))
        # audit marks: direct actions on works/people/publishers, plus any listed in "audit"
        marks = []
        if not ref:
            result = AUDIT_RESULT.get(res["effects"][0], "fixed")
            if result:
                marks += [(t, i, result) for t, i in ents if t in ("work", "person", "publisher")]
        for t, i in o.get("audit") or []:
            if t in ("work", "person", "publisher") and is_uuid(str(i)):
                marks.append((t, fw(conn, i), "ok"))
        for t, i, result in marks:
            # fingerprint = what the work looked like when audited; probe re-audits it once that changes
            q(conn, """INSERT INTO catalog.curation_audit (entity_type, entity_id, run_id, result, fingerprint)
                       VALUES (%s, %s, %s, %s, (SELECT md5(b.edition_count::text || '|' || b.built_title || '|' || coalesce(array_to_string(b.author_ids, ','), '')) FROM serving.book_search b WHERE b.work_id = %s))
                       ON CONFLICT (entity_type, entity_id) DO UPDATE SET audited_at = now(), run_id = EXCLUDED.run_id,
                       fingerprint = EXCLUDED.fingerprint,
                       result = CASE WHEN catalog.curation_audit.result = 'fixed' AND EXCLUDED.result = 'ok' THEN 'fixed' ELSE EXCLUDED.result END""",
              (t, i, run_id, result, i))
        return {"ok": True, "action_id": aid, "effects": res["effects"], "decisions": res["decisions"], "overrides": res["overrides"],
                "patches": res.get("patches", []), "ref": ref, "entities": ents}


def cmd_apply(conn, path: str, run_id: int | None, dry: bool, by: str = ACTOR) -> dict:
    if not dry:
        if run_id is None:
            raise CurateError("--run is required (start one with: curate run start --mode …)")
        if not q1(conn, "SELECT 1 x FROM catalog.curation_run WHERE id = %s", (run_id,)):
            raise CurateError(f"no run {run_id}")
    text = sys.stdin.read() if path == "-" else Path(path).read_text(encoding="utf-8")
    out, n = [], Counter()
    core = has_core(conn)      # there, answers to staff notes and queue items are taken in by `desk intake`; corrections go to `desk apply`
    for ln, line in enumerate(text.splitlines(), 1):
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        try:
            obj = json.loads(line)
        except json.JSONDecodeError as e:
            out.append({"line": ln, "ok": False, "error": f"bad JSON: {e}"})
            n["error"] += 1
            continue
        if core and obj.get("action") not in ("decide", "note", "rule_change", "audited_ok"):
            out.append({"line": ln, "ok": False, "error": "this catalog has a core: boio_catalog.desk apply takes this line"})
            n["error"] += 1
            continue
        for attempt in range(12):
            try:
                if dry:
                    with conn.transaction() as tx:
                        r = apply_line(conn, obj, run_id, by)
                        raise psycopg.Rollback(tx)
                else:
                    r = apply_line(conn, obj, run_id, by)
                break
            except psycopg.errors.LockNotAvailable:
                time.sleep(15)   # a build is swapping tables: wait for its commit
                r = {"ok": False, "error": "lock timeout (build running?)"}
            except (CurateError, psycopg.Error) as e:
                r = {"ok": False, "error": str(e).strip().splitlines()[0]}
                break
        r = {"line": ln, **r}
        if dry and r.get("ok"):
            r.pop("action_id", None)   # rolled back: that id will not exist
            r["dry_run"] = True
        out.append(r)
        n["noop" if r.get("noop") else "ok" if r.get("ok") else "error"] += 1
    return {"dry_run": dry, "run_id": run_id, "counts": dict(n), "results": out}


# ───────────────────────── revoke ─────────────────────────


def revoke_action(conn, aid: int, by: str = ACTOR) -> dict:
    """Undo one curation action. A decided item (review / suggestion / claim / owner edit) gets the
    admin UI's Undo: its decisions revoked, overrides reverted, the item reopened with its old note.
    A direct action: its decision revoked and its overrides reverted (source 'curation:<id>')."""
    a = q1(conn, "SELECT * FROM catalog.curation_action WHERE id = %s FOR UPDATE", (aid,))
    if not a:
        raise CurateError(f"no action {aid}")
    if a["revoked_at"]:
        return {"action_id": aid, "noop": "already revoked"}
    rb = f"{by}:revoke"
    out = {"action_id": aid, "action": a["action"]}
    log = q1(conn, """SELECT ref, detail FROM catalog.edit_log WHERE actor = %s AND (detail->>'curation_action') = %s
                      ORDER BY id DESC LIMIT 1""", (by, str(aid)))
    ref = log["ref"] if log else None
    if ref and ref.startswith(("review:", "suggestion:", "claim:")):
        src, n = ref.split(":")
        tbl, notecol = {"review": ("catalog.review_queue", "note"), "suggestion": ("catalog.suggestion", "decision_note"),
                        "claim": ("catalog.claim", "note")}[src]
        row = q1(conn, f"SELECT status, decided_by FROM {tbl} WHERE id = %s FOR UPDATE", (int(n),))
        if row and row["status"] not in ("open",) and row["decided_by"] not in (by, None):
            raise CurateError(f"{ref} was decided again by {row['decided_by']}: not touching it")
        out.update(undo_effects(conn, ref, rb))
        q(conn, f"UPDATE {tbl} SET status = 'open', decided_by = NULL, decided_at = NULL, {notecol} = %s WHERE id = %s",
          (log["detail"].get("old_note"), int(n)))
        edit_log(conn, rb, "undo", ref, {"curation_action": aid})
        out["reopened"] = ref
    elif ref and ref.startswith("override:"):
        if a["action"] == "owner_revert":
            raise CurateError("a reverted owner edit cannot be restored here (its override row is gone; see edit_log)")
        q(conn, "UPDATE catalog.override SET check_status = 'pending', checked_by = NULL, checked_at = NULL WHERE id = %s",
          (int(ref.split(":")[1]),))
        edit_log(conn, rb, "undo", ref, {"curation_action": aid})
        out["reopened"] = ref
    else:
        src = f"curation:{aid}"
        d = q(conn, """UPDATE catalog.decision SET revoked_at = now(), revoked_by = %s
                       WHERE (id = %s OR source = %s) AND revoked_at IS NULL RETURNING id""", (rb, a["decision_id"], src))
        ov = q(conn, "SELECT id FROM catalog.override WHERE source = %s ORDER BY created_at DESC", (src,))
        for o in ov:
            revert_override(conn, o["id"])
        pr = clean.revoke_patches(conn, src, rb, commit=False)
        out.update(decisions_revoked=len(d), overrides_reverted=len(ov), patches_revoked=pr)
        if d or ov or pr:
            edit_log(conn, rb, "undo", src, {})
    if a["run_id"] and a["entity_id"]:
        q(conn, "DELETE FROM catalog.curation_audit WHERE run_id = %s AND entity_id = ANY(%s::uuid[])",
          (a["run_id"], [x for x in (a["entity_id"], a["object_id"]) if x]))
    q(conn, "UPDATE catalog.curation_action SET revoked_at = now(), revoked_by = %s WHERE id = %s", (rb, aid))
    return out


def cmd_revoke(conn, run_id: int | None, action_id: int | None, by: str = ACTOR) -> dict:
    ids = [action_id] if action_id else [r["id"] for r in q(conn, """SELECT id FROM catalog.curation_action WHERE run_id = %s
                                                                    AND revoked_at IS NULL ORDER BY id DESC""", (run_id,))]
    out = []
    for i in ids:
        try:
            with conn.transaction():
                out.append(revoke_action(conn, i, by))
        except CurateError as e:
            out.append({"action_id": i, "error": str(e)})
    if run_id:
        with conn.transaction():
            q(conn, "DELETE FROM catalog.curation_audit WHERE run_id = %s", (run_id,))
    return {"revoked": sum(1 for r in out if "error" not in r and not r.get("noop")), "results": out}


# ───────────────────────── report ─────────────────────────


def cmd_person_groups(conn, pid: str) -> dict:
    """Evidence for splitting one person record that holds two or more people (three layers: raw source
    fields that name the author, the clean records' publishers / subjects / years, the catalog's works and
    co-credits). Works are grouped when they share a publisher or a co-credited person, or credit the person
    with the same spelling; each group gets a split_person line to check and fill in (label, reason).
    Evidence only: nothing is decided."""
    pid = fw(conn, pid)
    person = q1(conn, "SELECT id::text, name_bn, name_rom, wikidata_qid, born, died FROM catalog.person WHERE id = %s", (pid,))
    if not person:
        raise CurateError("person not found")
    rows = q(conn, """
        SELECT e.work_id::text w, w.title, w.kind_hint, cs.role, cs.source, cs.source_id, cs.name,
               r.data->>'publisher' publisher, (r.data->>'year')::int yr, r.data->'subjects' subjects, raw.data rawd
        FROM catalog.credit_source cs
        JOIN catalog.edition e ON e.id = cs.edition_id
        JOIN catalog.work w ON w.id = e.work_id
        LEFT JOIN clean.record r ON r.source = cs.source AND r.source_id = cs.source_id
        LEFT JOIN raw.record raw ON raw.source = cs.source AND raw.source_id = cs.source_id
        WHERE cs.person_id = %s""", (pid,))
    co = q(conn, """
        SELECT DISTINCT e.work_id::text w, c2.person_id::text p, c2.role, coalesce(p2.name_bn, p2.name_rom) name
        FROM catalog.contribution c JOIN catalog.edition e ON e.id = c.edition_id
        JOIN catalog.contribution c2 ON c2.edition_id = e.id AND c2.person_id <> c.person_id
        JOIN catalog.person p2 ON p2.id = c2.person_id WHERE c.person_id = %s""", (pid,))
    works: dict = {}
    for r in rows:
        x = works.setdefault(r["w"], {"work": r["w"], "title": r["title"], "kind": r["kind_hint"], "roles": set(),
                                      "spellings": set(), "publishers": set(), "years": set(), "subjects": Counter(),
                                      "raw_author_fields": set(), "co": set()})
        x["roles"].add(r["role"])
        x["spellings"].add(r["name"])
        if r["publisher"]:
            x["publishers"].add(r["publisher"])
        if r["yr"]:
            x["years"].add(r["yr"])
        for sj in r["subjects"] or []:
            x["subjects"][sj] += 1
        for k, v in (r["rawd"] or {}).items():   # raw layer: what the source itself wrote about the author
            if isinstance(v, str) and v and re.search(r"author|writer|by_statement|contributor", k, re.I):
                x["raw_author_fields"].add(f"{r['source']}.{k}: {v[:120]}")
    for r in co:
        if r["w"] in works:
            works[r["w"]]["co"].add((r["p"], r["role"], r["name"]))
    # group: shared publisher, co-credited person, or spelling (a spelling used on every work says nothing)
    ids = list(works)
    parent = {w: w for w in ids}

    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x
    spell_n = Counter(s_ for w in ids for s_ in works[w]["spellings"])
    by: dict = defaultdict(list)
    for w in ids:
        for pub in works[w]["publishers"]:
            by[("pub", pub)].append(w)
        for p_, _, _ in works[w]["co"]:
            by[("co", p_)].append(w)
        for s_ in works[w]["spellings"]:
            if spell_n[s_] < len(ids):
                by[("spelling", s_)].append(w)
    for ws in by.values():
        for w in ws[1:]:
            parent[find(w)] = find(ws[0])
    groups: dict = defaultdict(list)
    for w in ids:
        groups[find(w)].append(w)
    out = []
    for g in sorted(groups.values(), key=len, reverse=True):
        subj = sum((works[w]["subjects"] for w in g), Counter())
        yrs = sorted(y for w in g for y in works[w]["years"])
        out.append({
            "works": [{**{k: v for k, v in works[w].items() if k not in ("subjects", "co")},
                       "roles": sorted(works[w]["roles"]), "spellings": sorted(works[w]["spellings"]),
                       "publishers": sorted(works[w]["publishers"]), "years": sorted(works[w]["years"]),
                       "raw_author_fields": sorted(works[w]["raw_author_fields"])[:4],
                       "co_credits": sorted(f"{n} ({r_})" for _, r_, n in works[w]["co"])} for w in g],
            "years": [yrs[0], yrs[-1]] if yrs else None,
            "top_subjects": [s_ for s_, _ in subj.most_common(6)],
            "spellings": sorted({s_ for w in g for s_ in works[w]["spellings"]}),
        })
    lines = [{"action": "split_person", "person": pid, "works": [w["work"] for w in g["works"]], "label": "FILL",
              "reason": "FILL: what tells this group apart", "confidence": "FILL"} for g in out[1:]]
    return {"person": person, "works": len(ids), "groups": out,
            "split_lines": lines,
            "note": "Groups are only joined by shared publisher, co-credit or spelling: check each one (titles, "
                    "subjects, years, raw author fields) before splitting; the largest group stays on the record."}


def cmd_report(conn, since: str | None) -> dict:
    since = since or (dt.date.today() - dt.timedelta(days=7)).isoformat()
    per_day = q(conn, """SELECT to_char(a.at, 'YYYY-MM-DD') AS day, a.action, count(*)::int n FROM catalog.curation_action a
                         WHERE a.at >= %s AND a.revoked_at IS NULL GROUP BY 1, 2 ORDER BY 1, 2""", (since,))
    per_kind = q(conn, """SELECT coalesce(rq.kind, CASE WHEN a.suggestion_id IS NOT NULL THEN 'note/report' ELSE 'probe/direct' END) kind,
                          a.action, a.confidence, count(*)::int n FROM catalog.curation_action a LEFT JOIN catalog.review_queue rq ON rq.id = a.queue_id
                          WHERE a.at >= %s AND a.revoked_at IS NULL GROUP BY 1, 2, 3 ORDER BY 1, 4 DESC""", (since,))
    revoked = q1(conn, "SELECT count(*)::int n FROM catalog.curation_action WHERE revoked_at >= %s", (since,))["n"]
    queue = q(conn, """SELECT kind, count(*) FILTER (WHERE status = 'open')::int open, count(*) FILTER (WHERE status = 'skipped')::int skipped,
                       count(*) FILTER (WHERE status IN ('accepted', 'rejected'))::int decided,
                       count(*) FILTER (WHERE decided_by = %s)::int by_curator FROM catalog.review_queue GROUP BY kind ORDER BY 2 DESC""", (ACTOR,))
    notes = q1(conn, """SELECT count(*) FILTER (WHERE is_staff AND status = 'open')::int staff_open,
                        count(*) FILTER (WHERE NOT is_staff AND status = 'open')::int reader_open,
                        count(*) FILTER (WHERE status = 'skipped')::int skipped FROM catalog.suggestion""")
    cov = {}
    for n in (100, 500, 1000, 3000):
        r = q1(conn, """SELECT count(a.entity_id)::int done FROM (SELECT work_id FROM serving.book_search WHERE visibility <> 'hidden'
                        ORDER BY popularity DESC NULLS LAST, work_id LIMIT %s) t
                        LEFT JOIN catalog.curation_audit a ON a.entity_type = 'work' AND a.entity_id = t.work_id""", (n,))
        cov[f"top_{n}"] = f"{r['done']}/{n}"
    runs = q(conn, "SELECT id, started_at, finished_at, mode, summary->'actions' actions, journal FROM catalog.curation_run WHERE started_at >= %s ORDER BY id", (since,))
    live = q(conn, """SELECT kind, count(*)::int n FROM catalog.decision WHERE decided_by = %s AND revoked_at IS NULL GROUP BY kind ORDER BY 2 DESC""", (ACTOR,))
    last_build = q1(conn, "SELECT greatest(last_vacuum, last_autovacuum) t FROM pg_stat_user_tables WHERE schemaname = 'catalog' AND relname = 'work'")
    pending = q1(conn, "SELECT count(*)::int n FROM catalog.decision WHERE revoked_at IS NULL AND created_at > %s",
                 ((last_build or {}).get("t") or dt.datetime(1970, 1, 1, tzinfo=dt.timezone.utc),))
    patterns = q(conn, """SELECT pattern, count(*)::int n FROM catalog.curation_action WHERE pattern IS NOT NULL AND revoked_at IS NULL
                          AND at >= %s GROUP BY 1 ORDER BY 2 DESC LIMIT 20""", (since,))
    return {"since": since, "actions_per_day": per_day, "actions_per_kind": per_kind, "revoked_since": revoked, "patterns": patterns,
            "queue": queue, "notes": notes, "audited_coverage": cov, "runs": runs, "live_curator_decisions": live,
            "last_build_guess": (last_build or {}).get("t"), "decisions_since_last_build": pending["n"]}


# ───────────────────────── CLI ─────────────────────────


def main(argv=None) -> None:
    p = argparse.ArgumentParser(prog="boio_catalog curate", description=__doc__.split("\n\n")[0])
    sub = p.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("run", help="start / finish a curation run")
    rs = r.add_subparsers(dest="sub", required=True)
    s = rs.add_parser("start")
    s.add_argument("--mode", required=True, choices=("notes", "queue", "probe", "rules", "mixed"))
    s.add_argument("--actor", default=ACTOR)
    s = rs.add_parser("finish")
    s.add_argument("run_id", type=int)
    s.add_argument("--journal")
    s.add_argument("--extra", help="JSON object merged into the run summary (build stats …)")
    s = sub.add_parser("notes", help="open staff notes and reader reports with evidence")
    s.add_argument("--limit", type=int, default=20)
    s.add_argument("--include-skipped", action="store_true")
    s.add_argument("--out")
    s = sub.add_parser("queue", help="a batch of open review items with evidence")
    s.add_argument("--kind", required=True)
    s.add_argument("--n", type=int, default=25)
    s.add_argument("--seed")
    s.add_argument("--status", default="open", help="comma list: open,skipped")
    s.add_argument("--include-seen", action="store_true", help="also items this curator already left open with a note")
    s.add_argument("--out")
    s = sub.add_parser("probe", help="neighbourhood of popular works not yet audited")
    s.add_argument("--top", type=int)
    s.add_argument("--offset", type=int, default=0)
    s.add_argument("--title")
    s.add_argument("--author")
    s.add_argument("--include-audited", action="store_true")
    s.add_argument("--out")
    s = sub.add_parser("show", help="evidence for one entity")
    s.add_argument("--work")
    s.add_argument("--person")
    s.add_argument("--publisher")
    s.add_argument("--edition")
    s.add_argument("--out")
    s = sub.add_parser("apply", help="apply a decisions JSONL file ('-' = stdin)")
    s.add_argument("path")
    s.add_argument("--run", type=int)
    s.add_argument("--dry-run", action="store_true")
    s.add_argument("--out")
    s = sub.add_parser("revoke", help="undo a run or one action")
    g = s.add_mutually_exclusive_group(required=True)
    g.add_argument("--run", type=int)
    g.add_argument("--action", type=int)
    s = sub.add_parser("person-groups", help="evidence for splitting a person record that holds several people")
    s.add_argument("--person", required=True)
    s.add_argument("--out")
    s = sub.add_parser("report", help="what was done, what is left")
    s.add_argument("--since")
    s.add_argument("--out")
    a = p.parse_args(argv)

    conn = connect()
    conn.autocommit = True
    q(conn, "SET statement_timeout = '300s'")
    try:
        if a.cmd == "run" and a.sub == "start":
            jdump(run_start(conn, a.mode, a.actor))
        elif a.cmd == "run":
            jdump(run_finish(conn, a.run_id, a.journal, json.loads(a.extra) if a.extra else None))
        elif a.cmd == "notes":
            jdump(cmd_notes(conn, a.limit, a.include_skipped), a.out)
        elif a.cmd == "queue":
            jdump(cmd_queue(conn, a.kind, a.n, a.seed, a.include_seen, a.status.split(",")), a.out)
        elif a.cmd == "probe":
            if not (a.top or a.title or a.author):
                raise CurateError("probe needs --top N, --title or --author")
            jdump(cmd_probe(conn, a.top, a.title, a.author, a.include_audited, a.offset), a.out)
        elif a.cmd == "person-groups":
            jdump(cmd_person_groups(conn, a.person), a.out)
        elif a.cmd == "show":
            if a.work:
                jdump(neighbourhood(conn, a.work), a.out)
            elif a.person or a.publisher or a.edition:
                t, i = ("person", a.person) if a.person else ("publisher", a.publisher) if a.publisher else ("edition", a.edition)
                jdump(card(conn, t, i), a.out)
            else:
                raise CurateError("show needs --work, --person, --publisher or --edition")
        elif a.cmd == "apply":
            res = cmd_apply(conn, a.path, a.run, a.dry_run)
            jdump(res, a.out)
            if res["counts"].get("error"):
                sys.exit(2)
        elif a.cmd == "revoke":
            jdump(cmd_revoke(conn, a.run, a.action))
        elif a.cmd == "report":
            jdump(cmd_report(conn, a.since), a.out)
    except CurateError as e:
        print(json.dumps({"error": str(e)}, ensure_ascii=False))
        sys.exit(1)
