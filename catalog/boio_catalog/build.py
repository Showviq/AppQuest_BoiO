"""raw.* (+ overrides) → catalog.* → serving.*

The canonical layer is a pure function of raw records, human overrides and the
persistent key_map, so the whole thing can be rebuilt after any schema or rule change.

Steps
  1. extract   : each raw record → a flat Candidate (one parser per source)
  2. editions  : group candidates by ISBN (union-find); records split off an ISBN (title conflict) or
                 without one join their registry edition on title + author + publisher
                 (registry_isbn_fix); other ISBN-less ones attach by title+publisher
  3. people    : author names linked across sources/scripts when they are the sole author
                 of the same ISBN; weak links that would join two Bangla names, or a romanized
                 name to a name that does not sound like it (text.names_compatible), go to review
     3b. scripts : a romanized-only name joins a Bangla name when their phonetic keys match and
                 both are credited as author of the same title or phonetic title (see _link_scripts)
     3d/3e. low-count near-duplicates, small variants and library (ALA-LC) spellings (dups.py)
  4. publishers: same idea
  5. works     : one work per creative work across languages. Editions grouped by
                 (title_key, any shared author), by Open Library work key, by (phonetic title, author)
                 across scripts (translations: দ্য আলকেমিস্ট = The Alchemist) and by Wikidata item.
                 title_key = catalog.title_key() (articles, edition labels, spelling variants folded).
                 Titles used by 3+ different first authors, none on most editions (কবিতা সমগ্র …),
                 match on first author only. Adaptations (graphic novel, abridged …) stay separate
                 works, linked in catalog.work_relation. orig_title / orig_lang filled where the
                 editions show them (_original).
     descriptions: every candidate (Wikipedia, Open Library, Rokomari) → catalog.description;
                 the displayed one (catalog.work.description*) is the first source in
                 DISPLAY_DESCRIPTION_SOURCES that has text for the work
  6. ids       : clusters resolved to stable UUIDs through catalog.key_map (+ redirects)
     5b. romanized: a Latin title spelled like a Bangla one (Mayurakshi = ময়ূরাক্ষী), same author
     5c. translator credited as author: such a work joins the translated original (_translator_as_author)
     entries     : a store's bundle, a non-book product or a magazine issue is not a work (work.kind
                 bundle / product / periodical, text.entry_kind, RULES.md "What is a catalog entry")
     visibility  : listed / unlisted / hidden per work (text.visibility, RULES.md)
  7. write     : COPY into staging tables, apply overrides, swap into catalog.* in one short
                 transaction, then REFRESH serving.book_search CONCURRENTLY
  decisions    : people's decisions (catalog.decision, decisions.py) are applied at the step they
                 concern: ISBN split (2), same / not same person and publisher (3, 4: cannot-link
                 pairs in the DSU), Wikidata ties (3c), credits and work merges / vetoes (5)
"""
from __future__ import annotations

import datetime as dt
import gc
import json
import os
import pickle
import tempfile
import re
import time
import unicodedata
import uuid
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from difflib import SequenceMatcher
from itertools import groupby
from pathlib import Path

from . import decisions, dups, gate
from .db import get_state, no_core
from . import publishers as pubs
from . import ol_covers, purok
from .text import uninvert_name
from .alalc import displayable, is_alalc, title_lexicon, to_bangla
from .dups import is_generic_title
from .series import KINDS, SERIES_TABLES, parse_title, series_tag_base
from .series import compute as series_compute
from .series import write as series_write
from .sets import keep_set
from .sources.rokomari import clean_description
from .text import (BN_DIGITS, Normalizer, adaptation, book_type, bundle_marker, clean, entry_kind, fix_typing, is_bangla, is_reference, is_report,
                   is_group_credit, credit_kind, is_house_credit, is_junk_credit, labelled_credits, office_credits, is_junk_publisher, is_publishers_choice, is_selection_title, isbn13, keys_close, name_keys, names_compatible, publisher_core, publisher_names_ok, rokomari_flags, self_subtitle_main, split_names,
                   strip_sales_text, strip_title_tags, digits_lost, title_phon_keys, title_rom, title_rom_close, title_words, visibility, work_is_academic)

# Lower number wins when sources disagree. Human overrides beat everything (applied last).
# NANL (the national ISBN registry) is the primary source; a work with any NANL edition is
# "verified". Rokomari-only books stay in the catalog, unverified.
PRIORITY = {"nanl": 1, "ol_edition": 2, "rokomari": 3, "purok": 4}   # purok: our own stand-ins (purok.py)
# catalog.cover (source, rights) per record source. Rokomari covers: small copies for discovery only,
# shown once mirrored (D-061; legal review before the public launch).
COVER_SOURCE = {"ol_edition": ("openlibrary", "open"), "rokomari": ("rokomari", "display_low_res"),
                "purok": ("publisher", "publisher_site")}   # only a publisher's own page gives one (purok.problems)
# Per-field exceptions. NANL's "Year" is the ISBN registration date, not publication,
# so publication years from the others win; NANL stays the fallback.
FIELD_PRIORITY = {
    "year": {"ol_edition": 1, "rokomari": 2, "nanl": 3},
}
# Edition price_bdt is the registry list price (NANL only). Seller prices live in catalog.offer.
# A title used by this many different first authors, none of them on most of its editions, is
# generic (কবিতা সমগ্র, রচনাবলী): its editions group by first author only, never through
# co-authors/editors.
MISSPELT_AUTHOR_EDITIONS = 10   # step 5: an author with this many editions of a title (see there)
GENERIC_TITLE_AUTHORS = 3
# Description sources the app may show, in priority order. All candidates are kept in
# catalog.description regardless; only these reach catalog.work.description (and so the app
# and serving.has_description). Rokomari text is not cleared for public use; Open Library
# descriptions are often English blurbs of mixed quality. Add "openlibrary" here to show them.
DISPLAY_DESCRIPTION_SOURCES = ["wikipedia"]
# Script linking (_link_scripts). A title credited to more Bangla-named author clusters than this
# is generic (কবিতা সমগ্র, a textbook title): sharing it proves nothing about who is who.
SCRIPT_LINK_MAX_BN_AUTHORS = 3
# A phonetic key shared by this many different Bangla-named people is a common name
# (মোঃ আব্দুর রহিম): one shared title is not enough, two are needed.
SCRIPT_LINK_COMMON_NAME = 3
DESCRIPTION_LICENSE = {"wikipedia": "CC BY-SA 4.0"}
# Swapped columns that are not in the staging COPY (set in build_stage afterwards).
# work.extra holds only override-set values (contents) today: copied with the swap so it survives.
# person bio/profile and work description_en: set by enrich.apply on the staged rows (sql/008_profiles.sql).
# work.series / series_pos are set only by overrides (apply_overrides): before 2026-12-12 they were
# not swapped, so every build dropped a series a librarian or an owner had set.
SWAP_EXTRA = {"work": ", kind, extra, description_en, series, series_pos", "series": ", search",  # set after the COPY (series.write)
              "person": ", bio_bn, bio_en, bio_source, profile",
              "bundle": ", contains_work_ids"}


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
                                      # 8 out of scope: neither Bangla nor English (a clean.patch, RULES "Visibility")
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


# ───────────────────────── memory helpers ─────────────────────────


def _mem(peak: bool = False) -> int:
    """This process's resident memory (or its peak) in MB; 0 if unavailable."""
    try:
        if os.name == "nt":
            import ctypes
            from ctypes import wintypes

            class PMC(ctypes.Structure):
                _fields_ = [("cb", wintypes.DWORD), ("PageFaultCount", wintypes.DWORD),
                            ("PeakWorkingSetSize", ctypes.c_size_t), ("WorkingSetSize", ctypes.c_size_t)] + [
                    (f"_{i}", ctypes.c_size_t) for i in range(6)]  # full PROCESS_MEMORY_COUNTERS, or the call fails
            c = PMC()
            c.cb = ctypes.sizeof(PMC)
            psapi = ctypes.WinDLL("psapi")
            psapi.GetProcessMemoryInfo.argtypes = [wintypes.HANDLE, ctypes.POINTER(PMC), wintypes.DWORD]
            if not psapi.GetProcessMemoryInfo(ctypes.windll.kernel32.GetCurrentProcess(), ctypes.byref(c), c.cb):
                return 0
            return (c.PeakWorkingSetSize if peak else c.WorkingSetSize) // 2**20
        import resource  # Linux: ru_maxrss is the peak, in KB
        return resource.getrusage(resource.RUSAGE_SELF).ru_maxrss // 1024
    except Exception:
        return 0


class Spool:
    """Append-only row list kept on disk (pickled in batches), for big COPY inputs."""

    def __init__(self, batch: int = 20000):
        self.f = tempfile.TemporaryFile()
        self.buf: list = []
        self.batch = batch
        self.n = 0

    def append(self, row) -> None:
        self.buf.append(row)
        self.n += 1
        if len(self.buf) >= self.batch:
            pickle.dump(self.buf, self.f, protocol=pickle.HIGHEST_PROTOCOL)
            self.buf = []

    def __len__(self) -> int:
        return self.n

    def __iter__(self):
        if self.buf:
            pickle.dump(self.buf, self.f, protocol=pickle.HIGHEST_PROTOCOL)
            self.buf = []
        self.f.seek(0)
        while True:
            try:
                yield from pickle.load(self.f)
            except EOFError:
                return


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


# (source, source_id, name) → tag: a clean.patch `tag` says this record's credit of that name is a person
# apart from the same spelling on other records (two people under one name; docs/12-clean-sources.md).
# Filled by extract() from the live patches.
PERSON_TAGS: dict[tuple[str, str, str], str] = {}


# "Md." before a one-word name: Md. Zainuddin (2025) is not Zainuddin, the medieval poet. With nothing else in
# the name, Md. is the only part that tells them apart, so it stays in the name-node key (RULES.md "Linking
# people"); a title before it (Dr., Prof.) still goes. Two such nodes join only on the build's evidence.
_MD_LEAD = re.compile(r"^(?:(?:dr|prof|professor|engr|ড|ডঃ|ডা|প্রফেসর|অধ্যাপক)[.:ঃ]?\s+)*(?:md|মোঃ|মো)[.:ঃ]?\s+", re.I)


def node_name_key(norm, name: str) -> str | None:
    """The normalised name a name node is keyed by (without a record tag): see _MD_LEAD."""
    rest = person_key_text(name)
    k = norm(rest)
    if k and len(rest.split()) == 1 and _MD_LEAD.match(name):
        k = "md " + k
    return k


def pkey(norm, name: str, c=None) -> str | None:
    """The name-node key of one credit: the normalised name, plus "#<tag>" when the record `c` tags it."""
    k = node_name_key(norm, name)
    if k and c is not None:
        t = PERSON_TAGS.get((c.source, c.source_id, name))
        if t:
            k = f"{k}#{t}"
    return k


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


# Years a source writes when it knows none (RULES.md "Editions and ISBNs"). Rokomari's other old years are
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
    volume: the number joins the title ("Swarabitan Vol. 29", which series.py reads as volume 29 of
    Swarabitan) and the OL work no longer joins them. RULES.md "Collections, volumes and series"."""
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
    often once in each script (RULES.md "Merging people"). The person is the author, unless the author credit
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
    author field put it together, so they are its editor; the person it is about is no author (RULES.md "Merging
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
    """Credits that name no person (RULES.md "Merging people"): a publishing house as author,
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
    """The per-record cleaning after parsing (run by `clean`, docs/12-clean-sources.md): credits that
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
    if c.publisher:   # "X : paribeśaka Y": the publisher is X (RULES.md "Publishers")
        pn = pubs.parse_name(c.publisher)
        if pn.distributor:
            c.publisher_src, c.publisher = c.publisher, pn.name
            moved["distributor taken out of a publisher field"] += 1
    if bundle_marker(c.title, bool(c.isbns)):
        c.flags |= 1
    return True


def extract(conn, raw: bool = False) -> tuple[list[Cand], dict]:
    """Source records → candidates, from clean.record with live patches (docs/12-clean-sources.md);
    a source whose cleaner code or raw records changed is re-cleaned first. raw=True cleans in memory
    from raw.record instead (nothing written; for checks and tests).
    Not catalog entries (RULES.md "What is a catalog entry"): a store's bundle of separate books and a
    non-book product are dropped here (clean.record keeps them). A bundle that carries an ISBN is kept
    as a catalog.bundle row so an ISBN scan can offer the books in it."""
    from . import clean as cleaning
    works, authors = cleaning.ol_lookups(conn)
    excluded: Counter = Counter()
    moved: Counter = Counter()
    bundles: list[tuple] = []   # (source, source_id, isbn13, title, author names)
    if raw:
        source_cands = []
        for src in cleaning.SOURCES:
            cs, st = cleaning.cleaned(conn, src, (works, authors))
            source_cands.append(cs)
            moved.update(st)
    else:
        for src in cleaning.SOURCES:
            why = cleaning.stale(conn, src)
            if why:
                print(f"  clean {src}: {why}, re-cleaning", flush=True)
                cleaning.clean_source(conn, src, verbose=False, lookups=(works, authors))
            moved.update(cleaning.state_stats(conn, src))
        PERSON_TAGS.clear()
        source_cands = [cleaning.read(conn, src, moved, PERSON_TAGS) for src in cleaning.SOURCES]
        own_tags(conn, PERSON_TAGS)
    cands: list[Cand] = []
    for cs in source_cands:
        for c in cs:
            if c.flags & 2:
                excluded["non_book"] += 1
            elif c.flags & 8:
                excluded["out of scope language"] += 1
            elif c.flags & 1:
                excluded["bundle"] += 1
                for x in c.isbns:
                    bundles.append((c.source, c.source_id, x, c.title, c.authors))
            else:
                cands.append(c)
        cs.clear()
    excluded["bundle with an ISBN"] = len({b[:2] for b in bundles})
    return cands, {"works": works, "authors": authors, "excluded": excluded, "moved": moved, "bundles": bundles}


# ───────────────────────── union-find + stable ids ─────────────────────────


class DSU:
    """Union-find with optional cannot-link pairs (human not_same_* decisions): forbid(tag, A, B)
    makes any union that would put a node of A and a node of B in one cluster a no-op (union
    returns None, the pair is logged in `vetoed`)."""

    def __init__(self):
        self.p: dict = {}
        self.tags: dict = {}     # root → {(tag, side)}: only roots of clusters named by a decision
        self.vetoed: list = []

    def find(self, x):
        self.p.setdefault(x, x)
        while self.p[x] != x:
            self.p[x] = self.p[self.p[x]]
            x = self.p[x]
        return x

    def forbid(self, tag, a_nodes, b_nodes) -> None:
        for side, nodes in ((0, a_nodes), (1, b_nodes)):
            for n in nodes:
                self.tags.setdefault(self.find(n), set()).add((tag, side))

    def union(self, a, b):
        ra, rb = self.find(a), self.find(b)
        if ra != rb:
            ta, tb = self.tags.get(ra), self.tags.get(rb)
            if ta and tb:
                if any((t, 1 - s) in tb for t, s in ta):
                    self.vetoed.append((a, b))
                    return None
            self.p[rb] = ra
            if tb:
                self.tags[ra] = (ta or set()) | self.tags.pop(rb)
        return ra

    def groups(self) -> dict:
        out = defaultdict(list)
        for x in list(self.p):
            out[self.find(x)].append(x)
        return out


class Resolver:
    """Cluster of natural keys → stable uuid via catalog.key_map."""

    def __init__(self, conn, etype: str):
        self.etype = etype
        self.key_to_id: dict[str, uuid.UUID] = {}
        self.created: dict[uuid.UUID, dt.datetime] = {}
        for k, i, c in conn.execute(
            "SELECT natural_key, id, created_at FROM catalog.key_map WHERE entity_type = %s", (etype,)
        ):
            self.key_to_id[k] = i
            self.created[i] = min(c, self.created.get(i, c))
        self.claimed: set[uuid.UUID] = set()
        self.key_updates: list[tuple[str, uuid.UUID]] = []
        self.redirects: list[tuple[uuid.UUID, uuid.UUID]] = []
        self._moved: dict[str, str] = {}

    def current(self, i) -> str:
        """An id (str) after this build's redirects: the id its cluster kept."""
        if len(self._moved) != len(self.redirects):
            self._moved = {str(o): str(n) for o, n in self.redirects}
        seen = set()
        i = str(i)
        while i in self._moved and i not in seen:
            seen.add(i)
            i = self._moved[i]
        return i

    def resolve(self, clusters: list[list[str]], prefer: set | None = None) -> list[uuid.UUID]:
        """prefer (str ids): when a cluster holds several existing ids, one of these survives
        (merge_work: the `into` work), else the oldest."""
        out: list = [None] * len(clusters)
        far = dt.datetime.max.replace(tzinfo=dt.timezone.utc)
        prefer = prefer or set()
        for i in sorted(range(len(clusters)), key=lambda i: -len(clusters[i])):
            keys = clusters[i]
            free = {self.key_to_id[k] for k in keys if k in self.key_to_id} - self.claimed
            if free:
                chosen = min(free, key=lambda x: (str(x) not in prefer, self.created.get(x, far), str(x)))
                for x in free - {chosen}:
                    self.redirects.append((x, chosen))
                    self.claimed.add(x)
            else:
                chosen = uuid.uuid4()
            self.claimed.add(chosen)
            for k in keys:
                if self.key_to_id.get(k) != chosen:
                    self.key_to_id[k] = chosen
                    self.key_updates.append((k, chosen))
            out[i] = chosen
        return out

    def follow(self, gone: dict[str, uuid.UUID]) -> int:
        """After resolve: natural keys no cluster has any more → the id that holds their record now (an edition
        that joined another one: its work's key went with it). An id left with no cluster redirects there;
        before, its page was lost and nothing said where the book went. Returns the redirects added."""
        votes: dict[uuid.UUID, Counter] = defaultdict(Counter)
        for k, new in gone.items():
            old = self.key_to_id.get(k)
            if old and old not in self.claimed:
                votes[old][new] += 1
        for old, c in votes.items():
            self.redirects.append((old, min(c, key=lambda n: (-c[n], str(n)))))
            self.claimed.add(old)
        return len(votes)

    def flush(self, conn) -> None:
        flush_ids(conn, self.etype, self.key_updates, self.redirects)


def flush_ids(conn, etype: str, key_updates: list, redirects: list) -> None:
    with conn.cursor() as cur:
        cur.execute("CREATE TEMP TABLE _km (natural_key text, id uuid) ON COMMIT DROP")
        with cur.copy("COPY _km FROM STDIN") as cp:
            for k, i in key_updates:
                cp.write_row((k, i))
        cur.execute(
            """INSERT INTO catalog.key_map (entity_type, natural_key, id)
               SELECT DISTINCT ON (natural_key) %s, natural_key, id FROM _km
               ON CONFLICT (entity_type, natural_key) DO UPDATE SET id = EXCLUDED.id""",
            (etype,),
        )
        cur.execute("DROP TABLE _km")
        for old, new in redirects:
            cur.execute("UPDATE catalog.redirect SET new_id = %s WHERE new_id = %s", (new, old))
            cur.execute(
                """INSERT INTO catalog.redirect (entity_type, old_id, new_id, reason) VALUES (%s, %s, %s, 'merged')
                   ON CONFLICT (old_id) DO UPDATE SET new_id = EXCLUDED.new_id""",
                (etype, old, new),
            )


# ───────────────────────── build ─────────────────────────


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


def titles_agree(a: Cand, b: Cand, norm) -> bool:
    """Same book? Compares titles in the same script only; if nothing is comparable, assume yes."""
    compared = False
    for x in (a.title, a.title_rom):
        for y in (b.title, b.title_rom):
            if not x or not y or is_bangla(x) != is_bangla(y):
                continue
            nx, ny = norm(x), norm(y)
            if not nx or not ny:
                continue
            compared = True
            if nx in ny or ny in nx or SequenceMatcher(None, nx, ny).ratio() >= 0.5:
                return True
    return not compared


CONFLICT_TITLE_NEAR = 0.5


def isbn_conflict_worth_review(a: Cand, b: Cand) -> bool:
    """After a split (titles disagree), could the two still be one book? Only then is an
    isbn_conflict queued. A person credited on both (author, translator or editor, loose names),
    a title that is the other record's person (a registry record titled with its author's name),
    or titles partly alike in any script (romanized forms ≥ CONFLICT_TITLE_NEAR, one inside the
    other, or a shared phonetic key). Otherwise it is plain ISBN reuse on another book: nothing
    for a person to decide (RULES.md "Editions and ISBNs")."""
    pa = [n for n in (*a.authors, *a.translators, *a.editors) if n]
    pb = [n for n in (*b.authors, *b.translators, *b.editors) if n]
    if any(names_compatible(x, y, loose=True) for x in pa for y in pb):
        return True
    if any(t and names_compatible(t, n, loose=True) for t, ns in ((a.title, pb), (a.title_rom, pb),
                                                               (b.title, pa), (b.title_rom, pa)) for n in ns):
        return True
    for x in (a.title, a.title_rom):
        for y in (b.title, b.title_rom):
            rx, ry = title_rom(x), title_rom(y)
            if len(rx) < 3 or len(ry) < 3:
                continue
            if rx in ry or ry in rx or SequenceMatcher(None, rx, ry).ratio() >= CONFLICT_TITLE_NEAR:
                return True
    ka, kb = set(title_phon_keys(a.title)), set(title_phon_keys(b.title))
    return bool(ka & kb)


def isbn_close(a: str, b: str) -> str | None:
    """How two ISBN-13s look like one typed wrong: 'digit' (one digit of the first 12 differs) or
    'swap' (two adjacent digits swapped); None otherwise. The check digit is ignored (a mistyped
    ISBN that still validates has a different one)."""
    x, y = a[:12], b[:12]
    d = [k for k in range(12) if x[k] != y[k]]
    if len(d) == 1:
        return "digit"
    if len(d) == 2 and d[1] == d[0] + 1 and x[d[0]] == y[d[1]] and x[d[1]] == y[d[0]]:
        return "swap"
    return None


def publisher_aliases(cands: list[Cand], with_isbn: list[list[int]], norm) -> set[tuple[str, str]]:
    """Publisher spellings the registry ties together: (norm(registry name), norm(other name))
    when another source's records that agree with a NANL record on an ISBN (same ISBN group
    after the split) name that publisher on 2+ ISBNs and on 80%+ of all such ISBNs: ঐতিহ্য =
    Oitijjhya (sound keys too short to compare), an imprint the registry files under its house
    (ঝিলমিল পাবলিকেশন: 9 of 9 under Akkharbritto). Used only by `registry_isbn_fix`."""
    seen: dict[tuple[str, str], set] = defaultdict(set)
    total: Counter = Counter()
    for gi, g in enumerate(with_isbn):
        reg = {norm(cands[i].publisher) for i in g if cands[i].source == "nanl" and cands[i].publisher} - {None}
        if not reg:
            continue
        for q in {norm(cands[i].publisher) for i in g if cands[i].source != "nanl" and cands[i].publisher} - {None}:
            total[q] += 1
            for r in reg - {q}:
                seen[(r, q)].add(gi)
    return {(r, q) for (r, q), v in seen.items() if len(v) >= 2 and len(v) >= 0.8 * total[q]}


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


def isbnless_attach_ok(rs: list[Cand], ts: list[Cand], norm) -> str:
    """May ISBN-less records rs (one title + publisher hit) join the edition of records ts?
    Same title at the same publisher is not enough: a publisher reuses series and genre titles
    (নির্বাচিত গল্প, শ্রেষ্ঠ গল্প, দণ্ডবিধি) for different authors' books, and reprints a title
    years later as a new edition. So:
      - generic title, both name an author and the authors differ → apart, whoever translated;
      - a credited person (author, translator or editor) agrees → join;
      - nobody credited on one side → years within one, title not generic / a selection;
      - people differ (often only the script or a translator-for-author credit) → the same
        year, title not generic / a selection.
    Returns 'ok: …' or why it is kept apart."""
    def people(cs):
        return [n for c in cs for n in c.authors + c.translators + c.editors if n]
    def agree(xs, ys):
        return any((norm(x) and norm(x) == norm(y)) or names_compatible(x, y, loose=True) or title_rom_close(x, y)
                   for x in xs for y in ys)
    title = next((c.title for c in ts + rs if c.title), None)
    ra, ta = [n for c in rs for n in c.authors if n], [n for c in ts for n in c.authors if n]
    if (is_generic_title(title) or is_selection_title(title)) and ra and ta and not agree(ra, ta) \
            and len({is_bangla(n) for n in ra + ta}) == 1:
        return "kept apart: generic or selection title, other author"   # one translator, two writers
    rp, tp = people(rs), people(ts)
    if agree(rp, tp):
        return "ok: same person"
    if is_generic_title(title) or is_selection_title(title):
        return "kept apart: generic or selection title, no shared person"
    ry = {c.year for c in rs if c.year}
    ty = {c.year for c in ts if c.year}
    gap = 1 if not (rp and tp) else 0
    if ry and ty and any(abs(a - b) <= gap for a in ry for b in ty):
        return "ok: same year" + ("" if gap else ", people spelled or credited differently")
    return "kept apart: no shared person, years differ or unknown"


def registry_isbn_fix(cands: list[Cand], with_isbn: list[list[int]], without: list[list[int]],
                      norm, tkey, stats: Counter) -> dict[int, int]:
    """Registry edition match (RULES.md "Editions", "Registry ISBN correction"). A group of records
    with no ISBN of its own (split off its ISBN, keeping it only as 'isbn_claimed'; or none, or an
    invalid one) joins the registry (NANL) edition of its book, so its seller offer, pages and
    format land there. Evidence, for every record of the group: the same title_key as the NANL
    record's own title (its English title is often a translation), an author compatible with a
    registry author (`names_compatible`), and the same publisher (names without business words
    equal or compatible, or tied by `publisher_aliases`); and never onto a registry edition whose
    store record has another title (store and registry already disagree on that ISBN).
    Exactly one registry edition must match; with several, the one whose ISBN is one typo away
    from the claimed one (`isbn_close`) wins when it is the only such.
    A record dated 2+ years before the registry edition is an earlier edition: kept apart.
    With a claimed ISBN it must be shown wrong: the registry gives it to another book, or it lies
    in another publisher's registrant block (`RegistrantBlocks`: a copied ISBN). If it lies in the
    record's own publisher's block it may be another printing's or format's own ISBN: kept apart.
    Otherwise (block unknown, or no ISBN at all) the record's year must be within one of the
    registry edition's. Returns {index in without: index in with_isbn}."""
    reg: dict[str, list[int]] = defaultdict(list)   # title_key → NANL cand indexes
    owner: dict[int, int] = {}
    for gi, g in enumerate(with_isbn):
        for i in g:
            c = cands[i]
            if c.source == "nanl" and c.isbns and c.authors and c.publisher and tkey(c.title):
                owner[i] = gi
                reg[tkey(c.title)].append(i)
    registered = {x for c in cands if c.source == "nanl" for x in c.isbns}
    aliases = publisher_aliases(cands, with_isbn, norm)
    blocks = RegistrantBlocks(cands, norm)

    def pub_same(a: str | None, b: str | None) -> bool:   # a: the record's, b: the registry's
        if not a or not b:
            return False
        if norm(a) == norm(b) or (norm(b), norm(a)) in aliases:
            return True
        ca, cb = publisher_core(a), publisher_core(b)
        return bool(ca and cb and (ca == cb or names_compatible(ca, cb, loose=True) or title_rom_close(ca, cb)))

    def fits(rs: list[Cand], n: Cand) -> bool:
        if not any(r.authors for r in rs) or not any(r.publisher for r in rs):
            return False
        return all(tkey(r.title) == tkey(n.title)
                   and (not r.authors or any((norm(x) and norm(x) == norm(y)) or names_compatible(x, y)
                                             for x in r.authors for y in n.authors))
                   and (not r.publisher or pub_same(r.publisher, n.publisher))
                   for r in rs)

    moves: dict[int, int] = {}
    for wi, g in enumerate(without):
        rs = [cands[i] for i in g]
        claimed = sorted({x for r in rs for x in r.claimed_isbns})
        tag = "claimed ISBN" if claimed else "no ISBN"
        stats[f"{tag}: groups"] += 1
        targets: dict[int, int] = {}   # with_isbn index → a NANL cand there
        for n in {i for r in rs for i in reg.get(tkey(r.title) or "", ())}:
            if fits(rs, cands[n]) and not any(cands[i].source == "rokomari" and tkey(cands[i].title) != tkey(cands[n].title)
                                             for i in with_isbn[owner[n]]):
                targets.setdefault(owner[n], n)
        if not targets:
            continue
        if len(targets) == 1:
            gi, n = next(iter(targets.items()))
        else:
            close = [gi for gi, n in targets.items()
                     if any(isbn_close(x, y) for x in claimed for y in cands[n].isbns)]
            if len(close) != 1:
                stats[f"{tag}: several registry editions"] += 1
                continue
            gi, n = close[0], targets[close[0]]
            stats[f"{tag}: several registry editions, one a typo away"] += 1
        pub = next(r.publisher for r in rs if r.publisher)
        years = [r.year for r in rs if r.year]
        ny = cands[n].year
        if ny and years and max(years) < ny - 1:
            stats[f"{tag}: record older than the registry edition, kept apart"] += 1
            continue
        if claimed and set(claimed) & registered:
            stats["claimed ISBN: moved (registered to another book)"] += 1
        elif claimed and any((o := blocks.owner(x)) and not pub_same(pub, o) for x in claimed):
            stats["claimed ISBN: moved (in another publisher's block)"] += 1
        elif claimed and any(blocks.owner(x) for x in claimed):
            stats["claimed ISBN: in its own publisher's block, unregistered, kept apart"] += 1
            continue
        elif not (ny and any(abs(y - ny) <= 1 for y in years)):
            stats[f"{tag}: years differ, kept apart"] += 1
            continue
        else:
            stats[f"{tag}: moved (same year)"] += 1
        moves[wi] = gi
        if claimed:
            how = next((h for x in claimed for y in cands[n].isbns if (h := isbn_close(x, y))), None)
            stats[f"claimed ISBN: one {how} off the registry's" if how else "claimed ISBN: unlike the registry's"] += 1
        stats[f"{tag}: records moved"] += len(rs)
        stats[f"{tag}: offers moved"] += sum(1 for r in rs if r.offer_url)
    return moves


def one_name_edges(named: list[tuple[str, str]]) -> list[tuple[str, str]]:
    """[(source, name node)] of one edition → the pairs its sources call by two names: evidence that the two are one.
    Not from purok: a publisher's shop often puts the translator where the author goes, and two such books once made
    কবীর চৌধুরী and García Márquez, আল মাহমুদ and ফরিদুর রেজা সাগর one person each."""
    per: dict[str, str] = {}
    for source, node in named:
        if source != "purok":
            per.setdefault(source, node)
    return [(a, b) for a in per.values() for b in per.values() if a < b]


def shop_edges(named: list[tuple[str, str]]) -> set[tuple[str, str]]:
    """The pairs of one edition with a name from purok on one side: joined only when the two sound alike, however many
    books they share (link_alike)."""
    shop, rest = {n for s, n in named if s == "purok"}, {n for s, n in named if s != "purok"}
    return {(min(a, b), max(a, b)) for a in shop for b in rest if a != b}


def link_alike(dsu: DSU, pairs, alike, known: set) -> int:
    """Join each pair that sounds alike, unless both sides are already `known` by a Bangla name from another source: two
    people called মুহম্মদ শহীদুল্লাহ stay two whatever a shop calls them."""
    named: set = {dsu.find(n) for n in known}
    n = 0
    for a, b in sorted(pairs):
        ra, rb = dsu.find(a), dsu.find(b)
        if ra == rb or ra in named and rb in named or not alike(a, b):
            continue
        r = dsu.union(ra, rb)
        if r is not None:
            n += 1
            if ra in named or rb in named:
                named.add(r)
    return n


def _link_names(dsu: DSU, review: list, nodes_bn: dict, edges: Counter, kind: str, display: dict,
                names_ok=None) -> None:
    """Union name nodes along edges, strongest first. A weak (single-evidence) edge that would
    join two clusters that both already have a Bangla-script name goes to review instead.
    names_ok(a, b): a single-evidence edge with a romanized side must also pass it (the two
    spellings sound alike), else review: one shared ISBN once attached "Michael Madhusudan Dutt"
    to মাসুম খান (a translator/author mix-up in one source), and put "DHAKA PRAKASHANI" inside
    আগামী প্রকাশনী, "imusti" inside আনন্দ পাবলিশার্স, ডাকঘর inside বাতিঘর (publishers:
    text.publisher_names_ok)."""
    has_bn = {k: bool(nodes_bn.get(k)) for k in nodes_bn}
    for (a, b), w in edges.most_common():
        ra, rb = dsu.find(a), dsu.find(b)
        if ra == rb:
            continue
        if names_ok and w < 2 and not (nodes_bn.get(a) and nodes_bn.get(b)) and not names_ok(a, b):
            review.append((kind, f"{kind}:{min(a, b)}|{max(a, b)}",
                           {"a": display.get(a, a), "b": display.get(b, b), "evidence": w,
                            "rule": ("sole author" if kind == "person_link" else "publisher")
                            + " of one shared ISBN, names do not sound alike"}))
            continue
        if w >= 2 or not (has_bn.get(ra) and has_bn.get(rb)):
            r = dsu.union(ra, rb)
            if r is not None:   # None: a not_same_* decision forbids it
                has_bn[r] = has_bn.get(ra) or has_bn.get(rb)
        else:
            review.append((kind, f"{kind}:{min(a, b)}|{max(a, b)}",
                           {"a": display.get(a, a), "b": display.get(b, b), "evidence": w}))


def _publisher_merges(bdsu: DSU, b_counts: dict, b_bn: dict, ed_groups: list, cands: list, best_cand, norm, tkey,
                      node_pid: dict, review: list) -> Counter:
    """Step 4b: duplicate publishers that never shared an ISBN (publishers.plan_merges, RULES.md
    "Publishers"): the registrant block + the same name, or the same name across scripts + a
    shared book or two shared authors, or a small publisher (1–2 editions) alike a bigger one
    (3+) + a shared credited person or book. Unions go through the DSU, so a not_same_publisher decision
    still vetoes them; two clusters that both have a Bangla name are joined only by the block
    rule (a chain of Latin spellings must not carry one Bangla house into another)."""
    groups = bdsu.groups()
    clusters: dict = {}
    for r, ns in groups.items():
        cl = pubs.Cluster()
        for n in ns:
            cl.names.update(b_counts.get(n, ()))
        clusters[r] = cl
    votes: dict = defaultdict(Counter)
    for g in ed_groups:
        c0 = best_cand(g)
        a = pkey(norm, c0.authors[0], c0) if c0 and c0.authors else None
        apid = node_pid.get("n:" + a) if a else None
        book = (tkey(c0.title), apid) if c0 and apid and tkey(c0.title) else None
        seen_r: set = set()
        people = None
        for i in g:
            c = cands[i]
            k = norm(c.publisher) if c.publisher else None
            if not k or ("n:" + k) not in bdsu.p:
                continue
            r = bdsu.find("n:" + k)
            cl = clusters[r]
            if r not in seen_r:   # the small rule: editions and credited people (any role)
                seen_r.add(r)
                if people is None:
                    people = {p for p in (node_pid.get("n:" + (pkey(norm, n, cands[x]) or ""))
                                          for x in g for n in cands[x].authors + cands[x].translators + cands[x].editors) if p}
                cl.editions += 1
                cl.people |= people
            if book:
                cl.books.add(book)
            if apid:
                cl.authors.add(apid)
            cl.isbns.update(c.isbns)
            if c.country:
                votes[r][c.country] += 1
            if c.source == "nanl":
                votes[r]["BD"] += 1
    for r, cl in clusters.items():
        tags = Counter(t for t in (pubs.parse_name(n).country for n in cl.names) if t)
        cl.country = pubs.country_of(votes.get(r, Counter()), tags, 0, 0, 0, 0)[0]
    blocks = RegistrantBlocks(cands, norm)

    def block_root(isbn):
        o = blocks.owner(isbn)
        k = norm(o) if o else None
        return bdsu.find("n:" + k) if k and ("n:" + k) in bdsu.p else None

    unions, reviews, st = pubs.plan_merges(clusters, block_root)
    has_bn = {r: cl.bangla for r, cl in clusters.items()}
    done: Counter = Counter()
    for a, b, rule in unions:
        ra, rb = bdsu.find(a), bdsu.find(b)
        if ra == rb:
            continue
        if rule != "block" and has_bn.get(ra) and has_bn.get(rb):
            done["refused: would join two Bangla-named clusters"] += 1
            continue
        r = bdsu.union(ra, rb)
        if r is None:
            done["refused by a not_same_publisher decision"] += 1
            continue
        has_bn[r] = has_bn.get(ra) or has_bn.get(rb)
        done[f"merged ({rule})"] += 1
    for a, b, payload in reviews:
        ka, kb = min(groups[a]), min(groups[b])
        review.append(("publisher_dup", f"publisher_dup:{min(ka, kb)}|{max(ka, kb)}", payload))
    done.update({k: v for k, v in st.items() if k.startswith(("review", "refused"))})
    return done


def person_hints(conn) -> tuple[dict[str, list[str]], dict[str, str]]:
    """purok source_id → the name nodes of the person the line was checked against (`person_id`: the same
    Wikidata item, shared books or life years; CATALOGING.md), as catalog.key_map holds them now; and
    source_id → the credit it speaks of (`person_role`: on a writer's translations the translator).
    A line whose name a clean.patch took out of that role, or put in another, no longer speaks of it: Walt Whitman, set as the
    author in Premendra Mitra's place, became Premendra Mitra (2026-12-28)."""
    from .decisions import follow
    rows = conn.execute("""SELECT source_id, data->>'person_id', coalesce(data->>'person_role', 'authors') FROM raw.record
                           WHERE source = 'purok' AND data->>'person_id' IS NOT NULL AND NOT data ? 'retired'""").fetchall()
    moved = {s for (s,) in conn.execute("""SELECT r.source_id FROM raw.record r JOIN clean.patch p ON p.source = r.source AND p.source_id = r.source_id
        AND p.revoked_at IS NULL AND p.field IN ('authors', 'translators', 'editors')
        CROSS JOIN LATERAL (SELECT coalesce(r.data->>'person_role', 'authors') f) x
        WHERE r.source = 'purok' AND r.data->>'person_id' IS NOT NULL AND EXISTS (SELECT 1 FROM jsonb_array_elements(r.data->x.f) n
          WHERE (p.op = 'drop' AND p.field = x.f AND p.value = n) OR (p.op = 'set' AND p.field <> x.f AND p.value @> n))""")}
    rows = [r for r in rows if r[0] not in moved]
    want = {s: i for s, i, _r in rows}
    redirect = dict(conn.execute("SELECT old_id::text, new_id::text FROM catalog.redirect WHERE entity_type = 'person'").fetchall())
    now = {s: follow(redirect, i) for s, i in want.items()}
    keys: dict[str, list[str]] = defaultdict(list)
    for k, i in conn.execute("SELECT natural_key, id::text FROM catalog.key_map WHERE entity_type = 'person' AND id = ANY(%s::uuid[])",
                             (sorted(set(now.values())),)):
        keys[i].append(k)
    return {s: sorted(keys[i]) for s, i in now.items() if keys.get(i)}, {s: r for s, _i, r in rows}


def own_tags(conn, tags: dict, norm=None) -> None:
    """`person_tag` {"name", "tag"} on one of our own lines: this credit is not the person of that name other
    records hold, but the one of the same tag (the poet শহীদুল্লাহ, not Dr. Muhammad Shahidullah). A clean.patch wins.
    A tag "p-<person>" lapses when a same_person decision makes that person the one who holds the plain name:
    the tag would veto the decision (সুনীল গঙ্গোপাধ্যায় stood twice, 2026-12-25)."""
    held = dict(conn.execute("SELECT natural_key, left(id::text, 8) FROM catalog.key_map WHERE entity_type = 'person' AND natural_key LIKE 'n:%'"))
    same = DSU()
    for a, b in conn.execute("""SELECT left(subject_id::text, 8), left(object_id::text, 8) FROM catalog.decision
                                WHERE kind = 'same_person' AND revoked_at IS NULL"""):
        same.union(a, b)
    norm, lapsed = norm or Normalizer(conn), 0
    for sid, t in conn.execute("SELECT source_id, data->'person_tag' FROM raw.record WHERE source = 'purok' AND data ? 'person_tag'"):
        if t and t.get("name") and t.get("tag"):
            who, holder = t["tag"].removeprefix("p-"), held.get(f"n:{node_name_key(norm, t['name'])}")
            if who != t["tag"] and holder and who in same.p and same.find(who) == same.find(holder):
                lapsed += 1
                continue
            tags.setdefault(("purok", sid, t["name"]), t["tag"])
    # A narrator is the author only where the author reads their own book; else a person apart: the actor John Lee is no
    # writer of that name (D-115). The same narrator name is one person.
    for sid, names, authors, tag in conn.execute("""
            SELECT e.source_id, e.data->'narrators', b.data->'authors', b.data->'person_tag'
            FROM raw.record e JOIN raw.record b ON b.source = 'purok' AND b.source_id = e.data->>'edition_of'
            WHERE e.source = 'purok' AND e.data->>'kind' = 'edition' AND e.data ? 'narrators'"""):
        for n in names or []:
            if n not in (authors or []):
                tags[("purok", sid, n)] = "narrator"
            elif tag and tag.get("name") == n and tag.get("tag"):
                tags[("purok", sid, n)] = tag["tag"]
    print(f"people: {lapsed} tags of our own lines lapsed (a decision joins the two)")


def split_siblings(conn, tagged: list[str], known) -> dict[str, list[str]]:
    """tagged name node → the untagged nodes that last stood with its plain spelling, on the person it was split from."""
    held, nodes = {}, defaultdict(list)
    for k, i in conn.execute("SELECT natural_key, id FROM catalog.key_map WHERE entity_type = 'person' AND natural_key LIKE 'n:%'"):
        held[k] = i
        if "#" not in k and k in known:
            nodes[i].append(k)
    return {n: nodes.get(held.get(n.split("#", 1)[0]), []) for n in tagged}


def link_person_hints(dsu: DSU, hints: dict[str, list[str]], credited: list[tuple[str, str]], firm: set,
                      records: dict | None = None) -> Counter:
    """A writer held only under a registry spelling ("Golam Azam") shares no name node with our own Bangla line
    (গোলাম আযম): the line's checked person joins them. Only for a spelling no other source uses (`firm`: there the
    name may be a namesake's), and only when no two lines with that spelling were checked against different people;
    a line with no checked person says nothing: it stands on the same page either way.
    credited: (source_id, name node) of the purok records with a single name in the credit the hint speaks of.
    The hints are the last build's groups, which this join itself changes. So the person is told by a node no join of ours moves:
    never the line's own, then a spelling other sources use, with the most records (`records`). By the first in the alphabet,
    রফিকুল ইসলাম and এ. টি. এম. শামসুদ্দিন came apart and together again from build to build (2026-12-27)."""
    size = records or {}
    by_node: dict[str, set] = defaultdict(set)
    for sid, node in credited:
        ks = sorted((k for k in hints.get(sid, ()) if k in dsu.p and k != node),
                    key=lambda k: ("#" in k, k not in firm, -size.get(k, 0), k))
        if ks:
            by_node[node].add(dsu.find(ks[0]))
    st: Counter = Counter()
    for node, roots in sorted(by_node.items()):
        r = next(iter(roots))
        if len(roots) == 1 and dsu.find(node) == dsu.find(r):
            continue
        if len(roots) > 1:
            st["lines checked against different people"] += 1
        elif node in firm:
            st["spelling used by another source"] += 1
        else:
            st["joined" if dsu.union(r, node) is not None else "refused by a decision"] += 1
    return st


def _link_scripts(pdsu: DSU, review: list, ed_groups: list, cands: list, norm, tkey,
                  p_bn: dict, p_counts: dict, p_display: dict, firm: set | None = None) -> list[tuple[str, str]]:
    """Step 3b: join romanized-only people to Bangla-named people. NANL and Open Library often
    give only an English spelling ("Bibhutibushan bandopadhyay"), so without this পথের পাঁচালী
    splits into one work per spelling. Evidence needed, all of it:
      * the two names have the same phonetic key (text.name_key; or keys one edit apart, then
        on 2+ titles where this is the only Bangla-named author, and not a common name);
      * both are credited as author on editions with the same title_key (the work-grouping key)
        or the same phonetic title (text.title_phon_keys: The Alchemist = দ্য আলকেমিস্ট, so a
        foreign author spelled in English on the original and in Bangla on a translation links),
        on a title with at most SCRIPT_LINK_MAX_BN_AUTHORS Bangla-named authors;
      * common names (key shared by SCRIPT_LINK_COMMON_NAME+ Bangla people) and short keys
        (< 6 letters) need 2+ such titles;
      * the romanized side has no Bangla name yet and matches exactly one Bangla person.
    Only romanized-only clusters move, each into one Bangla cluster, so two Bangla-named
    people are never joined here. A spelling only publishers' shops use (not in firm) makes no name common
    and no match ambiguous. Near misses go to review. Returns the links made
    (romanized display name, Bangla display name)."""
    bn_roots = {pdsu.find(n) for n, b in p_bn.items() if b}
    nkey: dict[str, str] = {}          # main phonetic key
    nkeys: dict[str, list[str]] = {}   # + ch=k variant for romanized names (Michael = মাইকেল)
    for node, cnt in p_counts.items():
        ks = name_keys(person_key_text(cnt.most_common(1)[0][0]))
        if ks:
            nkey[node], nkeys[node] = ks[0], ks
    # how many different Bangla-named people (clusters) carry each key
    common = Counter(k for k, _ in {(nkey[n], pdsu.find(n)) for n in nkey if p_bn.get(n) and (firm is None or n in firm)})
    firm_roots = {pdsu.find(n) for n in (p_bn if firm is None else firm) if p_bn.get(n)}

    # (title, author node). A title is the edition's title_key (the work-grouping key, step 5) or
    # one of its phonetic keys ("~" + key, from the title and the romanized title). tdsu ties an
    # edition's keys together so one book never counts as two titles of evidence.
    pairs = set()
    tdsu = DSU()
    for g in ed_groups:
        cs = [cands[i] for i in g]
        title = _pick(cs, "title", True)[0]
        tk = tkey(title)
        if not tk:
            continue
        keys = [tk]
        if not adaptation(title):
            ts = (title,) if not is_bangla(title) else (title, _pick(cs, "title_rom")[0])
            keys += ["~" + k for t in ts for k in title_phon_keys(t)]
        for k in keys[1:]:
            tdsu.union(tk, k)
        for c in cs:
            for name in c.authors:
                k = pkey(norm, name, c)
                if k and "n:" + k in nkey:
                    for t in keys:
                        pairs.add((t, "n:" + k))
    pairs = sorted(pairs)

    # (romanized root, Bangla root) → [titles exact, titles close, titles where it is the sole
    # Bangla author, Bangla keys matched, (romanized node, Bangla node) for display]
    ev: dict[tuple, list] = {}
    for tk, grp in groupby(pairs, key=lambda x: x[0]):
        nodes = [n for _, n in grp]
        bn_nodes = [n for n in nodes if p_bn.get(n)]
        if not bn_nodes:
            continue
        rom = [n for n in nodes if not p_bn.get(n) and pdsu.find(n) not in bn_roots]
        if not rom:
            continue
        b_roots = {pdsu.find(n) for n in bn_nodes}
        if len(b_roots) > SCRIPT_LINK_MAX_BN_AUTHORS:
            continue
        for a in rom:
            for b in bn_nodes:
                if nkey[b] in nkeys[a]:
                    tier = 0
                elif any(keys_close(x, nkey[b]) for x in nkeys[a]):
                    tier = 1
                else:
                    continue
                e = ev.setdefault((pdsu.find(a), pdsu.find(b)), [set(), set(), set(), set(), (a, b)])
                t = tdsu.find(tk)  # one id per book, whichever of its keys matched
                e[tier].add(t)
                if len(b_roots) == 1:
                    e[2].add(t)
                e[3].add(nkey[b])
    del pairs

    by_rom: dict[str, list] = defaultdict(list)
    for (ra, rb), e in ev.items():
        by_rom[ra].append((rb, e))
    del ev
    links: list[tuple[str, str]] = []
    for ra, options in by_rom.items():
        ok = []
        for rb, (exact, close, sole, keys, _) in options:
            n_people = max(common[k] for k in keys)
            short = min(len(k) for k in keys) < 6  # "Arup Roy" = arpr: too little to go on alone
            if exact and (len(exact) >= 2 or (n_people < SCRIPT_LINK_COMMON_NAME and not short)):
                ok.append(rb)
            elif not exact and len(close & sole) >= 2 and n_people < SCRIPT_LINK_COMMON_NAME:
                ok.append(rb)
        if len(ok) > 1:
            ok = [b for b in ok if b in firm_roots] or ok
        if len(ok) == 1:
            if pdsu.union(ok[0], ra) is None:  # Bangla root stays the root; None: a decision forbids it
                continue
            a, b = next(o[1][4] for o in options if o[0] == ok[0])
            links.append((p_display.get(a, a), p_display.get(b, b)))
            continue
        for rb, (exact, close, sole, keys, (a, b)) in options:
            titles = sorted(t.lstrip("~") for t in exact | close)
            review.append(("person_link", f"person_link:{min(a, b)}|{max(a, b)}", {
                "a": p_display.get(a, a), "b": p_display.get(b, b), "evidence": len(titles),
                "rule": "phonetic name match on the same title" + (" (ambiguous)" if len(ok) > 1 else ""),
                "titles": titles[:3]}))
    return links


def _wikipedia(conn) -> tuple[dict, dict]:
    """raw 'wikipedia' records (see sources/wikipedia.py) keyed by the work id they were matched
    for (followed through redirects) and by that work's edition ids, so merges/splits still land."""
    redirect = {str(o): str(n) for o, n in conn.execute(
        "SELECT old_id, new_id FROM catalog.redirect WHERE entity_type IN ('work', 'edition')")}
    by_work, by_edition = {}, {}
    rank = {"high": 0, "medium": 1}
    rows = conn.execute("SELECT source_id, data FROM raw.record WHERE source = 'wikipedia'").fetchall()
    for qid, d in sorted(rows, key=lambda r: rank.get((r[1].get("match") or {}).get("confidence"), 9)):
        for ref in d.get("works") or []:
            wid = ref.get("work_id")
            # (record, the title it was matched on): ids can move to a different book later
            # (an ISBN-conflict split keeps the edition id with the ISBN), so build re-checks it.
            if wid:
                by_work.setdefault(redirect.get(wid, wid), (d, ref.get("title")))
            for e in ref.get("edition_ids") or []:
                by_edition.setdefault(redirect.get(e, e), (d, ref.get("title")))
    return by_work, by_edition


def _wikidata(conn, keep: set = frozenset()) -> dict:
    """raw 'wikidata_work' / 'wikidata_person' records (sources/wikidata.py).
    works: QID → record (high/medium only, or a QID in `keep`: work_wikidata decisions); persons:
    QID → record; by_ed: edition id → [(QID, confidence, title matched on)] (through redirects);
    ambiguous: work id → state entry."""
    redirect = {str(o): str(n) for o, n in conn.execute(
        "SELECT old_id, new_id FROM catalog.redirect WHERE entity_type IN ('work', 'edition')")}
    works, by_ed = {}, defaultdict(list)
    for qid, d in conn.execute("SELECT source_id, data FROM raw.record WHERE source = 'wikidata_work'"):
        refs = [r for r in d.get("works") or [] if r.get("confidence") in ("high", "medium")]
        if not refs and qid not in keep:
            continue
        works[qid] = d
        for r in refs:
            for e in r.get("edition_ids") or []:
                by_ed[redirect.get(e, e)].append((qid, r["confidence"], r.get("title")))
    persons = {q: d for q, d in conn.execute(
        "SELECT source_id, data FROM raw.record WHERE source = 'wikidata_person'")}
    st = conn.execute("SELECT state->'ambiguous' FROM raw.crawl_state WHERE source = 'wikidata'").fetchone()
    return {"works": works, "persons": persons, "by_ed": dict(by_ed), "ambiguous": (st[0] if st else None) or {}}


def wd_names(d: dict) -> list[str]:
    """Every label, alias and native-language name of a Wikidata record."""
    out = list((d.get("labels") or {}).values())
    out += [a for vs in (d.get("aliases") or {}).values() for a in vs]
    out += [x for x in d.get("native") or [] if x]
    out += [t["text"] for t in d.get("title") or [] if t.get("text")]
    return list(dict.fromkeys(x for x in out if x))


class WdNames:
    """Does a credited name spell a Wikidata person? Bangla: same title_key (spelling variants
    folded); Latin: same letters; either script: same long phonetic key (ফিওদোর দস্তয়েভস্কি =
    Fyodor Dostoevsky, অর্নেস্ট = আর্নেস্ট হেমিংওয়ে). Scripts other than Bangla/Latin are ignored."""

    def __init__(self, names: list[str], tkey):
        self.bn = {tkey(n) for n in names if is_bangla(n)} - {None}
        self.lat = {_latin_sq(n) for n in names if not is_bangla(n) and re.search(r"[A-Za-z]", n)} - {""}
        self.phon = {k for n in names if is_bangla(n) or re.search(r"[A-Za-z]", n)
                     for k in name_keys(n) if len(k) >= 6}

    def match(self, name: str, tkey) -> bool:
        if is_bangla(name):
            if tkey(name) in self.bn:
                return True
        elif _latin_sq(name) in self.lat:
            return True
        return bool(self.phon & {k for k in name_keys(name) if len(k) >= 6})


def _latin_sq(s: str) -> str:
    s = unicodedata.normalize("NFKD", s or "").lower()
    return re.sub(r"[^a-z]", "", s)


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


REPRINT_YEARS = """
UPDATE {s}.work w SET first_year = NULL
WHERE first_year IS NOT NULL AND id <> ALL(%s::uuid[]) AND (
  -- a translation: the year is a Bangla edition's, and no edition in another language has it
  (orig_lang IS NOT NULL AND orig_lang <> 'bn'
   AND EXISTS (SELECT 1 FROM {s}.edition e WHERE e.work_id = w.id AND e.pub_year = w.first_year
               AND (e.lang = 'bn' OR e.title ~ '[\u0980-\u09ff]'))
   AND NOT EXISTS (SELECT 1 FROM {s}.edition e WHERE e.work_id = w.id AND e.pub_year = w.first_year
                   AND e.lang IS DISTINCT FROM 'bn' AND e.title !~ '[\u0980-\u09ff]'))
  -- every author was dead for more than three years; a checked list of first editions may still say so
  OR (first_year > (SELECT CASE WHEN bool_and(p.died IS NOT NULL) THEN max(p.died) END + 3
                    FROM {s}.edition e JOIN {s}.contribution k ON k.edition_id = e.id AND k.role = 'author'
                    JOIN {s}.person p ON p.id = k.person_id WHERE e.work_id = w.id)
      AND NOT EXISTS (SELECT 1 FROM {s}.edition e JOIN {s}.identifier i ON i.entity_id = e.id AND i.scheme = 'purok'
                      AND i.value LIKE 'wl:%%' WHERE e.work_id = w.id AND e.pub_year = w.first_year)))"""


def drop_reprint_years(conn, stated: list, schema: str = "catalog") -> int:
    """The earliest edition held is not always the first: a year that cannot be the first publication
    (RULES.md "First published") is no first year. `stated`: works whose year Wikidata states."""
    return conn.execute(REPRINT_YEARS.format(s=schema), (stated,)).rowcount


def best_ol_author(keys: set[str], authors: dict, qid: str | None) -> str | None:
    """Of the Open Library author records joined in one person, the one that speaks for them: tied to the
    person's Wikidata item, else to any, else with life years. Open Library often holds a writer twice, and
    only one of the two knows the item (জসীম উদদীন: OL660A does, OL3877A does not). A record tied to another
    item than the person's (a decision told two namesakes apart) says nothing about them: never used."""
    if qid:
        keys = {k for k in keys if (authors.get(k) or {}).get("wikidata") in (None, qid)}

    def rank(k: str):
        a = authors.get(k) or {}
        q = a.get("wikidata")
        return (not q, not a.get("born"), not a.get("died"), len(k), k)
    return min(keys, key=rank, default=None)


def own_items(wd: dict, ed_groups: list, cands: list, eid_list: list) -> int:
    """A record made from a Wikidata item (Cand.wikidata) needs no matching: its edition is that item's, with high
    confidence. Without this a translated book known by its English title would pass for an English original."""
    n = 0
    for g, e in zip(ed_groups, eid_list):
        for i in g:
            c = cands[i]
            if c.wikidata not in wd["works"]:
                continue
            wd["works"][c.wikidata].setdefault("works", []).append({"confidence": "high", "edition_ids": [str(e)]})
            wd["by_ed"].setdefault(str(e), []).append((c.wikidata, "high", c.title))
            n += 1
    return n


def _link_wikidata(pdsu: DSU, review: list, ed_groups: list, cands: list, eid_list: list, wd: dict,
                   norm, tkey, ol_wd: dict, fixed_q: dict | None = None,
                   name_q: dict | None = None) -> tuple[dict, list]:
    """Step 3c: people credited on editions of a matched Wikidata work (high confidence) whose
    name spells one of the item's P50 authors (WdNames) are that author: all such spellings join
    (Ernest Hemingway / আর্নেস্ট / অর্নেস্ট হেমিংওয়ে). Never by label alone: only names credited on
    those editions. A name matching two authors, or a cluster already tied to another QID (here or
    by Open Library), is skipped and logged. fixed_q (node → QID, person_wikidata decisions) ties
    those clusters first, over Open Library's id. name_q (spelling → QID, clean.author_match, D-046:
    matched with evidence from the person's own works or article) counts like a name credited on a
    matched work. Returns (name node → QID, links made)."""
    gi_of = {str(e): gi for gi, e in enumerate(eid_list)}
    pnames = {q: wd_names(d) for q, d in wd["persons"].items()}
    tkey.prime([n for ns in pnames.values() for n in ns if is_bangla(n)])
    idx = {q: WdNames(ns, tkey) for q, ns in pnames.items()}
    found: dict[str, set] = defaultdict(set)   # node → author QIDs it spells
    display: dict[str, str] = {}
    for qid, d in wd["works"].items():
        authors = [a for a in d.get("authors") or [] if a in idx]
        if not authors:
            continue
        for ref in d.get("works") or []:
            if ref.get("confidence") != "high":
                continue
            for e in ref.get("edition_ids") or []:
                gi = gi_of.get(e)
                if gi is None:
                    continue
                for i in ed_groups[gi]:
                    c = cands[i]
                    for name in c.authors + c.translators + c.editors:
                        k = pkey(norm, name, c)
                        if not k or "#" in k:   # a tagged credit: only a person_wikidata decision gives it a QID
                            continue
                        for a in authors:
                            if idx[a].match(person_key_text(name), tkey):
                                found["n:" + k].add(a)
                                display.setdefault("n:" + k, name)
    for name, q in (name_q or {}).items():
        k = node_name_key(norm, name)
        if k and "n:" + k in pdsu.p:
            found["n:" + k].add(q)
            display.setdefault("n:" + k, name)
    root_q: dict = {}
    fixed_q = {n: q for n, q in (fixed_q or {}).items() if n in pdsu.p}
    for node, q in fixed_q.items():  # people's decisions first
        root_q[pdsu.find(node)] = q
    for node, q in ol_wd.items():   # Open Library's own wikidata ids
        if q:
            root_q.setdefault(pdsu.find(node), q)
    by_q: dict[str, list] = defaultdict(list)
    for node, qs in found.items():
        if len(qs) > 1:
            review.append(("person_wikidata", f"person_wikidata:{node}", {
                "name": display[node], "qids": sorted(qs), "rule": "name spells several authors of one work"}))
            continue
        by_q[next(iter(qs))].append(node)
    node_q, links = dict(fixed_q), []
    for q, nodes in by_q.items():
        nodes = sorted(nodes)
        ok = []
        for n in nodes:
            r = pdsu.find(n)
            if root_q.get(r, q) != q:
                review.append(("person_wikidata", f"person_wikidata:{n}|{q}", {
                    "name": display[n], "qid": q, "other_qid": root_q[r],
                    "rule": "already tied to another Wikidata person"}))
                continue
            ok.append(n)
        for n in ok:
            node_q[n] = q
        for n in ok[1:]:
            ra, rb = pdsu.find(ok[0]), pdsu.find(n)
            if ra != rb:
                r = pdsu.union(ra, rb)
                if r is None:   # a not_same_person decision forbids it
                    continue
                links.append((display[ok[0]], display[n], q))
                root_q[r] = q
        if ok:
            root_q[pdsu.find(ok[0])] = q
    # one Wikidata person = one person: clusters tied to the same QID by different sources (Open
    # Library's id on "Bhabatosh Datta", a clean.author_match on ভবতোষ দত্ত) join, unless a
    # not_same_person decision forbids it
    by_root_q: dict[str, list] = defaultdict(list)
    for r, q in list(root_q.items()):
        if pdsu.find(r) == r:
            by_root_q[q].append(r)
    for q, roots in by_root_q.items():
        for r in roots[1:]:
            ra, rb = pdsu.find(roots[0]), pdsu.find(r)
            if ra != rb and pdsu.union(ra, rb) is not None:
                links.append((ra, rb, q))
                root_q[pdsu.find(ra)] = q
    return node_q, links


def _wd_label_keys(d: dict, tkey) -> set:
    """title_keys of a work item's titles: labels + aliases (bn, en, original language), P1476."""
    langs = {"bn", "en", *(d.get("langs") or [])}
    names = [v for k, v in (d.get("labels") or {}).items() if k in langs]
    names += [a for k, vs in (d.get("aliases") or {}).items() if k in langs for a in vs]
    names += [t["text"] for t in d.get("title") or [] if t.get("text")]
    return {k for k in (tkey(_SUFFIX_RE.sub("", n)) for n in names if n) if k}


_SUFFIX_RE = re.compile(r"\s*\([^()]*\)\s*$")


def _wiki_label(d: dict) -> str | None:
    """The Bangla Wikipedia article title of a raw 'wikipedia' record, minus a disambiguator
    ("দ্য প্রফেট (বই)" → "দ্য প্রফেট"); None for English articles."""
    if d.get("lang") != "bn" or not d.get("title"):
        return None
    return clean(re.sub(r"\s*\([^()]*\)\s*$", "", d["title"]))


def _original(metas: list, title: str, translated_author: set) -> tuple[str | None, str | None]:
    """(orig_title, orig_lang) of a work where the editions show it; (None, None) otherwise.
      * some editions credit a translator and untranslated editions exist in another language:
        that language and its most common title (দ্য আলকেমিস্ট + The Alchemist → en / The Alchemist;
        the English edition may itself be a translation we hold no credit for);
      * nobody credits a translator and all editions share one language: that language (for
        Bangla only when the main author is not a translated author, i.e. under 30% of their
        Bangla editions credit a translator, and no category says it was translated into Bangla:
        RULES.md "Translated").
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


def _translated_authors(ed_meta: list) -> set:
    """Authors whose Bangla editions mostly credit a translator (≥ 30%): translated authors."""
    au_bn, au_tr = Counter(), Counter()
    for m in ed_meta:
        if m[13] == "bn":
            for pid in m[11]:
                au_bn[pid] += 1
                if m[14]:
                    au_tr[pid] += 1
    return {p for p, n in au_bn.items() if au_tr[p] * 10 >= n * 3}


_PAPER = re.compile(r"\s*\(\s*(?:সাদা|নিউজ|অফসেট|নিউজপ্রিন্ট|হোয়াইট ?প্রিন্ট|white ?print|news ?print|offset)\s*\)\s*$", re.I)


def _work_title(metas: list) -> str:
    """Display title: the most common Bangla edition title, else the most common title. The paper a printing is on
    ("(সাদা)") belongs to the edition, not to the book."""
    titles = Counter(_PAPER.sub("", m[7]) or m[7] for m in metas if m[7])
    bn_titles = Counter({t: n for t, n in titles.items() if is_bangla(t)})
    return (bn_titles or titles).most_common(1)[0][0]


def same_original(title: str, orig_title: str | None, orig_lang: str | None) -> str | None:
    """A Bangla book's original title in Bangla that is the shown title again, misspelt or with a series tag
    (চলে এসা এক কাপড়ে, গোঁসাইবাগানের ভূত ( অদ্ভুতুড়ে সিরিজ ১ )): the shown title. Another title stays."""
    if orig_lang != "bn" or not orig_title or not is_bangla(orig_title) or not is_bangla(title) or orig_title == title:
        return orig_title
    a, b = (re.sub(r"[^\w\u0980-\u09ff]", "", x) for x in (title, orig_title))
    if a.startswith(b) or b.startswith(a) or SequenceMatcher(None, a, b).ratio() >= 0.8:
        return title
    return orig_title


def said_originals(conn) -> dict[str, tuple[str | None, str]]:
    """purok source_id → (orig_title, orig_lang) as the line itself says (`orig_lang`, `orig_title`: a translation
    added in its English edition, CATALOGING.md 4c). Without it the English edition would pass for the original."""
    return {s: (clean(t), lang) for s, t, lang in conn.execute(
        """SELECT source_id, data->>'orig_title', data->>'orig_lang' FROM raw.record
           WHERE source = 'purok' AND data->>'orig_lang' IS NOT NULL AND NOT data ? 'retired'""")}


def with_said(found: tuple[str | None, str | None], title: str, said: list[tuple[str | None, str]]) -> tuple[str | None, str | None]:
    """The original found from the editions, corrected by our own lines when they all name one language."""
    langs = {lang for _t, lang in said}
    if len(langs) != 1:
        return found
    lang = langs.pop()
    kept = found[0] if found[1] == lang else None
    return next((t for t, _l in said if t), kept or (title if lang == "en" and not is_bangla(title) else None)), lang


def _work_original(metas: list, g: list, title: str, translated_author: set, ed_wd: dict, wd: dict,
                   wd_stats: Counter | None = None) -> tuple[str | None, str | None, str | None]:
    """(orig_title, orig_lang, Wikidata QID) of a work: from its editions (_original), overridden
    by its Wikidata item when exactly one is matched and it says."""
    orig_title, orig_lang = _original(metas, title, translated_author)
    qs = {ed_wd[i] for i in g if i in ed_wd}
    wq = next(iter(qs)) if len(qs) == 1 else None
    if wd_stats is not None and len(qs) > 1:
        wd_stats["several items"] += 1
    if wq:
        o = wd_original(wd["works"][wq], title)
        if o and o[1]:
            if wd_stats is not None:
                wd_stats["orig from wikidata"] += 1
                if (o[1], o[0]) != (orig_lang, orig_title):
                    wd_stats["orig changed"] += 1
            orig_title, orig_lang = o[0] or (orig_title if orig_lang == o[1] else None), o[1]
    return orig_title, orig_lang, wq


TR_TITLE_MIN = 6        # translator rule: title_key letters at least, and 2+ words or TR_TITLE_ONE_WORD letters
TR_TITLE_ONE_WORD = 8
TR_UNKNOWN_ORIG_EDS = 2  # T with no known original language: editions with a real translator, at least


def _tr_title_ok(title: str | None, tk: str | None, is_generic) -> bool:
    """A title that can carry the translator rule: long enough (title_key ≥ 6 letters; a one-word
    title ≥ 8), not a title many authors use (is_generic), not a genre / subject title
    (text.is_generic_title: Bangladesh, Spoken English, রূপকথা), not a selection or collection
    (গালিবের কবিতা, চীনের রূপকথা, রচনাসমগ্র, kind collection)."""
    if not tk or len(tk) < TR_TITLE_MIN or is_generic(tk):
        return False
    if len((title or "").split()) < 2 and len(tk) < TR_TITLE_ONE_WORD:
        return False
    return not (is_generic_title(title) or is_selection_title(title) or parse_title(title).kind == "collection")


def _submitter_credits(ed_meta: list, drop_rows: list, dstats: Counter) -> list[tuple[int, object]]:
    """A person credited as sole author of NANL registrations of several famous works by other
    writers is the registrant (a seller or typist), not the author: "soma khan" on কৃষ্ণকুমারী,
    যোগাযোগ, পুতুলনাচের ইতিকথা, রূপসী বাংলা … (10 NANL editions). Their credit on those editions is
    dropped (as a drop_credit decision) and each edition joins its real author's work.

    Famous work: a title (4+ letters, not a genre/selection/collection title) one other author
    has 10+ editions of. The person: sole author of NANL-only editions of 3+ such titles with 3+
    different real authors, no 10+ edition title of their own, and these reprints are at least
    half of their editions. Only the editions of a title with exactly one such real author move.
    On 2026-12-10 data: one person, 10 of 10 editions right. Returns [(edition index, real author)]."""
    tk_pid = Counter((m[1], p) for m in ed_meta if m[1] for p in set(m[11]))
    big: dict = defaultdict(set)
    for (tk, p), n in tk_pid.items():
        if n >= MISSPELT_AUTHOR_EDITIONS and len(tk) >= 4:
            big[tk].add(p)
    big_people = {p for ps in big.values() for p in ps}
    total = Counter(p for m in ed_meta for p in set(m[11]))
    hits: dict = defaultdict(list)
    for idx, m in enumerate(ed_meta):
        tk = m[1]
        if (tk in big and len(m[11]) == 1 and m[11][0] not in big[tk] and m[16] & 7 == 1 and not m[15]
                and not (is_generic_title(m[7]) or is_selection_title(m[7]) or parse_title(m[7]).kind == "collection")):
            hits[m[11][0]].append(idx)
    moves = []
    for p, idxs in hits.items():
        real = {frozenset(big[ed_meta[i][1]]) for i in idxs}
        if len(real) < 3 or p in big_people or len(idxs) * 2 < total[p]:
            continue
        idxs = [i for i in idxs if len(big[ed_meta[i][1]]) == 1]
        decisions.drop_credits(ed_meta, idxs, {str(p)}, "author")
        drop_rows.append((idxs, {str(p)}, "author"))
        moves += [(i, next(iter(big[ed_meta[i][1]]))) for i in idxs]
        dstats["submitter credited as author: people"] += 1
        dstats["submitter credited as author: editions"] += len(idxs)
    return moves


def _translator_as_author(ed_meta: list, groups: list, review: list, is_generic, translated_author: set,
                          ed_wd: dict, wd: dict, pid_names: dict, translator_pids: set,
                          pid_spellings: dict | None = None, junk: frozenset = frozenset()):
    """Step 5c: a translator credited as the author (stores often put the translator in the
    Author field: ভেজিটেরিয়ান / Rizwanul Alam). A small work S (≤ 3 editions, all Bangla, no
    translator credited) joins a translated work T when:
      * a title of S equals a title of T (title_key) or a Bangla title of S sounds like a Latin
        title of T (phonetic key); both titles pass _tr_title_ok (length, not generic, not a
        selection / anthology / collection);
      * T is really a translation: its original language is known and not Bangla, and it has a
        real translator credit (not junk: "Not Applicable", "NA", a publisher's name) or 2+
        translated editions; exactly one such T matches. A T whose original language is unknown
        but whose editions mostly (2+, at least half) credit a real translator only goes to
        review (হিসনুল মুসলিম: a Bangla-only translation);
      * every author of S not spelled like an author of T sounds like (name key equal, or one
        edit apart) a translator credited on T.
    Then those credits become translator credits. A credited author who translates other books
    but not T is not enough → review (`translator_author`), like matches of several works.
    When S's credited authors are T's own author spelled differently (H G Wales = H. G. Wells,
    Homar = Homer, Imam Nabowi = an-Nawawi) S is the same work by the same author: joined when
    the title_key is the same and every name is compatible (text.names_compatible), otherwise
    review (`merge_work`).
    Returns ([(S group, T group, recredited (eid, pid))], [(S group, T group)] same-work joins)."""
    orig = {}
    for gi, g in enumerate(groups):
        metas = [ed_meta[i] for i in g]
        orig[gi] = _work_original(metas, g, _work_title(metas), translated_author, ed_wd, wd)[1]
    pid_spellings = pid_spellings or {}

    def keyset(pids):
        return {k for p in pids for k in pid_names.get(p, ())}

    def sounds_like(ks, others):
        return any(keys_close(a, b) for a, b in ((x, y) for x in ks for y in others))

    def same_person(p, others) -> bool:
        """p is spelled like one of `others` (name keys close, or text.names_compatible)."""
        if sounds_like(pid_names.get(p, ()), keyset(others)):
            return True
        return any(names_compatible(a, b) for q in others for a in pid_spellings.get(p, ())[:4]
                   for b in pid_spellings.get(q, ())[:4])

    t_info, by_key = {}, defaultdict(set)
    for gi, g in enumerate(groups):
        if orig[gi] == "bn":
            continue
        metas = [ed_meta[i] for i in g]
        wt = _work_title(metas)
        if is_selection_title(wt) or is_generic_title(wt) or parse_title(wt).kind == "collection":
            continue
        real_trs = {p for m in metas for p in m[14] if p != "?" and p not in junk}
        tr_eds = sum(1 for m in metas if any(p not in junk for p in m[14]))
        real_eds = sum(1 for m in metas if any(p != "?" and p not in junk for p in m[14]))
        if orig[gi] is None:
            # original language unknown (a Bangla-only translation: হিসনুল মুসলিম, ইট দ্যাট ফ্রগ):
            # 2+ editions crediting a real translator, at least half of them
            if not (real_eds >= TR_UNKNOWN_ORIG_EDS and real_eds * 2 >= len(metas)):
                continue
        elif not real_trs and tr_eds < 2:
            continue
        authors = {p for m in metas for p in m[11]}
        t_info[gi] = (authors, real_trs, orig[gi] is not None)
        for m in metas:
            if m[15]:
                continue
            if _tr_title_ok(m[7], m[1], is_generic):
                by_key[m[1]].add(gi)
            if not is_bangla(m[7]) and not (is_generic_title(m[7]) or is_selection_title(m[7])):
                for k in title_phon_keys(m[7]):
                    by_key["~" + k].add(gi)
    out, same = [], []
    for gi, g in enumerate(groups):
        if gi in t_info or len(g) > 3:
            continue
        metas = [ed_meta[i] for i in g]
        if any(m[13] != "bn" or m[14] or m[15] or not m[11] for m in metas):
            continue
        s_auth = {p for m in metas for p in m[11]}
        if s_auth & junk:
            continue
        keys = {m[1] for m in metas if _tr_title_ok(m[7], m[1], is_generic)}
        exact = set(keys)
        keys |= {"~" + k for m in metas if not (is_generic_title(m[7]) or is_selection_title(m[7]))
                 for k in title_phon_keys(m[7])}
        cands = {t for k in keys for t in by_key.get(k, ())} - {gi}
        if not cands:
            continue
        s_title = metas[0][7]
        if len(cands) > 1:
            review.append(("translator_author", f"translator_author:{metas[0][0]}", {
                "edition": str(metas[0][0]), "title": s_title, "works": len(cands),
                "rule": "translator credited as author? title matches several translated works"}))
            continue
        t = next(iter(cands))
        t_auth, t_tr, known = t_info[t]
        if s_auth & t_auth:
            continue
        own = {p for p in s_auth if same_person(p, t_auth)}   # T's own author, spelled otherwise
        rest = s_auth - own
        if own and not rest:
            if exact & {ed_meta[i][1] for i in groups[t]}:
                same.append((gi, t))
            else:
                review.append(("merge_work", f"merge_work:{metas[0][0]}", {
                    "edition": str(metas[0][0]), "title": s_title, "target_edition": str(ed_meta[groups[t][0]][0]),
                    "work_title": ed_meta[groups[t][0]][7],
                    "rule": "same work? the credited author is the work's own author spelled otherwise; titles only sound alike"}))
            continue
        weak = [p for p in rest if not sounds_like(pid_names.get(p, ()), keyset(t_tr))]
        if weak or not known:
            review.append(("translator_author", f"translator_author:{metas[0][0]}", {
                "edition": str(metas[0][0]), "title": s_title, "work_title": ed_meta[groups[t][0]][7],
                "rule": "credited author may be the translator: "
                        + ("original language unknown" if not weak
                           else "translates other books" if all(p in translator_pids for p in weak)
                           else "no translator credits")}))
            continue
        out.append((gi, t, [(m[0], p) for m in metas for p in m[11] if p in rest]))
    return out, same


def _adaptation_links(ed_meta: list, editions: list, review: list, tkey) -> list[tuple]:
    """Adaptation works → the work they adapt (catalog.work_relation, kind 'adaptation_of',
    detail = graphic_novel | comic | abridged | young_readers | dramatization). The target must
    hold a non-adaptation edition whose title_key is the adaptation's base title (marker removed)
    and share an author; more than one candidate work goes to review instead."""
    by_key: dict[tuple, set] = defaultdict(set)
    for m, e in zip(ed_meta, editions):
        if not m[15] and m[1]:
            for pid in m[11]:
                by_key[(m[1], pid)].add(e[1])
    found: dict[tuple, set] = defaultdict(set)   # (adaptation work, kind) → target works
    for m, e in zip(ed_meta, editions):
        if m[15]:
            base = tkey(m[15][1])
            for pid in m[11]:
                found[(e[1], m[15][0])] |= by_key.get((base, pid), set()) - {e[1]}
    rows = []
    for (wid, kind), targets in found.items():
        if len(targets) == 1:
            rows.append((wid, next(iter(targets)), "adaptation_of", kind))
        elif targets:
            review.append(("work_relation", f"work_relation:{wid}", {
                "work": str(wid), "kind": kind, "candidates": sorted(map(str, targets))[:5],
                "rule": "adaptation base title matches several works by the same author"}))
    return rows


def build(conn, refresh: bool = True, accept_moves: str | None = None, rehearse: bool = False, people_only: bool = False, whole: bool = False) -> dict:
    """rehearse: everything up to the gate, nothing live; `resume` puts that same build live.
    people_only: stop after step 3 and say which people the gate would name; a build that waits at the gate stays.
    whole: on a copy, for core_fill: stop with everything staged, books that get no page and every name a record prints included."""
    if whole and conn.info.dbname == "boio_catalog":
        raise RuntimeError("whole: only on a copy of the catalog")
    if not whole:
        no_core(conn, "corrections: desk apply; new records: core_import place; all pages: pages all")
    gc.disable()   # millions of rows that hold no cycles: the collector only walked them again and again; gc.collect() below still runs
    t0 = time.monotonic()
    conn.execute("SET jit = off")   # compiling a query took longer than it saved
    read_at = conn.execute("SELECT clock_timestamp()").fetchone()[0]     # what is decided from now on is for the next build
    cands, ol = extract(conn)
    dec = decisions.load(conn)   # people's decisions (README "Decisions"): re-applied below, step by step
    wiki_work, wiki_ed = _wikipedia(conn)
    wd = _wikidata(conn, set(dec.work_wikidata.values()) | {c.wikidata for c in cands if c.wikidata})
    print(f"extract: {purok.place_formats(cands)} ebooks and audiobooks of ours whose book is gone left out")
    print(f"extract: {len(cands)} candidates, excluded {dict(ol['excluded'])}, {dict(ol['moved'])}  ({time.monotonic() - t0:.0f}s, {_mem()} MB)")
    print(f"decisions: {dec.counts()}" + (f", unusable {dict(dec.skipped)}" if dec.skipped else ""))
    dstats: Counter = Counter()   # what the decisions did (build stats)
    from .db import SQL_DIR
    conn.execute((SQL_DIR / "021_text_key.sql").read_text(encoding="utf-8"))   # stored title keys (idempotent)
    conn.commit()
    norm = Normalizer(conn)
    norm.prime(
        [c.title for c in cands] + [c.title_rom for c in cands] + [c.publisher for c in cands]
        + [person_key_text(n) for c in cands for n in c.authors + c.translators + c.editors + c.narrators]
        + [n for a in ol["authors"].values() for n in [a["name"], *a["alt"]] if n]
    )
    tkey = Normalizer(conn, "catalog.title_key")
    tkey.prime([c.title for c in cands])
    if dec.not_person:   # names decided not to be people (decision not_person): drop the credit
        for c in cands:
            for role in ("authors", "translators", "editors", "narrators"):
                names = getattr(c, role)
                hit = [(n, dec.not_person.get("n:" + (node_name_key(norm, n) or ""))) for n in names]
                if role == "authors" and not any(not lab for _, lab in hit):
                    # no person author: an organisation stays as corporate author (বাংলা একাডেমি,
                    # Bangladesh Bureau of Statistics, a conference); publishers, groups, junk still go
                    corp = [n for n, lab in hit if lab == "organisation"]
                    if corp:
                        dstats["not_person: organisation kept as corporate author"] += 1
                        hit = [(n, None if lab == "organisation" else lab) for n, lab in hit]
                if any(lab for _, lab in hit):
                    setattr(c, role, [n for n, lab in hit if not lab])
                    dstats[f"not_person: {role[:-1]} credits dropped"] += sum(1 for _, lab in hit if lab)
                    if not c.publisher:
                        c.publisher = next((n for n, lab in hit if lab in ("publisher", "organisation")), None)
                        c.flags |= 4 if c.publisher else 0
                    if role == "authors" and not c.authors:
                        # "Proceedings, National Conference … (1st 2004)" vs "(2nd 2005)": the dropped
                        # heading still tells the two apart when no author is left
                        c.work_hint = norm(person_key_text(next(n for n, lab in hit if lab)))
    review: list = []

    # ── 2. editions ──
    dsu = DSU()
    for i, c in enumerate(cands):
        node = ("c", i)
        dsu.find(node)
        for isbn in c.isbns:
            dsu.union(("i", isbn), node)
    groups = [[n[1] for n in g if n[0] == "c"] for g in dsu.groups().values()]
    groups = [g for g in groups if g]

    # ISBN reuse / wrong ISBNs: inside an ISBN group, records whose titles disagree with the
    # highest-priority record are split off. NANL (the registry) keeps the ISBN; the others
    # lose it (kept as identifier 'isbn_claimed') and may re-attach by title+publisher below.
    split_groups, n_split, n_reuse = [], 0, 0
    for g in groups:
        if len(g) == 1:
            split_groups.append(g)
            continue
        # isbn_same_edition decisions: that record stays with the edition keeping the ISBN
        subs = decisions.split_isbn_group(g, cands, lambda a, b: titles_agree(a, b, norm), dec.isbn_same)
        split_groups.append(subs[0])
        keeper_isbns = {x for i in subs[0] for x in cands[i].isbns}   # before they may move to claimed
        if len(subs) > 1 and cands[subs[0][0]].source != "nanl":
            # No registry record to arbitrate: nobody owns the ISBN; all keep it as claimed,
            # and an ISBN scan offers every candidate.
            for i in subs[0]:
                cands[i].claimed_isbns, cands[i].isbns = cands[i].isbns, []
        for sub in subs[1:]:
            n_split += 1
            keeper, other = cands[subs[0][0]], cands[sub[0]]
            # the ISBN they share (the keeper's may already be 'claimed': read before the move)
            isbn = min(keeper_isbns & {x for i in sub for x in cands[i].isbns}, default=None) \
                or min(keeper_isbns, default=None) or min(other.isbns, default="?")
            if isbn_conflict_worth_review(keeper, other):
                review.append(("isbn_conflict", f"isbn:{isbn}:{other.source}:{other.source_id}", {
                    "isbn": isbn, "kept": {keeper.source: keeper.title}, "split": {other.source: other.title}}))
            else:
                n_reuse += 1
            for i in sub:
                cands[i].claimed_isbns, cands[i].isbns = cands[i].isbns, []
            split_groups.append(sub)
    groups = split_groups

    with_isbn = [g for g in groups if any(cands[i].isbns for i in g)]
    without = [g for g in groups if not any(cands[i].isbns for i in g)]

    # Registry edition match (RULES.md "Registry ISBN correction"): a split-off record (wrong or
    # copied ISBN) or an ISBN-less one whose book the registry has under another ISBN joins that
    # registry edition (title + author + publisher; its claimed ISBN stays 'isbn_claimed').
    norm.prime([n for c in cands for n in c.authors])
    reg_stats: Counter = Counter()
    reg_moves = registry_isbn_fix(cands, with_isbn, without, norm, tkey, reg_stats)
    corrected = set()
    for wi, gi in reg_moves.items():
        with_isbn[gi].extend(without[wi])
        corrected |= {f"{cands[i].source}:{cands[i].source_id}" for i in without[wi]}
    without = [g for wi, g in enumerate(without) if wi not in reg_moves]
    # the conflict is settled for a split-off record now on its registry edition: no queue item
    n_rev = len(review)
    review[:] = [r for r in review if not (r[0] == "isbn_conflict" and r[1].split(":", 2)[2] in corrected)]
    reg_stats["isbn_conflict items settled"] = n_rev - len(review)
    print(f"editions: registry match {sum(reg_stats[k] for k in reg_stats if k.endswith('records moved'))} records "
          f"onto registry editions {dict(reg_stats)}")
    by_tp = defaultdict(list)
    for gi, g in enumerate(with_isbn):
        for i in g:
            c = cands[i]
            by_tp[(norm(c.title), norm(c.publisher))].append(gi)
    attached = 0
    attach_stats: Counter = Counter()
    for g in without:
        c = cands[g[0]]
        hits = set(by_tp.get((norm(c.title), norm(c.publisher)), []))
        if len(hits) == 1 and c.publisher:
            gi = next(iter(hits))
            why = isbnless_attach_ok([cands[i] for i in g], [cands[i] for i in with_isbn[gi]], norm)
            attach_stats[why] += 1
            if why.startswith("ok"):
                with_isbn[gi].extend(g)
                attached += 1
                continue
        with_isbn.append(g)
    print(f"editions: ISBN-less title+publisher attach {dict(attach_stats)}")
    ed_groups = with_isbn
    print(f"editions: {purok.attach(ed_groups, cands, tkey, norm)} purok records joined an edition from another source")
    print(f"editions: {len(ed_groups)} ({n_split} split off for ISBN/title conflicts, "
          f"{n_reuse} of them plain ISBN reuse, not queued, "
          f"{attached} ISBN-less records attached by title+publisher, {_mem()} MB)")
    del dsu, groups, split_groups, without, by_tp
    # stable edition ids now (they depend on the edition groups only): step 3c needs them
    e_ids = Resolver(conn, "edition")
    ed_keys = []
    for g in ed_groups:
        keys = {f"isbn:{x}" for i in g for x in cands[i].isbns}
        keys |= {f"src:{cands[i].source}:{cands[i].source_id}" for i in g}
        ed_keys.append(sorted(keys))
    eid_list = e_ids.resolve(ed_keys)

    # ── 3. people ──
    pdsu = DSU()
    p_bn: dict[str, bool] = {}
    p_display: dict[str, str] = {}
    p_counts: dict[str, Counter] = defaultdict(Counter)
    edges: Counter = Counter()
    p_shop: set = set()     # pairs with a publisher's shop on one side
    p_firm: set = set()     # spellings some source other than purok uses

    def pnode(name: str, c=None) -> str | None:
        k = pkey(norm, name, c)
        if not k:
            return None
        node = "n:" + k
        pdsu.find(node)
        p_bn[node] = p_bn.get(node, False) or is_bangla(name)
        p_display.setdefault(node, name)
        p_counts[node][name] += 1
        if c is None or c.source != "purok":
            p_firm.add(node)
        return node

    for g in ed_groups:
        sole = []
        for i in g:
            c = cands[i]
            nodes = [pnode(n, c) for n in c.authors]
            for n in c.translators + c.editors + c.narrators:
                pnode(n, c)
            nodes = [n for n in nodes if n]
            if len(nodes) == 1:
                sole.append((c.source, nodes[0]))
        edges.update(one_name_edges(sole))
        p_shop |= shop_edges(sole)
    ol_person = {}  # node → ol author key
    for key, a in ol["authors"].items():
        nodes = [pnode(n) for n in [a["name"], *a["alt"]] if n]
        nodes = [n for n in nodes if n]
        for n in nodes:
            ol_person.setdefault(n, key)
        for n in nodes[1:]:
            edges[tuple(sorted((nodes[0], n)))] += 3  # Open Library says these are one person
    # a tagged credit (clean.patch tag) is a person apart from the same spelling untagged or tagged otherwise:
    # cannot-link, so no name, sound, Wikidata or decision rule joins them back
    tagged = [n for n in pdsu.p if "#" in n]
    # split_person labels ("#son"): apart from every spelling of the person the credit was split from, or the
    # sound of "Stephen R. Covey" brings the son's book back to the father
    split_from = split_siblings(conn, [n for n in tagged if "#p-" not in n], pdsu.p)
    for n in tagged:
        base = n.split("#", 1)[0]
        others = [x for x in [base, *tagged] if x != n and x.split("#", 1)[0] == base and x in pdsu.p]
        others += [x for x in split_from.get(n, ()) if x not in others]
        if others:
            pdsu.forbid(("tag", n), [n], others)
    if tagged:
        print(f"people: {len(tagged)} tagged name nodes kept apart (clean.patch tag)")
    weak_dropped = Counter()

    def names_ok(a: str, b: str) -> bool:
        # loose: g = j, one edit on 5+ letter keys, ঁ = n (the shared ISBN is the other evidence)
        ok = names_compatible(person_key_text(p_counts[a].most_common(1)[0][0]),
                              person_key_text(p_counts[b].most_common(1)[0][0]), loose=True)
        if not ok:
            weak_dropped["romanized-Bangla" if p_bn.get(a) != p_bn.get(b) else "romanized-romanized"] += 1
        return ok
    # same_person / not_same_person decisions: vetoes hold for every rule below (names, sound, Wikidata)
    print(f"people: decisions {decisions.link_decisions(pdsu, dec.not_same['person'], dec.same['person'])}")
    hints, hint_role = person_hints(conn)
    own_lines = [(c.source_id, "n:" + k) for c in cands if c.source == "purok"
                 for names in [getattr(c, hint_role.get(c.source_id, "authors"), [])]
                 if len(names) == 1 and (k := pkey(norm, names[0], c))]
    print(f"people: our own lines' checked persons {dict(link_person_hints(pdsu, hints, own_lines, p_firm, {n: sum(c.values()) for n, c in p_counts.items()}))}")
    del hints, hint_role, own_lines
    _link_names(pdsu, review, p_bn, edges, "person_link", p_display, names_ok)
    p_known = {n for n in p_firm if p_bn.get(n)}
    p_text = lambda n: person_key_text(p_counts[n].most_common(1)[0][0])
    p_key = {n: (name_keys(p_text(n)) or [""])[0] for n in p_known | {n for e in p_shop for n in e}}
    p_common = Counter(k for k, _ in {(p_key[n], pdsu.find(n)) for n in p_known})
    # a common name (মতিউর রহমান: an editor, a professor) needs more than a shop's word
    n_shop = link_alike(pdsu, p_shop, lambda a, b: max(p_common[p_key[a]], p_common[p_key[b]]) < SCRIPT_LINK_COMMON_NAME
                        and names_compatible(p_text(a), p_text(b)), p_known)
    print(f"people: {n_shop} spellings from publishers' shops joined to the same edition's author")
    print(f"people: single-ISBN links held back for unlike names (to review): {dict(weak_dropped)}")
    del edges
    n_review = len(review)
    n_script = len(_link_scripts(pdsu, review, ed_groups, cands, norm, tkey, p_bn, p_counts, p_display, p_firm))
    print(f"people: {n_script} romanized names joined to Bangla names by sound + shared title, "
          f"{len(review) - n_review} near misses to review ({_mem()} MB)")
    n_review = len(review)
    ol_wd = {n: ol["authors"].get(k, {}).get("wikidata") for n, k in ol_person.items()}
    # work_wikidata decisions count as high-confidence matches here too (their editions' names)
    gi_cur = {str(e): gi for gi, e in enumerate(eid_list)}
    for w, q in dec.work_wikidata.items():
        eds = [e for e in (e_ids.current(x) for x in dec.work_eds.get(w, ())) if e in gi_cur]
        if q in wd["works"] and eds:
            wd["works"][q].setdefault("works", []).append({"work_id": w, "confidence": "high", "edition_ids": eds})
    del gi_cur
    own_items(wd, ed_groups, cands, eid_list)
    fixed_q = {k: q for ks, q in dec.person_wikidata for k in ks}   # person_wikidata decisions
    name_q = dict(conn.execute("SELECT spelling, qid FROM clean.author_match WHERE status = 'match'").fetchall()) \
        if conn.execute("SELECT to_regclass('clean.author_match')").fetchone()[0] else {}
    node_wd, wd_links = _link_wikidata(pdsu, review, ed_groups, cands, eid_list, wd, norm, tkey, ol_wd, fixed_q,
                                       name_q)
    print(f"people: {len(name_q)} author spellings matched to Wikidata (clean.author_match)")
    del name_q
    if pdsu.vetoed:
        print(f"people: {len(pdsu.vetoed)} links refused by not_same_person decisions")
        dstats["person links vetoed"] = len(pdsu.vetoed)
    print(f"people: {len(wd_links)} spellings joined through Wikidata authors of matched works, "
          f"{len(node_wd)} names tied to a Wikidata person, {len(review) - n_review} conflicts to review")
    if os.environ.get("BOIO_VERBOSE"):
        for a, b, q in wd_links:
            print(f"  wd-link {q}: {a} + {b}")
    # 3d. low-count near-duplicates (dups.person_dups): a person with 1-2 titles spelled like one
    # credited on the same title elsewhere joins them; weaker evidence goes to review 'person_dup'
    def best_cand(g):
        return min((cands[i] for i in g if cands[i].authors),
                   key=lambda c: (not any(is_bangla(a) for a in c.authors), c.prio), default=None)
    dup_eds = []
    for g in ed_groups:
        c = best_cand(g)
        aus = tuple(pdsu.find("n:" + k) for k in (pkey(norm, n, c) for n in (c.authors if c else ())) if k)
        # translators and editors as the edition records them (step 2b: the best source with any)
        tr = min((cands[i] for i in g if cands[i].translators), key=lambda x: x.prio, default=None)
        ed = min((cands[i] for i in g if cands[i].editors), key=lambda x: x.prio, default=None)
        others = tuple(pdsu.find("n:" + k) for k in [*(pkey(norm, n, tr) for n in (tr.translators if tr else [])),
                                                     *(pkey(norm, n, ed) for n in (ed.editors if ed else []))] if k)
        dup_eds.append((frozenset(k for k in (tkey(cands[i].title) for i in g) if k),
                        frozenset(k for k in (norm(cands[i].publisher) for i in g) if k), aus, others))
    groups_now = pdsu.groups()
    dup_names = {r: [person_key_text(x) for x, _ in sum((p_counts.get(n, Counter()) for n in ns), Counter()).most_common(4)]
                 for r, ns in groups_now.items()}
    dup_bn = {r: any(p_bn.get(n) for n in ns) for r, ns in groups_now.items()}
    dlinks, dreviews = dups.person_dups(dup_eds, dup_names, dup_bn)
    n_dl = Counter()
    for a, b, ev in dlinks:
        n_dl["linked" if pdsu.union(pdsu.find(a), pdsu.find(b)) is not None else "refused by a decision"] += 1
        if os.environ.get("BOIO_VERBOSE"):
            print(f"  person-dup: {ev['a']} = {ev['b']} {ev['shared_titles']}")
    print(f"people: near-duplicates {dict(n_dl)}, {len(dreviews)} to review ({_mem()} MB)")
    dstats["person near-duplicates linked"] = n_dl["linked"]
    # 3e. small spelling variants and library (ALA-LC) spellings (dups.person_variants, RULES.md
    # "Linking people"): on the clusters as they are after 3d
    groups_v = pdsu.groups()
    v_eds = [(t, p, tuple(pdsu.find(a) for a in aus), tuple(pdsu.find(a) for a in oth)) for t, p, aus, oth in dup_eds]
    v_names = {r: [person_key_text(x) for x, _ in sum((p_counts.get(n, Counter()) for n in ns), Counter()).most_common(8)]
               for r, ns in groups_v.items()}
    v_bn = {r: any(p_bn.get(n) for n in ns) for r, ns in groups_v.items()}
    vlinks, vreviews = dups.person_variants(v_eds, v_names, v_bn)
    n_vl = Counter()
    for a, b, ev in vlinks:
        ok = pdsu.union(pdsu.find(a), pdsu.find(b)) is not None
        n_vl[f"{ev['rule']}: {ev['names']}" if ok else "refused by a decision"] += 1
        if os.environ.get("BOIO_VERBOSE"):
            print(f"  person-variant: {ev['a']} = {ev['b']} ({ev['rule']}, {ev['names']})")
    for kind, a, b, ev in vreviews:
        if pdsu.find(a) != pdsu.find(b):
            ka, kb = min(groups_v[a]), min(groups_v[b])
            review.append((kind, f"{kind}:{min(ka, kb)}|{max(ka, kb)}", ev))
    print(f"people: small variants and ALA-LC spellings {dict(n_vl)}, "
          f"to review {dict(Counter(k for k, *_ in vreviews))} ({_mem()} MB)")
    dstats["person variants linked"] = sum(v for k, v in n_vl.items() if k != "refused by a decision")
    # 3d's reviews whose two people are one by now are dropped
    for a, b, ev in dreviews:
        if pdsu.find(a) == pdsu.find(b):
            continue
        ka, kb = min(groups_now[a]), min(groups_now[b])
        review.append(("person_dup", f"person_dup:{min(ka, kb)}|{max(ka, kb)}", ev))
    del dup_eds, groups_now, dup_names, dup_bn, dlinks, dreviews, groups_v, v_eds, v_names, v_bn, vlinks, vreviews
    gc.collect()
    p_clusters = list(pdsu.groups().values())
    p_ids = Resolver(conn, "person")
    pid_list = p_ids.resolve(p_clusters)
    node_pid = {n: pid for cl, pid in zip(p_clusters, pid_list) for n in cl}
    pid_wd = {node_pid[n]: q for n, q in node_wd.items() if n in node_pid}
    pid_obj = {str(p): p for p in pid_list}

    def pids_now(p: str) -> set:
        """A decision's person id (str) → this build's person ids (str): through its key_map keys,
        else through this build's redirects."""
        out = {str(node_pid[k]) for k in dec.person_keys.get(p, ()) if k in node_pid}
        return out or ({p_ids.current(p)} & pid_obj.keys())
    print(f"people: {len(p_clusters)} from {len(p_display)} name spellings ({_mem()} MB)")
    if people_only:
        with conn.transaction():
            found = gate.find_people(conn, lambda name, c: node_pid.get("n:" + (pkey(norm, name, c) or "")), cands)
        print(gate.describe_people(found, {str(pid): sum((p_counts[n] for n in cl), Counter()) for cl, pid in zip(p_clusters, pid_list)}
                                   if found else {}))
        return {"people": found}
    del pdsu, p_bn

    # ── 4. publishers ──
    bdsu = DSU()
    b_bn: dict[str, bool] = {}
    b_display: dict[str, str] = {}
    b_counts: dict[str, Counter] = defaultdict(Counter)
    bedges: Counter = Counter()

    b_src: dict[str, str] = {}   # spelling → its best source (publishers.pick_names)
    norm.prime([c.publisher_src for c in cands if c.publisher_src])

    def bnode(name: str | None, source: str | None = None) -> str | None:
        k = norm(name)
        if not k:
            return None
        node = "n:" + k
        bdsu.find(node)
        b_bn[node] = b_bn.get(node, False) or is_bangla(name)
        b_display.setdefault(node, name)
        b_counts[node][name] += 1
        if source and PRIORITY.get(source, 9) < PRIORITY.get(b_src.get(name), 9):
            b_src[name] = source
        return node

    n_dist = 0
    for g in ed_groups:
        named = []
        for i in g:
            n = bnode(cands[i].publisher, cands[i].source)
            if cands[i].publisher_src:
                # the field as given ("X : paribeśaka Y") keeps its node, so its publisher id lives on
                # as X's (a redirect when X already had one); a distributor alone links nowhere
                raw = bnode(cands[i].publisher_src, cands[i].source)
                if raw and n and bdsu.union(raw, n) is not None:
                    n_dist += 1
            if n:
                named.append((cands[i].source, n))
        bedges.update(one_name_edges(named))
    print(f"publishers: decisions {decisions.link_decisions(bdsu, dec.not_same['publisher'], dec.same['publisher'])}")
    # a single shared ISBN joins a romanized spelling only to a name that sounds like it (RULES.md
    # "Linking people": Publishers); in a sample of 30 such joins, 25 were two different houses
    def pub_names_ok(a: str, b: str) -> bool:
        return publisher_names_ok(b_counts[a].most_common(1)[0][0], b_counts[b].most_common(1)[0][0])
    _link_names(bdsu, review, b_bn, bedges, "publisher_link", b_display, pub_names_ok)
    dstats["publisher links vetoed"] = len(bdsu.vetoed)
    # low-count near-duplicate publishers (dups.publisher_dups): review only
    pub_books: dict = defaultdict(set)
    for g in ed_groups:
        c = best_cand(g)
        if c and c.authors:
            k, a = tkey(c.title), pkey(norm, c.authors[0], c)
            b = "n:" + (norm(c.publisher) or "") if c.publisher else None
            if k and a and b in bdsu.p and ("n:" + a) in node_pid:
                pub_books[bdsu.find(b)].add((k, node_pid["n:" + a]))
    bgroups = bdsu.groups()
    pub_names = {r: [x for x, _ in sum((b_counts.get(n, Counter()) for n in ns), Counter()).most_common(4)] for r, ns in bgroups.items()}
    n_pd = 0
    for a, b, ev in dups.publisher_dups(pub_names, pub_books):
        ka, kb = min(bgroups[a]), min(bgroups[b])
        review.append(("publisher_dup", f"publisher_dup:{min(ka, kb)}|{max(ka, kb)}", ev))
        n_pd += 1
    print(f"publishers: {n_pd} near-duplicates to review")
    del pub_books, bgroups, pub_names
    # duplicate publishers that never shared an ISBN (publishers.plan_merges, RULES.md "Publishers")
    p_stats = _publisher_merges(bdsu, b_counts, b_bn, ed_groups, cands, best_cand, norm, tkey, node_pid, review)
    p_stats["distributor fields joined to their publisher"] = n_dist
    print(f"publishers: merges {dict(p_stats)}")
    dstats["publisher links vetoed"] = len(bdsu.vetoed)
    b_clusters = list(bdsu.groups().values())
    b_ids = Resolver(conn, "publisher")
    bid_list = b_ids.resolve(b_clusters)
    node_bid = {n: bid for cl, bid in zip(b_clusters, bid_list) for n in cl}
    # institution publishers by name (step 5's report test, RULES.md "Book types"); the full kind
    # (publishers.kind_of) needs the works and is computed with the profile rows
    inst_bids = {bid for cl, bid in zip(b_clusters, bid_list)
                 if pubs.is_institution_name(sum((b_counts[n] for n in cl), Counter()).most_common(1)[0][0])}
    print(f"publishers: {len(b_clusters)} from {len(b_display)} spellings ({_mem()} MB)")
    del bdsu, bedges, b_bn

    # ── 2b. edition records ──
    rokomari_seen = _rokomari_seen_at(conn)
    # publishers (publishers.py): each edition's publisher status, per-publisher profile counts,
    # and the registrant blocks each publisher owns (profile isbn_prefixes)
    p_blocks = RegistrantBlocks(cands, norm)
    p_status: Counter = Counter()
    p_agg: dict = defaultdict(Counter)
    p_prefixes: dict = defaultdict(set)
    for c in cands:
        if c.source == "nanl":
            for x in c.isbns:
                b = p_blocks.block(x)
                if b and b[1] and ("n:" + b[1]) in node_bid:
                    p_prefixes[node_bid["n:" + b[1]]].add(b[0])
    editions, idents, covers, aliases, offers = [], [], [], [], []
    contribs, fsrc = Spool(), Spool()  # the two biggest row sets live on disk until COPY
    # (eid, title_key, first_author_pid, publisher_id, ol_work, year, subjects, title, title_rom, subtitle,
    #  [(source, subject)], [author pids in order], [(rokomari description, product url)],
    #  lang, (translator pids), adaptation (kind, base title) or None,
    #  source bits: 1 NANL, 2 Open Library, 4 Rokomari, 8 a Bangladeshi (978-984) ISBN, 16 purok)
    ed_meta = []
    credit_src: list = []   # (edition, person, role, source, source_id, name as the record spells it)
    ed_hint: list = []   # per edition: Cand.work_hint (authorless grouping only)
    ed_of: list = []     # (edition index, source_id of the book's own line): our ebook and audiobook lines
    ed_line: dict[str, int] = {}   # source_id of one of our lines → its edition index
    ed_said: list = []   # per edition: (orig_title, orig_lang) our own lines state
    said_orig = said_originals(conn)
    used_isbn: set[str] = set()
    for g, eid in zip(ed_groups, eid_list):
        cs = [cands[i] for i in g]
        row = {}
        for attr, bn in (("title", True), ("title_rom", False), ("subtitle", False), ("year", False),
                         ("pages", False), ("lang", False), ("edition_stmt", False),
                         ("format", False), ("price", False), ("publisher", True)):
            v, src = _pick(cs, attr, bn)
            row[attr] = v
            if v is not None and src:
                fsrc.append(("edition", eid, attr, src.source, src.source_id))
        if row["price"] is not None:
            row["price_date"] = _pick([c for c in cs if c.price is not None], "price_date")[0]
        reg = next((c.date for c in cs if c.source == "nanl" and c.date), None)
        isbn_all = list(dict.fromkeys(x for c in sorted(cs, key=lambda c: c.prio) for x in c.isbns))
        primary = next((x for x in isbn_all if x not in used_isbn), None)
        if primary:
            used_isbn.add(primary)
        for x in isbn_all:
            if x != primary:
                idents.append(("edition", eid, "isbn13_alt", x))
        for c in cs:
            scheme = {"nanl": "nanl", "rokomari": "rokomari_id", "ol_edition": "ol_edition", "purok": "purok"}[c.source]
            idents.append(("edition", eid, scheme, c.source_id))
            for x in c.claimed_isbns:
                idents.append(("edition", eid, "isbn_claimed", x))
            for a in c.aliases:
                aliases.append(("edition", eid, a, "romanized"))
            if c.cover and c.cover not in dec.cover_block:   # cover_block: a confirmed wrong cover
                covers.append((eid, *COVER_SOURCE["ol_edition" if ol_covers.cover_id(c.cover) else c.source], c.cover))
            elif c.cover:
                dstats["cover_block: cover not stored"] += 1
        rk = sorted((c for c in cs if c.source == "rokomari" and c.offer_url),
                    key=lambda c: (c.offer_price is None, int(c.source_id) if c.source_id.isdigit() else 1 << 60))
        if rk:
            offers.append((eid, "rokomari", rk[0].offer_url, rk[0].offer_price, rokomari_seen))

        # contributors from the best source that has authors; other spellings already linked via people
        best = sorted([c for c in cs if c.authors], key=lambda c: (not any(is_bangla(a) for a in c.authors), c.prio))
        roles = []
        if best:
            roles += [("author", n, best[0]) for n in best[0].authors]
        tsrc = sorted([c for c in cs if c.translators], key=lambda c: c.prio)
        if tsrc:
            roles += [("translator", n, tsrc[0]) for n in tsrc[0].translators]
        esrc = sorted([c for c in cs if c.editors], key=lambda c: c.prio)
        if esrc:
            roles += [("editor", n, esrc[0]) for n in esrc[0].editors]
        if nsrc := next((c for c in cs if c.narrators), None):
            roles += [("narrator", n, nsrc) for n in nsrc.narrators]
        # the edition's publisher and its status (self-published, filled from the ISBN block …)
        pub_name, pstat = pubs.edition_publisher(cs, row["publisher"], [n for _, n, _ in roles], p_blocks.owner, norm)
        if not pub_name and any(c.publisher_src for c in cs):
            pstat = {"publisher_status": "distributor_only",
                     "publisher_source": next(c.publisher_src for c in cs if c.publisher_src)}
        pub_node = "n:" + (norm(pub_name) or "") if pub_name else None
        pub_id = node_bid.get(pub_node) if pub_node else None
        p_status[pstat.get("publisher_status", "house" if pub_id else "none")] += 1
        if pub_id:
            pa = p_agg[pub_id]
            pa["editions"] += 1
            pa["registry"] += any(c.source == "nanl" for c in cs)
            pa["not_ol"] += any(c.source != "ol_edition" for c in cs)
            for c in cs:
                if c.country:
                    pa["c:" + c.country] += 1
                if c.city:
                    pa["city:" + c.city] += 1
            for x in isbn_all[:1]:
                pa["isbn:" + ("BD" if x.startswith("978984") else "IN" if x.startswith(("97881", "97893")) else "other")] += 1
            if row["lang"]:
                pa["lang"] += 1
                pa["lang_en"] += row["lang"] != "bn"
            if pstat.get("publisher_status") in pubs.STATUS_SHOWN_SELF:
                pa["self"] += 1
        first_author = None
        author_pids: list = []
        translator_pids: list = []
        self_translated = False
        seen_pr = set()
        for pos, (role, name, rc) in enumerate(roles):
            k = pkey(norm, name, rc)
            pid = node_pid.get("n:" + k) if k else None
            if role == "translator" and pid in author_pids:
                # the author credited as translator (THE OLD MAN AND THE SEA / Ernest Hemingway):
                # no translator credit, but still a translation with an unknown translator
                self_translated = True
                continue
            if pid and (pid, role) not in seen_pr:
                seen_pr.add((pid, role))
                contribs.append((eid, pid, role, pos))
                if role == "author":
                    author_pids.append(pid)
                    if first_author is None:
                        first_author = pid
                elif role == "translator":
                    translator_pids.append(pid)
        # every record of the edition that names a credited person (catalog.credit_source): a wrong
        # credit becomes a patch dropping that name on each of them (clean.credit_targets)
        for c in cs:
            for role, names in (("author", c.authors), ("translator", c.translators), ("editor", c.editors),
                                ("narrator", c.narrators)):
                for name in names:
                    k = pkey(norm, name, c)
                    pid = node_pid.get("n:" + k) if k else None
                    if pid and (whole or (pid, role) in seen_pr):
                        credit_src.append((eid, pid, role, c.source, c.source_id, name))
        ol_work = next((c.ol_work for c in cs if c.ol_work), None)
        subjects = list(dict.fromkeys(s for c in cs for s in c.subjects))
        extra = json.dumps({**({"isbn_registered": reg} if reg else {}), **pstat}, ensure_ascii=False)
        editions.append([eid, None, primary, row["title"], row["title_rom"], row["subtitle"], pub_id,
                         row["year"], None, row["edition_stmt"], row["pages"], row["lang"],
                         row["format"], row["price"], row.get("price_date"), extra])
        ed_hint.append(next((c.work_hint for c in cs if c.work_hint), None))
        for c in cs:
            if c.source == purok.SOURCE:
                ed_line[c.source_id] = len(ed_hint) - 1
                if c.edition_of:
                    ed_of.append((len(ed_hint) - 1, c.edition_of))
        ed_said.append([said_orig[c.source_id] for c in cs if c.source == "purok" and c.source_id in said_orig])
        ed_meta.append((eid, tkey(row["title"]), first_author, pub_id, ol_work,
                        None if all(c.edition_of for c in cs) else row["year"], subjects,   # a recording's year is not the book's
                        row["title"], row["title_rom"], row["subtitle"],
                        [(c.source, s) for c in cs for s in c.subjects], author_pids,
                        [(c.description, c.offer_url) for c in cs
                         if c.source == "rokomari" and c.description and c.offer_url],
                        row["lang"] or ("bn" if is_bangla(row["title"]) else None),
                        tuple(sorted(translator_pids)) or (("?",) if self_translated else ()),
                        adaptation(row["title"]),
                        sum({"nanl": 1, "ol_edition": 2, "rokomari": 4, "purok": 16}[s] for s in {c.source for c in cs})
                        | (8 if any(x.startswith("978984") for x in isbn_all) else 0)))

    print(f"editions: publisher status {dict(p_status)}")
    n_cands = len(cands)
    del cands, ed_groups, ed_keys, eid_list, used_isbn, p_blocks
    tkey.prime([t for d, t in [*wiki_work.values(), *wiki_ed.values()]]
               + [t for hs in wd["by_ed"].values() for _, _, t in hs]
               + [_SUFFIX_RE.sub("", n) for d in wd["works"].values() for n in wd_names(d)]
               + [m[15][1] for m in ed_meta if m[15]] + [_wiki_label(d) for d, _ in wiki_work.values()])
    gc.collect()
    print(f"edition rows: {len(editions)} ({_mem()} MB)")
    idx_of = {str(m[0]): i for i, m in enumerate(ed_meta)}

    def work_idxs(w: str) -> list[int]:
        """A decision's work → its editions in this build (key_map 'ed:' keys, edition merges followed)."""
        return sorted({idx_of[e] for e in (e_ids.current(x) for x in dec.work_eds.get(w, ())) if e in idx_of})

    # drop_credit decisions, before grouping (a wrong author must not merge works either); the
    # contributions of every edition of the resulting work are filtered at write time.
    drop_rows = []   # (edition indexes, person ids, role)
    for w, p, role in dec.drop_credit:
        idxs, pids = work_idxs(w), pids_now(p)
        if idxs and pids:
            dstats["drop_credit editions"] += decisions.drop_credits(ed_meta, idxs, pids, role)
            drop_rows.append((idxs, pids, role))
        else:
            dstats["drop_credit not found"] += 1
    submit_moves = _submitter_credits(ed_meta, drop_rows, dstats)

    # ── 5. works ──
    # Same title_key + ANY shared author → same work (an editor listed first, e.g. আনিসুজ্জামান
    # before বিভূতিভূষণ, no longer splits পথের পাঁচালী). Generic titles: first author only.
    first_authors: dict[str, Counter] = defaultdict(Counter)
    for m in ed_meta:
        if m[1] and m[2]:
            first_authors[m[1]][m[2]] += 1

    def is_generic(tk: str) -> bool:
        # 3+ different first authors and none of them on most editions. A title one author
        # dominates (পথের পাঁচালী: বিভূতিভূষণ first on 77 of 81, plus unlinked English spellings
        # and an editor) is not generic, so editions crediting him second still join.
        fa = first_authors[tk]
        return len(fa) >= GENERIC_TITLE_AUTHORS and fa.most_common(1)[0][1] * 2 <= sum(fa.values())
    wdsu = DSU()
    for idx in range(len(ed_meta)):
        wdsu.find(idx)
    # not_same_work decisions: the two works' editions never end up in one work
    for n, (a, b, _) in enumerate(dec.not_same_work):
        ia, ib = set(work_idxs(a)), set(work_idxs(b))
        if ia - ib and ib - ia:
            wdsu.forbid(("w", n), ia - ib, ib - ia)
        else:
            dstats["not_same_work not found"] += 1
    # split_edition decisions: those editions are not the work they were put in, whatever their title or
    # author says. They take no automatic key (a key would only lead back) and meet the work never again.
    split_out = decisions.split_groups(dec.split_edition, lambda e: idx_of.get(e_ids.current(e)), work_idxs, dstats)
    split_idx = {i for g in split_out for i in g.idxs}
    for n, g in enumerate(split_out):
        wdsu.forbid(("s", n), g.idxs, g.rest)
    # A selection is its publisher's: the title + author key of শ্রেষ্ঠ গল্প, উপন্যাসসমগ্র, রচনাবলী carries the publisher.
    # An edition without one joins only when a single publisher has that title of that writer.
    houses: dict = defaultdict(set)
    for m in ed_meta:
        if m[1] and m[3] and is_publishers_choice(m[7]):
            for pid in m[11]:
                houses[(m[1], pid)].add(m[3])

    def ta_key(tk: str, pid: str, m) -> tuple:
        if not is_publishers_choice(m[7]):
            return ("ta", tk, pid)
        only = houses[(tk, pid)]
        return ("ta", tk, pid, m[3] or (next(iter(only)) if len(only) == 1 else None))

    def by_house(pid: str, m) -> str:   # the same for the joins by sound and by romanized spelling
        return f"{pid}|{ta_key(m[1], pid, m)[-1]}" if is_publishers_choice(m[7]) else str(pid)

    for idx, m in enumerate(ed_meta):
        if idx in split_idx:
            continue
        tk, fa, pub, olw, apids = m[1], m[2], m[3], m[4], m[11]
        if tk:
            if fa:
                generic = is_generic(tk)
                for pid in apids[:1] if generic else apids:
                    wdsu.union(ta_key(tk, pid, m), idx)
            else:
                wdsu.union(("tp", tk, pub, ed_hint[idx]), idx)
        if olw and not m[15]:  # an adaptation never joins its original through Open Library
            wdsu.union(("olw", olw), idx)
    merged = Counter()

    def join(idxs: list, why: str) -> None:
        if split_idx:   # first: an edition that belongs here, so a refused one keeps nobody else out
            idxs = sorted(idxs, key=split_idx.__contains__)
        for x in idxs[1:]:
            ra, rb = wdsu.find(idxs[0]), wdsu.find(x)
            if ra != rb:
                if wdsu.union(ra, rb) is None:
                    merged[why + ": refused by a decision"] += 1
                else:
                    merged[why] += 1

    # A title that only adds something to the book's own title is also keyed by that title, so it
    # joins the same author's work of that title. Still title + shared author evidence:
    #   * self-subtitle (text.self_subtitle_main): "1984 : Nineteen Eighty Four", "X - পেপারব্যাক",
    #     "দেয়াল : Deyal" → ১৯৮৪, X, দেয়াল;
    #   * series tag (series.series_tag_base): "গ্যাংটকে গন্ডগোল ( ফেলুদা সিরিজ ৫ )" → গ্যাংটকে গণ্ডগোল,
    #     "মাসুদ রানা ৪৫২ : কালো কুয়াশা" → কালো কুয়াশা (configured series only).
    mains = {}
    for idx, m in enumerate(ed_meta):
        if m[11] and not m[15]:
            x = self_subtitle_main(m[7])
            y = None if x else series_tag_base(m[7])
            if x or y:
                mains[idx] = (x or y, "self-subtitle (main title) + author" if x else "series tag removed + author")
    tkey.prime([x for x, _ in mains.values()])
    for idx, (main, why) in mains.items():
        mk = tkey(main)
        if not mk or mk == ed_meta[idx][1] or is_generic(mk):
            continue
        for pid in ed_meta[idx][11]:
            node = ta_key(mk, pid, ed_meta[idx])
            if node in wdsu.p:   # an edition of that title by this author exists
                join([idx, wdsu.find(node)], why)
            else:                # the first edition keyed this way: two tagged editions still meet
                wdsu.union(idx, node)
    del mains

    for g in split_out:
        join(g.idxs + g.into, "decision: split_edition")
    for idx, of in ed_of:
        if idx not in split_idx and of in ed_line:
            join([ed_line[of], idx], "our ebook or audiobook of the book")
    # merge_work decisions: every edition of `from` joins `into` (whose id survives: w_ids prefer)
    for f, t, _ in dec.merge_work:
        a, b = work_idxs(f), work_idxs(t)
        if a and b:
            join(b + a, "decision: merge_work")
        else:
            dstats["merge_work not found"] += 1
    # translator_credit decisions: S joins T; the named people's author credits on S's editions
    # become translator credits (as _translator_as_author does for a sure match)
    recredit: set = set()
    for s, t, people, _ in dec.translator_credit:
        a, b = work_idxs(s), work_idxs(t)
        if not (a and b):
            dstats["translator_credit not found"] += 1
            continue
        pids = {x for p in people for x in pids_now(p)}
        moved = decisions.recredit_translators(ed_meta, sorted(set(a) | set(b)), pids)
        recredit.update(moved)
        dstats["translator_credit recredits"] += len(moved)
        join(b + a, "decision: translator_credit")

    # Translations / romanized spellings: same author AND same phonetic title across scripts
    # (দ্য আলকেমিস্ট = The Alchemist; Pother Panchali = Pather Panchali). A phonetic key only
    # joins when a Latin-script title carries it: two Bangla titles never merge by sound alone.
    # Adaptations and generic titles (কবিতা সমগ্র …) are left out.
    ph_rows = []
    for idx, m in enumerate(ed_meta):
        if m[15] or not m[1] or not m[11] or is_generic(m[1]):
            continue
        latin = not is_bangla(m[7])
        # a Latin title's romanized form is itself (or a truncated store slug): not evidence. Nor is a
        # romanized title that lost the Bangla title's number (কিরীটী ৪ = "Kiriti"): all volumes would join.
        rom = None if latin or digits_lost(m[7], m[8]) else m[8]
        for k in set(title_phon_keys(m[7])) | set(title_phon_keys(rom)):
            for pid in m[11]:
                ph_rows.append((k, by_house(pid, m), latin, idx))
    ph_rows.sort()
    for _, grp in groupby(ph_rows, key=lambda r: (r[0], r[1])):
        grp = list(grp)
        if not any(r[2] for r in grp):
            continue
        # Two different English titles on one skeleton (Microeconomics / Macroeconomics, Vol. I /
        # Vol. II spelled out) mean the key cannot tell them apart: join nothing.
        if len({title_words(ed_meta[r[3]][7]) for r in grp if r[2] and ed_meta[r[3]][13] != "bn"}) > 1:
            merged["phonetic: ambiguous, skipped"] += 1
            continue
        join([r[3] for r in grp], "phonetic title + author")
    del ph_rows

    # Short titles in Latin letters (Open Library's "Mayurakshi." = ময়ূরাক্ষী): too short for a
    # phonetic key, so the spelling itself must agree. Same author AND the same text.title_rom
    # (romanized, vowels kept, common variants folded; 4+ letters), and the author has exactly
    # one Bangla title and one Latin title with that spelling. Two Bangla titles never join here.
    rom_groups: dict[tuple, list] = defaultdict(lambda: [set(), set(), []])
    for idx, m in enumerate(ed_meta):
        if m[15] or not m[1] or not m[11] or is_generic(m[1]):
            continue
        r = title_rom(m[7])
        if len(r) < 4:
            continue
        latin = not is_bangla(m[7])
        for pid in m[11]:
            e = rom_groups[(r, by_house(pid, m))]
            e[1 if latin else 0].add(m[1])
            e[2].append(idx)
    for (r, _), (bn_keys, lat_keys, idxs) in rom_groups.items():
        if len(bn_keys) == 1 and len(lat_keys) == 1:
            join(idxs, "romanized title + author")
    del rom_groups

    # Library (ALA-LC) titles converted to Bangla (alalc.to_bangla: "Bāṃlādeśera itihāsa" =
    # বাংলাদেশের ইতিহাস): the converted title's title_key, by the same first author, meets exactly
    # one work → one work. Never a generic or selection title (RULES.md "Merging works").
    conv_title: dict[int, str] = {}
    for idx, m in enumerate(ed_meta):
        if m[7] and not m[15] and not is_bangla(m[7]) and is_alalc(m[7]):
            b = to_bangla(strip_title_tags(m[7]) or m[7])
            if b:
                conv_title[idx] = b
    tkey.prime(list(conv_title.values()))
    # words real Bangla titles use: a converted title is displayed only if all its words are here
    title_lex = title_lexicon(m[7] for m in ed_meta if m[7] and is_bangla(m[7]))
    for idx, b in conv_title.items():
        m = ed_meta[idx]
        ck = tkey(b)
        if not ck or len(ck) < 4 or ck == m[1] or not m[2] or is_generic(ck) or is_generic_title(b) or is_selection_title(b):
            continue
        node = ("ta", ck, m[2])
        if node in wdsu.p:
            join([idx, wdsu.find(node)], "converted title + author")

    # Wikidata: editions matched (high confidence, by title + author) to one Wikidata item are one
    # work; so are same-author editions titled like the item's Bangla Wikipedia article
    # (ম্যাকবেথ = Macbeth). Uses only the raw 'wikipedia' records already fetched.
    by_qid: dict[str, list] = defaultdict(list)
    rec: dict[str, dict] = {}
    for idx, m in enumerate(ed_meta):
        h = wiki_ed.get(str(m[0]))
        if (h and not m[15] and m[1] and tkey(h[1]) == m[1]
                and (h[0].get("match") or {}).get("confidence") == "high"):
            by_qid[h[0]["qid"]].append(idx)
            rec[h[0]["qid"]] = h[0]
    labels = {q: tkey(_wiki_label(d)) for q, d in rec.items()}
    label_qids: dict[str, list] = defaultdict(list)
    for q, k in labels.items():
        if k:
            label_qids[k].append(q)
    for idx, m in enumerate(ed_meta):
        for q in label_qids.get(m[1], ()) if not (m[15] or is_publishers_choice(m[7])) else ():
            authors = {p for i in by_qid[q] for p in ed_meta[i][11]}
            if authors & set(m[11]):
                by_qid[q].append(idx)
    for q, idxs in by_qid.items():
        join(idxs, "wikidata item")
    del by_qid, rec, labels, label_qids

    # Wikidata work items (wikidata-fetch). Seeds: editions of the matched work that carry the
    # title it was matched on or one of the item's titles. Then, per item, editions titled like
    # any of its labels / aliases / P1476 (bn, en, original language: হ্যারি পটার ও পরশপাথর =
    # Harry Potter and the Philosopher's Stone) or sounding like a Latin one (title_phon_keys),
    # when an author matches: shared with the seeds, or a person tied to the item's P50 (step
    # 3c; required for the phonetic rule). An edition fitting two items joins neither.
    # ed_wd: edition index → QID (also for medium matches; used for orig_title / orig_lang).
    ed_wd: dict[int, str] = {}
    wd_keys = {q: _wd_label_keys(d, tkey) for q, d in wd["works"].items()}
    wd_seed: dict[str, set] = defaultdict(set)
    for e, hits in wd["by_ed"].items():
        i = idx_of.get(e)
        if i is None or ed_meta[i][15] or not ed_meta[i][1]:
            continue
        ok = {(q, c) for q, c, t in hits if ed_meta[i][1] in wd_keys[q] | {tkey(t)}}
        if len({q for q, _ in ok}) == 1:
            q, c = next(iter(ok))
            ed_wd[i] = q
            if c == "high":
                wd_seed[q].add(i)
    # work_wikidata decisions: high-confidence seeds, title check skipped (a person checked it)
    dec_q = {i: q for w, q in dec.work_wikidata.items() for i in work_idxs(w)}
    dstats["work_wikidata editions"] = decisions.wikidata_seeds(dec_q, ed_wd, wd_seed, wd["works"].keys())
    key_q: dict[str, set] = defaultdict(set)
    phon_q: dict[str, set] = defaultdict(set)
    for q, d in wd["works"].items():
        if (d.get("match") or {}).get("confidence") != "high" and not wd_seed.get(q):
            continue
        for k in wd_keys[q]:
            key_q[k].add(q)
        langs = {"en", *(d.get("langs") or [])}
        for lg, v in (d.get("labels") or {}).items():
            if lg in langs and not is_bangla(v) and re.search(r"[A-Za-z]", v):
                for k in title_phon_keys(v):
                    phon_q[k].add(q)
    wd_authors = {q: set(d.get("authors") or []) for q, d in wd["works"].items()}
    seed_pids = {}   # main authors of the seed editions (as serving.work_author: not a minority credit)
    for q, idxs in wd_seed.items():
        cnt = Counter(p for i in idxs for p in set(ed_meta[i][11]))
        if cnt:
            top = cnt.most_common(1)[0][1]
            seed_pids[q] = {p for p, n in cnt.items() if n == top or n * 2 >= len(idxs)}
    wd_add: dict[int, set] = defaultdict(set)
    for idx, m in enumerate(ed_meta):
        if m[15] or not m[1] or not m[11] or idx in ed_wd or is_generic(m[1]) or is_publishers_choice(m[7]):
            continue
        linked = {pid_wd[p] for p in m[11] if p in pid_wd}
        for q in key_q.get(m[1], ()):
            if linked & wd_authors[q] or set(m[11]) & seed_pids.get(q, set()):
                wd_add[idx].add(q)
        if linked:
            for k in set(title_phon_keys(m[7])) | set(title_phon_keys(m[8])):
                for q in phon_q.get(k, ()):
                    if linked & wd_authors[q]:
                        wd_add[idx].add(q)
    n_amb = 0
    for idx, qs in wd_add.items():
        if len(qs) == 1:
            q = next(iter(qs))
            ed_wd[idx] = q
            wd_seed[q].add(idx)
        else:
            n_amb += 1
    # not_work_wikidata decisions: a person found the item is another work (চিত্রা the 1896 poems
    # matched to Chitra the 1913 English play): its editions never take that item, nor its article.
    rej_q: dict[int, set] = defaultdict(set)
    for w, q in dec.not_work_wikidata:
        for i in work_idxs(w):
            rej_q[i].add(q)
    for i, qs in rej_q.items():
        if ed_wd.get(i) in qs:
            wd_seed[ed_wd.pop(i)].discard(i)
            dstats["not_work_wikidata editions"] += 1
    for q, idxs in wd_seed.items():
        join(sorted(idxs), "wikidata work (titles + author)")
    if n_amb:
        merged["wikidata work: edition fits several items, skipped"] += n_amb
    del wd_keys, key_q, phon_q, wd_add, seed_pids

    # Registry edition whose author is the original author's name typed in Latin and misspelled
    # (Manik Bondhopadhay, Adoyto Mallobarman on a NANL পদ্মা নদীর মাঝি / তিতাস একটি নদীর নাম):
    # the name never joins the Bangla person (no shared ISBN), so the edition stays its own work.
    # It joins the work of the same title (4+ letters, not generic) whose author has 10+ editions
    # of it when: NANL is the edition's only source, it has one author, that person has no
    # Bangla-script spelling and 3 or fewer titles, and the names pass the loose sound check.
    # 30 of 30 sampled right (2026-12-10, 35 editions on the then data).
    tk_pid = Counter((m[1], p) for m in ed_meta if m[1] for p in set(m[11]))
    big_by_tk: dict = defaultdict(list)
    for (tk, p), n in tk_pid.items():
        if n >= MISSPELT_AUTHOR_EDITIONS:
            big_by_tk[tk].append(p)
    pid_tks: dict = defaultdict(set)
    for tk, p in tk_pid:
        pid_tks[p].add(tk)
    cl_of = dict(zip(pid_list, p_clusters))

    def spellings(pid, k):
        return [person_key_text(x) for n in cl_of.get(pid, ()) for x, _ in p_counts[n].most_common(k)]
    for idx, m in enumerate(ed_meta):
        tk = m[1]
        if (m[16] & 7 != 1 or len(m[11]) != 1 or not tk or len(tk) < 4 or m[15] or tk not in big_by_tk
                or is_generic(tk) or is_generic_title(m[7]) or is_selection_title(m[7])):
            continue
        p = m[11][0]
        if p in big_by_tk[tk] or len(pid_tks[p]) > 3:
            continue
        mine = spellings(p, 3)
        if not mine or any(is_bangla(x) for x in mine):
            continue
        for q in big_by_tk[tk]:
            if ("ta", tk, q) in wdsu.p and any(names_compatible(a, b, loose=True) for a in mine for b in spellings(q, 4)):
                join([idx, wdsu.find(("ta", tk, q))], "registry author misspelt in Latin + title")
                break
    del tk_pid, big_by_tk, pid_tks
    for idx, q in submit_moves:   # _submitter_credits: the edition joins the real author's work
        node = ("ta", ed_meta[idx][1], q)
        if node in wdsu.p:
            join([idx, wdsu.find(node)], "registry submitter credited as author: real author's work")
    del submit_moves

    # Translator credited as author (_translator_as_author): re-credit and join.
    w_groups = [[x for x in g if isinstance(x, int)] for g in wdsu.groups().values()]
    w_groups = [g for g in w_groups if g]
    pid_names: dict = defaultdict(set)   # person id → phonetic name keys of all their spellings
    for cl, pid in zip(p_clusters, pid_list):
        for n in cl:
            for spelling in p_counts[n]:
                pid_names[pid].update(name_keys(person_key_text(spelling)))
    translator_pids = {p for m in ed_meta for p in m[14] if p != "?"}
    pid_spellings = {pid: [person_key_text(x) for n in cl for x, _ in p_counts[n].most_common(4)]
                     for cl, pid in zip(p_clusters, pid_list)}
    # credits that are no person: "Not Applicable", "NA", or a publisher's name in a person field
    junk = frozenset(node_pid[n] for n in node_pid
                     if n in node_bid or any(is_junk_credit(x) for x in p_counts.get(n, ())))
    n_review = len(review)
    tr_moves, same_moves = _translator_as_author(ed_meta, w_groups, review, is_generic, _translated_authors(ed_meta),
                                                 ed_wd, wd, pid_names, translator_pids, pid_spellings, junk)
    for gi, t, pairs in tr_moves:
        recredit.update(pairs)
        moved = {p for _, p in pairs}
        for i in w_groups[gi]:
            m = list(ed_meta[i])
            m[14] = tuple(sorted(set(m[14]) | (set(m[11]) & moved), key=str))
            m[11] = [p for p in m[11] if p not in moved]
            m[2] = m[11][0] if m[11] else None
            ed_meta[i] = tuple(m)
        join([w_groups[t][0], *w_groups[gi]], "translator credited as author")
        if os.environ.get("BOIO_VERBOSE"):
            print(f"  translator-as-author: {ed_meta[w_groups[gi][0]][7]} → {ed_meta[w_groups[t][0]][7]}")
    for gi, t in same_moves:
        join([w_groups[t][0], *w_groups[gi]], "same work, author spelled otherwise")
        if os.environ.get("BOIO_VERBOSE"):
            print(f"  same-work: {ed_meta[w_groups[gi][0]][7]} → {ed_meta[w_groups[t][0]][7]}")
    print(f"works: {len(tr_moves)} works whose author credit is the translator joined their original, "
          f"{len(same_moves)} same works by a differently spelled author joined, {len(review) - n_review} to review "
          f"({len(junk)} junk credits ignored)")
    del pid_names, translator_pids, pid_spellings
    print(f"works: extra merges {dict(merged)}")
    w_groups = [[x for x in g if isinstance(x, int)] for g in wdsu.groups().values()]
    w_groups = [g for g in w_groups if g]

    # Who is a translated author? Share of their Bangla editions that credit a translator.
    translated_author = _translated_authors(ed_meta)
    w_ids = Resolver(conn, "work")
    decisions.forget_split_ids(w_ids.key_to_id, split_out, lambda i: f"ed:{ed_meta[i][0]}")
    wid_list = w_ids.resolve([sorted(f"ed:{ed_meta[i][0]}" for i in g) for g in w_groups],
                             prefer=dec.merge_targets())   # merge_work: `into` keeps its id
    wid_of = {i: wid for g, wid in zip(w_groups, wid_list) for i in g}
    wid_of_ed = {str(ed_meta[i][0]): wid for i, wid in wid_of.items()}
    joined = {str(o): str(n) for o, n in conn.execute(
        "SELECT old_id, new_id FROM catalog.redirect WHERE entity_type = 'edition'")}
    joined |= {str(o): str(n) for o, n in e_ids.redirects}
    moved_to = {f"ed:{o}": wid_of_ed.get(e_ids.current(n)) for o, n in joined.items() if o not in wid_of_ed}
    print(f"works: {w_ids.follow({k: w for k, w in moved_to.items() if w})} lost ids redirected to the work their edition joined")
    del wid_of_ed, joined, moved_to

    def wid_now(w: str):
        """A decision's work → this build's work id holding most of its editions (None if gone)."""
        c = Counter(wid_of[i] for i in work_idxs(w))
        return c.most_common(1)[0][0] if c else None
    works, subjects_rows, descriptions = [], [], []
    author_lang = author_languages(conn)
    n_lang_author = 0
    n_conv_alias = n_conv_shown = n_title_en = 0
    from .en_titles import load_titles
    title_en_of = load_titles(conn)   # work id → English-letter title (clean.work_title_en, D-052)
    wd_stats: Counter = Counter()
    published = {q: d for q, d in conn.execute(   # P577 of selected works' items (enrich.fetch_work_sources)
        "SELECT source_id, data->'published' FROM raw.record WHERE source = 'wikidata_work_facts'") if d}
    vis_stats: Counter = Counter()
    entry_stats: Counter = Counter()
    stated_first: list = []   # works whose first year Wikidata states
    type_stats: Counter = Counter()   # book types (RULES.md "Book types")
    for w_id, entry in wd["ambiguous"].items():
        review.append(("wikidata_match", f"wikidata_match:{w_id}", {
            "work": w_id, "title": entry.get("title"), "qids": entry.get("qids"),
            "rule": "several Wikidata work items fit the title and author"}))
    for g, wid in zip(w_groups, wid_list):
        metas = [ed_meta[i] for i in g]
        title = _work_title(metas)
        roms = Counter(m[8] for m in metas if m[8])
        # Library titles shown in Bangla (RULES.md): a work known only by an ALA-LC title shows its
        # conversion when every word is a real title word; the library spelling becomes title_rom
        lib_title = None
        if not is_bangla(title):
            shown = next((conv_title[i] for i in g if i in conv_title and ed_meta[i][7] == title), None)
            if shown and displayable(shown, title_lex):
                lib_title, title = title, shown
                n_conv_shown += 1
        years = [m[5] for m in metas if m[5]]
        olw = next((m[4] for m in metas if m[4]), None)
        if olw:
            idents.append(("work", wid, "ol_work", olw))
            oly = ol["works"].get(olw, {}).get("first_year")
            if oly:
                years.append(oly)
        subtitle = next((m[9] for m in metas if m[9]), None)
        orig_title, orig_lang, wq = _work_original(metas, g, title, translated_author, ed_wd, wd, wd_stats)
        if not (wq and wd_original(wd["works"][wq], title)):
            orig_title, orig_lang = with_said((orig_title, orig_lang), title, [o for i in g for o in ed_said[i]])
        rej = {q for i in g for q in rej_q.get(i, ())}
        dq = {dec_q[i] for i in g if i in dec_q}
        if len(dq) == 1 and wq not in dq:   # work_wikidata decision: its item, even if not fetched
            wq = dq.pop()
            o = wd_original(wd["works"][wq], title) if wq in wd["works"] else None
            if o and o[1]:
                orig_title, orig_lang = o[0] or (orig_title if orig_lang == o[1] else None), o[1]
        if wq in rej:   # an edition that joined after the decision still carried the item
            wq = None
        orig_title = same_original(title, orig_title, orig_lang)
        if orig_lang is None:   # the only author writes in one language, not Bangla (RULES.md "Translated")
            au = {p for m in metas for p in m[11] or ()}
            if len(au) == 1:
                orig_lang = author_lang.get(pid_wd.get(next(iter(au))))
                n_lang_author += bool(orig_lang)
        if wq:
            idents.append(("work", wid, "wikidata", wq))
        # Descriptions: keep every source's candidate (catalog.description); display the first
        # source in DISPLAY_DESCRIPTION_SOURCES. text, source and url always come from the same
        # record: the app shows "Source: …" linked to the url.
        cand_desc: dict[str, tuple] = {}   # source → (lang, text, url)
        # A Wikipedia match only counts while the work still carries the title it was matched on.
        keys = {m[1] for m in metas if m[1]}
        hit = wiki_work.get(str(wid))
        wk = hit[0] if hit and tkey(hit[1]) in keys else None
        if wk is None:  # the matched work was merged or split since: go by its editions
            found = {}
            for m in metas:
                h = wiki_ed.get(str(m[0]))
                if h and tkey(h[1]) in keys:
                    found[h[0]["qid"]] = h[0]
            if len(found) == 1:
                wk = next(iter(found.values()))
        if wk and wk.get("qid") in rej:   # not_work_wikidata: that item's article is about another work
            wk = None
        if wk:
            if not wq:
                idents.append(("work", wid, "wikidata", wk["qid"]))
            elif wq != wk["qid"]:
                wd_stats["wikipedia QID differs"] += 1
            if wk.get("extract") and wk.get("url"):
                cand_desc["wikipedia"] = (wk.get("lang"), wk["extract"], wk["url"])
        for k in dict.fromkeys(m[4] for m in metas if m[4]):
            t = ol["works"].get(k, {}).get("description")
            if t:
                cand_desc["openlibrary"] = ("bn" if is_bangla(t) else "en", t, f"https://openlibrary.org{k}")
                break
        rk = [x for m in metas for x in m[12]]
        if rk:
            t, url = max(rk, key=lambda x: (is_bangla(x[0]), len(x[0])))
            cand_desc["rokomari"] = ("bn" if is_bangla(t) else "en", t, url)
        for src, (lang, t, url) in cand_desc.items():
            descriptions.append((wid, src, lang, t, url, DESCRIPTION_LICENSE.get(src)))
        desc = next(((cand_desc[s][1], s, cand_desc[s][2]) for s in DISPLAY_DESCRIPTION_SOURCES if s in cand_desc), None)
        # Visibility (RULES.md): where the app may list this work. Overrides win (apply_overrides).
        # Academic is a property of the work, not of one guide or syllabus listing among its
        # editions (text.work_is_academic): পদ্মানদীর মাঝি stays listed.
        academic = work_is_academic(title, [(m[7], [x[1] for x in m[10]]) for m in metas])
        vis = visibility(title, verified=any(m[16] & 1 for m in metas), popular=len(metas) >= 3,
                         ol_only=all(m[16] & 7 == 2 for m in metas), has_984=any(m[16] & 8 for m in metas),
                         has_bangla=any(m[13] == "bn" or is_bangla(m[7]) for m in metas), academic=academic)
        # A magazine issue is not a work (RULES.md "What is a catalog entry"): kind 'periodical'
        # (series.py copies kind_hint into kind), unlisted. Bundles and products never got here
        # (dropped at extract).
        entry = entry_kind(has_isbn=any(editions[i][2] for i in g), rokomari_only=all(m[16] & 7 == 4 or m[16] & 7 == 0 for m in metas),
                           subjects=[x[1] for m in metas for x in m[10] if x[0] in ("rokomari", "purok")],
                           title=None if academic else title)   # an exam guide's "বিশেষ সংখ্যা" stays academic
        if entry == "periodical" and vis == "listed":
            vis = "unlisted"
        # Book type (RULES.md "Book types"): report (institution publisher + a report title) and
        # reference; a report is unlisted, a reference work stays listed (kept out of Discover by the app)
        all_subjects = [x[1] for m in metas for x in m[10]]
        main_pub = Counter(m[3] for m in metas if m[3]).most_common(1)
        report = is_report(title, bool(main_pub) and main_pub[0][0] in inst_bids, all_subjects)
        btype = book_type(entry=entry, academic=academic, report=report,
                          reference=is_reference(title, all_subjects))
        if btype == "report" and vis == "listed":
            vis = "unlisted"
        type_stats[btype or "book"] += 1
        entry_stats[entry or "work"] += 1
        vis_stats[vis] += 1
        src_rom = lib_title or (roms.most_common(1)[0][0] if roms else None)
        en_title = title_en_of.get(str(wid)) if is_bangla(title) else None   # D-052, clean.work_title_en
        if en_title:
            n_title_en += 1
            if src_rom and src_rom != en_title:
                aliases.append(("work", wid, src_rom, "romanized"))   # search still finds the source's spelling
        work_q = wq or (wk or {}).get("qid")   # the item stored as its wikidata identifier above
        fyear = first_year(years, published.get(work_q), wd_stats)
        if fyear and fyear == (published.get(work_q) or {}).get("year"):
            stated_first.append(wid)
        works.append((wid, title, en_title or src_rom, subtitle, fyear, *(desc or (None, None, None)), orig_title, orig_lang,
                      vis, btype))
        for src, s in {x for m in metas for x in m[10]}:
            subjects_rows.append((wid, s[:300], "openlibrary" if src == "ol_edition" else src))
        # a work known only by library (ALA-LC) titles is searchable by its Bangla spelling: the
        # converted title is a work alias (kind 'converted'); shown as the title only by the rule above
        if lib_title or not is_bangla(title):
            for b in list(dict.fromkeys(conv_title[i] for i in g if i in conv_title))[:3]:
                aliases.append(("work", wid, b, "converted"))
                n_conv_alias += 1
        for i in g:
            editions[i][1] = wid
    relations = _adaptation_links(ed_meta, editions, review, tkey)
    # work_relation decisions (an approved adaptation link)
    have = {(r[0], r[1], r[2]) for r in relations}
    for a, b, kind, detail in dec.work_relation:
        wa, wb = wid_now(a), wid_now(b)
        if wa and wb and wa != wb and (wa, wb, kind) not in have:
            relations.append((wa, wb, kind, detail))
            have.add((wa, wb, kind))
            dstats["work_relation added"] += 1
        elif not (wa and wb and wa != wb):
            dstats["work_relation not found"] += 1
    # drop_credit decisions: no such credit on any edition of the resulting work
    dropped: set = set()   # (edition id, person id, role)
    if drop_rows:
        members = defaultdict(list)
        for i, wid in wid_of.items():
            members[wid].append(i)
        for idxs, pids, role in drop_rows:
            for wid in {wid_of[i] for i in idxs}:
                dropped |= {(ed_meta[i][0], pid_obj[p], role) for i in members[wid] for p in pids}
        del members
    dstats["drop_credit (edition, person) pairs"] = len(dropped)
    del have, wid_of
    shown = Counter(w[6] for w in works if w[6])
    print(f"works: {len(works)}; description candidates {dict(Counter(d[1] for d in descriptions))}, "
          f"displayed {dict(shown)}; original language {dict(Counter(w[9] for w in works))}; "
          f"adaptation links {len(relations)} ({_mem()} MB)")
    print(f"works: visibility {dict(vis_stats)}; entries {dict(entry_stats)}; "
          f"converted (ALA-LC) title aliases {n_conv_alias}, shown as the title {n_conv_shown}; "
          f"English titles from clean.work_title_en {n_title_en} of {len(title_en_of)}; "
          f"original language from the author's one language {n_lang_author}")
    del conv_title, title_lex
    print(f"works: wikidata {dict(wd_stats)}, {sum(1 for x in idents if x[0] == 'work' and x[2] == 'wikidata')} "
          f"wikidata ids")
    # per person: works and publishers (over-merged check, dups.person_split)
    p_works: dict = defaultdict(set)
    p_pubs: dict = defaultdict(set)
    for i, m in enumerate(ed_meta):
        for pid in (*m[11], *(x for x in m[14] if x != "?")):
            p_works[pid].add(editions[i][1])
            if m[3]:
                p_pubs[pid].add(m[3])
    del ed_meta, wdsu, first_authors
    gc.collect()

    # ── people / publisher rows ──
    persons = []
    split_stats: Counter = Counter()
    from .bn_names import load_names, spelling_key
    from .en_names import load_names as load_en_names
    name_bn_of = load_names(conn)        # Latin spelling → Bangla name (clean.person_name_bn, D-051)
    name_en_of = load_en_names(conn)     # Bangla spelling → English spelling (clean.person_name_en)
    named_bn = named_en = 0
    for cl, pid in zip(p_clusters, pid_list):
        cnt = Counter()
        for n in cl:
            cnt.update(p_counts[n])
        # shown name: the most used spelling, without a trailing bracket ("সুনীল গঙ্গোপাধ্যায় (নীললোহিত)",
        # "আরিফুর রহমান (সাংবাদিক)": a pen name, descriptor or honorific, not the name); every spelling stays an alias
        ordered = [shown_name(x) for x, _ in cnt.most_common()]
        bn = [x for x in ordered if is_bangla(x)]
        rom = [x for x in ordered if not is_bangla(x)]
        if not bn:
            bn = [name_bn_of[k] for k in (spelling_key(x) for x in rom) if k in name_bn_of][:1]
            named_bn += bool(bn)
        if bn and (not rom or not rom[0].isascii()):
            # no Latin spelling, or the most used one is library romanization (Yāyābara, also for a person named in
            # Bangla just above): the English spelling, if one is accepted (D-051); every source spelling stays an alias
            en = [name_en_of[k] for k in (spelling_key(x) for x in bn + rom) if k in name_en_of][:1]
            named_en += bool(en)
            rom = en or rom
        olk = best_ol_author({ol_person[n] for n in cl if n in ol_person}, ol["authors"], pid_wd.get(pid))
        oa = ol["authors"].get(olk, {}) if olk else {}
        persons.append((pid, bn[0] if bn else None, rom[0] if rom else None, oa.get("born"), oa.get("died"),
                        pid_wd.get(pid) or oa.get("wikidata"), olk))
        for q in {oa.get("wikidata"), pid_wd.get(pid)} - {None}:
            idents.append(("person", pid, "wikidata", q))
        if olk:
            idents.append(("person", pid, "ol_author", olk))
        for x in cnt:
            aliases.append(("person", pid, x, "variant"))
        if len(p_works.get(pid, ())) >= 2:
            ev = dups.person_split(Counter({person_key_text(x): n for x, n in cnt.items()}), len(p_works[pid]),
                                   len(p_pubs.get(pid, ())), bool(oa.get("wikidata") or pid_wd.get(pid)))
            if ev:
                review.append(("person_split", f"person_split:{min(cl)}", {"name": bn[0] if bn else rom[0], **ev}))
                split_stats[ev["reason"]] += 1
    print(f"people: possibly several people in one record (review person_split) {dict(split_stats)}")
    print(f"people: {named_bn} Latin-only people named in Bangla ({len(name_bn_of)} spellings in clean.person_name_bn), "
          f"{named_en} Bangla-only or library-romanized spelled in English ({len(name_en_of)} in clean.person_name_en)")
    del p_works, p_pubs
    # Spellings the AI passes left unsure (spelling_review.py, D-051/052): the most popular ones still missing
    # the field become review items; the librarian's pick is an override (decided items stay across builds).
    from .spelling_review import REVIEW_CAP, load_unsure
    have = {"name_bn": {str(p[0]) for p in persons if p[1]}, "name_rom": {str(p[0]) for p in persons if p[2] and p[2].isascii()}}  # library romanization still counts as missing
    pids, wids = {str(p[0]) for p in persons}, {str(w[0]) for w in works}
    n_spell: Counter = Counter()
    for (et, field), rows in load_unsure(conn).items():
        for eid, label, cands, rank in rows:
            if n_spell[field] >= REVIEW_CAP:
                break
            if (et == "person" and (eid not in pids or eid in have.get(field, ()))) or \
                    (et == "work" and (eid not in wids or eid in title_en_of)):
                continue
            review.append(("spelling", f"spelling:{et}:{eid}:{field}",
                           {"type": et, "id": eid, "field": field, "label": label, "choices": cands, "rank": rank}))
            n_spell[field] += 1
    print(f"review: spellings left for a librarian {dict(n_spell)}")
    publishers = _publisher_rows(conn, b_clusters, bid_list, b_counts, b_src, p_agg, p_prefixes, editions, works,
                                 aliases, b_ids)
    del p_agg, p_prefixes

    # ── 7. write ──
    # The app keeps reading during a rebuild, so readers are never blocked:
    #   a. every row is COPYed into unlogged staging tables (build_stage.*: no indexes, no locks on
    #      catalog.*); overrides are applied there;
    #   b. one transaction swaps them in with DELETE + INSERT … SELECT. Unlike TRUNCATE (an exclusive
    #      lock: readers waited 60+ s in a test build), DELETE only takes row locks, so readers keep
    #      seeing the old rows until COMMIT and then the new ones. FK triggers are skipped
    #      (session_replication_role = replica) and the four foreign keys checked with anti-joins
    #      instead; a violation rolls everything back;
    #   c. field_source (audit only, not read by the app) is swapped with TRUNCATE on its own;
    #   d. VACUUM ANALYZE (the deleted rows), then serving.book_search is refreshed CONCURRENTLY.
    print(f"offers: {len(offers)} (rokomari seen_at {rokomari_seen})")
    norm.prime([a[2] for a in aliases])
    alias_rows = {}
    for et, eid, text, kind in aliases:
        n = norm(text)
        if n:
            alias_rows.setdefault((et, eid, n), (et, eid, text, n, kind))
    del aliases
    conn.commit()   # end the read transaction this build has held since extract
    t_stage = time.monotonic()
    tables = [   # (table, columns, rows) in FK order
        ("person", "id, name_bn, name_rom, born, died, wikidata_qid, ol_key", persons),
        ("publisher", "id, name_bn, name_en, " + PUBLISHER_PROFILE_COLS, publishers),
        ("work", "id, title, title_rom, subtitle, first_year, description, description_source, description_url, "
                 "orig_title, orig_lang, visibility, kind_hint", works),
        ("work_relation", "work_id, related_work_id, kind, detail", relations),
        ("edition", "id, work_id, isbn13, title, title_rom, subtitle, publisher_id, pub_year, pub_date, edition_stmt, "
                    "pages, lang, format, price_bdt, price_date, extra", editions),
        # translator credited as author (step 5c, translator_credit decisions): that credit becomes
        # a translator credit; drop_credit decisions remove credits
        ("contribution", "edition_id, person_id, role, position", _contributions(contribs, recredit, dropped)),
        ("credit_source", "edition_id, person_id, role, source, source_id, name", list(set(credit_src))),
        ("identifier", "entity_type, entity_id, scheme, value", list({(a, b, c, d) for a, b, c, d in idents})),
        ("alias", "entity_type, entity_id, text, norm, kind", list(alias_rows.values())),
        ("subject", "work_id, subject, source", list(set(subjects_rows))),
        ("cover", "edition_id, source, rights, url", list({(e, s): (e, s, r, u) for e, s, r, u in covers}.values())),
        ("offer", "edition_id, seller, url, price_bdt, seen_at", offers),
        ("description", "work_id, source, lang, text, url, license", descriptions),
        ("field_source", "entity_type, entity_id, field, source, source_id", fsrc),
        # store bundles with an ISBN (not catalog entries; contains_work_ids set by series.py)
        ("bundle", "source, source_id, isbn13, title, authors",
         list({(a, b, c): (a, b, c, t, au) for a, b, c, t, au in ol["bundles"]}.values())),
        # part B (series.py): filled from the staged tables below
        *((t, cols, []) for t, cols in SERIES_TABLES.items()),
        ("set_bundle", "work_id, series_id, title, first_vol, last_vol, top_vol, isbns", []),   # staged too: a stop at the gate changes nothing live
    ]
    counts = {"editions": len(editions), "works": len(works), "people": len(persons), "publishers": len(publishers),
              "adaptation_links": len(relations), "translator_recredits": len(recredit)}
    conn.execute("DROP SCHEMA IF EXISTS build_stage CASCADE")
    conn.execute("CREATE SCHEMA build_stage")
    conn.execute((SQL_DIR / "004_series.sql").read_text(encoding="utf-8"))   # series columns the staging copy needs
    conn.execute((SQL_DIR / "007_bundle.sql").read_text(encoding="utf-8"))   # catalog.bundle (idempotent)
    conn.execute((SQL_DIR / "008_profiles.sql").read_text(encoding="utf-8"))  # profiles, enrichment (idempotent)
    conn.execute((SQL_DIR / "009_publisher_profile.sql").read_text(encoding="utf-8"))   # publisher profile columns
    conn.execute((SQL_DIR / "014_credit_source.sql").read_text(encoding="utf-8"))   # catalog.credit_source
    conn.execute((SQL_DIR / "019_covers.sql").read_text(encoding="utf-8"))   # catalog.cover.file, clean.cover_file
    for t, cols, rows in tables:
        conn.execute(f"CREATE UNLOGGED TABLE build_stage.{t} (LIKE catalog.{t} INCLUDING DEFAULTS)")
        _copy(conn, f"build_stage.{t} ({cols})", rows)
    # the profiles and people's edits below go row by row: without an index each one reads a whole table
    for t in ("person", "publisher", "edition", "work"):
        conn.execute(f"CREATE UNIQUE INDEX ON build_stage.{t} (id)")
    conn.execute("CREATE INDEX ON build_stage.field_source (entity_id)")
    conn.execute("ANALYZE build_stage.person, build_stage.publisher, build_stage.edition, build_stage.work, build_stage.field_source")
    # Author profiles and Boi-O summaries (catalog.enrichment, RULES.md): before the overrides,
    # so people's edits (an owner's own bio) win
    from .enrich import apply as enrich_apply
    enrich_stats = enrich_apply(conn, "build_stage")
    # before the overrides too: a year a person or a reader set stays
    conn.execute("CREATE INDEX ON build_stage.edition (work_id)")
    conn.execute("CREATE INDEX ON build_stage.contribution (edition_id)")
    conn.execute("CREATE INDEX ON build_stage.identifier (entity_id)")
    conn.execute("ANALYZE build_stage.contribution, build_stage.identifier")
    counts["reprint_years_dropped"] = drop_reprint_years(conn, stated_first, "build_stage")
    applied = apply_overrides(conn, "build_stage")
    conn.commit()
    print(f"write: {applied} edits by people applied")
    print(f"write: staged in {time.monotonic() - t_stage:.0f}s ({_mem()} MB)")
    # Part B: kinds, series, collection contents (series.py), from the staged rows. The big row
    # lists are no longer needed: free them first (memory is tight).
    tables = [(t, cols, None) for t, cols, _ in tables]
    del persons, publishers, works, editions, contribs, fsrc, idents, alias_rows, subjects_rows, covers, offers, descriptions
    gc.collect()
    t_series = time.monotonic()
    s_ids = Resolver(conn, "series")
    sres = series_compute(conn, "build_stage", s_ids, tkey, verbose=True, merged=[*p_ids.redirects, *b_ids.redirects])
    series_write(conn, sres, "build_stage")
    conn.commit()
    review += sres["review"]
    series_stats = {k: v for k, v in sres["stats"].items() if k.startswith(("kind ", "series", "collections", "content", "part_of"))}
    del sres
    print(f"series: {series_stats} in {time.monotonic() - t_series:.0f}s ({_mem()} MB)")

    if whole:
        print(f"whole: staged in build_stage, nothing left out ({time.monotonic() - t0:.0f}s, {_mem(peak=True)} MB at the peak)")
        return {"whole": True}
    # out before the swap: writing 120,000 one-shop works into catalog.* only to delete them took minutes
    t_ex = time.monotonic()
    with conn.transaction():
        _stage_backed(conn, "build_stage")
        not_backed = exclude_unbacked(conn, "build_stage")
        sets = exclude_sets(conn, "build_stage")   # after it: a volume that just left is no volume to read instead
    print(f"write: sets of volumes, excluded {sets}")
    print(f"write: not backed, excluded {not_backed} in {time.monotonic() - t_ex:.0f}s")
    stats = {
        "candidates": n_cands, "excluded": dict(ol["excluded"]), "moved": dict(ol["moved"]), **counts, "script_links": n_script, "wikidata_person_links": len(wd_links),
        "review_items": len(review), "not_backed": not_backed, "registry_edition_match": dict(reg_stats), "work_merges": dict(merged), "series": series_stats,
        "visibility": dict(vis_stats), "entries": dict(entry_stats), "types": dict(type_stats), "overrides": applied, "enrichment": enrich_stats, "decisions": {k: v for k, v in dstats.items() if v},
        "build_seconds": round(time.monotonic() - t0), "peak_mb": _mem(peak=True),
    }
    _keep_stage(conn, {
        "read_at": read_at.isoformat(), "tables": [(t, cols) for t, cols, _ in tables], "review": review, "stats": stats,
        "ids": [(x.etype, x.key_updates, x.redirects) for x in (p_ids, b_ids, e_ids, w_ids, s_ids)]})
    if rehearse:
        with conn.transaction():
            try:
                print(f"rehearsal: {gate.check(conn, 'build_stage', accept_moves)}. Nothing written; to put this build live: build --resume")
            except gate.Moved as e:
                print(f"rehearsal: {e}")
        return stats
    return _go_live(conn, refresh, accept_moves)


# What a build reads: something newer than the kept stage makes it stale.
STAGE_READS = {"catalog.decision": ("created_at", "revoked_at"), "catalog.override": ("created_at",), "clean.patch": ("created_at", "revoked_at"),
               "raw.record": ("fetched_at",), "catalog.enrichment": ("created_at", "revoked_at"), "catalog.redirect": ("created_at",),
               "catalog.key_map": ("created_at",), "clean.person_name_bn": ("created_at", "revoked_at"), "clean.person_name_en": ("created_at", "revoked_at"),
               "clean.work_title_en": ("created_at", "revoked_at"), "clean.author_match": ("matched_at",), "clean.spelling_unsure": ("created_at",),
               "catalog.owner": ("created_at",)}


def _code() -> str:
    """The code that makes a stage: every module but the ones beside it, which may be mended between a stop and a resume.
    A checkout's line endings are no change."""
    import hashlib
    beside = {"__main__.py", "gate.py", "curate.py", "progress.py", "second_look.py", "series_look.py", "snapshot.py", "verify.py"}
    return hashlib.sha1(b"".join(f.read_bytes().replace(b"\r\n", b"\n") for f in sorted(Path(__file__).parent.glob("*.py")) if f.name not in beside)).hexdigest()


def _live_state(conn) -> list:
    """What tells one live catalog from another: the build behind it, and the count of edits (a deleted one leaves no date)."""
    return [conn.execute("SELECT state->>'read_at' FROM raw.crawl_state WHERE source = %s", (gate.STATE,)).fetchone(),
            conn.execute("SELECT count(*) FROM catalog.override").fetchone()]


def _keep_stage(conn, state: dict) -> None:
    """The staged build with all it still has to write, so that a stop at the gate loses nothing. Unlogged like the stage: after a
    crash of the database both are empty, and `resume` refuses."""
    text = json.dumps({**state, "code": _code(), "live": _live_state(conn)}, ensure_ascii=False, default=str)
    with conn.transaction():
        conn.execute("CREATE UNLOGGED TABLE build_stage.kept (state json NOT NULL)")
        conn.execute("INSERT INTO build_stage.kept VALUES (%s)", (text,))
    conn.commit()   # the reads above opened a transaction, so the block was only a savepoint: a stop at the gate took the kept build with it


def kept_stage(conn) -> dict:
    """The build waiting at the gate; raises when there is none or when something it read has changed."""
    if conn.execute("SELECT to_regclass('build_stage.kept')").fetchone()[0] is None:
        raise RuntimeError("resume: no build is waiting at the gate; run `build`")
    row = conn.execute("SELECT state FROM build_stage.kept").fetchone()
    if row is None:
        raise RuntimeError("resume: the waiting build was lost (the database stopped); run `build`")
    st = row[0]
    if st["code"] != _code():
        raise RuntimeError("resume: the build's code has changed since; run `build`")
    if json.loads(json.dumps(_live_state(conn), default=str)) != st["live"]:
        raise RuntimeError("resume: another build went live, or edits were taken away since; run `build`")
    conn.execute("SET LOCAL max_parallel_workers_per_gather = 0")
    for t, cols in STAGE_READS.items():
        n = conn.execute(f"SELECT count(*) FROM {t} WHERE " + " OR ".join(f"{c} >= %(t)s" for c in cols), {"t": st["read_at"]}).fetchone()[0]
        if n:
            raise RuntimeError(f"resume: {n} rows of {t} are newer than the waiting build; run `build`")
    return st


def resume(conn, refresh: bool = True, accept_moves: str | None = None) -> dict:
    """Puts the build that waits at the gate live, without building it again."""
    no_core(conn, "no build goes live any more")
    return _go_live(conn, refresh, accept_moves)


def _go_live(conn, refresh: bool, accept_moves: str | None) -> dict:
    from .enrich import review_items as enrich_review
    t0 = time.monotonic()
    with conn.transaction():
        st = kept_stage(conn)
        gate.check(conn, "build_stage", accept_moves)
    review, tables = st["review"], st["tables"]
    with conn.transaction():
        gate.record(conn, st["read_at"])
        for etype, key_updates, redirects in st["ids"]:
            flush_ids(conn, etype, key_updates, redirects)
        # Open (undecided) items that this build no longer produces are stale; decided ones stay.
        review += enrich_review(get_state(conn, "enrich"))   # ambiguous enrich links (kept open across builds)
        # Books a publisher's page left unclear (`site_book`) come from the import, not from here: they stay.
        conn.execute("DELETE FROM catalog.review_queue WHERE status = 'open' AND kind <> 'site_book' AND NOT (dedupe_key = ANY(%s))",
                     ([k for _, k, _ in review],))
        for kind, key, payload in review:
            conn.execute(
                "INSERT INTO catalog.review_queue (kind, dedupe_key, payload) VALUES (%s, %s, %s) "
                "ON CONFLICT (dedupe_key) DO NOTHING",
                (kind, key, json.dumps(payload, ensure_ascii=False)),
            )
        t_lock = time.monotonic()
        swap = [(t, cols) for t, cols in tables if t != "field_source"]
        conn.execute("SET LOCAL session_replication_role = replica")   # no per-row FK triggers
        for t, _ in reversed(swap):
            conn.execute(f"DELETE FROM catalog.{t}")
        for t, cols in swap:
            cols += SWAP_EXTRA.get(t, "")   # columns set after the COPY (work.kind, by series.py)
            conn.execute(f"INSERT INTO catalog.{t} ({cols}) SELECT {cols} FROM build_stage.{t}")
        for child, col, parent in (("edition", "work_id", "work"), ("edition", "publisher_id", "publisher"),
                                   ("contribution", "edition_id", "edition"), ("contribution", "person_id", "person")):
            bad = conn.execute(f"SELECT count(*) FROM catalog.{child} c WHERE c.{col} IS NOT NULL AND NOT EXISTS "
                               f"(SELECT 1 FROM catalog.{parent} p WHERE p.id = c.{col})").fetchone()[0]
            if bad:
                raise RuntimeError(f"build: {bad} catalog.{child}.{col} rows point at no {parent}; nothing written")
    swap_s = time.monotonic() - t_lock
    print(f"write: swapped in {swap_s:.1f}s (DELETE + INSERT in one transaction; readers not blocked)")
    with conn.transaction():
        conn.execute("TRUNCATE catalog.field_source")
        conn.execute("INSERT INTO catalog.field_source SELECT * FROM build_stage.field_source")
    from .covers import apply as covers_apply
    covers_apply(conn, refresh=False)   # catalog.cover.file: the copies in our storage (D-061)
    conn.execute("DROP SCHEMA build_stage CASCADE")
    conn.commit()
    t_vac = time.monotonic()
    conn.autocommit = True
    try:
        conn.execute("VACUUM (ANALYZE) " + ", ".join(f"catalog.{t}" for t, _ in tables))
    finally:
        conn.autocommit = False
    print(f"write: vacuumed in {time.monotonic() - t_vac:.0f}s")
    if refresh:
        t_ref = time.monotonic()
        refresh_serving(conn)
        print(f"write: serving.book_search refreshed in {time.monotonic() - t_ref:.0f}s (concurrently: reads not blocked)")
    stats = {**st["stats"], "swap_seconds": round(swap_s, 1), "live_seconds": round(time.monotonic() - t0)}
    print("build:", stats)
    return stats


PUBLISHER_PROFILE_COLS = ("name_source, distributor, city, country, kind, isbn_prefixes, verified, works, listed_works, "
                          "editions, visibility, evidence")
PUBLISHER_LISTED_WORKS = 5   # the publisher directory and Discover list publishers with this many listed works


def _publisher_rows(conn, b_clusters, bid_list, b_counts, b_src, p_agg, p_prefixes, editions, works, aliases, b_ids) -> list:
    """catalog.publisher rows with the profile (RULES.md "Publishers"): clean names (no distributor,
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


def _stage_backed(conn, s: str) -> None:
    """The rule of serving.work_backed on the tables of schema s, as table s.work_backed: the views' own text with
    the schema changed, so there is one definition (sql/002_serving.sql)."""
    for t in ("person", "publisher", "work", "edition", "contribution", "identifier", "subject", "series_entry"):
        conn.execute(f"ANALYZE {s}.{t}")
    # the credit conditions are guessed to leave one work, they leave tens of thousands: a nested loop never ends
    for k, v in (("enable_nestloop", "off"), ("work_mem", "64MB"), ("jit", "off")):
        conn.execute(f"SET LOCAL {k} = '{v}'")
    text = {v: conn.execute("SELECT pg_get_viewdef(to_regclass(%s))", (f"serving.{v}",)).fetchone()[0]
            for v in ("work_author", "work_backed")}
    if not all(text.values()):
        raise RuntimeError("build: serving.work_backed is missing: run `python -m boio_catalog migrate` first")
    for v, kind in (("work_author", "VIEW"), ("work_backed", "TABLE")):
        sql = re.sub(r"\b(?:catalog|serving)\.(?=[a-z_]+)", s + ".", text[v].rstrip().rstrip(";"))
        conn.execute(f"CREATE {kind} {s}.{v} AS {sql}")
    conn.execute(f"CREATE UNIQUE INDEX ON {s}.work_backed (work_id)")
    conn.execute(f"CREATE UNIQUE INDEX ON {s}.series_entry (series_id, work_id)")   # exclude_sets: ON CONFLICT
    conn.execute(f"ANALYZE {s}.work_backed")
    conn.execute("SET LOCAL enable_nestloop = on")


def exclude_unbacked(conn, s: str = "build_stage") -> dict:
    """RULES.md "Backed": a work no second source vouches for (serving.work_backed) is excluded like
    a store bundle: the work, its editions and every row about them leave catalog.*; then people
    with no credit left and publishers with no edition left go too, and series with no book left.
    raw.* keeps the records and key_map the ids, so an entity comes back (same id, same slug) in
    the build after it gets backing. Kept: a work with a visibility override, a claimed person or
    publisher (catalog.owner). Publishers are then recounted: fewer listed works than
    PUBLISHER_LISTED_WORKS → unlisted (claimed and overridden ones stay as they are)."""
    st = _exclude_works(conn, f"""
         WITH bs AS (SELECT DISTINCT se.series_id, se.work_id, se.position FROM {s}.series_entry se
                     JOIN {s}.work_backed b ON b.work_id = se.work_id WHERE se.position IS NOT NULL),
              -- a numbered volume whose series has 2+ backed ones is vouched for by them (D-065)
              ok AS (SELECT se.work_id FROM {s}.series_entry se WHERE se.position IS NOT NULL
                     AND (SELECT count(*) FROM bs WHERE bs.series_id = se.series_id) >= 2)
         SELECT w.id FROM {s}.work w
         WHERE NOT EXISTS (SELECT 1 FROM {s}.work_backed b WHERE b.work_id = w.id)
           AND w.id NOT IN (SELECT work_id FROM ok)
           -- an issue of a magazine that has a page (magazines.py): the list vouches for it
           AND NOT EXISTS (SELECT 1 FROM {s}.series_entry e JOIN {s}.series m ON m.id = e.series_id AND m.kind = 'magazine'
                           WHERE e.work_id = w.id)
           -- a complete set is easy to recognise, one shop is enough (user 2026-12-22)
           AND NOT EXISTS (SELECT 1 FROM {s}.set_bundle b WHERE b.work_id = w.id AND b.first_vol = 1
                           AND (b.last_vol IS NULL OR b.last_vol >= coalesce(b.top_vol, 0)))
           AND NOT EXISTS (SELECT 1 FROM catalog.override o
                           WHERE o.entity_type = 'work' AND o.entity_id = w.id AND o.field = 'visibility')""", s)
    # a series found from titles with one book left links nothing
    st["series of one book"] = conn.execute(f"""
        DELETE FROM {s}.series s WHERE s.source = 'title'
          AND (SELECT count(*) FROM {s}.series_entry e WHERE e.series_id = s.id) < 2
          AND NOT EXISTS (SELECT 1 FROM catalog.override o WHERE o.entity_type = 'series' AND o.entity_id = s.id)""").rowcount
    conn.execute(f"DELETE FROM {s}.series_entry e WHERE NOT EXISTS (SELECT 1 FROM {s}.series s WHERE s.id = e.series_id)")
    return st


def exclude_sets(conn, s: str = "catalog") -> dict:
    """RULES.md "Sets of volumes": volumes sold together (catalog.set_bundle, series.py) leave like a
    store bundle. The row stays: the old page redirects to the series, and an ISBN scan opens it.
    A complete set whose volumes were not backed (exclude_unbacked) is judged again by those left."""
    from .series import WHOLE_SORT
    conn.execute(f"""UPDATE {s}.set_bundle b SET series_id = NULL
                    WHERE series_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM {s}.series s WHERE s.id = b.series_id)""")
    back = []
    for w, a, b, top, sid, listed in conn.execute(f"""
            SELECT b.work_id, b.first_vol, b.last_vol, b.top_vol, b.series_id,
                   ARRAY(SELECT DISTINCT e.sort_key::int FROM {s}.series_entry e
                         WHERE e.series_id = b.series_id AND e.sort_key BETWEEN 1 AND 999 AND e.sort_key = floor(e.sort_key))
            FROM {s}.set_bundle b JOIN {s}.work w ON w.id = b.work_id WHERE b.top_vol IS NOT NULL""").fetchall():
        if keep_set(a, b, set(listed), top):
            back.append(w)
            if sid:
                conn.execute(f"""INSERT INTO {s}.series_entry (series_id, work_id, sort_key, is_collection, source)
                                VALUES (%s, %s, %s, true, 'title') ON CONFLICT DO NOTHING""", (sid, w, WHOLE_SORT + a))
    conn.execute(f"DELETE FROM {s}.set_bundle WHERE work_id = ANY(%s)", (back,))
    conn.execute(f"""UPDATE {s}.set_bundle s SET isbns = ARRAY(SELECT isbn13 FROM {s}.edition e
                    WHERE e.work_id = s.work_id AND isbn13 IS NOT NULL ORDER BY 1)
                    WHERE EXISTS (SELECT 1 FROM {s}.work w WHERE w.id = s.work_id)""")
    return _exclude_works(conn, f"""SELECT s.work_id AS id FROM {s}.set_bundle s JOIN {s}.work w ON w.id = s.work_id
         WHERE NOT EXISTS (SELECT 1 FROM catalog.override o
                           WHERE o.entity_type = 'work' AND o.entity_id = w.id AND o.field = 'visibility')""", s)


def _exclude_works(conn, which: str, s: str = "catalog") -> dict:
    """Take the works a query names out of catalog.*, with everything left empty by it."""
    q = conn.execute
    q("DROP TABLE IF EXISTS x_work, x_ed, x_person, x_pub")
    q(f"CREATE TEMP TABLE x_work ON COMMIT DROP AS {which}")
    q(f"CREATE TEMP TABLE x_ed ON COMMIT DROP AS SELECT e.id FROM {s}.edition e JOIN x_work x ON x.id = e.work_id")
    q("CREATE UNIQUE INDEX ON x_work (id)")
    q("CREATE UNIQUE INDEX ON x_ed (id)")
    st = {"works": q("SELECT count(*) FROM x_work").fetchone()[0], "editions": q("SELECT count(*) FROM x_ed").fetchone()[0]}
    for t in ("contribution", "credit_source", "cover", "offer"):
        q(f"DELETE FROM {s}.{t} t USING x_ed x WHERE t.edition_id = x.id")
    for t, col in (("subject", "work_id"), ("description", "work_id"), ("series_entry", "work_id"),
                   ("work_relation", "work_id"), ("work_relation", "related_work_id")):
        q(f"DELETE FROM {s}.{t} t USING x_work x WHERE t.{col} = x.id")
    q(f"DELETE FROM {s}.work_content t USING x_work x WHERE t.work_id = x.id")
    q(f"UPDATE {s}.work_content t SET contained_work_id = NULL FROM x_work x WHERE t.contained_work_id = x.id")
    for t in ("identifier", "alias", "field_source"):
        q(f"DELETE FROM {s}.{t} t USING x_ed x WHERE t.entity_type = 'edition' AND t.entity_id = x.id")
        q(f"DELETE FROM {s}.{t} t USING x_work x WHERE t.entity_type = 'work' AND t.entity_id = x.id")
    q(f"DELETE FROM {s}.edition t USING x_ed x WHERE t.id = x.id")
    q(f"DELETE FROM {s}.work t USING x_work x WHERE t.id = x.id")
    owned = "EXISTS (SELECT 1 FROM catalog.owner ow WHERE ow.entity_type = '{0}' AND ow.entity_id = t.id)"
    q(f"""CREATE TEMP TABLE x_person ON COMMIT DROP AS SELECT t.id FROM {s}.person t
          WHERE NOT EXISTS (SELECT 1 FROM {s}.contribution c WHERE c.person_id = t.id)
            AND NOT {owned.format('person')}""")
    q(f"""CREATE TEMP TABLE x_pub ON COMMIT DROP AS SELECT t.id FROM {s}.publisher t
          WHERE NOT EXISTS (SELECT 1 FROM {s}.edition e WHERE e.publisher_id = t.id)
            AND NOT {owned.format('publisher')}""")
    for t in ("identifier", "alias", "field_source"):
        q(f"DELETE FROM {s}.{t} t USING x_person x WHERE t.entity_type = 'person' AND t.entity_id = x.id")
        q(f"DELETE FROM {s}.{t} t USING x_pub x WHERE t.entity_type = 'publisher' AND t.entity_id = x.id")
    q(f"DELETE FROM {s}.credit_source t USING x_person x WHERE t.person_id = x.id")
    st["people"] = q(f"DELETE FROM {s}.person t USING x_person x WHERE t.id = x.id").rowcount
    st["publishers"] = q(f"DELETE FROM {s}.publisher t USING x_pub x WHERE t.id = x.id").rowcount
    st["series"] = q(f"""DELETE FROM {s}.series s WHERE NOT EXISTS (SELECT 1 FROM {s}.series_entry e WHERE e.series_id = s.id)
                        AND NOT EXISTS (SELECT 1 FROM catalog.override o WHERE o.entity_type = 'series' AND o.entity_id = s.id)""").rowcount
    down = q(f"""
        WITH c AS (
          SELECT e.publisher_id AS id, count(DISTINCT e.work_id) FILTER (WHERE w.visibility = 'listed') AS listed
          FROM {s}.edition e JOIN {s}.work w ON w.id = e.work_id
          WHERE e.publisher_id IS NOT NULL GROUP BY 1)
        UPDATE {s}.publisher p
        SET listed_works = c.listed,
            visibility = CASE
              WHEN p.verified OR p.kind = 'printer' OR p.visibility <> 'listed' OR c.listed >= %s
                   OR EXISTS (SELECT 1 FROM catalog.override o WHERE o.entity_type = 'publisher'
                              AND o.entity_id = p.id AND o.field = 'visibility') THEN p.visibility
              ELSE 'unlisted' END
        FROM c WHERE c.id = p.id AND p.listed_works IS DISTINCT FROM c.listed
        RETURNING p.visibility""", (PUBLISHER_LISTED_WORKS,)).fetchall()
    st["publishers recounted"] = len(down)
    return st


def refresh_serving(conn) -> None:
    """REFRESH serving.book_search without blocking readers (needs its unique index on work_id,
    002_serving.sql). A never-populated view cannot be refreshed concurrently: plain refresh then."""
    populated = conn.execute(
        "SELECT ispopulated FROM pg_matviews WHERE schemaname = 'serving' AND matviewname = 'book_search'").fetchone()
    conn.commit()
    conn.execute("SET max_parallel_workers_per_gather = 0")  # the container's small /dev/shm
    conn.execute("SET jit = off")   # it compiles for longer than it saves here
    conn.execute("SET work_mem = '64MB'")   # one query at a time: its sorts stay in memory
    conn.execute("REFRESH MATERIALIZED VIEW " + ("CONCURRENTLY " if populated and populated[0] else "")
                 + "serving.book_search")
    conn.commit()
    sw = conn.execute("SELECT ispopulated FROM pg_matviews WHERE schemaname = 'serving' AND matviewname = 'search_word'").fetchone()
    if sw:   # the fuzzy-search dictionary (002_serving.sql), after book_search
        conn.commit()
        conn.execute("REFRESH MATERIALIZED VIEW " + ("CONCURRENTLY " if sw[0] else "") + "serving.search_word")
        conn.commit()
        from .search import refresh_phon
        refresh_phon(conn)   # the words' phonetic keys (serving.search_phon)
    conn.execute("ANALYZE serving.book_search")
    for s in ("max_parallel_workers_per_gather", "jit", "work_mem"):
        conn.execute(f"RESET {s}")
    conn.commit()


def _rokomari_seen_at(conn) -> str | None:
    """Date the Rokomari dataset was scraped (HF lastModified, see sources.rokomari.fetch_meta)."""
    row = conn.execute("SELECT state->>'dataset_last_modified' FROM raw.crawl_state WHERE source = 'rokomari'").fetchone()
    return row[0][:10] if row and row[0] else None


def _contributions(contribs, recredit: set, dropped: set):
    """Contribution rows to write: recredited (edition, person) author credits become translator
    credits, dropped (edition, person, role) credits go, and each (edition, person, role) once
    (rows come edition by edition, so duplicates are checked per edition)."""
    seen, cur = set(), None
    for e, p, r, pos in contribs:
        if e != cur:
            seen, cur = set(), e
        if r == "author" and (e, p) in recredit:
            r = "translator"
        if (e, p, r) in dropped or (p, r) in seen:
            continue
        seen.add((p, r))
        yield e, p, r, pos


def _copy(conn, target: str, rows) -> None:
    with conn.cursor().copy(f"COPY {target} FROM STDIN") as cp:
        for r in rows:
            cp.write_row(r)


OVERRIDABLE = {
    # description: {"text", "source", "url"} (set after DISPLAY_DESCRIPTION_SOURCES picked the shown
    # text; text null = the pipeline's choice); contents: a list of lines (work.extra.contents, and
    # catalog.work_content with source 'owner' via apply_contents, after the series step)
    "work": ("catalog.work", {"title", "title_rom", "subtitle", "orig_lang", "orig_title", "first_year", "series", "series_pos",
                              "visibility", "kind_hint", "kind", "description", "contents"}),
    # publisher_status: a person's verdict on "self-published" (publishers.STATUSES, kept in edition.extra);
    # a publisher_id override marks the status 'manual' (a person chose the publisher)
    "edition": ("catalog.edition", {"title", "title_rom", "subtitle", "pub_year", "pages", "lang", "format",
                                    "edition_stmt", "price_bdt", "work_id", "publisher_id", "publisher_status"}),
    # bio_bn / bio_en: text (bio_source 'author' for an owner's edit, else 'librarian'; empty = the
    # Boi-O summary again); awards / genres: lists of {"bn", "en", "year"} replacing profile's;
    # photo: {"url", "license", …} or null (no photo). RULES.md "Author profiles and AI summaries"
    "person": ("catalog.person", {"name_bn", "name_rom", "born", "died", "wikidata_qid", "bio_bn", "bio_en",
                                  "awards", "genres", "photo"}),
    "publisher": ("catalog.publisher", {"name_bn", "name_en", "kind", "country", "city", "distributor", "website",
                                        "visibility"}),
}


VISIBILITY = {"listed", "unlisted", "hidden"}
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
    src = value.get("source") if value.get("source") in decisions.DESCRIPTION_SOURCES else "librarian"
    url = value.get("url") if isinstance(value.get("url"), str) and value["url"].startswith(("https://", "http://")) else None
    return value["text"].strip(), src, url


def _newest_overrides(conn, where: str = ""):
    return conn.execute(
        f"""SELECT DISTINCT ON (o.entity_type, coalesce(r.new_id, o.entity_id), o.field)
                  o.entity_type, coalesce(r.new_id, o.entity_id), o.field, o.value #>> '{{}}', o.value
           FROM catalog.override o LEFT JOIN catalog.redirect r ON r.old_id = o.entity_id {where}
           ORDER BY o.entity_type, coalesce(r.new_id, o.entity_id), o.field, o.created_at DESC"""
    ).fetchall()


def apply_overrides(conn, schema: str = "catalog") -> int:
    """Human edits (catalog.override, newest per field) onto the tables in `schema` (build applies
    them to its staging tables before the swap)."""
    rows = _newest_overrides(conn)
    with conn.pipeline():   # 30,000 edits, three statements each: sent without waiting for every answer
        return _apply_overrides(conn, schema, rows)


def _apply_overrides(conn, schema: str, rows) -> int:
    n = 0
    for et, eid, fld, val, js in rows:
        table, allowed = OVERRIDABLE.get(et, (None, set()))
        if fld not in allowed or (fld == "visibility" and val not in VISIBILITY) or (fld == "kind" and val not in (
                pubs.KINDS if et == "publisher" else KINDS)) or (fld == "country" and val not in pubs.COUNTRIES):
            continue
        table = table.replace("catalog.", schema + ".", 1)
        if et == "person" and fld in PROFILE_FIELDS:
            conn.execute(f"UPDATE {table} SET profile = jsonb_set(profile, %s, %s::jsonb) WHERE id = %s",
                         ([fld], json.dumps(js, ensure_ascii=False), eid))
        elif et == "person" and fld in ("bio_bn", "bio_en"):
            if not (val or "").strip():
                continue
            src = conn.execute("""SELECT o.source FROM catalog.override o LEFT JOIN catalog.redirect r ON r.old_id = o.entity_id
                                  WHERE o.entity_type = 'person' AND coalesce(r.new_id, o.entity_id) = %s AND o.field = %s
                                  ORDER BY o.created_at DESC LIMIT 1""", (eid, fld)).fetchone()
            by = "author" if src and (src[0] or "").startswith("owner:") else "librarian"
            other = "bio_en" if fld == "bio_bn" else "bio_bn"   # a Boi-O summary in the other language goes
            conn.execute(f"UPDATE {table} SET {fld} = %s, bio_source = %s, "
                         f"{other} = CASE WHEN bio_source = 'boio' THEN NULL ELSE {other} END WHERE id = %s",
                         (val.strip()[:2000], by, eid))
        elif fld == "description":
            d = description_value(js)
            if d is None:
                continue
            conn.execute(f"UPDATE {table} SET description = %s, description_source = %s, description_url = %s "
                         "WHERE id = %s", (*d, eid))
        elif et == "edition" and fld == "publisher_status":
            if val not in pubs.STATUSES:
                continue
            conn.execute(f"UPDATE {table} SET extra = jsonb_set(extra, '{{publisher_status}}', to_jsonb(%s::text)) WHERE id = %s",
                         (val, eid))
        elif fld == "contents":
            lines = contents_lines(js)
            if not lines:
                continue
            conn.execute(f"UPDATE {table} SET extra = jsonb_set(extra, '{{contents}}', %s::jsonb) WHERE id = %s",
                         (json.dumps(lines, ensure_ascii=False), eid))
        else:
            conn.execute(f"UPDATE {table} SET {fld} = %s WHERE id = %s", (val, eid))
            if et == "edition" and fld == "publisher_id":
                conn.execute(f"UPDATE {table} SET extra = jsonb_set(extra, '{{publisher_status}}', '\"manual\"') WHERE id = %s", (eid,))
        conn.execute(f"DELETE FROM {schema}.field_source WHERE entity_type = %s AND entity_id = %s AND field = %s",
                     (et, eid, fld))
        conn.execute(f"INSERT INTO {schema}.field_source (entity_type, entity_id, field, source) "
                     "VALUES (%s, %s, %s, 'manual')", (et, eid, fld))
        n += 1
    return n


def apply_contents(conn, schema: str = "catalog") -> int:
    """contents overrides → `schema`.work_content (source 'owner'), replacing the pipeline's list
    for that work (and its 'contains' links, which number that list). Run after series.write
    rebuilt work_content (series.write calls it). Lines are shown as listed, never linked."""
    n = 0
    for _, wid, _, _, js in _newest_overrides(conn, "WHERE o.entity_type = 'work' AND o.field = 'contents'"):
        lines = contents_lines(js)
        if not lines or not conn.execute(f"SELECT 1 FROM {schema}.work WHERE id = %s", (wid,)).fetchone():
            continue
        conn.execute(f"DELETE FROM {schema}.work_content WHERE work_id = %s", (wid,))
        conn.execute(f"DELETE FROM {schema}.work_relation WHERE work_id = %s AND kind = 'contains'", (wid,))
        with conn.cursor().copy(f"COPY {schema}.work_content (work_id, position, title, source) FROM STDIN") as cp:
            for pos, t in enumerate(lines, 1):
                cp.write_row((wid, pos, t, "owner"))
        n += 1
    return n
