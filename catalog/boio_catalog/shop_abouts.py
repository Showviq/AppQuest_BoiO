"""Abouts for works from the shop's own descriptions (D-101, docs/catalog/abouts.md "Shop descriptions", docs/catalog/abouts.md).

    python -m boio_catalog shop-abouts stats
    python -m boio_catalog shop-abouts fetch --limit 1000        slow (5 s a page): most popular first, never a page twice
    python -m boio_catalog shop-abouts deal DIR --writers 5      a folder per writer + facts/works.json + planted wrong texts
    python -m boio_catalog shop-abouts check DIR w1              what a program can see in one writer's drafts
    python -m boio_catalog shop-abouts collect DIR --checkers 2  planted texts scored, quotes checked, a folder per checker
    python -m boio_catalog shop-abouts sample DIR                a random 30 of the checked texts, with their quotes, to read
    python -m boio_catalog shop-abouts finish DIR --tag ai:enrich-N   verdicts kept + texts loaded (then `enrich apply`)

DIR is a private folder (under .data/). Writers and checkers follow catalog/briefs/. A work a reader has judged is not
dealt again: verdicts are kept in raw.record, source `shop_about_verdict`.
"""
from __future__ import annotations

import argparse
import json
import random
import re
import sys
from collections import Counter
from pathlib import Path

from .db import connect, upsert_raw
from .enrich import DESC_MAX, _fold, shape_problem
from .sources import rokomari_page

VERDICT = "shop_about_verdict"
KINDS = ("written", "excerpt", "contents", "sales", "about-author", "other-book", "thin")
LEAST_TEXT = 150      # characters: a shorter page text has never given two sentences
MOST_TEXT = 6000
PLANTED = 0.04        # share of works that get another book's text, to see whether the writers notice
NEAR = 3              # a planted work stands this close to a dealt one: ids run in order, one from elsewhere gives itself away
COPIED_RUN = 6        # words in a row shared with the source: copied
PRAISE = re.compile(
    r"(?i)\b(renowned|famous|popular|prominent|eminent|noted|acclaimed|celebrated|leading|distinguished|bestsell\w*|gripping|"
    r"heart-?warming|must-read|masterpiece|beloved|classic)\b|"
    r"বেস্ট ?সেলার|অসাধারণ|অনবদ্য|কালজয়ী|রকমারি|বিখ্যাত|খ্যাতিমান|খ্যাতনামা|জনপ্রিয়|বিশিষ্ট|প্রখ্যাত|স্বনামধন্য|বর্তমানে|সুপরিচিত")
_DIGITS = str.maketrans("০১২৩৪৫৬৭৮৯", "0123456789")

# Listed works without an About that have a Rokomari page, most popular first; one page a work, the latest seen
WANTED = r"""SELECT DISTINCT ON (b.popularity, b.work_id) b.work_id::text AS id, o.url
             FROM serving.book_search b JOIN catalog.work w ON w.id = b.work_id
                  JOIN catalog.edition e ON e.work_id = w.id JOIN catalog.offer o ON o.edition_id = e.id
             WHERE b.visibility = 'listed' AND w.kind_hint IS DISTINCT FROM 'scripture' AND w.description IS NULL AND o.url LIKE '%%rokomari.com/book/%%'
               AND NOT EXISTS (SELECT 1 FROM raw.record r WHERE r.source = 'rokomari_page'
                               AND r.source_id = substring(o.url from '/book/(\d+)'))
               AND NOT EXISTS (SELECT 1 FROM raw.record r WHERE r.source = 'rokomari_page' AND r.data->>'work' = b.work_id::text)
             ORDER BY b.popularity DESC, b.work_id, o.seen_at DESC NULLS LAST LIMIT %s"""

# Pages held for works that still have no About and no verdict
HELD = """SELECT b.work_id::text, b.title, b.authors, r.data, b.popularity
          FROM raw.record r LEFT JOIN catalog.redirect d ON d.old_id = (r.data->>'work')::uuid
               JOIN serving.book_search b ON b.work_id = coalesce(d.new_id, (r.data->>'work')::uuid)
               JOIN catalog.work w ON w.id = b.work_id
          WHERE r.source IN ('rokomari_page', 'rokomari_bg') AND NOT r.data ? 'gone' AND b.visibility = 'listed' AND w.description IS NULL
            AND NOT EXISTS (SELECT 1 FROM catalog.enrichment e WHERE e.entity_type = 'work' AND e.entity_id = b.work_id
                            AND e.field = 'description' AND e.revoked_at IS NULL)
            AND NOT EXISTS (SELECT 1 FROM raw.record v WHERE v.source = 'shop_about_verdict' AND v.source_id = b.work_id::text)
          ORDER BY b.popularity DESC, b.work_id, length(r.data->>'description') DESC NULLS LAST"""


def _write(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")


def _read(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def _folders(d: Path, letter: str) -> list[Path]:
    return sorted((p for p in d.glob(f"{letter}*") if re.fullmatch(rf"{letter}\d+", p.name)), key=lambda p: int(p.name[1:]))


# ───────────────────────── fetch ─────────────────────────

def fetch(limit: int, every: float) -> dict:
    """A connection for each save: none is held open through hours of waiting."""
    with connect() as conn:
        todo = [{"id": i, "url": u} for i, u in conn.execute(WANTED, (limit,)).fetchall()]

    def save(rows: list) -> None:
        with connect() as c:
            upsert_raw(c, rokomari_page.SOURCE, rows)

    return rokomari_page.run(todo, save, every)


# ───────────────────────── deal ─────────────────────────

def item(work_id: str, title: str, authors: str | None, page: dict, text: str) -> dict:
    return {"id": work_id, "type": "work", "title": title, "authors": authors,
            "facts": [{"id": "f1", "src": "catalog", "fact": f"Title: {title}"},
                      {"id": "f2", "src": "catalog", "fact": f"Author: {authors or 'unknown'}"},
                      {"id": "f3", "src": "shop", "fact": f"Shelf in the shop: {page.get('category')} (often rough, sometimes wrong)"},
                      {"id": "f4", "src": "shop", "fact": f"The shop's page is headed: {page.get('name')}"}],
            "sources": {"shop": text[:MOST_TEXT]}}


def plant(empty: list, texts: list, count: int, rng: random.Random) -> list[tuple]:
    """(work whose page has no text, another book's page): same shelf, other author, no trace of the first in the text."""
    out = []
    for w in rng.sample(empty, len(empty)):
        if len(out) >= count:
            break
        title, authors, shelf = w[1], w[2], w[3].get("category")
        if not authors:
            continue
        fit = [t for t in texts if t[3].get("category") == shelf and t[2] != authors and len(t[3]["description"]) >= 300
               and title not in t[3]["description"] and authors.split()[0] not in t[3]["description"]]
        if fit:
            out.append((w, rng.choice(fit)))
    return out


def beside(held: list, dealt: set) -> list:
    """Works whose page has no text, fetched next to works that are dealt: their ids look alike."""
    at = [i for i, h in enumerate(held) if h[0] in dealt]
    near = {j for i in at for j in range(i - NEAR, i + NEAR + 1)}
    return [h for i, h in enumerate(held) if i in near and not h[3].get("description")]


def spread(items: list, pairs: list[tuple[str, str]], writers: int, rng: random.Random) -> None:
    """Shuffle until no writer holds a planted text and the work it belongs to (or as few as chance allows)."""
    best, least = list(items), len(pairs) + 1
    for _ in range(500):
        rng.shuffle(items)
        folder = {x["id"]: k % writers for k, x in enumerate(items)}
        both = sum(folder[a] == folder.get(b) for a, b in pairs)
        if both < least:
            best, least = list(items), both
        if not both:
            break
    items[:] = best


def deal(conn, d: Path, writers: int, limit: int | None, seed: int, only: set[str] | None = None) -> dict:
    if (d / "facts" / "works.json").exists():
        raise SystemExit(f"{d} already holds a round: give a new folder")
    rng = random.Random(seed)
    held = list({h[0]: h for h in reversed(conn.execute(HELD).fetchall())}.values())[::-1]      # one text a book: the longest we hold
    texts = [h for h in held if len(h[3].get("description") or "") >= LEAST_TEXT]
    dealt = [t for t in texts if only is None or t[0] in only][:limit]
    planted = plant(beside(held, {h[0] for h in dealt}), texts, max(6, round(PLANTED * len(dealt))), rng)
    texts = dealt
    items = [item(i, t, a, p, p["description"]) for i, t, a, p, _ in texts]
    items += [item(w[0], w[1], w[2], w[3], other[3]["description"]) for w, other in planted]
    spread(items, [(w[0], other[0]) for w, other in planted], writers, rng)
    _write(d / "facts" / "works.json", items)
    _write(d / "key" / "planted.json", [{"id": w[0], "title": w[1], "text_of": o[1]} for w, o in planted])
    for k in range(writers):
        _write(d / f"w{k + 1}" / "input.json", items[k::writers])
    n = {"texts": len(texts), "planted": len(planted), "per writer": len(items[0::writers])}
    print("deal:", n, "→", d)
    return n


# ───────────────────────── check ─────────────────────────

def _runs(text: str) -> set[str]:
    w = re.findall(r"[\u0980-\u09FFA-Za-z0-9]+", _fold(text))
    return {" ".join(w[i:i + COPIED_RUN]) for i in range(len(w) - COPIED_RUN + 1)}


def _years(text: str) -> set[str]:
    return set(re.findall(r"\b(?:1[5-9]|20)\d\d\b", text.translate(_DIGITS)))


def problems(draft: dict, source: dict | None) -> list[str]:
    """What a program can see wrong in one draft against the item it was written from."""
    if not source:
        return ["unknown id"]
    out = []
    shop, ids = _fold(source["sources"]["shop"]), {f["id"] for f in source["facts"]}
    if p := shape_problem(draft["bn"], draft["en"]):
        out.append(p)
    for lang in ("bn", "en"):
        if len(draft[lang]) > DESC_MAX:
            out.append(f"{lang} too long {len(draft[lang])}")
        if m := PRAISE.search(draft[lang]):
            out.append(f"word: {m[0]}")
    for f in draft["facts"]:
        if "quote" in f:
            q = _fold(f["quote"])
            if len(q) < 12 or q not in shop:
                out.append("quote not in source: " + q[:50])
        elif f.get("id") not in ids:
            out.append(f"unknown fact {f}")
    if c := (_runs(draft["bn"]) | _runs(draft["en"])) & _runs(shop):
        out.append("copied words: " + sorted(c)[0])
    given = _years(" ".join([f.get("quote", "") for f in draft["facts"]] + [source["title"] or ""]))
    if _years(draft["bn"]) != _years(draft["en"]):
        out.append("years differ between the languages")
    if extra := _years(draft["bn"] + " " + draft["en"]) - given:
        out.append(f"year without a fact {sorted(extra)}")
    return out


def check(folder: Path) -> int:
    source = {x["id"]: x for x in _read(folder / "input.json")}
    drafts, verdicts = _read(folder / "drafts.json"), {v["id"]: v["kind"] for v in _read(folder / "verdicts.json")}
    bad = 0
    for x in drafts:
        if p := problems(x, source.get(x["id"])):
            bad += 1
            print(x["id"][:8], (source.get(x["id"]) or {}).get("title"), "|", " ; ".join(p))
    if missing := set(source) - set(verdicts):
        bad += 1
        print("no verdict:", ", ".join(sorted(missing)))
    if odd := {k for k in verdicts.values() if k not in KINDS}:
        bad += 1
        print("unknown kinds:", odd)
    if {x["id"] for x in drafts} != {i for i, k in verdicts.items() if k == "written"}:
        bad += 1
        print("the drafts and the `written` verdicts are not the same works")
    print(f"{len(drafts)} drafts, {len(source) - len(drafts)} not written, {bad} with problems")
    return bad


# ───────────────────────── collect, sample, finish ─────────────────────────

def collect(d: Path, checkers: int) -> dict:
    from .enrich import cmd_quotes
    bad = sum(check(w) for w in _folders(d, "w"))
    if bad:
        raise SystemExit("problems above: the writers fix them first")
    drafts = [x for w in _folders(d, "w") for x in _read(w / "drafts.json")]
    verdicts = [v for w in _folders(d, "w") for v in _read(w / "verdicts.json")]
    planted = {p["id"]: p for p in _read(d / "key" / "planted.json")}
    kind = {v["id"]: v["kind"] for v in verdicts}
    missed = [p["title"] for i, p in planted.items() if kind[i] == "written"]
    print("planted wrong texts:", len(planted), "caught:", len(planted) - len(missed), "written by mistake:", missed)
    print("kinds:", dict(Counter(k for i, k in kind.items() if i not in planted)))
    _write(d / "verdicts.json", [v for v in verdicts if v["id"] not in planted])
    _write(d / "all.json", [x for x in drafts if x["id"] not in planted])
    cmd_quotes(str(d / "all.json"), str(d / "facts"), str(d / "quoted.json"))
    quoted = _read(d / "quoted.json")
    for k in range(checkers):
        _write(d / f"c{k + 1}" / "input.json", quoted[k::checkers])
    return {"drafts": len(quoted), "missed": len(missed)}


def checked(d: Path) -> list[dict]:
    """The checkers' texts, each still the text of a work that was dealt to them."""
    out = []
    for c in _folders(d, "c"):
        got = _read(c / "checked.json")
        if {x["id"] for x in got} != {x["id"] for x in _read(c / "input.json")}:
            raise SystemExit(f"{c.name}: checked.json does not hold the works it was given")
        out += got
    return out


def sample(d: Path, count: int, seed: int) -> None:
    title = {x["id"]: (x["title"], x["authors"]) for x in _read(d / "facts" / "works.json")}
    ok = [x for x in checked(d) if x["check"]["ok"]]
    for x in random.Random(seed).sample(ok, min(count, len(ok))):
        print("##", x["id"][:8], *title[x["id"]], sep=" | ")
        print("BN", x["bn"], "\nEN", x["en"])
        print("  Q", " // ".join(f["quote"] for f in x["facts"] if "quote" in f))


def finish(conn, d: Path, tag: str) -> dict:
    from .enrich import cmd_load
    texts = checked(d)
    fail = {x["id"] for x in texts if not x["check"]["ok"]}
    rows = [(v["id"], {"kind": "checker-refused" if v["id"] in fail else v["kind"], "note": v.get("note"), "tag": tag})
            for v in _read(d / "verdicts.json")]
    _write(d / "final.json", texts)
    n = cmd_load(conn, str(d / "final.json"), tag)
    upsert_raw(conn, VERDICT, rows)
    print("verdicts kept:", len(rows), "— now `enrich apply`, then `session close`")
    return n


def stats(conn) -> None:
    pages = conn.execute("""SELECT count(*), count(*) FILTER (WHERE data ? 'gone'), count(*) FILTER (WHERE length(data->>'description') >= %s)
                            FROM raw.record WHERE source = 'rokomari_page'""", (LEAST_TEXT,)).fetchone()
    print(f"pages held {pages[0]}: {pages[1]} gone, {pages[2]} with a text of {LEAST_TEXT}+ characters")
    print("verdicts:", dict(conn.execute("SELECT data->>'kind', count(*) FROM raw.record WHERE source = %s GROUP BY 1 ORDER BY 2 DESC",
                                         (VERDICT,)).fetchall()))
    print("texts waiting for a writer:", sum(len(h[3].get("description") or "") >= LEAST_TEXT for h in conn.execute(HELD).fetchall()))
    print("listed works:", dict(conn.execute("""SELECT CASE WHEN w.description IS NULL THEN 'without an About' ELSE 'with one' END, count(*)
        FROM serving.book_search b JOIN catalog.work w ON w.id = b.work_id WHERE b.visibility = 'listed' GROUP BY 1""").fetchall()))


def main(argv: list[str]) -> None:
    p = argparse.ArgumentParser(prog="boio_catalog shop-abouts")
    s = p.add_subparsers(dest="cmd", required=True)
    s.add_parser("stats")
    x = s.add_parser("fetch")
    x.add_argument("--limit", type=int, required=True)
    x.add_argument("--every", type=float, default=rokomari_page.LEAST_WAIT)
    x = s.add_parser("deal")
    x.add_argument("dir")
    x.add_argument("--writers", type=int, default=5)
    x.add_argument("--limit", type=int)
    x.add_argument("--only", type=Path, help="a JSON list of work ids: deal these")
    x.add_argument("--seed", type=int, default=1)
    x = s.add_parser("check")
    x.add_argument("dir")
    x.add_argument("writer")
    x = s.add_parser("collect")
    x.add_argument("dir")
    x.add_argument("--checkers", type=int, default=2)
    x = s.add_parser("sample")
    x.add_argument("dir")
    x.add_argument("--count", type=int, default=30)
    x.add_argument("--seed", type=int, default=1)
    x = s.add_parser("finish")
    x.add_argument("dir")
    x.add_argument("--tag", required=True)
    a = p.parse_args(argv)
    if a.cmd == "check":
        sys.exit(1 if check(Path(a.dir) / a.writer) else 0)
    if a.cmd == "collect":
        collect(Path(a.dir), a.checkers)
    elif a.cmd == "sample":
        sample(Path(a.dir), a.count, a.seed)
    elif a.cmd == "fetch":
        fetch(a.limit, a.every)
    else:
        with connect() as conn:
            if a.cmd == "stats":
                stats(conn)
            elif a.cmd == "deal":
                deal(conn, Path(a.dir), a.writers, a.limit, a.seed, set(_read(a.only)) if a.only else None)
            elif a.cmd == "finish":
                finish(conn, Path(a.dir), a.tag)
