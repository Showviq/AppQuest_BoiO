"""Author pass: every author spelling in clean.record ↔ a Wikidata person, with evidence (D-046).

Candidates come from layer 2 (clean.record), never from the published catalog: an author whose
books are not published (docs/catalog/taking-in.md "Backed") must still be looked up, or a Wikidata link could
never bring the books back. Steps, each resumable (raw.record keeps what was fetched):

  lookup    exact label / alias of a human item, per spelling (bn; en + mul for Latin; a library
            (ALA-LC) spelling also by its Bangla conversion), batches over the query service
            → raw 'wikidata_name' (spelling → candidate QIDs, empty lists too)
  fuzzy     spellings with no exact candidate and 2+ credited titles: Wikidata full-text search,
            each word fuzzy (word~), humans only, top 5 → raw 'wikidata_name_fuzzy'. Same evidence
            rule below, so a near spelling only ever proposes candidates
  entities  the candidates' items: labels, aliases, occupation, citizenship, dates, sitelinks
            (spellings with more than MAX_CANDIDATES candidates are not followed)
            → raw 'wikidata_author'
  works     works whose author (P50) is a candidate, with bn / en / mul labels and aliases
            → raw 'wikidata_author_works'
  wiki      the bn / en Wikipedia article of candidates with no work evidence (plain text)
            → raw 'wikipedia_author'
  match     evidence per spelling → clean.author_match (dry run unless --apply)

Evidence (docs/catalog/people.md "Linking people": never by label alone): one of the item's works has the
title_key of a title credited to that spelling (4+ letters, not generic), or its Wikipedia article
names such a title (6+ letters, 2+ words or 8+ letters, not generic). Exactly one candidate with
evidence → match; several → review; none → no match. A common name (2+ candidates, 10+ credited
titles) needs 2+ evidence titles, else review. A looser profile test (unique exact label,
writer occupation, BD / IN citizenship) only puts the name in review: 2 of 30 sampled were wrong.

Politeness: sequential, ≤ 1 request/second per host, maxlag, Retry-After (sources/wikipedia.Client).
"""
from __future__ import annotations

import hashlib
import html
import json
import random
import re
import time
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

from ..alalc import is_alalc, to_bangla_name
from ..db import upsert_raw
from ..text import credit_kind, is_bangla, is_generic_title
from .wikipedia import WIKIDATA, Client

SPARQL = "https://query.wikidata.org/sparql"
SRC_FUZZY = "wikidata_name_fuzzy"
SRC_NAME, SRC_ITEM, SRC_WORKS, SRC_WIKI = "wikidata_name", "wikidata_author", "wikidata_author_works", "wikipedia_author"
LANGS = "bn|en|mul"
WRITER = {"Q36180", "Q49757", "Q6625963", "Q482980", "Q11774202", "Q214917", "Q333634", "Q4853732",
          "Q15949613", "Q822146", "Q1930187", "Q18844224", "Q12144794", "Q3579035"}
COMMON_TITLES = 10    # with 2+ namesakes, a spelling on this many titles needs 2+ titles of evidence
MAX_CANDIDATES = 10   # a name shared by more Wikidata people (Wei Wang: 405) is left as "too many namesakes"
SOUTH_ASIA = {"Q902", "Q668", "Q129286", "Q843", "Q1775277"}   # BD, IN, British India, PK, Dominion of India


def _nfc(s: str) -> str:
    return unicodedata.normalize("NFC", html.unescape(s or "")).strip()


_NOT_NAME = re.compile(r"[\d()\[\]{}*@#/\\\"“”،؛]|cent\.|\b(?:team|group|editors?|scholars|writers|authors?|poets?)\b", re.I)


def name_like(n: str) -> bool:
    """A spelling worth looking up as a person: 2–60 characters, at most 6 words, no digits,
    brackets or group words (credit_kind already dropped placeholders and organisations)."""
    return 2 <= len(n) <= 60 and len(n.split()) <= 6 and not _NOT_NAME.search(n)


# ───────────────────────── candidates (layer 2) ─────────────────────────

def spellings(conn) -> dict[str, dict]:
    """spelling → {titles: [...], keys: {title_key …}} from every clean record's authors."""
    rows = conn.execute("""
        SELECT a, array_agg(DISTINCT r.data->>'title') FILTER (WHERE r.data->>'title' IS NOT NULL),
               array_agg(DISTINCT k) FILTER (WHERE k IS NOT NULL AND length(k) >= 4)
        FROM clean.record r, jsonb_array_elements_text(coalesce(r.data->'authors', '[]')) a,
             LATERAL (VALUES (catalog.title_key(r.data->>'title')), (catalog.title_key(r.data->>'title_rom'))) t(k)
        GROUP BY a""").fetchall()
    out = {}
    for name, titles, keys in rows:
        n = _nfc(name)
        if not n or not name_like(n) or credit_kind(n):
            continue
        e = out.setdefault(n, {"titles": set(), "keys": set()})
        e["titles"] |= set(titles or ())
        e["keys"] |= set(keys or ())
    return out


def literals(name: str) -> list[str]:
    """SPARQL literals to look the spelling up by."""
    if is_bangla(name):
        return [f'{json.dumps(name, ensure_ascii=False)}@bn']
    forms = {name}
    if name.isupper() or name.islower():
        forms.add(name.title())
    out = []
    for f in forms:
        out += [f'{json.dumps(f, ensure_ascii=False)}@en', f'{json.dumps(f, ensure_ascii=False)}@mul']
    if is_alalc(name):
        b = to_bangla_name(name)
        if b:
            out.append(f'{json.dumps(b, ensure_ascii=False)}@bn')
    return out


def _lit_value(lit: str) -> str:
    return json.loads(lit.rsplit("@", 1)[0])


def _sparql(client: Client, q: str) -> list[dict]:
    """The query service allows about 60 s of query time a minute per client: rest as long as the
    query took, so a sequential run uses half of it and is not throttled (HTTP 429)."""
    t = time.monotonic()
    j = client.get(SPARQL, {"query": q}, post=True)
    time.sleep(min(30.0, time.monotonic() - t))
    return j.get("results", {}).get("bindings", [])


def _done(conn, source: str) -> set[str]:
    return {r[0] for r in conn.execute("SELECT source_id FROM raw.record WHERE source = %s", (source,))}


# ───────────────────────── fetch steps ─────────────────────────

def lookup(conn, client: Client, batch: int = 60, limit: int | None = None) -> dict:
    sp = spellings(conn)
    done = _done(conn, SRC_NAME)
    todo = [n for n in sorted(sp) if n not in done]
    if limit:
        todo = todo[:limit]
    st = Counter(spellings=len(sp), todo=len(todo))
    t0 = time.monotonic()
    for i in range(0, len(todo), batch):
        chunk = todo[i:i + batch]
        lits = {lit: n for n in chunk for lit in literals(n)}
        q = ("SELECT ?lit ?item WHERE { VALUES ?lit { " + " ".join(lits) + " } "
             "?item rdfs:label|skos:altLabel ?lit . ?item wdt:P31 wd:Q5 . }")
        found = defaultdict(set)
        for b in _sparql(client, q):
            v = b["lit"]["value"]
            lang = b["lit"].get("xml:lang")
            key = f'{json.dumps(v, ensure_ascii=False)}@{lang}'
            name = lits.get(key)
            if name:
                found[name].add(b["item"]["value"].rsplit("/", 1)[1])
        upsert_raw(conn, SRC_NAME, [(n, {"qids": sorted(found.get(n, ()))}) for n in chunk])
        conn.commit()
        st["with candidates"] += sum(1 for n in chunk if found.get(n))
        if (i // batch) % 50 == 0:
            print(f"  lookup {i + len(chunk)}/{len(todo)} ({time.monotonic() - t0:.0f}s, {client.requests} requests)", flush=True)
    return dict(st)


def fuzzy(conn, client: Client, limit: int | None = None, min_titles: int = 2) -> dict:
    sp = spellings(conn)
    exact = {r[0]: r[1]["qids"] for r in conn.execute("SELECT source_id, data FROM raw.record WHERE source = %s", (SRC_NAME,))}
    done = _done(conn, SRC_FUZZY)
    todo = sorted((n for n, q in exact.items() if not q and n in sp and len(sp[n]["titles"]) >= min_titles
                   and n not in done), key=lambda n: (-len(sp[n]["titles"]), n))   # most titles first
    if limit:
        todo = todo[:limit]
    st = Counter(todo=len(todo))
    for i, n in enumerate(todo):
        words = [w for w in re.findall(r"[^\W\d_](?:[^\W\d_]|[\u0981-\u0983\u09bc-\u09d7])*", n) if len(w) >= 2]
        if not words:
            continue
        q = " ".join(f"{w}~" for w in words) + " haswbstatement:P31=Q5"
        j = client.get(WIKIDATA, {"action": "query", "list": "search", "srsearch": q, "srlimit": "5", "srnamespace": "0"})
        qids = [h["title"] for h in (j.get("query") or {}).get("search", []) if re.fullmatch(r"Q\d+", h.get("title", ""))]
        upsert_raw(conn, SRC_FUZZY, [(n, {"qids": qids})])
        conn.commit()
        st["with candidates"] += bool(qids)
        if i % 500 == 0:
            print(f"  fuzzy {i}/{len(todo)} ({client.requests} requests)", flush=True)
    return dict(st)


def _claim_ids(e: dict, p: str) -> list[str]:
    out = []
    for c in (e.get("claims") or {}).get(p, []):
        v = ((c.get("mainsnak") or {}).get("datavalue") or {}).get("value")
        if isinstance(v, dict) and v.get("id"):
            out.append(v["id"])
    return out


def _year(e: dict, p: str) -> int | None:
    for c in (e.get("claims") or {}).get(p, []):
        v = ((c.get("mainsnak") or {}).get("datavalue") or {}).get("value")
        m = re.match(r"[+-](\d{4})", (v or {}).get("time", "") if isinstance(v, dict) else "")
        if m:
            return int(m.group(1))
    return None


def _candidate_qids(conn) -> set[str]:
    return {q for (d,) in conn.execute("SELECT data FROM raw.record WHERE source IN (%s, %s)", (SRC_NAME, SRC_FUZZY))
            if len(d["qids"]) <= MAX_CANDIDATES for q in d["qids"]}


def entities(conn, client: Client, qids: set[str] | None = None) -> dict:
    """qids: fetch these instead of the lookup candidates (the reference registry's award winners)."""
    todo = sorted((qids if qids is not None else _candidate_qids(conn)) - _done(conn, SRC_ITEM))
    for i in range(0, len(todo), 50):
        j = client.get(WIKIDATA, {"action": "wbgetentities", "ids": "|".join(todo[i:i + 50]),
                                  "props": "labels|aliases|claims|sitelinks|descriptions", "languages": LANGS})
        rows = []
        for q, e in (j.get("entities") or {}).items():
            if "missing" in e:
                continue
            names = {lg: [e["labels"][lg]["value"]] if lg in (e.get("labels") or {}) else [] for lg in ("bn", "en", "mul")}
            for lg in names:
                names[lg] += [a["value"] for a in (e.get("aliases") or {}).get(lg, [])]
            sl = e.get("sitelinks") or {}
            rows.append((q, {"qid": q, "names": names,
                             "desc": {lg: d["value"] for lg, d in (e.get("descriptions") or {}).items()},
                             "occupation": _claim_ids(e, "P106"), "citizenship": _claim_ids(e, "P27"),
                             "notable_work": _claim_ids(e, "P800"),
                             "born": _year(e, "P569"), "died": _year(e, "P570"),
                             "bnwiki": (sl.get("bnwiki") or {}).get("title"), "enwiki": (sl.get("enwiki") or {}).get("title")}))
        upsert_raw(conn, SRC_ITEM, rows)
        conn.commit()
    return {"items fetched": len(todo)}


def works(conn, client: Client, batch: int = 40) -> dict:
    todo = sorted(_candidate_qids(conn) - _done(conn, SRC_WORKS))
    for i in range(0, len(todo), batch):
        chunk = todo[i:i + batch]
        q = ("SELECT ?a ?l WHERE { VALUES ?a { " + " ".join(f"wd:{x}" for x in chunk) + " } "
             "?w wdt:P50 ?a . ?w rdfs:label|skos:altLabel ?l . FILTER(LANG(?l) IN (\"bn\", \"en\", \"mul\")) }")
        got = defaultdict(set)
        for b in _sparql(client, q):
            got[b["a"]["value"].rsplit("/", 1)[1]].add(b["l"]["value"])
        upsert_raw(conn, SRC_WORKS, [(x, {"labels": sorted(got.get(x, ()))}) for x in chunk])
        conn.commit()
        if (i // batch) % 50 == 0:
            print(f"  works {i + len(chunk)}/{len(todo)} ({client.requests} requests)", flush=True)
    return {"items": len(todo)}


def _wiki_text(client: Client, lang: str, title: str) -> str:
    j = client.get(f"https://{lang}.wikipedia.org/w/api.php",
                   {"action": "query", "prop": "extracts", "explaintext": "1", "titles": title, "redirects": "1"})
    pages = (j.get("query") or {}).get("pages") or []
    return (pages[0].get("extract") or "") if pages else ""


def wiki(conn, client: Client, limit: int | None = None) -> dict:
    """Articles of candidates that the works step gives no evidence for (computed by match)."""
    need = match(conn, apply=False, quiet=True)["wiki_needed"]
    done = _done(conn, SRC_WIKI)
    todo = [x for x in need if x not in done]
    if limit:
        todo = todo[:limit]
    for i, key in enumerate(todo):
        lang, title = key.split(":", 1)
        upsert_raw(conn, SRC_WIKI, [(key, {"text": _wiki_text(client, lang, title)[:60000]})])
        conn.commit()
        if i % 200 == 0:
            print(f"  wiki {i}/{len(todo)} ({client.requests} requests)", flush=True)
    return {"articles": len(todo)}


# ───────────────────────── match ─────────────────────────

def _keys(conn, texts) -> dict[str, str]:
    texts = sorted({t for t in texts if t})
    out = {}
    for i in range(0, len(texts), 5000):
        for t, k in conn.execute("SELECT t, catalog.title_key(t) FROM unnest(%s::text[]) t", (texts[i:i + 5000],)):
            out[t] = k
    return out


def _distinctive(title: str) -> bool:
    t = _nfc(title)
    letters = len(re.findall(r"[^\W\d_]", t))
    return letters >= 6 and (len(t.split()) >= 2 or letters >= 8) and not is_generic_title(t)


def _norm(s: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^\w\s]", " ", _nfc(s).lower()))


def match(conn, apply: bool = False, tag: str | None = None, quiet: bool = False, out: Path | None = None) -> dict:
    sp = spellings(conn)
    names = {r[0]: r[1]["qids"] for r in conn.execute("SELECT source_id, data FROM raw.record WHERE source = %s", (SRC_NAME,))}
    fz = {r[0]: r[1]["qids"] for r in conn.execute("SELECT source_id, data FROM raw.record WHERE source = %s", (SRC_FUZZY,))}
    via = {n: "fuzzy" for n, q in names.items() if not q and fz.get(n)}
    names = {n: (q or fz.get(n, [])) for n, q in names.items()}
    items = {r[0]: r[1] for r in conn.execute("SELECT source_id, data FROM raw.record WHERE source = %s", (SRC_ITEM,))}
    wlabels = {r[0]: r[1]["labels"] for r in conn.execute("SELECT source_id, data FROM raw.record WHERE source = %s", (SRC_WORKS,))}
    wtext = {r[0]: r[1]["text"] for r in conn.execute("SELECT source_id, data FROM raw.record WHERE source = %s", (SRC_WIKI,))}
    keys = _keys(conn, [l for ls in wlabels.values() for l in ls])
    label_owners = Counter(_nfc(n) for it in items.values() for n in set(it["names"].get("bn", [])))
    st, rows, wiki_needed, samples = Counter(), [], [], defaultdict(list)
    for name, cands in names.items():
        e = sp.get(name)
        if e is None:
            continue
        st["spellings looked up"] += 1
        if len(cands) > MAX_CANDIDATES:
            st["too many namesakes"] += 1
            continue
        cands = [q for q in cands if q in items]
        if not cands:
            st["no candidate"] += 1
            continue
        st["with candidates"] += 1
        ev = {}
        for q in cands:
            hit = sorted({l for l in wlabels.get(q, []) if keys.get(l) and len(keys[l]) >= 4 and keys[l] in e["keys"]
                          and not is_generic_title(l)})
            if hit:
                ev[q] = {"rule": "wikidata work", "titles": hit[:3]}
                continue
            it = items[q]
            for lg in ("bn", "en"):
                art = it.get(f"{lg}wiki")
                if not art:
                    continue
                k = f"{lg}:{art}"
                if k not in wtext:
                    wiki_needed.append(k)
                    continue
                body = _norm(wtext[k])
                named = sorted(t for t in e["titles"] if _distinctive(t) and f" {_norm(t)} " in f" {body} ")
                if named:
                    ev[q] = {"rule": f"{lg} wikipedia article", "titles": named[:3]}
                    break
        if len(ev) == 1 and len(cands) >= 2 and len(e["titles"]) >= COMMON_TITLES and len(next(iter(ev.values()))["titles"]) < 2:
            # a common name (namesakes on Wikidata, many books here) explained by one title: the
            # spelling may stand for several people (রফিকুল ইসলাম), so it is reviewed, not matched
            st["review: common name, one title of many"] += 1
            rows.append((name, None, "review", "common name, one title of many", json.dumps(ev, ensure_ascii=False), cands))
        elif len(ev) == 1:
            q, why = next(iter(ev.items()))
            if via.get(name):
                why["lookup"] = "fuzzy"
            st[f"match: {why['rule']}{' (fuzzy name)' if via.get(name) else ''}"] += 1
            rows.append((name, q, "match", why["rule"], json.dumps(why, ensure_ascii=False), cands))
            samples["match"].append((name, q, why))
        elif len(ev) > 1:
            st["review: several with evidence"] += 1
            rows.append((name, None, "review", "several candidates with evidence", json.dumps(ev, ensure_ascii=False), cands))
        else:
            # the looser profile test: review only, never a match
            if len(cands) == 1 and is_bangla(name):
                it = items[cands[0]]
                if (set(it["occupation"]) & WRITER and set(it["citizenship"]) & SOUTH_ASIA
                        and label_owners.get(name, 0) <= 1):
                    st["review: profile test only"] += 1
                    rows.append((name, None, "review", "profile test only (no title evidence)",
                                 json.dumps({"qid": cands[0], "desc": it["desc"].get("en") or it["desc"].get("bn")},
                                            ensure_ascii=False), cands))
                    samples["profile"].append((name, cands[0], {"titles": sorted(e["titles"])[:3], "desc": it["desc"].get("en")}))
                    continue
            st["no evidence"] += 1
    res = {**dict(st), "wiki_needed": sorted(set(wiki_needed))}
    if not quiet:
        print({k: v for k, v in res.items() if k != "wiki_needed"}, "wikipedia articles still to read:", len(res["wiki_needed"]))
    if out:
        out.mkdir(parents=True, exist_ok=True)
        random.seed(17)
        for kind, xs in samples.items():
            with open(out / f"author_match_{kind}.tsv", "w", encoding="utf-8") as f:
                for name, q, why in random.sample(xs, min(30, len(xs))):
                    it = items[q]
                    f.write("\t".join([name, q, "; ".join(it["names"].get("bn", [])[:1] + it["names"].get("en", [])[:1]),
                                       (it["desc"].get("en") or it["desc"].get("bn") or ""), json.dumps(why, ensure_ascii=False)]) + "\n")
    if apply:
        tag = tag or "wd-authors:" + hashlib.sha1(str(time.time()).encode()).hexdigest()[:6]
        with conn.transaction():
            conn.execute("DELETE FROM clean.author_match")
            with conn.cursor() as cur:
                cur.executemany("""INSERT INTO clean.author_match (spelling, qid, status, rule, evidence, candidates, tag)
                                   VALUES (%s, %s, %s, %s, %s, %s, %s)""", [(*r, tag) for r in rows])
        conn.commit()   # the reads above opened a transaction: the block was only a savepoint
        res["written"] = len(rows)
    return res
