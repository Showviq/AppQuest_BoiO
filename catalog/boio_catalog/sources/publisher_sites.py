"""Publishers' own websites: author photos and book covers (D-061 addendum).

    python -m boio_catalog publishers-site fetch [kathaprokash]   site → raw (polite: 1 request/second)
    python -m boio_catalog publishers-site match [kathaprokash]   raw → clean.publisher_media (strict matches)
    python -m boio_catalog covers apply                           shows them (catalog.cover, person.profile.photo)
    python -m boio_catalog covers mirror                          copies the images to our storage

A publisher shows its authors and books to sell them, so its own pictures are the best source for its
own books (and a future partner will upload them anyway). Bios are stored, not shown (like store
descriptions: ask the publisher first). Every site is an adapter in SITES: add a publisher there.

Matching (precision first, docs/catalog/covers.md "Covers"):
- author → person: a person credited as author on one of this publisher's editions whose Bangla or
  Latin name equals the site's (catalog.norm); exactly one such person.
- book → edition: an edition of this publisher whose title equals the site's (catalog.norm) and whose
  work credits the site's author (matched person, or the same name); exactly one work.
"""
from __future__ import annotations

import json
import time

import httpx

from ..db import upsert_raw

USER_AGENT = "BoiO-catalog/1.0 (book catalog; publisher pages)"


def _get(client: httpx.Client, url: str):
    for attempt in range(4):
        r = client.get(url)
        if r.status_code in (429, 500, 502, 503, 504):
            time.sleep(5 * (attempt + 1))
            continue
        r.raise_for_status()
        time.sleep(1.0)   # 1 request/second
        return r.json()
    r.raise_for_status()


# ───────────── adapters: site → (authors, books) in one shape ─────────────

def kathaprokash(client: httpx.Client) -> tuple[list[dict], list[dict]]:
    img = "https://assets.professorsprokashon.com"
    authors, page = [], 1
    while True:
        j = _get(client, f"https://admin.kathaprokash.com/api/author/all?page={page}")
        for a in j.get("data") or []:
            authors.append({"id": str(a["id"]), "name": a.get("author_name"), "name_en": a.get("author_name_en"),
                            "photo": img + a["image"] if a.get("image") else None, "bio_html": a.get("description"),
                            "page": f"https://kathaprokash.com/author/{a['id']}"})
        if page >= (j.get("last_page") or 1):
            break
        page += 1
    books = []
    for p in _get(client, "https://kathaprokash.com/products.json") or []:
        books.append({"id": str(p["id"]), "title": p.get("product_name"), "title_en": p.get("product_name_en"),
                      "cover": img + p["image"] if p.get("image") else None,
                      "author_ids": [str(a.get("author_id")) for a in p.get("author") or []],
                      "author_name": p.get("author_name"), "author_name_en": p.get("author_name_en")})
    return authors, books


# key → (adapter, publisher names in the catalog, the site's home page)
SITES = {"kathaprokash": (kathaprokash, ["কথাপ্রকাশ", "Kathaprokash"], "https://kathaprokash.com")}


def fetch(conn, site: str) -> dict:
    adapter = SITES[site][0]
    with httpx.Client(headers={"User-Agent": USER_AGENT}, timeout=60, follow_redirects=True) as client:
        authors, books = adapter(client)
    a = upsert_raw(conn, f"site_{site}_author", ((x["id"], x) for x in authors))
    b = upsert_raw(conn, f"site_{site}_book", ((x["id"], x) for x in books))
    conn.commit()
    res = {"authors": a, "books": b}
    print(f"publishers-site fetch {site}: {res}")
    return res


# ───────────── matching ─────────────

DDL = """
CREATE TABLE IF NOT EXISTS clean.publisher_media (
  site        text NOT NULL,                  -- SITES key
  kind        text NOT NULL CHECK (kind IN ('photo', 'cover')),
  source_id   text NOT NULL,                  -- the site's author or book id
  entity_type text NOT NULL,                  -- person | edition
  entity_id   uuid NOT NULL,
  url         text NOT NULL,                  -- the site's image
  page        text,                           -- where it is shown on the site
  note        text,                           -- how it matched
  PRIMARY KEY (site, kind, source_id, entity_id)
)"""


def match(conn, site: str) -> dict:
    conn.execute(DDL)
    names = SITES[site][1]
    pubs = [r[0] for r in conn.execute(
        "SELECT id FROM catalog.publisher WHERE name_bn = ANY(%s) OR name_en = ANY(%s)", (names, names))]
    if not pubs:
        raise SystemExit(f"{site}: no publisher named {names} in the catalog")
    norm = lambda s: conn.execute("SELECT catalog.norm(%s)", (s or "",)).fetchone()[0]
    # people credited as authors on this publisher's editions, by normalized name
    people: dict[str, set] = {}
    for pid, bn, rom in conn.execute("""
        SELECT DISTINCT p.id::text, catalog.norm(p.name_bn), catalog.norm(p.name_rom)
        FROM catalog.edition e JOIN catalog.contribution c ON c.edition_id = e.id AND c.role = 'author'
        JOIN catalog.person p ON p.id = c.person_id WHERE e.publisher_id = ANY(%s)""", (pubs,)):
        for k in {bn, rom} - {None, ""}:
            people.setdefault(k, set()).add(pid)
    rows, st = [], {"authors": 0, "authors matched": 0, "authors ambiguous": 0, "books": 0, "books matched": 0,
                    "books ambiguous": 0, "books no edition": 0}
    a_raw = dict(conn.execute("SELECT source_id, data FROM raw.record WHERE source = %s", (f"site_{site}_author",)).fetchall())
    person_of: dict[str, str] = {}
    for sid, a in a_raw.items():
        st["authors"] += 1
        hits = set().union(*(people.get(norm(n), set()) for n in (a.get("name"), a.get("name_en")) if n))
        if len(hits) == 1:
            pid = next(iter(hits))
            person_of[sid] = pid
            st["authors matched"] += 1
            if a.get("photo"):
                rows.append((site, "photo", sid, "person", pid, a["photo"], a.get("page"), "name on a publisher edition"))
        elif hits:
            st["authors ambiguous"] += 1
    # this publisher's editions by normalized title, with their work's author people
    eds: dict[str, list] = {}
    for eid, wid, t, wt, auth in conn.execute("""
        SELECT e.id::text, e.work_id::text, catalog.norm(e.title), catalog.norm(w.title),
               coalesce(array_agg(DISTINCT c.person_id::text) FILTER (WHERE c.person_id IS NOT NULL), '{}')
        FROM catalog.edition e JOIN catalog.work w ON w.id = e.work_id
        LEFT JOIN catalog.edition e2 ON e2.work_id = e.work_id
        LEFT JOIN catalog.contribution c ON c.edition_id = e2.id AND c.role = 'author'
        WHERE e.publisher_id = ANY(%s) GROUP BY 1, 2, 3, 4""", (pubs,)):
        for k in {t, wt} - {None, ""}:
            eds.setdefault(k, []).append((eid, wid, set(auth)))
    for sid, b in conn.execute("SELECT source_id, data FROM raw.record WHERE source = %s", (f"site_{site}_book",)):
        st["books"] += 1
        if not b.get("cover"):
            continue
        cands = [x for k in {norm(b.get("title")), norm(b.get("title_en"))} - {""} for x in eds.get(k, [])]
        if not cands:
            st["books no edition"] += 1
            continue
        want = {person_of[a] for a in b.get("author_ids") or [] if a in person_of}
        want |= set().union(*(people.get(norm(n), set()) for n in (b.get("author_name"), b.get("author_name_en")) if n))
        ok = [x for x in cands if x[2] & want]
        works = {x[1] for x in ok}
        if len(works) != 1:
            st["books ambiguous" if len(works) > 1 else "books no edition"] += 1
            continue
        st["books matched"] += 1
        for eid, _w, _a in {x[0]: x for x in ok}.values():
            rows.append((site, "cover", sid, "edition", eid, b["cover"], SITES[site][2], "title + author on a publisher edition"))
    with conn.transaction():
        conn.execute("DELETE FROM clean.publisher_media WHERE site = %s", (site,))
        with conn.cursor() as cur:
            cur.executemany("""INSERT INTO clean.publisher_media (site, kind, source_id, entity_type, entity_id, url, page, note)
                               VALUES (%s, %s, %s, %s, %s, %s, %s, %s) ON CONFLICT DO NOTHING""", rows)
    conn.commit()
    st["rows"] = len(rows)
    print(f"publishers-site match {site}: {st}")
    return st


def main(argv: list[str]) -> None:
    import argparse
    from ..db import connect
    p = argparse.ArgumentParser(prog="boio_catalog publishers-site")
    p.add_argument("cmd", choices=["fetch", "match"])
    p.add_argument("sites", nargs="*", help=f"default: all ({', '.join(SITES)})")
    a = p.parse_args(argv)
    conn = connect()
    for s in a.sites or list(SITES):
        (fetch if a.cmd == "fetch" else match)(conn, s)
