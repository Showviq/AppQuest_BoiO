"""How well known a foreign writer is, from several signals (docs/catalog/imports.md): the writer decides which of their lesser-read books come in.

    collect DUMPDIR OUT            the writers in question, with what we hold → authors.json (local only)
    wiki OUT                       Wikipedia languages and page views → wiki.json (50 names a request, one a second; can be resumed)
    score DUMPDIR OUT              tiers and the books each would bring in → scored.json, score.tsv

Open Library's own reader numbers are too small to rank single books, so they are only summed over a writer's books.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sqlite3
import time
from collections import Counter, defaultdict
from pathlib import Path

import httpx

from .db import connect
from .sources.wikipedia import CONTACT_ENV, DEFAULT_CONTACT

# Wikimedia asks automated clients for a contact: ours is the public repository (sources/wikipedia.py)
AGENT = f"BoiO-catalog/0.1 ({os.environ.get(CONTACT_ENV) or DEFAULT_CONTACT})"
MIN_TOTAL = 100                     # readers over all books: below this only writers with a Bangla edition are looked at
WRITER = re.compile(r"author|writer|novelist|poet|playwright|dramatist|essayist|journalist|philosopher|historian|scientist|psycholog|"
                    r"economist|theolog|cartoonist|illustrator|mangaka|manga|screenwriter|biographer|critic|activist|physicist|"
                    r"biologist|professor|academic|businessman|entrepreneur|speaker|politician|president|scholar|mathematician|"
                    r"psychiatrist|physician|lawyer|theorist|storyteller|humorist|spiritual|monk|guru|investor|sociolog|linguist", re.I)
# (points 1, points 2): a signal is weak, or strong
CUTS = {"bangla": (1, 3), "shop": (2, 6), "langs": (12, 30), "views": (8_000, 40_000), "readers": (500, 2_000)}


def points(a: dict) -> dict[str, int]:
    """0, 1 or 2 for each signal; Wikipedia's two numbers move together, so the better one counts once."""
    p = {k: sum((a.get(k) or 0) >= c for c in cuts) for k, cuts in CUTS.items()}
    return {"bangla": p["bangla"], "shop": p["shop"], "wiki": max(p["langs"], p["views"]), "readers": p["readers"]}


def tier(a: dict) -> str:
    """popular: strong on two signals, or on one with something on two more. known: strong on one, or something on two. other: the rest."""
    p = points(a)
    strong, some = sum(v == 2 for v in p.values()), sum(v > 0 for v in p.values())
    return "popular" if strong >= 2 or strong and some >= 3 else "known" if strong or some >= 2 else "other"


def link(conn, db, red: dict, names: dict, qid: dict, ids: dict[str, set]) -> None:
    """Our people ↔ Open Library's writers: by a Wikidata item, by a book both hold with one writer, by an unshared Latin name."""
    one = lambda it: {k: next(iter(v)) for k, v in it.items() if len(v) == 1}  # noqa: E731
    person_of = one(_sets((q, p) for p, q in qid.items()))
    for a, (_, w) in names.items():
        if w and w in person_of:
            ids[a].add(person_of[w])
    linked = {p for ps in ids.values() for p in ps}
    writers = _sets(conn.execute("SELECT work_id::text, person_id::text FROM serving.work_author"))
    votes = defaultdict(Counter)
    for w, v in conn.execute("""SELECT entity_id::text, value FROM catalog.identifier WHERE entity_type = 'work' AND scheme = 'ol_work' UNION
                                SELECT e.work_id::text, substr(i.value, 4) FROM catalog.identifier i JOIN catalog.edition e ON e.id = i.entity_id
                                WHERE i.scheme = 'purok' AND i.value LIKE 'ol:OL%'"""):
        k = v.rsplit("/", 1)[-1]
        row = db.execute("SELECT authors FROM work WHERE ol = ?", (red.get(k, k),)).fetchone()
        au = json.loads(row[0] or "[]") if row else []
        if len(au) == 1 and len(writers.get(w, ())) == 1:
            votes[next(iter(writers[w]))][au[0]] += 1
    for p, c in votes.items():
        (a, n), rest = c.most_common(1)[0], sum(c.values())
        if p not in linked and n * 2 > rest:
            ids[a].add(p)
            linked.add(p)
    plain = lambda t: re.sub(r"[^a-z]", "", t.lower())  # noqa: E731
    theirs = one(_sets((plain(n), a) for a, (n, _) in names.items() if n and len(plain(n)) > 7))
    for p, t in conn.execute("SELECT entity_id::text, text FROM catalog.alias WHERE entity_type = 'person' AND text ~ '[A-Za-z]'"):
        if p not in linked and (a := theirs.get(plain(t))):
            ids[a].add(p)


def _sets(pairs) -> dict[str, set]:
    out = defaultdict(set)
    for k, v in pairs:
        out[k].add(v)
    return out


def collect(dump: Path, out: Path) -> None:
    conn = connect()
    conn.execute("SET max_parallel_workers_per_gather = 0")
    db = sqlite3.connect(dump / "ol.sqlite")
    red = dict(db.execute("SELECT old, new FROM redirect"))
    total, books, best = Counter(), Counter(), Counter()
    for rd, au in db.execute("SELECT readers, authors FROM work"):
        for a in dict.fromkeys(json.loads(au or "[]")[:3]):
            total[a] += rd or 0
            books[a] += 1
            best[a] = max(best[a], rd or 0)
    ids, qid = defaultdict(set), {}
    for p, scheme, v in conn.execute("""SELECT entity_id::text, scheme, value FROM catalog.identifier
                                        WHERE entity_type = 'person' AND scheme IN ('ol_author', 'wikidata')"""):
        if scheme == "wikidata":
            qid[p] = v
        else:
            k = v.rsplit("/", 1)[-1]
            ids[red.get(k, k)].add(p)
    names = {a: (n, w) for a, n, w in db.execute("SELECT ol, name, wikidata FROM author")}
    link(conn, db, red, names, qid, ids)
    held = {p: (b, f, t, s) for p, b, f, t, s in conn.execute("""
        SELECT a.person_id::text, count(DISTINCT w.id) FILTER (WHERE w.orig_lang = 'bn'),
               count(DISTINCT w.id) FILTER (WHERE w.orig_lang <> 'bn'),
               count(DISTINCT w.id) FILTER (WHERE w.orig_lang <> 'bn' AND e.lang = 'bn'),
               count(DISTINCT w.id) FILTER (WHERE w.orig_lang <> 'bn' AND i.value IS NOT NULL)
        FROM serving.work_author a JOIN catalog.work w ON w.id = a.work_id JOIN catalog.edition e ON e.work_id = w.id
        LEFT JOIN catalog.identifier i ON i.entity_id = e.id AND i.scheme = 'rokomari_id' GROUP BY 1""")}
    langs = dict(conn.execute("""SELECT data->>'qid', CASE jsonb_typeof(data->'sitelinks') WHEN 'number' THEN (data->>'sitelinks')::int
                                 WHEN 'object' THEN (SELECT count(*)::int FROM jsonb_object_keys(data->'sitelinks'))
                                 WHEN 'array' THEN jsonb_array_length(data->'sitelinks') END
                                 FROM raw.record WHERE source = 'wikidata_profile'"""))
    latin = defaultdict(list)
    for p, t in conn.execute("SELECT entity_id::text, text FROM catalog.alias WHERE entity_type = 'person' AND text ~ '^[A-Za-zÀ-ɏ .''-]+$'"):
        latin[p].append(t)
    rows, ours = [], 0
    for a in set(total) | set(ids):
        hs = [held[p] for p in ids.get(a, ()) if p in held]
        bn, foreign, bangla, shop = (sum(h[i] for h in hs) for i in range(4)) if hs else (0, 0, 0, 0)
        if total[a] < MIN_TOTAL and not bangla or a not in names:
            continue
        if bn > foreign:
            ours += 1                                          # a Bangla writer: verified author by author, not imported
            continue
        q = next((qid[p] for p in ids.get(a, ()) if p in qid), None) or names[a][1]
        rows.append({"ol": a, "name": names[a][0], "qid": q, "langs": langs.get(q), "readers": total[a], "books": books[a], "best": best[a], "bangla": bangla,
                     "shop": shop, "held": foreign, "persons": sorted(ids.get(a, ())), "latin": [t for p in sorted(ids.get(a, ())) for t in latin[p]][:3]})
    rows.sort(key=lambda r: -r["readers"])
    out.mkdir(parents=True, exist_ok=True)
    (out / "authors.json").write_text(json.dumps(rows, ensure_ascii=False), encoding="utf-8")
    print(len(rows), "writers |", ours, "Bangla writers left aside | with a Wikidata id", sum(bool(r["qid"]) for r in rows),
          "| with a Bangla edition", sum(r["bangla"] > 0 for r in rows))


class Wiki:
    """Wikimedia's public API: one request a second, stop at the first refusal."""

    def __init__(self):
        self.http = httpx.Client(headers={"User-Agent": AGENT}, timeout=60)
        self.last = 0.0

    def get(self, host: str, **params) -> dict:
        time.sleep(max(0.0, self.last + 1 - time.time()))
        r = self.http.post(f"https://{host}/w/api.php", data={"format": "json", "formatversion": 2, "maxlag": 5, **params})
        self.last = time.time()
        if r.status_code in (403, 429):
            raise SystemExit(f"{host} refused ({r.status_code}): stopped, run again later")
        r.raise_for_status()
        j = r.json()
        if "error" in j:
            if j["error"].get("code") != "maxlag":
                raise SystemExit(f"{host}: {j['error']}")
            time.sleep(10)
            return self.get(host, **params)
        return j

    def pages(self, host: str, titles: list[str], prop: str, **extra) -> dict[str, dict]:
        """{asked title: page}: 60 days of views (`pageviews`, slow: a few pages an answer), or item, description, languages."""
        got, back, more = {}, {}, {}
        while True:
            j = self.get(host, action="query", prop=prop, titles="|".join(titles), redirects=1, **extra, **more)
            q = j.get("query", {})
            for step in ("normalized", "redirects"):
                for x in q.get(step, ()):
                    back[x["from"]] = x["to"]
            for p in q.get("pages", ()):
                g = got.setdefault(p["title"], {})
                g.setdefault("views", {}).update(p.pop("pageviews", None) or {})
                g.update(p)
            if "continue" not in j:
                break
            more = j["continue"]
        res = {}
        for t in titles:
            u = t
            for _ in range(3):
                u = back.get(u, u)
            if (p := got.get(u)) and not p.get("missing") and not p.get("invalid"):
                pp = p.get("pageprops") or {}
                res[t] = {"title": p["title"], "views": sum(v or 0 for v in p["views"].values()), "qid": pp.get("wikibase_item"),
                          "desc": p.get("description") or "", "dis": "disambiguation" in pp, "langs": 1 + (p.get("langlinkscount") or 0),
                          "bn": next((x["title"] for x in p.get("langlinks") or () if x["lang"] == "bn"), None)}
        return res


def batches(xs: list, n: int = 50):
    for i in range(0, len(xs), n):
        yield xs[i:i + n]


def wiki(out: Path) -> None:
    """English Wikipedia knows the item, the languages and the Bangla page of a name: Wikidata itself need not be asked."""
    rows = json.loads((out / "authors.json").read_text(encoding="utf-8"))
    f = out / "wiki.json"
    st = json.loads(f.read_text(encoding="utf-8")) if f.exists() else {"page": {}, "en": {}, "bn": {}}
    w = Wiki()

    def save():
        f.write_text(json.dumps(st, ensure_ascii=False), encoding="utf-8")

    ask = [t for t in dict.fromkeys(n for r in rows for n in names_of(r)) if t not in st["page"]]
    for b in batches(ask):
        got = w.pages("en.wikipedia.org", b, "langlinkscount|langlinks|pageprops|description", lllang="bn", lllimit=500)
        st["page"].update({t: got.get(t) for t in b})
        save()
    print("looked up by name:", len(ask), "found", sum(bool(p) for p in st["page"].values()), flush=True)
    fame(rows, st)
    open_ = [r["page"] for r in sorted(rows, key=lambda r: not views_matter(r)) if r["page"] and (views_matter(r) or r["tier"] != "other")]
    for k, field in (("en", "title"), ("bn", "bn")):
        ask = [t for t in dict.fromkeys(p[field] for p in open_ if p[field]) if t not in st[k]]
        for b in batches(ask):
            got = w.pages(f"{k}.wikipedia.org", b, "pageviews")
            st[k].update({t: (got.get(t) or {}).get("views", 0) for t in b})
            save()
            print(k, "page views", sum(t in st[k] for t in ask), "of", len(ask), flush=True)


def names_of(r: dict) -> list[str]:
    """What to look a writer up by: Open Library's name when it is in Latin letters, and ours."""
    return [n for n in dict.fromkeys([r["name"], *r.get("latin", ())]) if n and re.search("[A-Za-z]", n) and "|" not in n][:3]


def views_matter(r: dict) -> bool:
    """Page views are asked for first where they could move the writer to another tier, and not at all for the rest of `other`."""
    return tier(r | {"views": 0}) != tier(r | {"views": 10 ** 9})


def writer(p: dict | None) -> bool:
    """A page found by the name alone counts only when it says it is about somebody who writes."""
    return bool(p and p.get("qid") and not p.get("dis") and WRITER.search(p.get("desc") or ""))


def page_of(r: dict, pages: dict) -> dict | None:
    """The writer's page: the same Wikidata item, or, where we know no item, a page about somebody who writes."""
    found = [p for n in names_of(r) if (p := pages.get(n))]
    return next((p for p in found if (p["qid"] == r["qid"] if r["qid"] else writer(p))), None)


def fame(rows: list[dict], st: dict) -> None:
    for r in rows:
        p = r["page"] = page_of(r, st["page"])
        r["langs"] = max(p["langs"] if p else 0, r.get("langs") or 0)
        r["views_en"] = st["en"].get(p["title"]) if p else None  # None: no page, or not asked
        r["views_bn"] = st["bn"].get(p["bn"]) if p and p["bn"] else None
        r["views"] = (r["views_en"] or 0) + 20 * (r["views_bn"] or 0)         # a Bangla view is our own readers: weighs more
        r["points"], r["tier"] = points(r), tier(r)


def score(dump: Path, out: Path) -> None:
    rows = json.loads((out / "authors.json").read_text(encoding="utf-8"))
    f = out / "wiki.json"                                      # without it: the language counts we hold, no page views
    fame(rows, json.loads(f.read_text(encoding="utf-8")) if f.exists() else {"page": {}, "en": {}, "bn": {}})
    by = {r["ol"]: r["tier"] for r in rows}
    db = sqlite3.connect(dump / "ol.sqlite")
    done = {o for (o,) in connect().execute("SELECT ol FROM ref.ol_work WHERE status <> 'waiting'")}
    eds = Counter(w for w, langs in db.execute("SELECT work, langs FROM edition NOT INDEXED") if '"eng"' in (langs or ""))
    n, order = defaultdict(Counter), {"popular": 0, "known": 1, "other": 2}
    for ol, rd, au in db.execute("SELECT ol, readers, authors FROM work"):
        if ol in done:
            continue
        t = min((by.get(a, "other") for a in json.loads(au or "[]")[:3]), key=order.get, default="other")
        e = eds.get(ol, 0)
        n[t]["all"] += 1
        n[t]["english edition"] += e >= 1
        for k in (2, 3, 5, 10):
            n[t][f"{k}+ english editions"] += e >= k
    print(Counter(r["tier"] for r in rows))
    for t in order:
        print(t, dict(n[t]))
    (out / "scored.json").write_text(json.dumps(rows, ensure_ascii=False), encoding="utf-8")
    cols = ("tier", "name", "bangla", "shop", "langs", "views_en", "views_bn", "readers", "books", "held", "ol")
    (out / "score.tsv").write_text("\n".join("\t".join("" if x is None else str(x) for x in r) for r in [cols] + [[r[c] for c in cols] for r in sorted(
        rows, key=lambda r: (order[r["tier"]], -sum(r["points"].values()), -r["readers"]))]), encoding="utf-8")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sp = ap.add_subparsers(dest="cmd", required=True)
    for name, args in (("collect", ("dump", "out")), ("wiki", ("out",)), ("score", ("dump", "out"))):
        s = sp.add_parser(name)
        for a in args:
            s.add_argument(a, type=Path)
    a = vars(ap.parse_args())
    {"collect": collect, "wiki": wiki, "score": score}[a.pop("cmd")](**a)


if __name__ == "__main__":
    main()
