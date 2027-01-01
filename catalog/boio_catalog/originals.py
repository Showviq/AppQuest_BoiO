"""Books whose original language is missing or wrong: translations filed as Bangla originals (a translator
credited as the author, a foreign author without a language) and works with an unknown original.

    python -m boio_catalog.originals candidates --out DIR [--ol FILE …]   signals → DIR/cand.jsonl (reads only)
    python -m boio_catalog.originals deal DIR --lang bn|unknown --parts N    cards for two blind readers a part
    python -m boio_catalog.originals collect DIR                             their answers compared → DIR/result.jsonl
    python -m boio_catalog.originals deal-authors DIR --parts N              one card a writer (unknown originals)
    python -m boio_catalog.originals collect-authors DIR                     those answers, one line a book

Signals (none is proof; two blind readers decide, `briefs/original-reader.md`):
  sound    the Bangla title sounds and spells like the Latin title of a foreign original (ours, Wikidata's, Open Library's)
  text     the shop's description or the title says translated / original by …
  foreign  the credited author's other works are mostly foreign originals, or their Wikidata item writes no Bangla
  category a seller category says translated into Bangla
  loan     the title is English words in Bangla letters, by somebody who is a translator elsewhere
Works an author round has read (`ref.work_round`) are marked `locked`: title, author and roles stay as that round
left them; only an empty original may be filled (docs/catalog/translations.md).
"""
from __future__ import annotations

import argparse
import json
import random
import re
from collections import Counter, defaultdict
from pathlib import Path

from .db import connect
from .formulas import translated_into_bangla
from .ref import title_key
from .text import is_generic_title, is_selection_title, title_phon_keys, title_rom_close

BN = re.compile(r"[\u0980-\u09ff]")
# What a description says about an original. "অনুবাদ" alone is too common (a poet "also translated"), so it needs a role.
SAYS = re.compile(
    r"(মূল\s*(?:লেখক|লেখিকা|রচয়িতা|রচনা|গ্রন্থ|বই|বইয়ের|ইংরেজি|আরবি|উর্দু)?\s*[:ঃ–-]\s*\S+|(?:বইটির|গ্রন্থটির|উপন্যাসটির|এর)\s+(?:বাংলা\s+)?(?:অনুবাদ|ভাষান্তর|রূপান্তর)"
    r"|(?:বাংলা\s+)?অনুবাদ(?:ক)?\s*[:ঃ]|অনূদিত|অনুদিত|অনুবাদ করেছেন|অনুবাদ গ্রন্থ|অনুবাদগ্রন্থ|ভাষান্তরিত|বঙ্গানুবাদ|অবলম্বনে|ছায়া অবলম্বনে"
    r"|[Tt]ranslated (?:by|from|into)|[Bb]engali (?:edition|translation)|[Oo]riginal (?:title|author))")
LOAN = re.compile(r"(?:^|\s)(দ্য|দ্যা|দা|দি|অব|অফ|অভ|অ্যান্ড|এন্ড|এ্যান্ড|অ্যাণ্ড|ইন|টু|ফর|হাউ|ফ্রম|উইথ|মাই|ইয়োর|ইউ)(?=\s|$)")


def _rows(c, sql, params=()):
    return c.execute(sql, params).fetchall()


def foreign_titles(c, files: list[str]) -> tuple[dict, list]:
    """Phonetic key → [(source, id, title, author, language)] of originals not written in Bangla."""
    items, seen = [], set()

    def add(src, i, t, a, lang):
        if t and not BN.search(t) and re.search(r"[A-Za-z]", t):
            t = re.sub(r"\s*[\[(].*$", "", t).strip()
            for x in {t, t.split(":")[0].strip()}:
                k = (x.lower(), (a or "").lower())
                if len(re.sub(r"[^A-Za-z]", "", x)) >= 5 and k not in seen and not is_generic_title(x) and not is_selection_title(x):
                    seen.add(k)
                    items.append((src, i, x, a, lang))
    # never title_rom: that is the Bangla title in Latin letters ("nirbachito golpo")
    for w, t, o, a, lang in _rows(c, """SELECT w.id::text, w.title, w.orig_title, s.authors, w.orig_lang FROM catalog.work w
            JOIN serving.book_search s ON s.work_id = w.id WHERE w.orig_lang <> 'bn' AND w.visibility <> 'hidden'
              AND NOT EXISTS (SELECT 1 FROM catalog.person p WHERE p.id = ANY(s.author_ids) AND w.orig_lang = 'en' AND w.title ~ '[\u0980-\u09ff]' AND w.orig_title IS NULL)"""):
        for x in {t, o}:
            add("held", w, x, a, lang)
    for q, lb, langs in _rows(c, "SELECT source_id, data->'labels'->>'en', data->'langs' FROM raw.record WHERE source = 'wikidata_work'"):
        lang = langs[0] if isinstance(langs, list) and langs else None
        if lang != "bn":
            add("wikidata", q, lb, None, lang)
    for f in files:
        for d in json.loads(Path(f).read_text(encoding="utf-8")):
            add("openlibrary", d["key"].split("/")[-1], d.get("title"), (d.get("author_name") or [None])[0], None)
    idx = defaultdict(list)
    for n, it in enumerate(items):
        for k in title_phon_keys(it[2]):
            idx[k].append(n)
    return idx, items


def candidates(out: Path, files: list[str]) -> None:
    c = connect()
    c.execute("SET max_parallel_workers_per_gather = 0")
    idx, items = foreign_titles(c, files)
    print("foreign titles", len(items), flush=True)
    locked = {w: (r, o) for w, r, o in _rows(c, "SELECT DISTINCT ON (work_id) work_id::text, round, outcome FROM ref.work_round ORDER BY work_id, round DESC")}
    ntr = dict(_rows(c, "SELECT person_id::text, count(DISTINCT edition_id) FROM catalog.contribution WHERE role = 'translator' GROUP BY 1"))
    per = {p: (f, b) for p, f, b in _rows(c, """SELECT wa.person_id::text, count(*) FILTER (WHERE w.orig_lang <> 'bn'), count(*) FILTER (WHERE w.orig_lang = 'bn')
            FROM serving.work_author wa JOIN catalog.work w ON w.id = wa.work_id WHERE wa.main GROUP BY 1""")}
    writes = {q: ls for q, ls in _rows(c, "SELECT source_id, data->'languages' FROM raw.record WHERE source = 'wikidata_profile'") if isinstance(ls, list) and ls}
    qid = dict(_rows(c, "SELECT id::text, wikidata_qid FROM catalog.person WHERE wikidata_qid IS NOT NULL"))
    name = {i: (b, r) for i, b, r in _rows(c, "SELECT id::text, name_bn, name_rom FROM catalog.person")}
    credit = defaultdict(lambda: defaultdict(set))
    for w, p, role in _rows(c, "SELECT DISTINCT e.work_id::text, x.person_id::text, x.role FROM catalog.edition e JOIN catalog.contribution x ON x.edition_id = e.id"):
        credit[w][role].add(p)
    twin = defaultdict(list)   # Bangla title → translations of a foreign original that carry it
    for w, t, a in _rows(c, """SELECT DISTINCT w.id::text, e.title, s.authors FROM catalog.work w JOIN catalog.edition e ON e.work_id = w.id
            JOIN serving.book_search s ON s.work_id = w.id WHERE w.orig_lang <> 'bn' AND e.title ~ '[\u0980-\u09ff]' AND w.visibility = 'listed'"""):
        k = title_key(t)
        if k and len(re.sub(r"\s", "", t)) >= 7 and not is_selection_title(t) and not is_generic_title(t):
            twin[k].append([w, t, a])
    # a title several Bangla writers used (নির্বাচিত গল্প, বাংলাদেশ) says nothing
    common = Counter(k for k, _ in {(title_key(t), a) for t, a in _rows(c, "SELECT built_title, authors FROM serving.book_search WHERE visibility = 'listed' AND orig_lang = 'bn'")})
    trd = dict(_rows(c, """SELECT a.person_id::text, count(DISTINCT e.id) FROM catalog.edition e JOIN catalog.contribution a ON a.edition_id = e.id AND a.role = 'author'
            JOIN catalog.contribution t ON t.edition_id = e.id AND t.role = 'translator' AND t.person_id <> a.person_id WHERE e.lang = 'bn' GROUP BY 1"""))
    says = defaultdict(list)
    for w, d in _rows(c, "SELECT data->>'work', data->>'description' FROM raw.record WHERE source = 'rokomari_page' AND data->>'description' <> ''"):
        for m in list(SAYS.finditer(d))[:3]:
            says[w].append(("text", d[max(0, m.start() - 90):m.end() + 130].replace("\n", " ")))
    for w, src, sid, subj in _rows(c, """SELECT e.work_id::text, r.source, r.source_id, r.data->'subjects' FROM catalog.identifier i
            JOIN catalog.edition e ON e.id = i.entity_id JOIN catalog.work w ON w.id = e.work_id
            JOIN clean.record r ON r.source = CASE i.scheme WHEN 'rokomari_id' THEN 'rokomari' ELSE i.scheme END AND r.source_id = i.value
            WHERE i.scheme IN ('rokomari_id', 'purok', 'nanl') AND i.entity_type = 'edition' AND w.visibility = 'listed' AND (w.orig_lang = 'bn' OR w.orig_lang IS NULL)"""):
        if any(translated_into_bangla(x) for x in subj or ()):
            says[w].append(("category", next(x for x in subj if translated_into_bangla(x))))
    st, n = Counter(), 0
    out.mkdir(parents=True, exist_ok=True)
    with (out / "cand.jsonl").open("w", encoding="utf-8") as fh:
        for w, t, sub, lang, pop, eds, year in _rows(c, """SELECT w.id::text, w.title, w.subtitle, w.orig_lang, s.popularity::float, s.edition_count, s.year FROM catalog.work w
                JOIN serving.book_search s ON s.work_id = w.id WHERE w.visibility = 'listed' AND (w.orig_lang = 'bn' OR w.orig_lang IS NULL) ORDER BY s.popularity DESC NULLS LAST"""):
            sig = {}
            au = credit[w]["author"]
            plain = common[title_key(t)] < 3 and not is_selection_title(t) and not is_generic_title(t)
            if BN.search(t) and plain:
                hit = [items[i] for k in title_phon_keys(t) for i in idx.get(k, ()) if title_rom_close(t, items[i][2])]
                if hit:
                    sig["sound"] = [list(h) for h in dict.fromkeys(hit)][:5]
            for k, x in says.get(w, ()):
                sig.setdefault(k, []).append(x)
            tw = [x for x in twin.get(title_key(t), ()) if x[0] != w] if plain else []
            if tw and any(ntr.get(p) for p in au):
                sig["twin"] = tw[:3]
            if LOAN.search(t) and any(ntr.get(p) for p in au):
                sig["loan"] = True
            fo = [p for p in au if (per.get(p, (0, 0))[0] > per.get(p, (0, 0))[1] and trd.get(p, 0) >= 2) or (qid.get(p) in writes and "Q9610" not in writes[qid[p]])]
            if fo:
                sig["foreign"] = [name[p][0] or name[p][1] for p in fo]
            if credit[w]["translator"]:
                sig["translator"] = [name[p][0] or name[p][1] for p in credit[w]["translator"]]
            if not sig:
                st[f"{lang or 'unknown'}: no signal"] += 1
                continue
            for k in sig:
                st[f"{lang or 'unknown'}: {k}"] += 1
            st[f"{lang or 'unknown'}: ANY"] += 1
            n += 1
            fh.write(json.dumps({"work": w, "title": t, "sub": sub, "lang": lang, "pop": pop, "eds": eds, "year": year, "locked": locked.get(w),
                                 "authors": [[p, *name[p], ntr.get(p, 0), *per.get(p, (0, 0)), qid.get(p)] for p in au], "sig": sig}, ensure_ascii=False) + "\n")
    print("candidates", n)
    for k, v in sorted(st.items()):
        print(f"  {k}: {v}")


def _facts(c, ids: list[str]) -> dict:
    out = {}
    for w, pub, year, cat in _rows(c, """SELECT s.work_id::text, coalesce(s.publisher_bn, s.publisher_en), s.year,
            (SELECT array_agg(DISTINCT x.subject) FROM catalog.subject x WHERE x.work_id = s.work_id AND x.source = 'rokomari')
            FROM serving.book_search s WHERE s.work_id = ANY(%s::uuid[])""", (ids,)):
        out[w] = (pub, year, (cat or [])[:3])
    return out


def deal(d: Path, lang: str, parts: int, skip: set[str], limit: int) -> None:
    """DIR/cand.jsonl → DIR/a1 … bN/cards.jsonl (same cards, another order) and DIR/key.json. Planted among them: verified
    Bangla originals by people who also translate, and known translations shown with the translator as the author."""
    c = connect()
    R = [json.loads(x) for x in (d / "cand.jsonl").open(encoding="utf-8")]
    R = [r for r in R if not r["locked"] and (r["lang"] or "unknown") == lang and r["work"] not in skip][:limit]
    rnd = random.Random(8)
    n = max(6, len(R) // 15)
    real = _rows(c, """SELECT * FROM (SELECT DISTINCT ON (w.id) w.id::text AS wid, w.title, p.id::text AS pid, p.name_bn, p.name_rom FROM ref.work_round r JOIN catalog.work w ON w.id = r.work_id
            JOIN catalog.person p ON p.id = r.person_id WHERE r.outcome = 'verified' AND w.orig_lang = 'bn' AND EXISTS (SELECT 1 FROM catalog.contribution t
            WHERE t.person_id = p.id AND t.role = 'translator')) z ORDER BY md5(wid || 'o8') LIMIT %s""", (n,))
    fake = _rows(c, """SELECT * FROM (SELECT DISTINCT ON (w.id) w.id::text AS wid, e.title, p.id::text AS pid, p.name_bn, p.name_rom, w.orig_title, w.orig_lang, s.authors FROM catalog.work w
            JOIN serving.book_search s ON s.work_id = w.id JOIN catalog.edition e ON e.work_id = w.id AND e.lang = 'bn' JOIN catalog.contribution t ON t.edition_id = e.id AND t.role = 'translator'
            JOIN catalog.person p ON p.id = t.person_id WHERE w.orig_lang <> 'bn' AND w.orig_title ~ '[A-Za-z]' AND s.edition_count >= 3) z ORDER BY md5(wid || 'o8') LIMIT %s""", (n,))
    f = _facts(c, [r["work"] for r in R] + [x[0] for x in real] + [x[0] for x in fake])
    ntr = dict(_rows(c, "SELECT person_id::text, count(DISTINCT edition_id) FROM catalog.contribution WHERE role = 'translator' GROUP BY 1"))
    cards, key = [], {}

    def card(w, title, authors, extra):
        pub, year, cat = f.get(w, (None, None, []))
        return {"title": title, "authors": authors, "publisher": pub, "year": year, "category": cat, **extra}
    for r in R:
        hint = {k: ([[h[2], h[3], h[4]] for h in v[:3]] if k == "sound" else [x[1:] for x in v[:2]] if k == "twin" else v[:2] if isinstance(v, list) else v)
                for k, v in r["sig"].items() if k in ("sound", "twin", "text", "category")}
        cards.append(({"work": r["work"]}, card(r["work"], r["title"], [{"name": a[1] or a[2], "translated": a[3], "foreign": a[4], "bangla": a[5]} for a in r["authors"]],
                                                {"translators": r["sig"].get("translator", []), "hint": hint})))
    for w, t, p, b, m in real:
        cards.append(({"planted": "bangla", "work": w}, card(w, t, [{"name": b or m, "translated": ntr.get(p, 0), "foreign": 0, "bangla": 12}], {"translators": [], "hint": {}})))
    for w, t, p, b, m, ot, ol, au in fake:
        cards.append(({"planted": "translation", "work": w, "orig": [ot, ol, au]}, card(w, t, [{"name": b or m, "translated": ntr.get(p, 0), "foreign": 0, "bangla": 3}],
                                                                                        {"translators": [], "hint": {}})))
    rnd.shuffle(cards)
    for i, (k, _) in enumerate(cards):
        key[i + 1] = k
    (d / "key.json").write_text(json.dumps(key, ensure_ascii=False), encoding="utf-8")
    for p in range(parts):
        mine = [(i + 1, x) for i, (_, x) in enumerate(cards) if i % parts == p]
        for side in "ab":
            o = list(mine)
            if side == "b":
                rnd.shuffle(o)
            g = d / f"{side}{p + 1}"
            g.mkdir(exist_ok=True)
            with (g / "cards.jsonl").open("w", encoding="utf-8") as fh:
                for i, x in o:
                    fh.write(json.dumps({"n": i, **{a: b for a, b in x.items() if b not in (None, [], {})}}, ensure_ascii=False) + "\n")
    print("cards", len(cards), "planted", len(real) + len(fake), "parts", parts)


LANG = {"Q9610": "bn", "Q1860": "en", "Q1617": "ur", "Q13955": "ar", "Q9168": "fa", "Q1568": "hi", "Q150": "fr", "Q188": "de", "Q7737": "ru", "Q1321": "es", "Q652": "it",
        "Q5146": "pt", "Q5287": "ja", "Q7850": "zh", "Q9192": "zh", "Q256": "tr", "Q9176": "ko", "Q9027": "sv", "Q9035": "da", "Q9043": "no", "Q25164": "no", "Q25167": "no", "Q809": "pl",
        "Q9056": "cs", "Q9067": "hu", "Q7411": "nl", "Q9129": "el", "Q35497": "grc", "Q397": "la", "Q9288": "he", "Q8641": "yi", "Q5885": "ta", "Q8097": "te", "Q11059": "sa", "Q5137": "gu",
        "Q1412": "fi", "Q7913": "ro", "Q9058": "sk", "Q9299": "sr", "Q36236": "ml", "Q1571": "mr", "Q58635": "pa", "Q33810": "or", "Q8798": "uk", "Q9237": "ms", "Q9240": "id"}


def deal_authors(d: Path, parts: int) -> None:
    """One card a writer with their unlocked books of unknown original, most read first; DIR/author_lang.json: Wikidata's languages.
    Planted: writers whose books' language is known, shown without it."""
    c = connect()
    R = [json.loads(x) for x in (d / "cand.jsonl").open(encoding="utf-8")]
    wl = json.loads((d / "author_lang.json").read_text(encoding="utf-8"))
    by, info = defaultdict(list), {}
    for r in R:
        if not r["lang"] and not r["locked"] and r["authors"]:
            a = r["authors"][0]
            by[a[0]].append(r)
            info[a[0]] = a
    rnd = random.Random(9)
    fake = _rows(c, """SELECT p.id::text, p.name_bn, p.name_rom, array_agg(DISTINCT w.orig_lang), array_agg(DISTINCT w.id::text) FROM serving.work_author wa JOIN catalog.work w ON w.id = wa.work_id
            JOIN catalog.person p ON p.id = wa.person_id WHERE wa.main AND w.orig_lang IS NOT NULL AND w.title ~ '[\u0980-\u09ff]' AND p.wikidata_qid IS NOT NULL AND EXISTS (SELECT 1 FROM catalog.edition e
            JOIN catalog.contribution t ON t.edition_id = e.id AND t.role = 'translator' WHERE e.work_id = w.id) GROUP BY 1, 2, 3 HAVING count(DISTINCT w.orig_lang) = 1 AND count(DISTINCT w.id) BETWEEN 1 AND 6
            ORDER BY md5(p.id::text || 'o9') LIMIT %s""", (max(6, len(by) // 25),))
    f = _facts(c, [r["work"] for v in by.values() for r in v] + [w for x in fake for w in x[4]])
    told = {w: (t, tr or []) for w, t, tr in _rows(c, """SELECT w.id::text, w.title, (SELECT array_agg(DISTINCT coalesce(p.name_bn, p.name_rom)) FROM catalog.edition e JOIN catalog.contribution k
            ON k.edition_id = e.id AND k.role = 'translator' JOIN catalog.person p ON p.id = k.person_id WHERE e.work_id = w.id) FROM catalog.work w WHERE w.id = ANY(%s::uuid[])""",
            ([w for x in fake for w in x[4]],))}   # a planted card must look like the others
    cards = []
    for p, rs in by.items():
        a = info[p]
        w = wl.get(a[6] or "", {})
        lg = [LANG.get(x, x) for x in (w.get("writes") or w.get("speaks") or [])]
        cards.append(({"person": p, "works": [r["work"] for r in rs]}, {"name": a[1] or a[2], "latin": a[2], "wikidata": [w.get("en"), lg] if w else None,
                      "books": [[i + 1, r["title"], r["sig"].get("translator", [])[:2], f.get(r["work"], (None,))[0], (r["sig"].get("sound") or [[None] * 3])[0][2]] for i, r in enumerate(rs)]},
                      max(r["pop"] or 0 for r in rs)))
    pops = sorted((x[2] for x in cards), reverse=True)
    for p, b, m, lg, ts in fake:
        cards.append(({"planted": lg[0], "person": p}, {"name": b or m, "latin": m, "wikidata": None, "books": [[i + 1, told[t][0], told[t][1][:2], f.get(t, (None,))[0], None] for i, t in enumerate(ts[:6])]}, rnd.choice(pops)))
    cards.sort(key=lambda x: -x[2])
    (d / "key.json").write_text(json.dumps({i + 1: k for i, (k, _, _) in enumerate(cards)}, ensure_ascii=False), encoding="utf-8")
    for p in range(parts):
        mine = [(i + 1, x) for i, (_, x, _) in enumerate(cards) if i % parts == p]
        for side in "ab":
            o = list(mine)
            if side == "b":
                rnd.shuffle(o)
            g = d / f"{side}{p + 1}"
            g.mkdir(exist_ok=True)
            with (g / "cards.jsonl").open("w", encoding="utf-8") as fh:
                for i, x in o:
                    fh.write(json.dumps({"n": i, **{a: b for a, b in x.items() if b}}, ensure_ascii=False) + "\n")
    print("writers", len(by), "books", sum(map(len, by.values())), "planted", len(fake), "parts", parts)


def _lines(p: Path) -> list[dict]:
    return [json.loads(x) for x in p.read_text(encoding="utf-8").splitlines() if x.strip()]


def collect(d: Path) -> None:
    """Both readers' answers → DIR/result.jsonl (agree / differ) and each reader's score on the planted cards."""
    key = json.loads((d / "key.json").read_text(encoding="utf-8"))
    A = {"a": {}, "b": {}}
    card = {}
    for g in sorted(d.glob("[ab][0-9]*")):
        for x in _lines(g / "cards.jsonl"):
            card[x["n"]] = x
        seen, score = set(), Counter()
        for x in _lines(g / "answers.jsonl"):
            k = key[str(x["n"])]
            seen.add(x["n"])
            A[g.name[0]][x["n"]] = x
            if "planted" in k:
                score[f"{k['planted']} → {x['v']}"] += 1
        miss = {x["n"] for x in _lines(g / "cards.jsonl")} - seen
        print(g.name, "answers", len(seen), "missing", len(miss), dict(score))
    st = Counter()
    with (d / "result.jsonl").open("w", encoding="utf-8") as fh:
        for n, a in sorted(A["a"].items()):
            b, k = A["b"].get(n), key[str(n)]
            if not b or "planted" in k:
                continue
            same = a["v"] == b["v"]
            if same and a["v"] == "translation":
                same = a.get("lang") == b.get("lang") and title_key(re.sub(r"^(the|a|an) ", "", (a.get("title") or "").lower())) == title_key(re.sub(r"^(the|a|an) ", "", (b.get("title") or "").lower()))
            o = a["v"] if same else "differ"
            st[o if same else f"differ: {' / '.join(sorted((a['v'], b['v'])))}"] += 1
            fh.write(json.dumps({"n": n, "work": k["work"], "outcome": o, "card": card[n], "a": a, "b": b}, ensure_ascii=False) + "\n")
    for k, v in st.most_common():
        print(f"  {k}: {v}")


def collect_authors(d: Path) -> None:
    """The writer cards' answers → DIR/result.jsonl, one line a book. A language stands only when both readers
    gave the same one and neither was unsure; what a reader said of a single book wins over the writer's language."""
    key = json.loads((d / "key.json").read_text(encoding="utf-8"))
    ans, card = {"a": {}, "b": {}}, {}
    for g in sorted(d.glob("[ab][0-9]*")):
        cards = _lines(g / "cards.jsonl")
        score, seen = Counter(), set()
        for x in _lines(g / "answers.jsonl"):
            ans[g.name[0]][x["n"]] = x
            seen.add(x["n"])
            planted = key[str(x["n"])].get("planted")
            if planted:
                score["no answer" if not x.get("lang") else "right" if x["lang"] == planted else f"{planted} → {x['lang']}"] += 1
        card |= {x["n"]: x for x in cards}
        print(g.name, "answers", len(seen), "missing", len(cards) - len(seen), dict(score))

    def said(x: dict, i: int) -> str | None:
        one = (x.get("except") or {})
        return one[str(i)] if str(i) in one else x.get("lang")

    st = Counter()
    with (d / "result.jsonl").open("w", encoding="utf-8") as fh:
        for n, a in sorted(ans["a"].items()):
            b, k = ans["b"].get(n), key[str(n)]
            if not b or "planted" in k:
                continue
            for i, work in enumerate(k["works"], 1):
                la, lb = said(a, i), said(b, i)
                low = "low" in (a.get("sure"), b.get("sure"))
                o = ("nobody knows" if not la and not lb else "one reader only" if not la or not lb
                     else "differ" if la != lb else "low" if low else "agreed")
                st[o] += 1
                t = [(x.get("titles") or {}).get(str(i)) for x in (a, b)]
                fh.write(json.dumps({"n": n, "work": work, "person": k["person"], "outcome": o, "lang": la if o == "agreed" else None,
                                     "langs": [la, lb], "titles": t, "name": card[n].get("latin") or card[n]["name"],
                                     "book": card[n]["books"][i - 1], "sure": [a.get("sure"), b.get("sure")],
                                     "why": [a.get("why"), b.get("why")]}, ensure_ascii=False) + "\n")
    for k, v in st.most_common():
        print(f"  {k}: {v}")


def main() -> None:
    ap = argparse.ArgumentParser()
    sp = ap.add_subparsers(dest="cmd", required=True)
    s = sp.add_parser("candidates")
    s.add_argument("--out", type=Path, required=True)
    s.add_argument("--ol", nargs="*", default=[])
    s = sp.add_parser("deal")
    s.add_argument("dir", type=Path)
    s.add_argument("--lang", choices=("bn", "unknown"), required=True)
    s.add_argument("--parts", type=int, default=2)
    s.add_argument("--limit", type=int, default=10**6)
    s = sp.add_parser("deal-authors")
    s.add_argument("dir", type=Path)
    s.add_argument("--parts", type=int, default=4)
    s = sp.add_parser("collect-authors")
    s.add_argument("dir", type=Path)
    s = sp.add_parser("collect")
    s.add_argument("dir", type=Path)
    a = ap.parse_args()
    if a.cmd == "deal":
        deal(a.dir, a.lang, a.parts, set(), a.limit)
    if a.cmd == "deal-authors":
        deal_authors(a.dir, a.parts)
    if a.cmd == "collect-authors":
        collect_authors(a.dir)
    if a.cmd == "collect":
        collect(a.dir)
    if a.cmd == "candidates":
        candidates(a.out, a.ol)


if __name__ == "__main__":
    main()
