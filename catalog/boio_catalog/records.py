"""A source's raw record, parsed and tidied (`clean run`): one `Cand` for NANL, Rokomari, Open Library or our own lines. docs/catalog/sources.md.

Everything here is part of the cleaner's version (clean.cleaner_hash): a change to what it does reads every source again."""
from __future__ import annotations

import re
import unicodedata
from collections import Counter, defaultdict
from dataclasses import dataclass, field

from . import publishers as pubs
from .sources.rokomari import clean_description
from .text import BN_DIGITS, bundle_marker, clean, fix_typing, is_bangla, is_group_credit, credit_kind, is_house_credit, is_junk_credit, labelled_credits, office_credits, is_junk_publisher, isbn13, name_keys, names_compatible, publisher_core, rokomari_flags, split_names, strip_sales_text, title_rom
from .text import uninvert_name


# Lower number wins when sources disagree. Human overrides beat everything (applied last).
# NANL (the national ISBN registry) is the primary source; a work with any NANL edition is
# "verified". Rokomari-only books stay in the catalog, unverified.
PRIORITY = {"nanl": 1, "ol_edition": 2, "rokomari": 3, "purok": 4}   # purok: our own stand-ins (purok.py)


@dataclass(slots=True)  # ~300k of these: slots roughly halve their memory
class Cand:
    source: str
    source_id: str
    isbns: list[str] = field(default_factory=list)
    title: str | None = None
    title_rom: str | None = None
    subtitle: str | None = None
    authors: list[str] = field(default_factory=list)
    translators: list[str] = field(default_factory=list)
    editors: list[str] = field(default_factory=list)
    narrators: list[str] = field(default_factory=list)   # who reads an audiobook: never its author (D-115)
    publisher: str | None = None
    year: int | None = None
    date: str | None = None
    pages: int | None = None
    lang: str | None = None
    edition_stmt: str | None = None
    format: str | None = None
    price: float | None = None
    price_date: str | None = None
    subjects: list[str] = field(default_factory=list)
    cover: str | None = None
    ol_work: str | None = None
    ol_vol: int | None = None         # "Vol. N" in an Open Library edition's by_statement (extract: volumes)
    ol_by: str | None = None          # that by_statement, kept only when ol_vol is set
    ol_authors: list[str] = field(default_factory=list)
    aliases: list[str] = field(default_factory=list)
    claimed_isbns: list[str] = field(default_factory=list)  # ISBN this source gave but the registry disagrees
    offer_url: str | None = None      # seller product page (Rokomari)
    offer_price: float | None = None  # seller list price, BDT
    description: str | None = None    # Rokomari only (provisional, see sources/rokomari.py)
    flags: int = 0                    # 1 retail bundle, 2 not a book (text.rokomari_flags / bundle_marker),
                                      # 4 publisher taken from a credit (a house or office credited as author),
                                      # 8 out of scope: neither Bangla nor English (a clean.patch, docs/catalog/types.md "Visibility")
    work_hint: str | None = None      # an organisation/group author dropped by a not_person decision:
                                      # still keeps authorless editions apart in work grouping
    edition_of: str | None = None     # purok only: the source_id of our line for the book this ebook or audiobook is of (D-115)
    joins: str | None = None          # purok only: "source:source_id" of the record this book was matched with
    credits: str | None = None        # purok: 'publisher' = a person checked them on the publisher's page (purok.set_credits_right)
    wikidata: str | None = None       # purok only: the Wikidata item of the work this record was made from
    country: str | None = None        # BD / IN / other: Rokomari "Country", Open Library's place
    city: str | None = None           # Open Library's place of publication (publishers.place)
    publisher_src: str | None = None  # the publisher field as given, when publishers.parse_name
                                      # took a distributor out of it ("X : paribeśaka Y" → X)

    @property
    def prio(self) -> int:
        return PRIORITY.get(self.source, 9)


# ───────────────────────── parsing helpers ─────────────────────────

_YEAR = re.compile(r"(1[89]\d\d|20[0-3]\d)")
_NUM = re.compile(r"\d+(?:\.\d+)?")
_FORMAT = {
    "হার্ডকভার": "hardcover", "hardcover": "hardcover", "পেপারব্যাক": "paperback", "paperback": "paperback",
    "ইবুক": "ebook", "ebook": "ebook", "e-book": "ebook",
}
_HONORIFIC = re.compile(
    r"^(?:(?:dr|prof|professor|md|mr|mrs|ms|engr|ড|ডঃ|ডা|প্রফেসর|অধ্যাপক|মোঃ|মো)[.:ঃ]?\s+)+", re.I
)


def _year(s) -> int | None:
    if s is None:
        return None
    m = _YEAR.findall(str(s).translate(BN_DIGITS))
    return int(m[-1]) if m else None


def _num(s) -> float | None:
    if s is None:
        return None
    m = _NUM.search(str(s).translate(BN_DIGITS).replace(",", ""))
    return float(m.group()) if m else None


def _lang(s) -> str | None:
    if not s:
        return None
    s = str(s).lower()
    for needles, code in (
        (("বাংলা", "bangla", "bengali", "ben"), "bn"),
        (("english", "ইংরেজি", "eng"), "en"),
        (("arabic", "আরবি", "ara"), "ar"),
        (("urdu", "উর্দু", "urd"), "ur"),
        (("hindi", "হিন্দি", "hin"), "hi"),
    ):
        if any(n in s for n in needles):
            return code
    return None


def _strip_format(name: str | None) -> tuple[str | None, str | None]:
    if not name:
        return None, None
    m = re.search(r"\(([^()]+)\)\s*$", name)
    if m and m.group(1).strip().lower() in _FORMAT:
        return clean(name[: m.start()]), _FORMAT[m.group(1).strip().lower()]
    return clean(name), None


def person_key_text(name: str) -> str:
    return _HONORIFIC.sub("", name).strip()


# ───────────────────────── 1. extract ─────────────────────────


def _reg_date(s, fetched) -> str | None:
    """NANL's "Year" when it is a real registration date: ISO, 1970 or later (ISBNs began then), and not
    after the record was read. Typists' slips run 9999-08-09, 0024-01-12, 2123-02-01, and 2027-01-01 in
    December 2026 (a date the book fair is planned for, not one that has happened)."""
    if not (s and re.fullmatch(r"\d{4}-\d{2}-\d{2}", s)) or s < "1970":
        return None
    return None if fetched and s > fetched.date().isoformat() else s


def _from_nanl(sid: str, d: dict, fetched) -> Cand:
    bn, en = clean(d.get("Book Name (BN)")), clean(d.get("Book Name (EN)"))
    title = bn if is_bangla(bn) else (bn or en)
    raw = d.get("Year")
    date = _reg_date(raw, fetched)
    year = believable_year("nanl", _year(raw), fetched)
    return Cand(
        "nanl", sid,
        isbns=[x for x in [isbn13(d.get("ISBN") or sid)] if x],
        title=title,
        title_rom=en if en and not is_bangla(en) else None,
        authors=split_names(clean(d.get("Author"))),
        translators=split_names(clean(d.get("Translator"))),
        publisher=clean(d.get("Publisher Name")),
        year=year,
        date=date,  # ISBN registration date
        price=_num(d.get("Price")),
        # The registry's price as of registration; with no believable date, as of when it was read.
        price_date=date or (fetched.date().isoformat() if fetched else None),
        lang="bn" if is_bangla(title) else None,
    )


# Years a source writes when it knows none (docs/catalog/matching.md "Editions and ISBNs"). Rokomari's other old years are
# kept: "1st Published, 1931" on a reprint is the book's real first year.
PLACEHOLDER_YEARS = {"rokomari": {1820, 1899, 1900, 1905}, "ol_edition": {1900}}
ISBN_SINCE = 1967


def believable_year(source: str, year: int | None, fetched=None) -> int | None:
    """A source's year, or None: a placeholder, further ahead than next year (fair books are announced
    early), or an ISBN registration dated before ISBNs existed (a birth year typed in the date field)."""
    if not year or year in PLACEHOLDER_YEARS.get(source, ()):
        return None
    if fetched and year > fetched.year + 1:
        return None
    if source == "nanl" and year < ISBN_SINCE:
        return None
    return year


def _from_rokomari(sid: str, d: dict, fetched) -> Cand:
    s = d.get("spec") or {}
    title, fmt = _strip_format(clean(s.get("Title")))
    _, fmt2 = _strip_format(d.get("name"))
    slug = (d.get("slug") or "").replace("-", " ").strip()
    rid, rslug = d.get("id"), d.get("slug")
    isbns = [x for x in [isbn13(s.get("ISBN"))] if x]
    return Cand(
        "rokomari", sid,
        isbns=isbns,
        title=title,
        title_rom=slug or None,
        authors=split_names(clean(s.get("Author"))),
        translators=split_names(clean(s.get("Translator"))),
        editors=split_names(clean(s.get("Editor"))),
        publisher=clean(s.get("Publisher")),
        year=believable_year("rokomari", _year(s.get("Edition")), fetched),
        pages=int(_num(s.get("Number of Pages")) or 0) or None,
        lang=_lang(s.get("Language")) or ("bn" if is_bangla(title) else None),
        edition_stmt=clean(s.get("Edition")),
        format=fmt or fmt2,
        subjects=[c for c in [clean(d.get("category"))] if c],
        aliases=[slug] if slug else [],
        offer_url=f"https://www.rokomari.com/book/{rid}/{rslug}" if rid and rslug else None,
        offer_price=_num(d.get("regular_price")) or _num(d.get("price")),  # list price, not the discount
        description=clean_description(d.get("description")),  # cleaned at load too; re-applied so rule changes need no reload
        flags=rokomari_flags(s, bool(isbns), d.get("category"), d.get("name")),
        country=pubs.country_word(s.get("Country")),
        cover=d.get("image"),   # D-061: shown only once copied to our storage (covers.py)
    )


def ol_description(d: dict) -> str | None:
    """Open Library work `description`: a string or {"type": "/type/text", "value": ...}."""
    v = d.get("description")
    if isinstance(v, dict):
        v = v.get("value")
    if not isinstance(v, str):
        return None
    v = unicodedata.normalize("NFC", v).replace("\r\n", "\n").strip()
    return v or None


_OL_VOL = re.compile(r"\b(?:vol|volume|pt|part|khanda|khaṇḍa)\.?\s*(\d{1,3})\b", re.I)


def _ol_vol(d: dict, title: str | None) -> int | None:
    """The volume number an Open Library edition states outside its title ("Rabindranath Tagore. Vol.29.",
    volume / edition_name "Vol. 3"), when the title carries no number of its own."""
    if not title or re.search(r"[0-9০-৯]", title):
        return None
    for x in (d.get("volume"), d.get("by_statement"), d.get("edition_name")):
        m = _OL_VOL.search(x) if isinstance(x, str) else None
        if m and 0 < int(m.group(1)) < 1000:
            return int(m.group(1))
    return None


def _ol_volumes(cands: list, moved: Counter) -> None:
    """Open Library groups a numbered multi-volume set under one work (Swarabitan: 61 volumes as 61
    "editions"). Where 3+ editions of one OL work state 3+ different volume numbers, each becomes its
    volume: the number joins the title ("Swarabitan Vol. 29", which series_titles.py reads as volume 29 of
    Swarabitan) and the OL work no longer joins them. docs/catalog/series.md "Collections, volumes and series"."""
    vols = defaultdict(set)
    for c in cands:
        if c.source == "ol_edition" and c.ol_work and c.ol_vol:
            vols[c.ol_work].add(c.ol_vol)
    sets = {w for w, v in vols.items() if len(v) >= 3}
    # A volume record Open Library never attached to the work (no work, no author: Swarabitan Vol.43)
    # joins its set when its title is the set's title and its by_statement names the set's author;
    # it takes the set's authors.
    by_title: dict = {}
    for c in cands:
        if c.source == "ol_edition" and c.ol_work in sets and c.ol_vol and c.title and c.authors:
            by_title.setdefault(c.title.casefold(), {})[c.ol_work] = (c.authors, c.ol_authors)
    for c in cands:
        if c.source == "ol_edition" and not c.ol_work and c.ol_vol and not c.authors and c.title and c.ol_by:
            hits = by_title.get(c.title.casefold(), {})
            if len(hits) == 1:
                w, (names, keys) = next(iter(hits.items()))
                if any(n and n.casefold() in c.ol_by.casefold() for n in names):
                    c.ol_work, c.authors, c.ol_authors = w, list(names), list(keys)
                    moved["OL volume record joined its set"] += 1
    for c in cands:
        if c.source == "ol_edition" and c.ol_work in sets and c.ol_vol:
            c.title = f"{c.title} Vol. {c.ol_vol}"
            if c.title_rom:
                c.title_rom = c.title
            c.ol_work = None
            moved["OL volume made its own work"] += 1
    if sets:
        moved["OL works split into volumes"] += len(sets)


def _from_ol(sid: str, d: dict, fetched, works: dict, authors: dict) -> Cand:
    isbns = [isbn13(x) for x in (d.get("isbn_13") or []) + (d.get("isbn_10") or [])]
    wkey = (d.get("works") or [{}])[0].get("key")
    work = works.get(wkey) or {}
    akeys = [a.get("key") for a in d.get("authors") or [] if isinstance(a, dict) and a.get("key")]
    if not akeys:
        akeys = work.get("authors", [])
    names = [authors[k]["name"] for k in akeys if k in authors and authors[k].get("name")]
    langs = [l.get("key", "").rsplit("/", 1)[-1] for l in d.get("languages") or [] if isinstance(l, dict)]
    covers = [c for c in d.get("covers") or [] if isinstance(c, int) and c > 0]
    title = clean(d.get("title"))
    pubs_ = [x for x in d.get("publishers") or [] if isinstance(x, str) and clean(x) and not is_junk_publisher(x)]
    city, country = pubs.place(next((x for x in d.get("publish_places") or [] if isinstance(x, str)), None))
    return Cand(
        "ol_edition", sid,
        isbns=list(dict.fromkeys(x for x in isbns if x)),
        title=title,
        title_rom=title if title and not is_bangla(title) else None,
        subtitle=clean(d.get("subtitle")),
        authors=names,
        publisher=clean(pubs_[0]) if pubs_ else None,
        year=believable_year("ol_edition", _year(d.get("publish_date")), fetched),
        pages=d.get("number_of_pages") if isinstance(d.get("number_of_pages"), int) else None,
        lang=_lang(langs[0]) if langs else None,
        edition_stmt=clean(d.get("edition_name")),
        format=_FORMAT.get((d.get("physical_format") or "").lower()),
        subjects=list(work.get("subjects", []))[:15],
        cover=f"https://covers.openlibrary.org/b/id/{covers[0]}-L.jpg" if covers else None,
        ol_work=wkey,
        ol_vol=(v := _ol_vol(d, title)),
        ol_by=d.get("by_statement") if v and isinstance(d.get("by_statement"), str) else None,
        ol_authors=[k for k in akeys if k in authors],
        country=country,
        city=city,
    )


_TRANSLATED_BY = re.compile(r"[\s(,;:-]*\b(?:translat(?:ed|ion|or)(?:\s+by)?|অনুবাদ(?:ক)?)\b[\s):-]*", re.I)


def one_person_two_roles(c: "Cand", moved: Counter) -> None:
    """The ISBN registry's form asks for author and translator, and many publishers fill in one person twice,
    often once in each script (docs/catalog/people.md "Linking people"). The person is the author, unless the author credit
    itself says "translated by": then they are the translator, and a name before those words is the author
    ("Jules Verne Translated by Kamrul Huda"). One of several authors repeated alone: left as written."""
    if c.source != "nanl" or not c.authors or not c.translators:
        return

    def same(a: str, b: str) -> bool:
        return a == b or bool(set(name_keys(a)) & set(name_keys(b))) or names_compatible(a, b)
    said = [a for a in c.authors if _TRANSLATED_BY.search(a)]
    if said:
        before = [x for a in said if (x := _TRANSLATED_BY.split(a)[0].strip()) and len(_TRANSLATED_BY.split(a)[-1].strip()) > 2]
        c.authors = [a for a in c.authors if a not in said] + [x for x in before if not any(same(x, t) for t in c.translators)]
        moved["translator repeated as author"] += 1
        return
    twice = [a for a in c.authors if any(same(a, t) for t in c.translators)]
    if twice and (len(twice) == len(c.authors) or len(twice) > 1):
        c.translators = [t for t in c.translators if not any(same(a, t) for a in twice)]
        moved["author repeated as translator"] += 1


_MEMORIAL = re.compile(r"[‘’'“”\s–-]*(?:স্মারক|স্মরণ|সম্মাননা|সংবর্ধনা|সম্বর্ধনা)\s?-?\s?গ্রন্থ(?!মালা|\))")
_SAMPA = re.compile(r"^(?:সম্পা(?:দক|দনা|দিত)?[.:ঃ]?|Edited by|Editor)\s+|\s+Editor$")


def memorial_volume(c: "Cand", moved: Counter) -> None:
    """A volume in someone's memory or honour (মতিউর রহমান স্মারকগ্রন্থ) is written by many: the person in the
    author field put it together, so they are its editor; the person it is about is no author (docs/catalog/people.md "Linking
    people"). A bare "স্মারক গ্রন্থ" says nothing about who the name is: left alone."""
    m = _MEMORIAL.search(c.title or "")
    about = (c.title or "")[:m.start()].strip(" :–-") if m else ""
    if len(about) < 4 or not c.authors:
        return
    title, editors = set(re.findall(r"[\u0980-\u09ff]{3,}", about)), []
    for n in c.authors:
        n = _SAMPA.sub("", n)
        words = re.findall(r"[\u0980-\u09ff]{3,}", person_key_text(n))
        subject = (words and len(set(words) & title) >= max(1, len(words) - (len(words) > 2))) or names_compatible(n, about)
        if not subject and n not in c.editors:
            editors.append(n)
    c.editors = c.editors + editors
    c.authors = []
    moved["editor or subject of a memorial volume taken out of the authors"] += 1


def _fix_credits(c: "Cand", moved: Counter) -> None:
    """Credits that name no person (docs/catalog/people.md "Linking people"): a publishing house as author,
    translator or editor (এমদাদিয়া লাইব্রেরী) becomes the publisher; an office ("Director General Bangladesh Bureau of
    Statistics") and a publisher's editorial group ("GENESIS Expert Panel") are dropped, the
    office's organisation becoming the publisher when the record names none, and staying the
    author (corporate author, "Bangladesh Bureau of Statistics") when no person author is left; a
    placeholder ("NA", "Not Translated", "PhD" left by a split) is dropped; so is a credit that
    names no one (text.credit_kind: initials only, বাংলা), and an organisation named as such
    (a committee, কেন্দ্র, a conference) follows the corporate-author rule without becoming the
    publisher."""
    if any(":" in n or "ঃ" in n for r in ("authors", "translators", "editors") for n in getattr(c, r)):
        split = {"authors": [], "translators": [], "editors": []}
        for r in split:
            for n in getattr(c, r):
                parts = labelled_credits(n, r)
                for r2, n2 in parts if parts is not None else [(r, n)]:
                    if r2 and n2 not in split[r2]:
                        split[r2].append(n2)
        if any(split[r] != getattr(c, r) for r in split):
            for r, names in split.items():
                setattr(c, r, names)
            moved["credit with role labels split"] += 1
    for role in ("authors", "translators", "editors", "narrators"):
        houses = [a for a in getattr(c, role) if is_house_credit(a)]
        if houses:
            setattr(c, role, [a for a in getattr(c, role) if a not in houses])
            if not c.publisher:
                c.publisher = next((h for h in houses if publisher_core(h)), None)
                c.flags |= 4 if c.publisher else 0
            moved[f"house credited as {role[:-1]}"] += 1
    for role in ("authors", "translators", "editors", "narrators"):
        names = getattr(c, role)
        kept, orgs = office_credits(names)
        kept = [n for n in kept if not is_group_credit(n) and not is_junk_credit(n)]
        if len(kept) != len(names):
            moved[f"office or editorial group credited as {role[:-1]}"] += 1
        # not a person (text.credit_kind): initials only, a one-word non-name → dropped; an
        # organisation (committee, সংঘ, কেন্দ্র, a ministry, a conference) → the corporate-author rule
        # (it does not become the publisher: a conference or a department is no publishing house)
        k2, corp = [], []
        for n in kept:
            ck = credit_kind(n)
            if ck == "junk":
                moved["not a name (initials, placeholder) dropped"] += 1
            elif ck == "organisation":
                corp.append(n)
            else:
                k2.append(n)
        if corp and (k2 or role != "authors" or orgs or len(corp) > 1):
            moved[f"organisation credit dropped ({role[:-1]})"] += 1   # else it stays the sole author
        kept = k2
        if len(kept) != len(names):
            setattr(c, role, kept)
            if orgs and not c.publisher:
                c.publisher, c.flags = orgs[0], c.flags | 4
            if role == "authors" and not kept and (orgs or corp):
                c.authors = [(orgs or corp)[0]]
    # A credit that only repeats the record's own trade publisher ("Mayurpankhi" as author of
    # আবোল তাবোল): the house is already the publisher. Kept: institutions (corporate authors,
    # "Bangladesh Bureau of Statistics") and personal names (a self-published author).
    if c.publisher and not pubs.is_institution_name(c.publisher) and not pubs.looks_personal(c.publisher):
        pk = pubs.name_key(c.publisher)
        for role in ("authors", "translators", "editors", "narrators"):
            names = getattr(c, role)
            kept = [n for n in names if not (n.strip().lower() == c.publisher.strip().lower()
                                             or (pk and pubs.name_key(n) == pk and pubs.names_alike(n, c.publisher)))]
            if len(kept) != len(names):
                setattr(c, role, kept)
                moved[f"own publisher credited as {role[:-1]}"] += 1
    # Library-style "Surname, Given" (Ganguli, Taraknath) → "Given Surname", so it joins the
    # writer's other spellings.
    for role in ("authors", "translators", "editors", "narrators"):
        names = getattr(c, role)
        flipped = [uninvert_name(n) for n in names]
        if flipped != names:
            setattr(c, role, flipped)
            moved["inverted name turned"] += 1
    one_person_two_roles(c, moved)
    memorial_volume(c, moved)


def clean_record(c: Cand, moved: Counter) -> bool:
    """The per-record cleaning after parsing (run by `clean`, docs/catalog/overview.md): credits that
    name no person, a distributor in the publisher field, the bundle flag. False: no title, not kept."""
    if not c.title:
        return False
    fixed = {f: [fix_typing(n) for n in getattr(c, f)] for f in ("authors", "translators", "editors", "narrators")}
    fixed |= {f: fix_typing(getattr(c, f)) for f in ("title", "publisher")}
    if any(getattr(c, f) != v for f, v in fixed.items()):
        for f, v in fixed.items():
            setattr(c, f, v)
        moved["impossible letter sequence set right"] += 1
    _fix_credits(c, moved)
    if c.source == "rokomari":
        title, rom = strip_sales_text(c.title), strip_sales_text(c.title_rom, latin_name=True)
        if (title, rom) != (c.title, c.title_rom):
            c.title, c.title_rom = title, rom
            c.aliases = [strip_sales_text(x, latin_name=True) for x in c.aliases]
            moved["sales words taken out of a title"] += 1
    if c.publisher:   # "X : paribeśaka Y": the publisher is X (docs/catalog/publishers.md "Publishers")
        pn = pubs.parse_name(c.publisher)
        if pn.distributor:
            c.publisher_src, c.publisher = c.publisher, pn.name
            moved["distributor taken out of a publisher field"] += 1
    if bundle_marker(c.title, bool(c.isbns)):
        c.flags |= 1
    return True
