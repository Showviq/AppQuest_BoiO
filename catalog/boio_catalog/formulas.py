"""What a page shows when its records, our texts and our fixed values differ. Nothing here reads or writes the database on its own. docs/catalog/editions.md."""
from __future__ import annotations

import json
import re
from collections import Counter, defaultdict
from difflib import SequenceMatcher

from . import publishers as pubs, purok
from .alalc import displayable, is_alalc, to_bangla
from .bn_names import spelling_key
from .records import Cand
from .text import adaptation, book_type, clean, entry_kind, is_bangla, is_reference, is_report, strip_title_tags, visibility, work_is_academic


# catalog.cover (source, rights) per record source. Rokomari covers: small copies for discovery only,
# shown once mirrored (D-061; legal review before the public launch).
COVER_SOURCE = {"ol_edition": ("openlibrary", "open"), "rokomari": ("rokomari", "display_low_res"),
                "purok": ("publisher", "publisher_site")}   # only a publisher's own page gives one (purok.problems)
# Per-field exceptions. NANL's "Year" is the ISBN registration date, not publication,
# so publication years from the others win; NANL stays the fallback.
FIELD_PRIORITY = {
    "year": {"ol_edition": 1, "rokomari": 2, "nanl": 3},
}
# Description sources the app may show, in priority order. All candidates are kept in
# catalog.description regardless; only these reach catalog.work.description (and so the app
# and serving.has_description). Rokomari text is not cleared for public use; Open Library
# descriptions are often English blurbs of mixed quality. Add "openlibrary" here to show them.
DISPLAY_DESCRIPTION_SOURCES = ["wikipedia"]
DESCRIPTION_SOURCES = {"boio", "author", "publisher", "librarian", "wikipedia", "openlibrary"}      # what a description said by hand may name
DESCRIPTION_LICENSE = {"wikipedia": "CC BY-SA 4.0"}


def _pick(cands: list[Cand], attr: str, prefer_bangla: bool = False):
    """Highest-priority non-empty value (optionally Bangla-script first). Returns (value, cand)."""
    fp = FIELD_PRIORITY.get(attr)
    ordered = sorted(cands, key=lambda c: fp.get(c.source, 9) if fp else c.prio)
    if prefer_bangla:
        for c in ordered:
            v = getattr(c, attr)
            if v and is_bangla(v):
                return v, c
    for c in ordered:
        v = getattr(c, attr)
        if v:
            return v, c
    return None, None


class RegistrantBlocks:
    """Which publisher an ISBN's registrant block belongs to, learned from the registry: the
    longest prefix (8–11 of the first 12 digits, 978-984 only) holding 3+ registry ISBNs of
    which 80%+ name one publisher. Bangladeshi registrant blocks vary in length, so the longest
    such prefix is used; a mixed block has no owner. Measured 2026-12-10 leaving each registry
    ISBN out: the owner was its own publisher 4,913 of 4,913 times (87 of 5,000 in mixed blocks)."""

    MIN_ISBNS, SHARE = 3, 0.8

    @staticmethod
    def floor(isbn: str) -> int:
        """Prefix length of the registrant element (ISBN agency ranges for 978-984: 00–39 two
        digits, 400–799 three, 8000–8999 four, 90000–99999 five). A shorter prefix spans several
        registrants: 978-984-55 held only আদী প্রকাশন's registry ISBNs but 978-984-558 is দারুত
        তাকবীর's, so never fall back below it (2026-12-11: leave-one-out 7,855 right, 1 wrong)."""
        d = isbn[6:]
        return 8 if int(d[:2]) <= 39 else 9 if int(d[:3]) <= 799 else 10 if int(d[:4]) <= 8999 else 11

    def __init__(self, cands: list[Cand], norm):
        self.pre: dict[str, Counter] = defaultdict(Counter)
        self.name: dict[str, str] = {}
        for c in cands:
            # the registry's own publisher field only: a house credited as author (moved to the publisher,
            # flag 4) is often a submitter ("Parole" on hundreds of single registrations)
            if c.source == "nanl" and c.publisher and not c.flags & 4 and norm(c.publisher):
                k = norm(c.publisher)
                self.name.setdefault(k, c.publisher)
                for x in c.isbns:
                    if x.startswith("978984"):
                        for n in range(8, 12):
                            self.pre[x[:n]][k] += 1

    def owner(self, isbn: str) -> str | None:
        """The registering publisher's name (as the registry spells it), else None."""
        b = self.block(isbn)
        return self.name[b[1]] if b and b[1] else None

    def block(self, isbn: str) -> tuple[str, str | None] | None:
        """(prefix, owner's normalized name or None for a mixed block), or None when unknown."""
        if not isbn.startswith("978984") or "34" <= isbn[6:8] <= "37":
            # 978-984-34…37: the agency's single registrations (one ISBN per applicant), no blocks
            return None
        for n in range(11, self.floor(isbn) - 1, -1):
            cnt = self.pre.get(isbn[:n])
            if cnt and sum(cnt.values()) >= self.MIN_ISBNS:
                k, m = cnt.most_common(1)[0]
                return isbn[:n], (k if m / sum(cnt.values()) >= self.SHARE else None)
        return None


def wd_original(d: dict, title: str | None) -> tuple[str | None, str | None] | None:
    """(orig_title, orig_lang) from a Wikidata work record: the language of the work (P407 /
    P364, one value) or, without it, the language of its P1476 title (one value); the title is
    P1476 in that language, else the label in that language (else the Bangla display title for a
    Bangla work). None when Wikidata does not say (or says several languages)."""
    # Regional variants are one language (pt + pt-br → pt; en-gb, zh-hans …).
    langs = list(dict.fromkeys(l.split("-")[0] for l in d.get("langs") or [] if l))
    tlangs = list(dict.fromkeys(t.get("lang") for t in d.get("title") or [] if t.get("lang")))
    if len(langs) == 1:
        lang = langs[0]
    elif not langs and len(tlangs) == 1:
        lang = tlangs[0]
    else:
        return None
    t = next((x["text"] for x in d.get("title") or [] if x.get("lang") == lang and x.get("text")), None)
    t = t or (d.get("labels") or {}).get(lang) or (title if lang == "bn" else None)
    return clean(t), lang


def first_year(years: list[int], published: dict | None, stats: Counter | None = None) -> int | None:
    """A work's "First published" (catalog.work.first_year): the earliest edition year the catalog
    holds, or the Wikidata item's publication date (P577, raw 'wikidata_work_facts') when that is
    earlier: a classic or a translation's original (Devdas 1917, not the 1992 edition held). Only a
    Gregorian date to the year or finer. A Wikidata year later than an edition held is left alone:
    an edition-level date on the item or a wrong library year (হাজার চুরাশির মা: 1970 held vs
    1974), and neither source wins on its own."""
    low = min(years) if years else None
    p = published or {}
    y = p.get("year") if (p.get("precision") or 0) >= 9 and p.get("calendar") == "gregorian" else None
    if y and (low is None or y < low):
        if stats is not None:
            stats["first year from wikidata"] += 1
        return y
    if y and y > low and stats is not None:
        stats["first year: wikidata later than an edition (kept)"] += 1
    return low


def _original(metas: list, title: str, translated_author: set) -> tuple[str | None, str | None]:
    """(orig_title, orig_lang) of a work where the editions show it; (None, None) otherwise.
      * some editions credit a translator and untranslated editions exist in another language:
        that language and its most common title (দ্য আলকেমিস্ট + The Alchemist → en / The Alchemist;
        the English edition may itself be a translation we hold no credit for);
      * nobody credits a translator and all editions share one language: that language (for
        Bangla only when the main author is not a translated author, i.e. under 30% of their
        Bangla editions credit a translator, and no category says it was translated into Bangla:
        docs/catalog/types.md "Translated").
    ed_meta fields: 6 subjects, 7 title, 11 author pids, 13 lang, 14 translator pids, 15 adaptation."""
    tr_langs = {m[13] for m in metas if m[14]}
    plain = [m for m in metas if not m[14] and m[13]]
    if tr_langs:
        other = Counter(m[13] for m in plain if m[13] not in tr_langs)
        if not other:
            return None, None
        lang = other.most_common(1)[0][0]
        titles = Counter(strip_title_tags(m[7]) for m in plain if m[13] == lang)
        return min(titles, key=lambda t: (-titles[t], len(t))), lang
    langs = {m[13] for m in plain}
    if len(langs) != 1 or len(plain) * 2 < len(metas):
        return None, None
    lang = langs.pop()
    if lang == "bn":
        first = Counter(m[11][0] for m in metas if m[11]).most_common(1)
        if not first or first[0][0] in translated_author:
            return None, None
        if any(translated_into_bangla(x) for m in metas for x in m[6] or ()):
            return None, None
    return title, lang


_TRAILING_BRACKET = re.compile(r"^(.*?\S)\s*[(\[][^()\[\]]*[)\]]\s*$")


def shown_name(name: str) -> str:
    """A person's spelling without a trailing bracket, when what is left is still a name in the same script
    (সুনীল গঙ্গোপাধ্যায় (নীললোহিত) → সুনীল গঙ্গোপাধ্যায়; not محمد دياب (মুহাম্মাদ দিয়াব), whose Bangla is the bracket)."""
    m = _TRAILING_BRACKET.match(name)
    if not m:
        return name
    rest = m.group(1).strip(" ,-–")
    return rest if len(rest) >= 3 and is_bangla(rest) == is_bangla(name) and any(ch.isalpha() for ch in rest) else name


def author_languages(conn) -> dict[str, str]:
    """Wikidata item → language code, for people whose profile names exactly one language they wrote in
    (P1412), when it is not Bangla: a book of theirs was first written in it (Ruskin Bond, Zahir Dehlvi).
    Two or more languages, or none, tell nothing."""
    from .sources.wikidata import LANG_CODE
    out = {}
    for q, langs in conn.execute("SELECT source_id, data->'languages' FROM raw.record WHERE source = 'wikidata_profile'"):
        if isinstance(langs, list) and len(langs) == 1 and langs[0] in LANG_CODE and LANG_CODE[langs[0]] != "bn":
            out[q] = LANG_CODE[langs[0]]
    return out


_TRANSLAT = re.compile(r"translat", re.I)
_NOT_INTO_BN = re.compile(r"translations? into (?!bengali|bangla)|translations? from bengali|^translators$|tafseer", re.I)


def translated_into_bangla(subject: str) -> bool:
    """A seller or library category saying the book was translated into Bangla ("Translated Novel",
    "Translations into Bengali"), not out of it ("Translations into Arabic", "Translations from Bengali").
    Mirrors the category test in sql/002_serving.sql (CTE tr)."""
    return bool(_TRANSLAT.search(subject)) and not _NOT_INTO_BN.search(subject.strip())


_PAPER = re.compile(r"\s*\(\s*(?:সাদা|নিউজ|অফসেট|নিউজপ্রিন্ট|হোয়াইট ?প্রিন্ট|white ?print|news ?print|offset)\s*\)\s*$", re.I)


def same_original(title: str, orig_title: str | None, orig_lang: str | None) -> str | None:
    """A Bangla book's original title in Bangla that is the shown title again, misspelt or with a series tag
    (চলে এসা এক কাপড়ে, গোঁসাইবাগানের ভূত ( অদ্ভুতুড়ে সিরিজ ১ )): the shown title. Another title stays."""
    if orig_lang != "bn" or not orig_title or not is_bangla(orig_title) or not is_bangla(title) or orig_title == title:
        return orig_title
    a, b = (re.sub(r"[^\w\u0980-\u09ff]", "", x) for x in (title, orig_title))
    if a.startswith(b) or b.startswith(a) or SequenceMatcher(None, a, b).ratio() >= 0.8:
        return title
    return orig_title


def with_said(found: tuple[str | None, str | None], title: str, said: list[tuple[str | None, str]]) -> tuple[str | None, str | None]:
    """The original found from the editions, corrected by our own lines when they all name one language."""
    langs = {lang for _t, lang in said}
    if len(langs) != 1:
        return found
    lang = langs.pop()
    kept = found[0] if found[1] == lang else None
    return next((t for t, _l in said if t), kept or (title if lang == "en" and not is_bangla(title) else None)), lang
PUBLISHER_LISTED_WORKS = 5   # the publisher directory and Discover list publishers with this many listed works


def _publisher_rows(conn, b_clusters, bid_list, b_counts, b_src, p_agg, p_prefixes, editions, works, aliases, b_ids) -> list:
    """catalog.publisher rows with the profile (docs/catalog/publishers.md "Publishers"): clean names (no distributor,
    country or city tag), distributor, city, country, kind, owned registrant blocks, counts and
    visibility: listed (5+ listed works, or claimed) / unlisted (a page, not in the directory) /
    hidden (an Open Library-only foreign imprint, or no edition at all: the page is a 404)."""
    work_info = {w[0]: (w[10], w[11] == "academic") for w in works}
    pw: dict = defaultdict(set)
    for e in editions:
        if e[6]:
            pw[e[6]].add(e[1])
    owned = {str(b_ids.current(r[0])) for r in conn.execute(
        "SELECT coalesce(r.new_id, o.entity_id) FROM catalog.owner o LEFT JOIN catalog.redirect r ON r.old_id = o.entity_id "
        "WHERE o.entity_type = 'publisher'")}
    rows, st = [], Counter()
    for cl, bid in zip(b_clusters, bid_list):
        cnt = Counter()
        for n in cl:
            cnt.update(b_counts[n])
        for x in cnt:
            aliases.append(("publisher", bid, x, "variant"))
        a = p_agg.get(bid, Counter())
        bn, en = pubs.pick_names(cnt, b_src)
        parsed = [(pubs.parse_name(x), n) for x, n in cnt.items()]
        if not bn and not en:   # a distributor alone ("Paribeśaka Nātha Brādārsa"): its own words
            en = cnt.most_common(1)[0][0] if cnt else None
        dist = Counter({p.distributor: n for p, n in parsed if p.distributor}).most_common(1)
        tags = Counter()
        for p, n in parsed:
            if p.country:
                tags[p.country] += n
        votes = Counter({k[2:]: v for k, v in a.items() if k.startswith("c:")})
        country, why = pubs.country_of(votes, tags, a["registry"], a["isbn:BD"], a["isbn:IN"], a["isbn:other"])
        cities = Counter({p.city: n for p, n in parsed if p.city})
        if not cities:
            cities = Counter({k[5:]: v for k, v in a.items() if k.startswith("city:")})
        city = None
        if cities:
            c1, n1 = cities.most_common(1)[0]
            if n1 >= 0.6 * sum(cities.values()):
                city = c1
        ws = pw.get(bid, set())
        listed = sum(1 for w in ws if work_info.get(w, ("", False))[0] == "listed")
        academic = sum(1 for w in ws if work_info.get(w, ("", False))[1])
        name = bn or en
        kind, kwhy = pubs.kind_of(name, country, a["editions"], academic / len(ws) if ws else 0,
                                  a["self"] / a["editions"] if a["editions"] else 0,
                                  a["lang_en"] / a["lang"] if a["lang"] >= 3 else 0, a["registry"],
                                  bool(pubs.families(name)))
        if bn and en and a["lang"] >= 3 and a["lang_en"] >= 0.8 * a["lang"] and not a["registry"]:
            bn = None   # an English-language house: its English name (the store's Bangla spelling stays an alias)
        verified = str(bid) in owned
        if (listed >= PUBLISHER_LISTED_WORKS and kind != "printer") or verified:   # a printer is never listed
            vis = "listed"
        elif not a["editions"] or (not listed and not a["not_ol"] and country != "BD"):
            vis = "hidden"
        else:
            vis = "unlisted"
        st[f"visibility {vis}"] += 1
        st[f"kind {kind}"] += 1
        st[f"country {country or 'unknown'}"] += 1
        st["distributor"] += bool(dist)
        st["city"] += bool(city)
        top = cnt.most_common(1)[0][0] if cnt else None
        rows.append((bid, bn, en, top, dist[0][0] if dist else None, city, country, kind,
                     sorted(p_prefixes.get(bid, ())) or None, verified, len(ws), listed, a["editions"], vis,
                     json.dumps({k: v for k, v in (("country", why), ("kind", kwhy)) if v}, ensure_ascii=False)))
    print(f"publishers: profile {dict(st)}")
    return rows
PROFILE_FIELDS = {"awards", "genres", "photo"}   # person overrides stored in person.profile
CONTENT_LINES = 300   # same caps as the app (src/server/catalog/review.ts coerce)


def contents_lines(value) -> list[str]:
    """A contents override value → its lines (empty: no override, the pipeline's contents stay)."""
    if not isinstance(value, list):
        return []
    return [str(x).strip()[:300] for x in value if str(x).strip()][:CONTENT_LINES]


def description_value(value) -> tuple | None:
    """A description override value → (text, source, url), or None to keep the pipeline's choice.
    A bare string (hand-written override) is a librarian's text."""
    if isinstance(value, str):
        return (value.strip(), "librarian", None) if value.strip() else None
    if not isinstance(value, dict) or not isinstance(value.get("text"), str) or not value["text"].strip():
        return None
    src = value.get("source") if value.get("source") in DESCRIPTION_SOURCES else "librarian"
    url = value.get("url") if isinstance(value.get("url"), str) and value["url"].startswith(("https://", "http://")) else None
    return value["text"].strip(), src, url


# ───────────── a page from its links, records and fixed values: no rule here joins anything ─────────────

EDITION = (("title", True), ("title_rom", False), ("subtitle", False), ("year", False), ("pages", False), ("lang", False),
           ("edition_stmt", False), ("format", False), ("price", False))
COLUMN = {"year": "pub_year", "price": "price_bdt"}
ROLES = {"author": "authors", "translator": "translators", "editor": "editors", "narrator": "narrators"}


def record_order(c) -> tuple:
    """The fixed order of an edition's records: best source first, then the record's own number. Every tie is settled by it."""
    return c.prio, c.source, (len(c.source_id), c.source_id)


def most_common(values, tie=None):
    """The most used value; equally used: the first met, so the caller's order decides, or `tie` when it is one of them."""
    n = Counter(values)
    if not n:
        return None
    top = max(n.values())
    return tie if n.get(tie) == top else next(v for v in n if n[v] == top)


def reprint_year(year: int, o_lang: str | None, eds: list, died: list) -> bool:
    """The earliest edition we hold cannot be the first: of a translation only Bangla editions have that
    year, or every author was dead for more than three years (a checked list of first editions may still say so)."""
    then = [(e, recs) for e, _, recs in eds if e["pub_year"] == year]
    bn = [e["lang"] == "bn" or is_bangla(e["title"]) for e, _ in then]
    if o_lang and o_lang != "bn" and any(bn) and all(bn):
        return True
    return bool(died) and None not in died and year > max(died) + 3 and not any(
        c.source == purok.SOURCE and c.source_id.startswith("wl:") for _, recs in then for c in recs)


def edition_row(records: list) -> dict:
    return {COLUMN.get(a, a): _pick(records, a, bn)[0] for a, bn in EDITION}


def edition_credits(records: list, credits: dict, added: list) -> list[tuple]:
    """records in their order → [(person, role)] in the order shown: for each printed role one record speaks, the best whose names we have placed.
    An author printed as their own translator is the author only."""
    out = []
    for said in ROLES:
        have = [c for c in records if any(r != "none" for _, _, r in credits.get((c.source, c.source_id, said), ()))]
        if said == "author":
            have.sort(key=lambda c: not any(is_bangla(a) for a in c.authors))
        if have:
            c = have[0]
            authors = {p for p, r in out if r == "author"} if said == "translator" else ()
            out += [(p, r) for _, p, r in sorted(credits[(c.source, c.source_id, said)]) if r != "none" and p not in authors]
    out += [(p, r) for _, p, r in sorted(added) if r != "none"]
    return list(dict.fromkeys(out))


def work_row(eds: list, facts: dict) -> dict:
    """eds: the book's editions in their fixed order, each (row, credits, records)."""
    titles = [_PAPER.sub("", e["title"]) or e["title"] for e, _, _ in eds if e["title"]]
    today = facts.get("today") or {}
    title = most_common([t for t in titles if is_bangla(t)] or titles, today.get("title"))
    lib = None
    if not is_bangla(title):      # library spellings of one book: the most used one that reads as real Bangla words is shown in Bangla
        n = Counter(titles)
        for t in sorted(n, key=lambda t: (t != title, -n[t])):
            if is_alalc(t) and not adaptation(t) and (shown := to_bangla(strip_title_tags(t) or t)) and displayable(shown, facts["lexicon"]):
                lib, title = t, shown
                break
    rom = most_common((e["title_rom"] for e, _, _ in eds if e["title_rom"]), today.get("title_rom"))
    metas = []
    for e, cr, recs in eds:
        tr = tuple(p for p, r in cr if r == "translator") or (("?",) if any(c.translators for c in recs) else ())
        m = [None] * 17
        m[6], m[7], m[13], m[14] = [s for c in recs for s in c.subjects], e["title"], e["lang"] or ("bn" if is_bangla(e["title"]) else None), tr
        m[11] = [p for p, r in cr if r == "author"]
        metas.append(m)
    o_title, o_lang = _original(metas, title, facts["translated"])
    o = wd_original(facts["wikidata"], title) if facts["wikidata"] else None
    if o and o[1]:
        o_title, o_lang = o[0] or (o_title if o_lang == o[1] else None), o[1]
    elif not o:
        o_title, o_lang = with_said((o_title, o_lang), title, facts["said"])
    o_title = same_original(title, o_title, o_lang)
    if o_lang is None:
        au = {p for m in metas for p in m[11]}
        if len(au) == 1:
            o_lang = facts["author_lang"](next(iter(au)))
    years = [e["pub_year"] for e, _, recs in eds if e["pub_year"] and not all(c.edition_of for c in recs)]
    years += [facts["ol_year"]] if facts["ol_year"] else []
    year = first_year(years, facts["published"])
    if year and year != (facts["published"] or {}).get("year") and reprint_year(
            year, o_lang, eds, [facts["died"](p) for p in {p for m in metas for p in m[11]}]):
        year = None
    return {"title": title, "title_rom": (facts["title_en"] if is_bangla(title) else None) or lib or rom,
            "subtitle": next((e["subtitle"] for e, _, _ in eds if e["subtitle"]), None),
            "orig_title": o_title, "orig_lang": o_lang, "first_year": year}


BIT = {"nanl": 1, "ol_edition": 2, "rokomari": 4, "purok": 16}


def edition_publisher(records: list, link: dict):
    """The publisher of the record that names it best (Bangla first), as we placed it; without one, any we placed."""
    _, c = _pick([c for c in records if link.get((c.source, c.source_id))], "publisher", True)
    return link[(c.source, c.source_id)] if c else next((p for c in records if (p := link.get((c.source, c.source_id)))), None)


def listing(title: str, eds: list, houses: list, institutions: set, said: tuple = ()) -> tuple[str, str | None]:
    """(visibility, book type). eds: (row, records, isbns). said: (type,) a person chose; where the book shows follows from it (docs/catalog/taking-in.md "What we list")."""
    bits = [sum({BIT[c.source] for c in cs}) for _, cs, _ in eds]
    subjects = [(c.source, s) for _, cs, _ in eds for c in cs for s in c.subjects]
    academic = said[0] == "academic" if said else work_is_academic(title, [(r["title"], [s for c in cs for s in c.subjects]) for r, cs, _ in eds])
    vis = visibility(title, verified=any(b & 1 for b in bits), popular=len(eds) >= 3, ol_only=all(b & 7 == 2 for b in bits),
                     has_984=any(x.startswith("978984") for _, _, xs in eds for x in xs),
                     has_bangla=any(r["lang"] == "bn" or is_bangla(r["title"]) for r, _, _ in eds), academic=academic)
    if said:
        return "hidden" if said[0] == "offensive" else "unlisted" if vis == "listed" and said[0] in ("periodical", "report", "controversial") else vis, said[0]
    entry = entry_kind(has_isbn=any(xs for _, _, xs in eds), rokomari_only=all(b & 7 in (0, 4) for b in bits),
                       subjects=[s for src, s in subjects if src in ("rokomari", "purok")], title=None if academic else title)
    words = [s for _, s in subjects]
    report = is_report(title, most_common(h for h in houses if h) in institutions, words)
    kind = book_type(entry=entry, academic=academic, report=report, reference=is_reference(title, words))
    return "unlisted" if vis == "listed" and (entry == "periodical" or kind == "report") else vis, kind


def person_name(spellings: Counter, bn_of: dict, en_of: dict) -> tuple[str | None, str | None]:
    """(Bangla, English) as shown: the most used spelling of each script, without a trailing bracket."""
    order = [shown_name(x) for x, _ in sorted(spellings.items(), key=lambda x: (-x[1], x[0]))]
    bn, rom = [x for x in order if is_bangla(x)], [x for x in order if not is_bangla(x)]
    bn = bn or [bn_of[k] for k in map(spelling_key, rom) if k in bn_of][:1]
    if bn and (not rom or not rom[0].isascii()):
        rom = [en_of[k] for k in map(spelling_key, bn + rom) if k in en_of][:1] or rom
    return (bn or [None])[0], (rom or [None])[0]
