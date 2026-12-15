"""Author profiles from Wikidata + Wikipedia, and literary award winner lists (`enrich fetch`).

Raw records (never edited; build and `enrich` read them):
  wikidata_profile   (id = person QID)  labels/aliases/descriptions (bn, en), life dates with
                     precision (P569/P570), places (P19/P20), awards (P166 with the P585 year),
                     genres (P136), movements (P135), occupations (P106), notable works (P800),
                     languages (P1412), citizenship (P27), native name (P1559), images (P18 with
                     the Commons licence), bn/en sitelinks
  wikidata_label     (id = QID)  bn/en labels of every item a profile points to (places, awards …)
  wikipedia_person   (id = person QID)  intro of the bn and en article (CC BY-SA 4.0; a fact
                     source for Boi-O summaries and a tier-3 candidate, never shown as is)
  wikipedia_award_list (id = page title)  winner list pages (enwiki), wikitext + revision; the
                     linked article of every winner is resolved to its QID (`links`)

Politeness as sources/wikipedia.py: one request at a time, ≤ 1 request/second per host, maxlag,
Retry-After, batch endpoints (50 ids per wbgetentities / pageprops / imageinfo call, 20 intros
per extracts call). WIKIMEDIA_CONTACT must be set (a project URL). Nothing personal is sent.
"""
from __future__ import annotations

import datetime as dt
import re

from ..db import upsert_raw
from .wikidata import _commons, claim_ids, claim_values
from .wikipedia import WIKIDATA, Client, clean_extract

SRC_PROFILE = "wikidata_profile"
SRC_LABEL = "wikidata_label"
SRC_WIKI = "wikipedia_person"
SRC_AWARDS = "wikipedia_award_list"
ENWIKI = "https://en.wikipedia.org/w/api.php"

ITEM_PROPS = ("P19", "P20", "P136", "P135", "P106", "P800", "P1412", "P27")

# Winner lists (enwiki): page title → the award's article (its QID is looked up, not hardcoded).
AWARD_PAGES = {
    **{f"List of Bangla Academy Literary Award recipients ({a}–{b})": "Bangla Academy Literary Award"
       for a, b in (("1960", "1969"), ("1970", "1979"), ("1980", "1989"), ("1990", "1999"), ("2000", "2009"),
                    ("2010", "2019"), ("2020", "2029"))},
    **{f"List of Ekushey Padak award recipients ({a}–{b})": "Ekushey Padak"
       for a, b in (("1976", "1979"), ("1980", "1989"), ("1990", "1999"), ("2000", "2009"), ("2010", "2019"),
                    ("2020", "2029"))},
    "Ananda Puraskar": "Ananda Puraskar",
    "List of Sahitya Akademi Award winners for Bengali": "Sahitya Akademi Award",
    "Rabindra Puraskar": "Rabindra Puraskar",
}
# Pages that also list other prizes (Bal Sahitya, Yuva, translation prizes): only this section counts.
AWARD_SECTIONS = {"List of Sahitya Akademi Award winners for Bengali": "Sahitya Akademi Award winners"}


def _time(e: dict, prop: str) -> dict | None:
    """Best (preferred, else first normal) time value → {"date": "YYYY[-MM[-DD]]", "year", "precision"}."""
    best = None
    for c in (e.get("claims") or {}).get(prop, []):
        s = c.get("mainsnak") or {}
        if s.get("snaktype") != "value" or c.get("rank") == "deprecated":
            continue
        v = (s.get("datavalue") or {}).get("value") or {}
        if c.get("rank") == "preferred" or best is None:
            best = v
            if c.get("rank") == "preferred":
                break
    if not best or not isinstance(best, dict):
        return None
    m = re.match(r"^([+-])(\d+)-(\d\d)-(\d\d)", best.get("time") or "")
    if not m or m.group(1) == "-":
        return None
    prec = best.get("precision") or 0
    y, mo, d = int(m.group(2)), m.group(3), m.group(4)
    if prec < 9:
        return None
    date = f"{y:04d}" + (f"-{mo}" if prec >= 10 else "") + (f"-{d}" if prec >= 11 else "")
    cal = "julian" if (best.get("calendarmodel") or "").endswith("Q1985786") else "gregorian"
    return {"date": date, "year": y, "precision": prec, "calendar": cal}


def _awards(e: dict) -> list[dict]:
    out = []
    for c in (e.get("claims") or {}).get("P166", []):
        s = c.get("mainsnak") or {}
        if s.get("snaktype") != "value" or c.get("rank") == "deprecated":
            continue
        q = ((s.get("datavalue") or {}).get("value") or {}).get("id")
        if not q:
            continue
        years = []
        for qv in (c.get("qualifiers") or {}).get("P585", []):
            m = re.match(r"^\+(\d{4})-", ((qv.get("datavalue") or {}).get("value") or {}).get("time") or "")
            if m and (((qv.get("datavalue") or {}).get("value") or {}).get("precision") or 0) >= 9:
                years.append(int(m.group(1)))
        out.append({"qid": q, "year": min(years) if years else None})
    return out


def _labels(e: dict) -> dict:
    return {k: v["value"] for k, v in (e.get("labels") or {}).items() if k in ("bn", "en")}


def fetch_profiles(conn, client: Client, qids: list[str], verbose: bool = True) -> dict:
    """Wikidata items of these people (+ labels of what they point to, Commons licences of P18)."""
    today = dt.date.today().isoformat()
    ents: dict = {}
    qids = sorted(set(qids))
    for i in range(0, len(qids), 50):
        j = client.get(WIKIDATA, {"action": "wbgetentities", "ids": "|".join(qids[i:i + 50]),
                                  "props": "labels|aliases|descriptions|claims|sitelinks", "languages": "bn|en"})
        ents.update(j.get("entities") or {})
    refs, files = set(), set()
    rows = []
    for q in qids:
        e = ents.get(q) or {}
        if not e or e.get("missing") is not None:
            continue
        if e.get("redirects"):
            continue
        items = {p: claim_ids(e, p) for p in ITEM_PROPS}
        awards = _awards(e)
        refs.update(x for v in items.values() for x in v)
        refs.update(a["qid"] for a in awards)
        imgs = [f for f in claim_values(e, "P18") if isinstance(f, str)]
        files.update(imgs)
        rows.append([q, {
            "qid": q, "p31": claim_ids(e, "P31"),
            "labels": _labels(e),
            "aliases": {k: [a["value"] for a in vs] for k, vs in (e.get("aliases") or {}).items() if k in ("bn", "en")},
            "descriptions": {k: v["value"] for k, v in (e.get("descriptions") or {}).items() if k in ("bn", "en")},
            "born": _time(e, "P569"), "died": _time(e, "P570"),
            "birth_place": items["P19"], "death_place": items["P20"], "genres": items["P136"],
            "movements": items["P135"], "occupations": items["P106"], "notable": items["P800"],
            "languages": items["P1412"], "citizenship": items["P27"], "awards": awards,
            "native": [v.get("text") for v in claim_values(e, "P1559") if isinstance(v, dict) and v.get("text")],
            "pseudonyms": [v for v in claim_values(e, "P742") if isinstance(v, str) and v.strip()],
            "image_files": imgs,
            "sitelinks": {k: v.get("title") for k, v in (e.get("sitelinks") or {}).items() if k in ("bnwiki", "enwiki")},
            "fetched": today,
        }])
    images = _commons(client, sorted(files)) if files else {}
    for _, d in rows:
        d["images"] = [images.get(f, {"file": f}) for f in d.pop("image_files")]
    upsert_raw(conn, SRC_PROFILE, rows)
    n_labels = fetch_labels(conn, client, sorted(refs))
    if verbose:
        print(f"profiles: {len(rows)} people, {len(images)} images, {n_labels} labels fetched", flush=True)
    return {"profiles": len(rows), "images": len(images), "labels": n_labels}


def fetch_labels(conn, client: Client, qids: list[str]) -> int:
    have = {r[0] for r in conn.execute("SELECT source_id FROM raw.record WHERE source = %s AND source_id = ANY(%s)",
                                       (SRC_LABEL, qids))}
    todo = [q for q in qids if q not in have]
    rows = []
    for i in range(0, len(todo), 50):
        j = client.get(WIKIDATA, {"action": "wbgetentities", "ids": "|".join(todo[i:i + 50]),
                                  "props": "labels|claims", "languages": "bn|en"})
        for q, e in (j.get("entities") or {}).items():
            rows.append((q, {"qid": q, "labels": _labels(e), "p31": claim_ids(e, "P31")}))
    upsert_raw(conn, SRC_LABEL, rows)
    return len(rows)


def fetch_intros(conn, client: Client, sitelinks: dict[str, dict], verbose: bool = True) -> int:
    """QID → {"bnwiki": title, "enwiki": title}: the intro of each article (20 titles per request)."""
    today = dt.date.today().isoformat()
    out: dict[str, dict] = {q: {} for q in sitelinks}
    for lang in ("bn", "en"):
        by_title = {s[f"{lang}wiki"]: q for q, s in sitelinks.items() if s.get(f"{lang}wiki")}
        titles = sorted(by_title)
        api = f"https://{lang}.wikipedia.org/w/api.php"
        for i in range(0, len(titles), 20):
            chunk = titles[i:i + 20]
            j = client.get(api, {"action": "query", "prop": "extracts|info", "exintro": "1", "explaintext": "1",
                                 "exlimit": "20", "redirects": "1", "titles": "|".join(chunk)})
            qy = j.get("query") or {}
            back = {}
            for n in (qy.get("normalized") or []) + (qy.get("redirects") or []):
                back[n["to"]] = back.get(n["from"], n["from"])
            for p in qy.get("pages") or []:
                src = back.get(p.get("title"), p.get("title"))
                q = by_title.get(src)
                text = clean_extract(p.get("extract")) if not p.get("missing") else None
                if q and text:
                    t = p["title"]
                    out[q][lang] = {"title": t, "revid": p.get("lastrevid"), "extract": text,
                                    "url": f"https://{lang}.wikipedia.org/wiki/{t.replace(' ', '_')}"}
    rows = [(q, {"qid": q, **d, "license": "CC BY-SA 4.0", "fetched": today}) for q, d in out.items() if d]
    upsert_raw(conn, SRC_WIKI, rows)
    if verbose:
        print(f"intros: {len(rows)} people with a bn or en intro", flush=True)
    return len(rows)


# ───────────────────────── award winner lists ─────────────────────────

_REF = re.compile(r"<ref[^>/]*/>|<ref[^>]*>.*?</ref>", re.S | re.I)
_LINK = re.compile(r"\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]")
_YEAR = re.compile(r"^(?:\s*(?:rowspan|colspan|style|align|scope)\s*=\s*\"?[^|\"]*\"?\s*\|)*\s*'*(1[89]\d\d|20\d\d)\b")


def _strip_templates(s: str) -> str:
    """Drop {{cite …}} and other templates (keeps {{ill|Name|bn|…}} as plain text, unlinked)."""
    prev = None
    while prev != s:
        prev = s
        s = re.sub(r"\{\{[^{}]*\}\}", " ", s)
    return s


def parse_award_page(wikitext: str, section: str | None = None) -> list[tuple[int, str]]:
    """(year, linked article title) for every winner line. The year comes from a heading with
    exactly one year (== 1985 ==), or a list item / table cell starting with a year (*1971 – …,
    |rowspan="2"|1950, | 1955); every link up to the next year belongs to it. Links to files,
    categories and the award itself are dropped; links to books and genres are harmless (only
    QIDs of linked authors are ever used)."""
    text = _strip_templates(_REF.sub("", wikitext))
    year = None
    out = []
    inside = section is None
    for line in text.splitlines():
        s = line.strip()
        if not s:
            continue
        if section is not None and re.match(r"^==[^=].*[^=]==$", s):
            inside = s.strip("= ").lower() == section.lower()
            year = None
            continue
        if not inside:
            continue
        if s.startswith("=") and s.endswith("="):
            ys = re.findall(r"\b(1[89]\d\d|20\d\d)\b", s)
            year = int(ys[0]) if len(ys) == 1 else None
            continue
        if s.startswith(("{|", "|}", "!", "|-", "|+")):
            continue
        body = s.lstrip("*#:|").strip()
        m = _YEAR.match(body)
        if m:
            year = int(m.group(1))
        if year is None:
            continue
        for t in _LINK.findall(body):
            t = t.strip()
            if not t or ":" in t[:12] and t.split(":", 1)[0].lower() in ("file", "image", "category", "wikt", "w"):
                continue
            out.append((year, t[0].upper() + t[1:]))
    return out


def fetch_awards(conn, client: Client, verbose: bool = True) -> dict:
    today = dt.date.today().isoformat()
    titles = sorted(AWARD_PAGES)
    pages = {}
    for i in range(0, len(titles), 10):
        j = client.get(ENWIKI, {"action": "query", "titles": "|".join(titles[i:i + 10]), "redirects": "1",
                                "prop": "revisions", "rvprop": "content|ids|timestamp", "rvslots": "main"})
        for p in (j.get("query") or {}).get("pages") or []:
            rev = (p.get("revisions") or [{}])[0]
            txt = ((rev.get("slots") or {}).get("main") or {}).get("content")
            if txt:
                pages[p["title"]] = {"revid": rev.get("revid"), "timestamp": rev.get("timestamp"), "wikitext": txt}
    links = {t for pt, d in pages.items() for _, t in parse_award_page(d["wikitext"], AWARD_SECTIONS.get(pt))}
    links |= set(AWARD_PAGES.values())
    qid_of = resolve_titles(client, ENWIKI, sorted(links))
    rows = []
    for t, d in pages.items():
        award = AWARD_PAGES.get(t, t)
        winners = [{"year": y, "title": lt, "qid": qid_of.get(lt)}
                   for y, lt in parse_award_page(d["wikitext"], AWARD_SECTIONS.get(t))]
        rows.append((t, {"title": t, "url": "https://en.wikipedia.org/wiki/" + t.replace(" ", "_"),
                         "award": award, "award_qid": qid_of.get(award), "revid": d["revid"],
                         "timestamp": d["timestamp"], "license": "CC BY-SA 4.0", "winners": winners,
                         "wikitext": d["wikitext"], "fetched": today}))
    upsert_raw(conn, SRC_AWARDS, rows)
    award_qids = {r[1]["award_qid"] for r in rows if r[1]["award_qid"]}
    winner_qids = {w["qid"] for r in rows for w in r[1]["winners"] if w["qid"]}
    fetch_labels(conn, client, sorted(award_qids | winner_qids))   # winners' labels: classic authors (enrich select)
    n = sum(len(r[1]["winners"]) for r in rows)
    if verbose:
        print(f"awards: {len(rows)} pages, {n} winner lines, {sum(1 for r in rows for w in r[1]['winners'] if w['qid'])} "
              f"with a QID", flush=True)
    return {"pages": len(rows), "winners": n}


def resolve_titles(client: Client, api: str, titles: list[str]) -> dict[str, str]:
    """Article titles → Wikidata QIDs (pageprops wikibase_item, redirects followed), 50 per request."""
    out = {}
    for i in range(0, len(titles), 50):
        chunk = titles[i:i + 50]
        j = client.get(api, {"action": "query", "titles": "|".join(chunk), "redirects": "1",
                             "prop": "pageprops", "ppprop": "wikibase_item"})
        qy = j.get("query") or {}
        back: dict[str, set] = {}
        for n in (qy.get("normalized") or []):
            back.setdefault(n["to"], set()).add(n["from"])
        for n in (qy.get("redirects") or []):
            srcs = back.get(n["from"], set()) | {n["from"]}
            back.setdefault(n["to"], set()).update(srcs)
        for p in qy.get("pages") or []:
            q = (p.get("pageprops") or {}).get("wikibase_item")
            if not q:
                continue
            for t in back.get(p["title"], set()) | {p["title"]}:
                out[t] = q
    return out
