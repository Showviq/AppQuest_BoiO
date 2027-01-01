"""First publication years from the book lists in writers' Wikipedia articles (`ref booklists`; docs/catalog/reference.md).

    python -m boio_catalog ref booklists [--tag booklists:1] [--apply] [--out FILE]

A line such as "নন্দিত নরকে (১৯৭২)" in the article of the writer we credit with that book is a claim
`first_pub_year` on the registry's work, with the line as its quote. Strict on purpose:
  * the title is the whole title (exact key; for English articles also the same sound), the year stands right after it;
  * the line is not in a section on films, plays on screen, awards or translations, where the year means something else;
  * a year with বঙ্গাব্দ, or outside the writer's working life, is no claim;
  * a title listed twice with two years says nothing; two held works with one title say nothing.
Writes only ref.*. Years the catalog shows later than the claim go to --out for curation (`set first_year`).
"""
from __future__ import annotations

import json
import re
from collections import Counter, defaultdict
from pathlib import Path

from .db import DATA_DIR
from .ref import BN_DIGITS, _claim, _entity_by_external, _finish, _source, title_key
from .text import title_phon_keys

SECTION = re.compile(r"^\s*(=+)\s*(.+?)\s*=+\s*$")
# where a year beside a title is not the book's first publication
OTHER_YEAR = re.compile(r"চলচ্চিত্র|সিনেমা|ছবি|টেলিভিশন|টিভি|ধারাবাহিক|মঞ্চ|অভিনয়|পরিচালনা|পুরস্কার|সম্মান|পদক|অনুবাদ|অনূদিত|রূপান্তর|গান|অ্যালবাম|"
                        r"সম্পাদ|তথ্যসূত্র|বহিঃসংযোগ|film|movie|television|screen|stage|theatre|award|honou?r|prize|translat|adapt|album|song|"
                        r"discograph|edited|editor|reference|further reading|external|about|notes|secondary|critic", re.I)
NOT_FIRST = re.compile(r"অনুবাদ|অনূদিত|সংস্করণ|সম্পাদ|পুরস্কার|চলচ্চিত্র|মৃত্যু|জন্ম|পুনর্মুদ্রণ|translat|edition|edited|\bed\.|reprint|film|award|\btr\b|trans\.", re.I)
ERA = re.compile(r"^\s*(?:বঙ্গাব্দ|বাংলা|সন|ব\.|b\.?s\.?\b)", re.I)
ITEM = re.compile(r"""^[\s*#•·\-–—\d.)(]*["'“‘«]?(?P<t>[^()\[\]"”»]{2,90}?)["'”’»]?\s*
                      (?:[(\[]\s*(?:প্রকাশকাল|প্রকাশ|প্রথম\sপ্রকাশ|প্রকাশিত|published|novel|উপন্যাস|কাব্য|গল্পগ্রন্থ|কাব্যগ্রন্থ|গল্প|নাটক|প্রবন্ধ)?[\s:,;-]*
                        |[,;:–—-]\s*)
                      (?P<y>\d{4})(?!\d)(?P<rest>.*)$""", re.X | re.I)


def list_items(text: str):
    """(title, year, line) of the lines of an article's book lists."""
    bad = False
    levels: list[tuple[int, bool]] = []
    for line in (text or "").splitlines():
        h = SECTION.match(line)
        if h:
            lv = len(h.group(1))
            levels = [x for x in levels if x[0] < lv] + [(lv, bool(OTHER_YEAR.search(h.group(2))))]
            bad = any(b for _l, b in levels)
            continue
        if bad or not levels or len(line) > 260:      # the lead is prose
            continue
        m = ITEM.match(line.translate(BN_DIGITS))
        if not m or NOT_FIRST.search(line) or ERA.match(m.group("rest")):
            continue
        # digits were folded one for one: the title keeps the line's own characters
        yield line[m.start("t"):m.end("t")].strip(), int(m.group("y")), line.strip()


def year_fits(year: int, born: int | None, died: int | None) -> bool:
    """A year of the writer's working life (a last book may follow the death by a few years)."""
    lo = born + 12 if born else 1780
    hi = died + 5 if died else 2026
    return max(lo, 1780) <= year <= min(hi, 2026)


def match_years(items, works: list[tuple], english: bool) -> dict[str, tuple[int, str]]:
    """work id → (year, line) for the works whose title is listed with one year. works: (id, titles)."""
    by: dict[str, set] = defaultdict(set)
    for wid, titles in works:
        for t in titles:
            if not t:
                continue
            k = title_key(t)
            if len(k) >= 3:
                by[k].add(wid)
            if english:
                for p in title_phon_keys(t):
                    by["~" + p].add(wid)
    found: dict[str, set] = defaultdict(set)
    line_of = {}
    for t, y, line in items:
        hit = by.get(title_key(t)) or (set().union(*(by.get("~" + p, set()) for p in title_phon_keys(t))) if english else set())
        if len(hit) == 1:
            w = next(iter(hit))
            found[w].add(y)
            line_of[w] = line
    return {w: (next(iter(ys)), line_of[w]) for w, ys in found.items() if len(ys) == 1}


PEOPLE_SQL = """
SELECT p.id::text, p.wikidata_qid, p.born, p.died, a.source_id, a.data->>'text', a.fetched
FROM catalog.person p
JOIN (SELECT source_id, data, data->>'bnwiki' bn, data->>'enwiki' en FROM raw.record WHERE source = 'wikidata_author') w ON w.source_id = p.wikidata_qid
JOIN LATERAL (SELECT source_id, data, fetched_at::date fetched FROM raw.record r WHERE r.source = 'wikipedia_author'
              AND r.source_id IN ('bn:' || w.bn, 'en:' || w.en)) a ON true
"""
WORKS_SQL = """
SELECT wa.person_id::text, w.id::text, array_remove(ARRAY[w.title, w.title_rom, w.orig_title], NULL), w.first_year, w.title
FROM serving.work_author wa JOIN catalog.work w ON w.id = wa.work_id AND w.visibility = 'listed' WHERE wa.main
"""


def cmd_booklists(conn, a):
    works, shown = defaultdict(list), {}
    for pid, wid, titles, fy, title in conn.execute(WORKS_SQL):
        works[pid].append((wid, titles))
        shown[wid] = (title, fy)
    n, claims = Counter(), defaultdict(list)
    for pid, qid, born, died, rid, text, fetched in conn.execute(PEOPLE_SQL).fetchall():
        n["articles"] += 1
        items = [i for i in list_items(text) if year_fits(i[1], born, died)]
        n["listed titles with a year"] += len(items)
        for wid, (y, line) in match_years(items, works.get(pid, []), rid.startswith("en:")).items():
            claims[wid].append((y, line, rid, fetched))
    later = []
    for wid, cs in claims.items():
        years = {c[0] for c in cs}
        n["works"] += 1
        n["works, articles disagree"] += len(years) > 1
        ent = _entity_by_external(conn, "catalog_work", wid)
        if not ent:
            ent = conn.execute("INSERT INTO ref.entity (kind, label_bn, added_by) VALUES ('work', %s, %s) RETURNING id",
                               (shown[wid][0], a.tag)).fetchone()[0]
            conn.execute("INSERT INTO ref.external (entity_id, scheme, value, added_by) VALUES (%s, 'catalog_work', %s, %s)", (ent, wid, a.tag))
        for y, line, rid, fetched in cs:
            lang, name = rid.split(":", 1)
            sid = _source(conn, f"{lang}wiki-list:{name}", f"wikipedia_{lang}", "wikimedia", name,
                          f"https://{lang}.wikipedia.org/wiki/{name.replace(' ', '_')}", "CC BY-SA 4.0", None, fetched, "wikipedia_author", rid)
            n["claims"] += _claim(conn, ent, "first_pub_year", y, sid, a.tag, locator="book list", quote=line[:300])
        title, fy = shown[wid]
        if len(years) == 1:
            y = next(iter(years))
            n["same as shown" if fy == y else "shown later" if fy and fy > y else "shown earlier" if fy else "not shown"] += 1
            if fy is None or fy != y:
                later.append({"work": wid, "title": title, "shown": fy, "year": y, "line": cs[0][1], "article": cs[0][2]})
        else:
            later.append({"work": wid, "title": title, "shown": fy, "years": sorted(years), "line": [c[1] for c in cs]})
    out = Path(a.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text("".join(json.dumps(x, ensure_ascii=False) + "\n" for x in later), encoding="utf-8")
    print("→", out)
    _finish(conn, a.apply, n)


def add_parser(sub):
    s = sub.add_parser("booklists")
    s.add_argument("--tag", default="booklists:1")
    s.add_argument("--apply", action="store_true")
    s.add_argument("--out", default=str(DATA_DIR / "ref" / "booklists.jsonl"))
