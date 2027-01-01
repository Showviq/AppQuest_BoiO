"""Collections, volumes and series (docs/catalog/series.md).

Computed from what a build has already staged (catalog-shaped tables in `schema`: work, edition,
contribution, person, publisher, alias, field_source) plus raw 'wikipedia_list' / 'wikidata_work'
records, so it runs inside `build` (schema build_stage, before the swap) or on its own against the
live catalog (`python -m boio_catalog series`, schema catalog).

  * catalog.work.kind      single | collection | part, from the title (parse_title), overridable;
                           a volume of a series whose list says it holds several books is a collection;
                           periodical as build decided (work.kind_hint)
  * catalog.bundle         contains_work_ids of a store bundle with an ISBN (bundle_links)
  * catalog.series         one row per series (stable id through key_map 'series', slug 'series')
  * catalog.series_entry   (series, work, position text, sort_key, is_collection)
  * catalog.work_content   a collection's contents in order, as the source lists them; linked to a
                           work only on title_key + same author
  * catalog.work_relation  'contains' (collection → work, detail = position) for linked contents,
                           'part_of' (part → the whole work, detail = position)

Precision first: contents come only from sources that list them (Bangla Wikipedia series lists,
Wikidata "has part"), never from a title. A series needs two members with different positions and
shared author or publisher evidence. Anything ambiguous goes to review.
"""
from __future__ import annotations

import json
import re
import unicodedata
from collections import Counter, defaultdict
from dataclasses import dataclass

from .contents import read_list, wiki_book_list
from .sets import keep_set, line_tag, series_kind, set_lines, stated_count, verdict
from . import magazines
from .text import ENTRY_KINDS, Normalizer, clean, is_bangla, romanize_bn, strip_bundle_marker, title_phon_keys
from .text import title_rom as rom_fold
from .text import title_rom_close

# single | collection | part are works; periodical (a magazine issue) is an entry that is not a work
# (docs/catalog/taking-in.md "What is a catalog entry"): build sets it in work.kind_hint, this step copies it.
KINDS = ("single", "collection", "part", *ENTRY_KINDS)
NUKTA = "়"
_BN_DIGITS = str.maketrans("০১২৩৪৫৬৭৮৯", "0123456789")
_TO_BN = str.maketrans("0123456789", "০১২৩৪৫৬৭৮৯")

# Ordinal / number words (nukta already removed: দ্বিতীয় → দ্বিতীয)
ORD_WORDS = {
    "প্রথম": 1, "দ্বিতীয": 2, "তৃতীয": 3, "চতুর্থ": 4, "পঞ্চম": 5, "ষষ্ঠ": 6, "সপ্তম": 7, "অষ্টম": 8,
    "নবম": 9, "দশম": 10, "একাদশ": 11, "দ্বাদশ": 12,
    "first": 1, "second": 2, "third": 3, "fourth": 4, "fifth": 5, "sixth": 6, "seventh": 7, "eighth": 8,
    "ninth": 9, "tenth": 10, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7,
    "eight": 8, "nine": 9, "ten": 10,
}
_ROMAN = {r: i for i, r in enumerate("i ii iii iv v vi vii viii ix x xi xii xiii xiv xv".split(), 1)}


def _sk(s: str) -> str:
    """Form for Sanskrit ordinals: nukta, hasanta, visarga and joiners dropped."""
    return re.sub("[\u09bc\u09cd\u0983\u200c\u200d]", "", unicodedata.normalize("NFC", s))


# Sanskrit-style ordinals past দশম (11th–99th), as volume numbers are written: একাদশ, ত্রয়োদশ,
# ঊনবিংশ, অষ্টাবিংশ, ঊনচত্বারিংশ, একপঞ্চাশত্তম, ষষ্টিতম … = unit prefix + tens stem + suffix.
_SK_TENS = {"দশ": 10, "বিংশতি": 20, "বিংশ": 20, "ত্রিংশ": 30, "চত্বারিংশ": 40, "পঞ্চাশ": 50,
            "ষষ্টি": 60, "ষষ্ঠি": 60, "সপ্ততি": 70, "অশীতি": 80, "অশিতি": 80, "নবতি": 90}
_SK_UNITS = {"এক": 1, "একা": 1, "দ্বা": 2, "দ্বি": 2, "ত্রয়ো": 3, "ত্রয়স্": 3, "ত্রয়শ্": 3, "ত্রয়": 3,
             "ত্রি": 3, "চতুর্": 4, "চতুস্": 4, "চতুশ্": 4, "চতুঃ": 4, "চতু": 4, "চতুর্থ": 4, "পঞ্চ": 5,
             "ষড়": 6, "ষট্": 6, "ষট": 6, "সপ্ত": 7, "অষ্টা": 8, "অষ্ট": 8, "নব": 9, "ঊন": -1, "উন": -1}
_SK_RE = re.compile("^(?P<u>{})?(?P<t>{})(?:তিতম|ততম|তম|ত|ৎ)?$".format(
    "|".join(sorted({_sk(x) for x in _SK_UNITS}, key=len, reverse=True)),
    "|".join(sorted({_sk(x) for x in _SK_TENS}, key=len, reverse=True))))
_SK_U = {_sk(k): v for k, v in _SK_UNITS.items()}
_SK_T = {_sk(k): v for k, v in _SK_TENS.items()}


def sanskrit_ordinal(word: str | None) -> int | None:
    """'ঊনচত্বারিংশ' → 39, 'একপঞ্চাশত্তম' → 51, 'ত্রয়োদশ' → 13, 'ষোড়শ' → 16, 'ষষ্টিতম' → 60;
    None for anything else (a bare 'দশ' is the number ten, not an ordinal)."""
    w = _sk(word or "")
    if w == _sk("ষোড়শ"):
        return 16
    m = _SK_RE.match(w)
    if not m or w == "দশ":
        return None
    t, u = _SK_T[m.group("t")], m.group("u")
    if u is None:
        return t
    n = t - 1 if _SK_U[u] == -1 else t + _SK_U[u]
    return n if 11 <= n <= 99 else None


# "…-ঊনচত্বারিংশ খণ্ড", "…-একপঞ্চাশত্তম (৫১তম খন্ড)": the word becomes "39তম" before parsing
_SK_WORD = re.compile(r"(?<![ঀ-৿])([ঀ-৿]{3,})(?=\s*(?:খণ্ড|খন্ড|পর্ব|ভাগ)(?![ঀ-৿])"
                      r"|\s*[(\[]\s*\d{1,2}\s*(?:তম|ম|য|র্থ|ষ্ঠ)?\s*(?:খণ্ড|খন্ড))")


def _sanskrit_to_digits(w: str) -> str:
    def sub(m):
        if m.group(1) in ORD_WORDS:
            return m.group(1)
        n = sanskrit_ordinal(m.group(1))
        return f"{n}তম" if n else m.group(1)
    return _SK_WORD.sub(sub, w)
_ORDW = "|".join(sorted(ORD_WORDS, key=len, reverse=True))
_NUM = r"(\d{1,4})"
_SUF = r"(?:\s*(?:ম|য|র্থ|ষ্ঠ|তম|st|nd|rd|th)(?![ঀ-৿a-z]))?"
_N1 = rf"(?:{_NUM}{_SUF}|({_ORDW})(?![ঀ-৿a-z]))"          # 3, ৩য়, তৃতীয়, third
_N1R = rf"(?:{_NUM}{_SUF}|({_ORDW}|[ivx]{{1,4}})(?![ঀ-৿a-z]))"  # + roman, after a part word only
_SEP = r"[\s\-–—:,.(\[]*"
_VOLW = r"(?:ভলিউম|ভলিযম|ভল্যুম|ভলি|volume|vol)\.?"
_PARTW = r"(?P<pw>খণ্ড|খন্ড|পর্ব|ভাগ|পার্ট|part|pt\.)"
# A collection: several works in one book (docs/catalog/series.md). সমগ্র only after another word (সমগ্র বাংলা… is "whole").
COLLECTION_RE = re.compile(
    r"(?<=\S)\s*(?:সমগ্র)|রচনাবলী|রচনাবলি|রচনাসমগ্র|রচনা ?সম্ভার|সংকলন|অমনিবাস|omnibus|box(?:ed)? ?set|বক্স ?সেট"
    r"|complete works|collected (?:works|stories|short stories|poems|novels)|selected (?:works|stories|poems)"
    r"|শ্রেষ্ঠ (?:গল্প|উপন্যাস|কবিতা|রচনা)|(?:গল্প|গদ্য|রচনা|কবিতা|প্রবন্ধ|নাটক|উপন্যাস|ছড়া)\s*-?\s*সংগ্রহ|গল্পগুচ্ছ|এক ?মলাটে|একত্রে|ট্রিলজি|trilogy|set of \d+|\d+ ?(?:টি|খানা) বই"
    r"|\d+[- ]book|কালেকশন|collection\b", re.I)
# Combined volumes in one book: "১ম ও ২য় খন্ড", "(১ ও ২)", "১-৩ খণ্ড", "১০১ ও ১০২", "সকল খণ্ড"
_MULTI = re.compile(rf"{_N1}\s*(?:ও|এবং|&|and|,|-|–|—|থেকে|to)\s*{_N1}|সকল খণ্ড|সব খণ্ড|দুই ?খণ্ড|দুই ?খন্ড")
_YEAR = re.compile(r"^(1[89]\d\d|20\d\d)$")
# A magazine issue ("কম্পিউটার বিচিত্রা - আগস্ট ‘ ১২", "১৬-২২ নভেম্বর"): its numbers are dates, not positions.
_MONTHS = (r"জানুযারি|ফেব্রুযারি|মার্চ|এপ্রিল|জুন|জুলাই|আগস্ট|সেপ্টেম্বর|অক্টোবর|নভেম্বর|ডিসেম্বর"
           r"|january|february|march|april|june|july|august|september|october|november|december")
_ISSUE = re.compile(rf"(?<![ঀ-৿a-z])(?:{_MONTHS})(?![ঀ-৿a-z])|['‘’]\s*\d+\s*$")


def work_text(t: str | None) -> str:
    """Matching form: NFC, nukta dropped (য় = য), Bangla digits → ASCII, lower case, one space."""
    s = unicodedata.normalize("NFC", t or "").replace(NUKTA, "").translate(_BN_DIGITS).lower()
    s = s.replace("‌", "").replace("‍", "")
    return re.sub(r"\s+", " ", s).strip()


def _num(digits: str | None, word: str | None) -> int | None:
    if digits:
        return int(digits)
    if word:
        return ORD_WORDS.get(word) or _ROMAN.get(word)
    return None


def bn_ordinal(n: int) -> str:
    """1 → ১ম, 2 → ২য়, 4 → ৪র্থ, 6 → ৬ষ্ঠ, 11 → ১১তম."""
    suf = {1: "ম", 2: "য়", 3: "য়", 4: "র্থ", 6: "ষ্ঠ"}.get(n, "ম" if n <= 10 else "তম")
    return str(n).translate(_TO_BN) + suf


def _digits(n: str, bangla: bool) -> str:
    return n.translate(_TO_BN) if bangla else n


@dataclass(slots=True)
class TitleInfo:
    kind: str = "single"           # single | collection | part
    base: str | None = None        # the title without the volume / number marker (series name or whole work)
    series: str | None = None      # series name when the title names one ("ফেলুদা সিরিজ ৫")
    marker: str | None = None      # vol | part | series | lead | trail
    position: str | None = None    # display text: "ভলিউম ১২", "৩য় পর্ব", "৪৫২", "১০১–১০২"
    vol_key: str | None = None     # "140/2", "12", "101-102" (ASCII, for matching lists)
    sort_key: float | None = None
    multi: bool = False            # several numbered volumes / books in one


def _strip(s: str) -> str:
    return re.sub(r"^[\s\-–—:,.;|/(\[]+|[\s\-–—:,.;|/(\[]+$", "", s)


def parse_title(title: str | None) -> TitleInfo:
    """Kind, series name and position from a title, e.g.
    'তিন গোয়েন্দা ভলিউম ১২' → base তিন গোয়েন্দা, vol 12; 'শ্রীকান্ত (১ম পর্ব)' → part 1 of শ্রীকান্ত;
    'রবীন্দ্র রচনাবলী - ২৩তম খণ্ড' → collection, volume 23; 'মাসুদ রানা ৪৫২ : কালো কুয়াশা' → series
    মাসুদ রানা #452; 'গ্যাংটকে গন্ডগোল ( ফেলুদা সিরিজ ৫ )' → series ফেলুদা #5. Never says what a
    collection contains."""
    info = TitleInfo()
    if not title:
        return info
    bangla = is_bangla(title)
    w = _sanskrit_to_digits(work_text(title))
    coll = bool(COLLECTION_RE.search(w))
    multi = bool(_MULTI.search(w)) and bool(re.search(rf"{_VOLW}|{_PARTW}|একত্রে|\(\s*\d{{1,3}}\s*(?:ও|,|-)\s*\d{{1,3}}\s*\)", w))

    def done(kind_if_single: str = "single") -> TitleInfo:
        info.multi = multi or info.multi
        info.kind = "collection" if (coll or info.multi) else kind_if_single
        return info

    # 1. volume: "<base> ভলিউম ১২", "ভলিউম-১৪০/২", "৩য় ভলিউম"
    m = (re.match(rf"^(?P<base>.*?){_SEP}{_VOLW}\s*[-–—:.]?\s*(?P<n>\d{{1,4}})(?:\s*/\s*(?P<sub>\d{{1,2}}))?(?![\d])(?P<rest>.*)$", w)
         or re.match(rf"^(?P<base>.*?){_SEP}(?:(?P<n>\d{{1,2}}){_SUF}|(?P<w>{_ORDW}))\s*{_VOLW}(?![ঀ-৿a-z])(?P<rest>.*)$", w))
    if m:
        n = _num(m.group("n"), m.groupdict().get("w"))
        # "7 Volume ... Boxed Set", "(Set of 5 Vols.)": a count of volumes in a set, not volume 7
        if re.search(r"(?<![a-z])(?:set|box|boxed|combo|collection)(?![a-z])|সেট|বক্স|একত্রে", w):
            n = None
        # "বেহেশতী জেওর (২ ভলিউম)", "(2 Volumes)": how many volumes the book has
        if re.search(rf"\(\s*\d{{1,2}}\s*(?:টি\s*)?(?:ভলিউম|ভলিযম|volumes|vols)\.?\s*\)", w):
            n = None
        last = re.match(r"\s*[-–]\s*(\d{1,2})\s*\)?\s*$", m.group("rest"))   # "(ভলিউম ১-১০)": ten volumes
        if n is not None and last and not m.groupdict().get("sub") and n < int(last.group(1)):
            info.base, info.marker, info.multi = _strip(m.group("base")) or None, "vol", True
            info.vol_key, info.sort_key = f"{n}-{last.group(1)}", float(n)
            info.position = ("ভলিউম " if bangla else "Vols. ") + _digits(info.vol_key.replace("-", "–"), bangla)
            return done("part")
        if n is not None and not _YEAR.match(str(n)):
            sub = m.groupdict().get("sub")
            info.base, info.marker = _strip(m.group("base")) or None, "vol"
            info.vol_key = f"{n}/{int(sub)}" if sub else str(n)
            info.sort_key = n + (int(sub) / 100 if sub else 0)
            info.position = ("ভলিউম " if bangla else "Vol. ") + _digits(info.vol_key, bangla)
            return done("part")
    # 2. leading series number: "মাসুদ রানা ৪৫২ : কালো কুয়াশা", "মাসুদ রানা ১০১ ও ১০২: স্বর্গরাজ্য"
    m = re.match(r"^(?P<s>[^\d:]{3,}?)(?:\s+|(?<=সিরিজ)\s*[-–]\s*)(?P<n>\d{1,3})(?:\s*(?:ও|,|-|–|এবং|&)\s*(?P<m>\d{1,3}))?\s*[:：\-–—]\s*(?P<t>[^\d\s].*)$", w)
    if m and not _YEAR.match(m.group("n")) and not _ISSUE.search(w):
        info.series, info.base, info.marker = _strip(m.group("s")), _strip(m.group("t")), "lead"
        a, b = m.group("n"), m.group("m")
        info.vol_key = f"{int(a)}-{int(b)}" if b else str(int(a))
        info.sort_key = float(a)
        info.position = _digits((f"{int(a)}–{int(b)}" if int(b) == int(a) + 1 else f"{int(a)}, {int(b)}") if b else str(int(a)), bangla)
        info.multi = bool(b)
        return done()
    # 2b. several parts in one: "হিমু সমগ্র (১ম ও ২য় খণ্ড)", "১-৩ খণ্ড"
    m = re.match(rf"^(?P<base>.*?){_SEP}(?:(?P<n>\d{{1,2}}){_SUF}|(?P<w>{_ORDW}))\s*(?:খণ্ড\s*|খন্ড\s*)?(?:ও|এবং|,|-|–|থেকে|হতে)\s*"
                 rf"(?:(?P<n2>\d{{1,2}}){_SUF}|(?P<w2>{_ORDW}))[\s)]*(?:পর্যন্ত\s*)?(?:আলাদা\s*)?{_PARTW}(?![ঀ-৿a-z])", w)
    if m and _strip(m.group("base")):
        a1, a2 = _num(m.group("n"), m.group("w")), _num(m.group("n2"), m.group("w2"))
        if a1 is not None and a2 is not None and a1 < a2 < 100:
            pw = {"খন্ড": "খণ্ড", "pt.": "part"}.get(m.group("pw"), m.group("pw"))
            base = re.sub(r"\s*[(\[][^()\[\]]*(?:খণ্ড|খন্ড|পর্ব)\s*[)\]]$", "", m.group("base"))  # "স্বরবিতান (প্রথম খন্ড) - ১-৫ খন্ড"
            info.base, info.marker, info.multi = _strip(base) or _strip(m.group("base")), "part", True
            info.vol_key, info.sort_key = f"{a1}-{a2}", float(a1)
            info.position = (f"{bn_ordinal(a1)}–{bn_ordinal(a2)} {pw}" if bangla else f"{pw.capitalize()}s {a1}–{a2}")
            return done("part")
    # 3. part of one long work: "শ্রীকান্ত ১ম পর্ব", "(দ্বিতীয় খণ্ড)", "খণ্ড ৩", "Part 2"
    m = (re.match(rf"^(?P<base>.*?){_SEP}(?:(?P<n>\d{{1,2}}){_SUF}|(?P<w>{_ORDW})(?![ঀ-৿a-z]))\s*{_PARTW}(?![ঀ-৿a-z])", w)
         or re.match(rf"^(?P<base>.*?){_SEP}(?<![ঀ-৿a-z]){_PARTW}\s*[-–—:.#]?\s*(?:(?P<n>\d{{1,2}})(?!\d){_SUF}|(?P<w>{_ORDW}|[ivx]{{1,4}})(?![ঀ-৿a-z]))", w))
    if m and _strip(m.group("base")):
        n = _num(m.group("n"), m.group("w"))
        # "জাপান কাহিনি (৮ খণ্ড একত্রে)": a count of volumes, not volume 8
        if re.match(r"\s*\)?\s*(?:একত্রে|সেট|set|বক্স|box)", w[m.end():]):
            n = None
        # "বিবিএস অনার্স (পার্ট-৪)": a year of study, not a volume
        if re.search(r"(?:অনার্স|honou?rs|ডিগ্রি|degree|মাস্টার্স|masters|প্রিলিমিনারি|preliminary|ফাইনাল|final|বর্ষ|year)[\s(\-–—:]*$",
                     m.group("base")):
            n = None
        # "রবীন্দ্র-রচনাবলি (৩০ খণ্ড) রেক্সিন বাঁধাই": how many volumes, not volume 30
        if n is not None and stated_count(w):
            n = None
        last = re.match(r"\s*[-–]\s*(\d{1,2})(?!\d)", w[m.end():]) if n is not None else None   # "(খণ্ড১-৪)"
        if last and m.group("pw") in ("খণ্ড", "খন্ড") and n < int(last.group(1)) and re.search(rf"{_PARTW}[\s\-–—:.#]*{n}$", w[:m.end()]):
            info.base, info.marker, info.multi = _strip(m.group("base")), "part", True
            info.vol_key, info.sort_key = f"{n}-{last.group(1)}", float(n)
            info.position = f"{bn_ordinal(n)}–{bn_ordinal(int(last.group(1)))} খণ্ড"
            return done("part")
        if n is not None:
            pw = {"খন্ড": "খণ্ড", "pt.": "part", "পার্ট": "পর্ব"}.get(m.group("pw"), m.group("pw"))
            # "স্বরবিতান-একপঞ্চাশত্তম (৫১তম খন্ড)": the same number written twice
            base = re.sub(rf"[\s\-–—:,]*{n}{_SUF}\s*(?:খণ্ড|খন্ড)?$", "", m.group("base"))
            info.base, info.marker = _strip(base) or _strip(m.group("base")), "part"
            info.vol_key = str(n)
            info.sort_key = float(n)
            info.position = f"{bn_ordinal(n)} {pw}" if bangla else f"{pw.capitalize()} {n}"
            return done("part")
    # 4. named series in parentheses: "( ফেলুদা সিরিজ ৫ )", "(Series -2)", "(মিসির আলি #3)", "- Series 5"
    m = (re.search(r"\(\s*(?P<s>[^()]*?)\s*(?:সিরিজ|series|উপন্যাস|#)\s*[-–—:#]?\s*(?P<n>\d{1,3})\s*(?:[-–—,:]\s*[^()\d]*)?\)", w)
         or re.search(r"[-–—]\s*(?P<s>)series\s*[-–—:#]?\s*(?P<n>\d{1,3})\s*$", w))
    if m:
        info.series = _strip(m.group("s")) or None
        info.base = _strip(re.sub(r"\(\s*\d{4}\s*\)", "", w[:m.start()] + " " + w[m.end():])) or None
        info.marker = "series"
        info.vol_key = str(int(m.group("n")))
        info.sort_key = float(info.vol_key)
        info.position = _digits(info.vol_key, bangla)
        return done()
    # 5. trailing number: "ফেলুদা সমগ্র-২", "মিসির আলি অমনিবাস-১", "দ্য মেমোরিজ অব শার্লক হোমস-২"
    m = re.match(r"^(?P<b>.*?[^\d\s\-–—#(/.,])[\s\-–—#:(]+(?P<n>\d{1,3})(?:\s*/\s*(?P<sub>\d{1,2}))?\s*\)?$", w)
    months = (r"জানুযারি|ফেব্রুযারি|মার্চ|এপ্রিল|মে|জুন|জুলাই|আগস্ট|সেপ্টেম্বর|অক্টোবর|নভেম্বর|ডিসেম্বর"
              r"|january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr"
              r"|jun|jul|aug|sep|sept|oct|nov|dec")
    if m and not re.search(rf"(?:{_ORDW}|সংখ্যা|ক্লাস|class|শ্রেণি|শ্রেণী|পত্র|paper|grade|অধ্যায|chapter|no|নং"
                           rf"|issue|ইস্যু|part|পার্ট|{months}|['‘’`])$", m.group("b")) \
            and not _ISSUE.search(w):   # magazine issues: "আগস্ট ‘ ১২"
        n, sub = int(m.group("n")), m.group("sub")
        info.base, info.marker = _strip(re.sub(r"[\s\-–—:]+(?:book|বুক)$", "", m.group("b"))), "trail"
        if re.search(r"\s:\s|:\s", info.base):     # "মাসুদ রানা : মায়া মন্দির ৪৫১"
            left, right = re.split(r"\s*:\s*", info.base, maxsplit=1)
            if len(left) >= 3 and right:
                info.series, info.base = _strip(left), _strip(right)
        info.vol_key = f"{n}/{int(sub)}" if sub else str(n)
        info.sort_key = n + (int(sub) / 100 if sub else 0)
        info.position = _digits(info.vol_key, bangla)
        return done()
    return done()


def series_tag_base(title: str | None) -> str | None:
    """The book's own title when its title only adds a series tag: 'গ্যাংটকে গন্ডগোল ( ফেলুদা সিরিজ ৫ )'
    → 'গ্যাংটকে গন্ডগোল'; 'মাসুদ রানা ৪৫২ : কালো কুয়াশা' → 'কালো কুয়াশা' (a configured series
    only). None for anything else: an unnamed "(Series 2)", several books, a collection or a volume.
    Build keys such an edition also by this title (docs/catalog/matching.md "Merging works": series tag)."""
    i = parse_title(title)
    if i.kind != "single" or i.multi or not i.base or not i.series:
        return None
    if i.marker == "series":
        return i.base
    if i.marker == "lead" and work_text(i.series) in _CFG_NAMES:
        return i.base
    return None


# ───────────────────────── Wikipedia list pages ─────────────────────────

# series key → display name, romanized name, other spellings of the name in titles, authors and
# publishers (any spelling; matched by catalog.title_key). Members need one of these authors as a
# main author, or one of these publishers.
WIKI_SERIES = {
    "tin_goyenda": {"name": "তিন গোয়েন্দা", "rom": "Tin Goyenda",
                    "aliases": ["কিশোর থ্রিলার তিন গোয়েন্দা", "কিশোর থ্রিলার: তিন গোয়েন্দা", "tin goyenda"],
                    "authors": ["রকিব হাসান", "শামসুদ্দীন নওয়াব", "Rakib Hasan"], "publishers": ["সেবা প্রকাশনী"]},
    "masud_rana": {"name": "মাসুদ রানা", "rom": "Masud Rana", "aliases": ["মাসুদ রানা সিরিজ", "masud rana"],
                   "authors": ["কাজী আনোয়ার হোসেন", "Qazi Anwar Hussain", "Kazi Anwar Hossain"],
                   "publishers": ["সেবা প্রকাশনী"]},
    "feluda": {"name": "ফেলুদা", "rom": "Feluda", "aliases": ["feluda"],
               "authors": ["সত্যজিৎ রায়", "Satyajit Ray", "Satyajit Roy"], "publishers": []},
    "himu": {"name": "হিমু", "rom": "Himu", "aliases": ["himu"],
             "authors": ["হুমায়ূন আহমেদ", "Humayun Ahmed"], "publishers": []},
    "misir_ali": {"name": "মিসির আলি", "rom": "Misir Ali", "aliases": ["মিসির আলী", "misir ali"],
                  "authors": ["হুমায়ূন আহমেদ", "Humayun Ahmed"], "publishers": []},
    "byomkesh": {"name": "ব্যোমকেশ বক্সী", "rom": "Byomkesh Bakshi", "aliases": ["ব্যোমকেশ", "ব্যোমকেশ বক্সি"],
                 "authors": ["শরদিন্দু বন্দ্যোপাধ্যায়", "Sharadindu Bandyopadhyay"], "publishers": []},
    "sherlock": {"name": "শার্লক হোমস", "rom": "Sherlock Holmes", "aliases": ["sherlock holmes", "শার্লক হোমস্"],
                 "authors": ["আর্থার কোনান ডয়েল", "স্যার আর্থার কোনান ডয়েল", "Arthur Conan Doyle",
                             "Sir Arthur Conan Doyle"], "publishers": []},
    # No list page: the English and the Bangla books are one series. books: the spellings of each
    # book's title (with or without a number or "(Series -3)" after it), in reading order.
    "harry_potter": {"name": "Harry Potter", "rom": "Harry Potter", "aliases": ["হ্যারি পটার", "হ্যারি পটার সিরিজ"],
                     "authors": ["J. K. Rowling", "J.K. Rowling", "JK Rowling", "জে. কে. রাওলিং", "জে. কে. রাউলিং", "জে. কে. রোলিং"],
                     "publishers": [], "books": [
                         ["Harry Potter and the Philosopher's Stone", "Harry Potter and the Philosophers Stone",
                          "Harry Potter and the Sorcerer's Stone", "হ্যারি পটার অ্যান্ড দ্য ফিলোসফার্স স্টোন",
                          "হ্যারি পটার এন্ড দি ফিলসফারস স্টোন"],
                         ["Harry Potter and the Chamber of Secrets", "হ্যারি পটার অ্যান্ড দ্য চেম্বার অফ সিক্রেটস",
                          "হ্যারি পটার অ্যান্ড দ্য চেম্বার অব সিক্রেটস"],
                         ["Harry Potter and the Prisoner of Azkaban", "হ্যারি পটার অ্যান্ড দ্য প্রিজনার অব আজকাবান",
                          "হ্যারি পটার অ্যান্ড দ্য প্রিজনার অব আকাবান"],
                         ["Harry Potter and the Goblet of Fire", "হ্যারি পটার অ্যান্ড দ্য গবলেট অব ফায়ার"],
                         ["Harry Potter and the Order of the Phoenix", "হ্যারি পটার অ্যান্ড দ্য অর্ডার অব দ্য ফিনিক্স",
                          "Family Four Pack:Harry Potter and the Order of the Phoenix"],
                         ["Harry Potter and the Half-Blood Prince", "হ্যারি পটার অ্যান্ড দ্য হাফ-ব্লাড প্রিন্স"],
                         ["Harry Potter and the Deathly Hallows", "হ্যারি পটার অ্যান্ড দ্য ডেথলি হ্যালোস"],
                         ["Harry Potter and the Cursed Child", "Harry Potter and the Cursed Child - Parts One and Two",
                          "Harry Potter And The Cursed Child - Parts 1 And 2", "হ্যারি পটার অ্যান্ড দ্য কার্সড চাইল্ড"]]},
    # Characters whose books carry no number: listed by hand, shown without an order of our own.
    "kakababu": {"name": "কাকাবাবু", "rom": "Kakababu", "aliases": ["কাকাবাবু সিরিজ", "সন্তু কাকাবাবু", "সন্তু-কাকাবাবু"],
        "authors": ["সুনীল গঙ্গোপাধ্যায়"], "publishers": [], "unnumbered": True, "books": [
            ["কাকাবাবুর প্রথম অভিযান"], ["ভয়ংকর সুন্দর", "ভয়ংকর সুন্দর (সন্তু কাকাবাবু কমিকস্)"],
            ["সবুজ দ্বীপের রাজা"], ["পাহাড়চূড়ায় আতঙ্ক"], ["ভূপাল রহস্য"], ["খালি জাহাজের রহস্য"], ["মিশর রহস্য"],
            ["কলকাতার জঙ্গলে"], ["নীলমূর্তি রহস্য"],
            ["উল্কা রহস্য", "উল্কা রহস্য (সন্তু আর কাকাবাবু গোয়েন্দা রহস্য)"],
            ["রাজবাড়ির রহস্য", "রাজবাড়ির রহস্য (সন্তু কাকাবাবু 'রহস্য)"], ["বিজয়নগরের হীরে"],
            ["কাকাবাবু ও বজ্রলামা"], ["জঙ্গলের মধ্যে এক হোটেল", "জঙ্গলের মধ্যে এক হোটেল (সন্তু কাকাবাবু)"],
            ["গোলকধাঁধায় কাকাবাবু", "গোলকধাঁধায় কাকাবাবু (সন্ত কাকাবাবু সিরিজ)"],
            ["এবার কাকাবাবুর প্রতিশোধ", "এবার কাকাবাবুর প্রতিশোধ (সন্তু কাকাবাবু সিরিজ)"],
            ["কাকাবাবুর চোখে জল", "কাকাবাবুর চোখে জল (সন্তু কাকাবাবু সিরিজ)"], ["কাকাবাবু হেরে গেলেন?"],
            ["কাকাবাবু বনাম চোরাশিকারি"], ["কাকাবাবু ও চন্দনদস্যু"], ["কাকাবাবু ও জলদস্যু"], ["কাকাবাবু ও মরণফাঁদ"],
            ["কাকাবাবু ও শিশুচোরের দল"], ["কাকাবাবু ও সিন্দুক-রহস্য"], ["কাকাবাবু ও একটি সাদা ঘোড়া"],
            ["কাকাবাবু ও আশ্চর্য দ্বীপ"], ["কাকাবাবু ও ব্ল্যাক প্যান্থার"], ["কাকাবাবু ও ছদ্মবেশী"],
            ["কাকাবাবু আর বাঘের গল্প"], ["আরবদেশে সন্তু কাকাবাবু", "আরবদেশে সন্ত কাকাবাবু"],
            ["সন্তু কোথায়, কাকাবাবু কোথায়"], ["সন্তু ও এক টুকরো চাঁদ"], ["আগুন পাখির রহস্য"], ["জোজো অদৃশ্য"]]},
    "shonku": {"name": "প্রোফেসর শঙ্কু", "rom": "Professor Shonku", "aliases": ["প্রফেসর শঙ্কু", "শঙ্কু"],
        "authors": ["সত্যজিৎ রায়"], "publishers": [], "unnumbered": True, "books": [
            ["প্রোফেসর শঙ্কু"],
            ["প্রোফেসর শঙ্কুর কাণ্ডকারখানা", "প্রফেসর শঙ্কুর কাণ্ডকারখানা", "প্রোঃ শঙ্কুর কান্ডকারখানা"],
            ["সাবাস প্রোফেসর শঙ্কু"], ["মহাসংকটে শঙ্কু"], ["স্বয়ং প্রোফেসর শঙ্কু"],
            ["শঙ্কু একাই ১০০", "শঙ্কু একাই একশো"], ["পুনশ্চ প্রোফেসর শঙ্কু"],
            ["সেলাম প্রোফেসর শঙ্কু", "সেলাম প্রফেসর শঙ্কু!"]]},
    "tenida": {"name": "টেনিদা", "rom": "Tenida", "aliases": ["টেনিদা সিরিজ"],
        "authors": ["নারায়ণ গঙ্গোপাধ্যায়"], "publishers": [], "unnumbered": True, "books": [
            ["চারমূর্তি"], ["চারমূর্তির অভিযান"], ["কম্বল নিরুদ্দেশ"],
            ["ঝাউবাংলোর রহস্য", "ঝাউ বাংলোর রহস্য", "ঝাউ বাংলোর রহস্য (কমিক্স)"], ["টেনিদা আর সিন্ধুঘোটক"],
            ["টেনিদা ও ভূতুড়ে কামরা"]]},
    "ghanada": {"name": "ঘনাদা", "rom": "Ghanada", "aliases": ["ঘনাদা সিরিজ"],
        "authors": ["প্রেমেন্দ্র মিত্র"], "publishers": [], "unnumbered": True, "books": [
            ["ঘনাদার গল্প"], ["অদ্বিতীয় ঘনাদা"], ["আবার ঘনাদা"], ["ঘনাদাকে ভোট দিন"], ["ঘনাদা নিত্য নতুন"],
            ["ঘনাদার জুড়ি নেই"], ["ঘনাদা চতুর্মুখ"], ["দুনিয়ার ঘনাদা"], ["যাঁর নাম ঘনাদা"], ["তেল দেবেন ঘনাদা"],
            ["মঙ্গলগ্রহে ঘনাদা"], ["সূর্য কাঁদলে সোনা"]]},
    "rijuda": {"name": "ঋজুদা", "rom": "Rijuda", "aliases": ["ঋজুদা সিরিজ"],
        "authors": ["বুদ্ধদেব গুহ"], "publishers": [], "unnumbered": True, "books": [
            ["ঋজুদার সঙ্গে জঙ্গলে"], ["ঋজুদার সঙ্গে বক্সার জঙ্গলে এবং"],
            ["ঋজুদার সঙ্গে সুফ্‌কর-এ", "ঋজুদা সঙ্গে সুফ্‌কর-এ"], ["অ্যালবিনো", "ঋজুদার অ্যাডভেঞ্চার অ্যালবিনো"],
            ["ঋজুদার চার কাহিনী"], ["ঋজুদার যুগল অ্যাডভেঞ্চার"], ["দুটি ঋজুদা কাহিনী"]]},
    "shubhro": {"name": "শুভ্র", "rom": "Shubhro", "aliases": ["শুভ্র সিরিজ"],
        "authors": ["হুমায়ূন আহমেদ"], "publishers": [], "unnumbered": True, "books": [
            ["দারুচিনি দ্বীপ"], ["মেঘের ছায়া"], ["রূপালী দ্বীপ"], ["শুভ্র"], ["শুভ্র গেছে বনে"], ["এই শুভ্র! এই"]]},
    # No list page: Tagore's song notations, 66 volumes from Visva-Bharati. Each volume is its own
    # book (its own songs, often its own title: "তাসের দেশ … - স্বরবিতান ১২"), so a volume is a
    # single work in the series, never a part of one long work (distinct_volumes).
    "swarabitan": {"name": "স্বরবিতান", "rom": "Swarabitan", "aliases": ["রবীন্দ্রনাথের স্বরবিতান", "স্বর বিতান", "Swarabitan"],
                   "authors": ["রবীন্দ্রনাথ ঠাকুর", "Rabindranath Tagore"], "publishers": ["বিশ্বভারতী", "বিশ্বভারতী (ভারত)"],
                   "distinct_volumes": True},
}

_CFG_NAMES = {work_text(x) for cfg in WIKI_SERIES.values() for x in [cfg["name"], *cfg["aliases"]]}

_BOOKS_IN_SET = re.compile(r"\bbooks? in one set\b", re.I)

# "<series> সমগ্র / অমনিবাস / ভলিউম / রচনা সমগ্র": a collection of a configured series, listed in
# that series (মিসির আলি অমনিবাস-১ → মিসির আলি, collection "অমনিবাস ১"), never a series of its own.
# value = sort offset, so each kind of collection keeps its own order after the numbered volumes.
SERIES_COLLECTION_WORDS = {"ভলিউম": 0, "অমনিবাস": 1000, "omnibus": 1000, "সমগ্র": 2000, "রচনা সমগ্র": 2000,
                           "রচনাসমগ্র": 2000, "রচনাবলী": 2000, "সংকলন": 3000, "collection": 3000}
_SERIES_COLL = re.compile(r"^(?P<core>.+?)[\s\-–—:]*(?P<cw>রচনা ?সমগ্র|সমগ্র|অমনিবাস|omnibus|রচনাবলী|সংকলন|collection)"
                          r"(?:\s*[(\[][^()\[\]]*[)\]])*$")


def wiki_clean(s: str | None) -> str:
    """Wikitext cell → plain text: refs, templates, links, bold/italic and tags removed."""
    if not s:
        return ""
    s = re.sub(r"<ref[^>]*/>", "", s)
    s = re.sub(r"<ref[^>]*>.*?</ref>", "", s, flags=re.S)
    for _ in range(4):
        s2 = re.sub(r"\{\{[^{}]*\}\}", "", s)
        if s2 == s:
            break
        s = s2
    s = re.sub(r"<br\s*/?>", "\n", s, flags=re.I)
    s = re.sub(r"\[\[(?:[^\[\]|]*\|)?([^\[\]]*)\]\]", r"\1", s)
    s = re.sub(r"'{2,}", "", s)
    s = re.sub(r"<[^>]+>", "", s)
    return s.strip().strip('"').strip()


def wikitables(text: str) -> list[list[list[str]]]:
    """Every {| … |} table → rows of raw cell strings (rowspans expanded, header rows dropped)."""
    tables, cur, row, pending = [], None, None, {}
    attr = re.compile(r'^\s*((?:rowspan|colspan|style|class|align|scope|width)\s*=[^|\[]*)\|(?!\|)(.*)$', re.S)

    def flush():
        nonlocal row
        if row is None or cur is None:
            row = None
            return
        out, i, cells = [], 0, list(row)
        while cells or any(k >= i for k in pending):
            if i in pending:
                left, val = pending[i]
                out.append(val)
                if left <= 1:
                    del pending[i]
                else:
                    pending[i] = (left - 1, val)
            elif cells:
                span, val = cells.pop(0)
                out.append(val)
                if span > 1:
                    pending[i] = (span - 1, val)
            else:
                break
            i += 1
        if any(c.strip() for c in out):
            cur.append(out)
        row = None

    for line in text.splitlines():
        s = line.strip()
        if s.startswith("{|"):
            cur, row, pending = [], None, {}
        elif cur is None:
            continue
        elif s.startswith("|}"):
            flush()
            tables.append(cur)
            cur = None
        elif s.startswith("|-"):
            flush()
            row = []
        elif s.startswith("!"):
            row = None   # header row: skipped
        elif s.startswith("|") and row is not None:
            for part in s[1:].split("||"):
                m = attr.match(part)
                span = 1
                if m:
                    sm = re.search(r'rowspan\s*=\s*"?(\d+)', m.group(1))
                    span = int(sm.group(1)) if sm else 1
                    part = m.group(2)
                row.append((span, part.strip()))
        elif row:
            span, val = row[-1]
            row[-1] = (span, val + "\n" + s)
    return tables


def _story_title(cell: str) -> str:
    """'ফেলুদার গোয়েন্দাগিরি (গল্প)' → 'ফেলুদার গোয়েন্দাগিরি'; drafts / unfinished notes dropped."""
    t = wiki_clean(cell).split("\n")[0]
    t = re.sub(r"\s*\((?:গল্প|উপন্যাস|বড় গল্প|উপন্যাসিকা|প্রথম খসড়া|প্রথম ও দ্বিতীয় খসড়া|অসম্পূর্ণ|novel|story)\)", "", t)
    return clean(t) or ""


def _list_title(line: str) -> str:
    """A '# …' list item → its title: up to a plot note, keeping volume parentheses
    ('সাগর সঙ্গম (প্রথম খণ্ড) (জেমস বন্ড … অবলম্বনে)' → 'সাগর সঙ্গম (প্রথম খণ্ড)')."""
    t = wiki_clean(re.sub(r"^#+\s*", "", line))
    t = re.split(r"কাহিনী সংক্ষেপ|কাহিনি সংক্ষেপ|।|:", t)[0]
    t = re.sub(r"\((?![^()]*(?:খণ্ড|খন্ড|পর্ব))[^()]*\)", "", t)
    t = re.sub(r"\(\s*\d{3,4}(?:[-–]\d{2,4})?\s*\)", "", t.translate(_BN_DIGITS))
    return clean(t.strip(' "“”')) or ""


def own_list(cfg: dict) -> dict:
    """The books WIKI_SERIES itself names (cfg["books"]), shaped as parse_wiki_list gives a page."""
    return {"members": [(None, None, t, None) if cfg.get("unnumbered") else (str(n), float(n), t, None)
                        for n, ts in enumerate(cfg["books"], 1) for t in ts],
            "volumes": {}, "collections": {}, "doubles": {}}


def numbered_once(pl: dict) -> dict[str, float]:
    """Listed title → its number, for titles the list gives one number."""
    times = Counter(t for _, _, t, _ in pl["members"])
    return {t: float(sk) for _, sk, t, _ in pl["members"] if sk is not None and times[t] == 1}


def parse_wiki_list(key: str, text: str) -> dict:
    """One raw 'wikipedia_list' page → {"members": [(pos text, sort_key, title, author|None)],
    "volumes": {vol_key: [(title, author|None)]}, "collections": {title: [(title, author)]},
    "doubles": {number: [(title, author|None)]}}.
    members: the series' own books in order; volumes: numbered omnibus volumes and what each holds;
    doubles: one numbered book of two stories, listed as "২১৩.১" and "২১৩.২";
    collections: named collections (Feluda's গ্রন্থভুক্তি, Sherlock Holmes's story collections)."""
    out = {"members": [], "volumes": {}, "collections": defaultdict(list), "doubles": {}}
    if key == "tin_goyenda":
        tables = wikitables(text)
        rows = tables[0] if tables else []
        halves: dict[int, dict] = defaultdict(dict)
        for r in rows:
            if len(r) < 4:
                continue
            vol = wiki_clean(r[0]).translate(_BN_DIGITS).replace(" ", "")
            title, author, sub = _story_title(r[1]), wiki_clean(r[2]) or None, wiki_clean(r[3]).translate(_BN_DIGITS)
            if not title:
                continue
            if re.fullmatch(r"\d{1,3}(?:/\d)?", vol):
                vk = "/".join(str(int(x)) for x in vol.split("/"))
                out["volumes"].setdefault(vk, []).append((title, author))
            m = re.fullmatch(r"তিন গো[য]?়?েন্দা\s*(\d{1,3}(?:\.\d)?)", sub.replace(NUKTA, ""))
            if m and "." in m.group(1):
                n, half = m.group(1).split(".")
                halves[int(n)][int(half)] = (title, author)
            elif m:
                n = float(m.group(1))
                pos = m.group(1).lstrip("0") or "0"
                out["members"].append((pos.translate(_TO_BN), n, title, author))
        out["doubles"] = {n: [h[1], h[2]] for n, h in sorted(halves.items()) if set(h) == {1, 2}}
    elif key == "masud_rana":
        n = 0
        for line in text.splitlines():
            if line.startswith("# "):
                n += 1
                t = _list_title(line)
                if t:
                    out["members"].append((str(n).translate(_TO_BN), float(n), t, None))
    elif key in ("feluda", "himu", "misir_ali", "byomkesh"):
        tables = wikitables(text)
        if not tables:
            return out
        col = 1 if key == "misir_ali" else 0
        n = 0
        for r in tables[0]:
            if len(r) <= col:
                continue
            t = _story_title(r[col])
            if not t:
                continue
            n += 1
            out["members"].append((str(n).translate(_TO_BN), float(n), t, None))
            if key == "feluda" and len(r) > 2:
                for c in wiki_clean(r[2]).split("\n"):
                    c = clean(re.sub(r",?\s*[০-৯\d]{4}\s*$", "", c.strip()))
                    if c and c not in ("-", "—"):
                        out["collections"][c].append((t, None))
    elif key == "sherlock":
        # canonical order by first publication: the 4 novels and the 5 story collections; each
        # collection's stories are listed under its own sub-heading
        section, ctx, books = None, None, []
        for line in text.splitlines():
            h = re.match(r"^(=+)\s*(.*?)\s*\1\s*$", line)
            if h:
                lvl, name = len(h.group(1)), wiki_clean(h.group(2)).translate(_BN_DIGITS)
                if lvl == 2:
                    section, ctx = name, None
                elif lvl == 3 and section == "ছোট গল্প":
                    ctx = clean(re.sub(r"\s*\([^()]*\)\s*$", "", name).split(" - ")[0])
                else:
                    ctx = None
                continue
            if not line.startswith("# ") or section not in ("উপন্যাস", "ছোট গল্প"):
                continue
            raw = wiki_clean(line[2:]).translate(_BN_DIGITS)
            year = re.search(r"\((\d{4})", raw)
            title = clean(re.sub(r"\s*\([^()]*\)\s*$", "", raw).strip(' "“”')) or ""
            if not title:
                continue
            if ctx:
                out["collections"][ctx].append((title, None))
            else:
                books.append((int(year.group(1)) if year else 9999, title))
        for i, (_, t) in enumerate(sorted(books), 1):
            out["members"].append((str(i).translate(_TO_BN), float(i), t, None))
    out["collections"] = dict(out["collections"])
    return out


def pick_anchor(anchors: Counter, created) -> str:
    """The person or publisher that names a title series' id. One that named it before goes first (the oldest):
    a new credit or a tie must not give the series another id, which would lose its page and its readers' hearts."""
    known = {a: created(a) for a in anchors}
    old = [a for a in anchors if known[a]]
    return min(old, key=lambda a: (known[a], a)) if old else min(anchors, key=lambda a: (-anchors[a], a))


def keys_before(used, key_to_id: dict, merged) -> dict[str, list[str]]:
    """Title series → the keys they had under a person or publisher since merged into the one that names them
    now, so the old id redirects. merged: (old id, new id) pairs. An id another series still uses is left alone."""
    into = {str(o): str(n) for o, n in merged}
    live = {key_to_id[k]: k for k in used if k in key_to_id}
    now = set(used)
    out: dict[str, list[str]] = defaultdict(list)
    for k in sorted(key_to_id):
        head, _, a = k.rpartition("|")
        if not head or a not in into or k in now:
            continue
        seen = set()
        while a in into and a not in seen:
            seen.add(a)
            a = into[a]
        nk = f"{head}|{a}"
        if nk in now and live.get(key_to_id[k], nk) == nk:
            out[nk].append(k)
    return out


# ───────────────────────── compute ─────────────────────────


def _load(conn, s: str):
    works = {str(w): (t, k) for w, t, k in conn.execute(f"SELECT id, title, kind_hint FROM {s}.work")}
    authors: dict[str, list[str]] = defaultdict(list)
    for wid, pid in conn.execute(f"""
        WITH inf AS MATERIALIZED (SELECT entity_id FROM {s}.field_source WHERE entity_type = 'edition'
                                  AND field = 'author' AND source = 'inferred'),   -- series' own guesses
             c AS (SELECT e.work_id, c.person_id, count(DISTINCT e.id) AS n
                   FROM {s}.edition e JOIN {s}.contribution c ON c.edition_id = e.id AND c.role = 'author'
                   WHERE e.id NOT IN (SELECT entity_id FROM inf)
                   GROUP BY 1, 2),
             m AS (SELECT c.*, sum(n) OVER (PARTITION BY work_id) AS tot, max(n) OVER (PARTITION BY work_id) AS top FROM c)
        SELECT work_id, person_id FROM m
        WHERE NOT (n * 2 < tot AND top * 2 > tot) ORDER BY work_id, n DESC, person_id"""):
        authors[str(wid)].append(str(pid))
    pubs: dict[str, set] = defaultdict(set)
    for wid, pid in conn.execute(f"SELECT DISTINCT work_id, publisher_id FROM {s}.edition WHERE publisher_id IS NOT NULL"):
        pubs[str(wid)].add(str(pid))
    pnames: dict[str, set] = defaultdict(set)
    for pid, n in conn.execute(
            f"""SELECT id, name_bn FROM {s}.person WHERE name_bn IS NOT NULL UNION ALL
                SELECT id, name_rom FROM {s}.person WHERE name_rom IS NOT NULL UNION ALL
                SELECT entity_id, text FROM {s}.alias WHERE entity_type = 'person'"""):
        pnames[str(pid)].add(n)
    bnames: dict[str, set] = defaultdict(set)
    for pid, n in conn.execute(
            f"""SELECT id, name_bn FROM {s}.publisher WHERE name_bn IS NOT NULL UNION ALL
                SELECT id, name_en FROM {s}.publisher WHERE name_en IS NOT NULL UNION ALL
                SELECT entity_id, text FROM {s}.alias WHERE entity_type = 'publisher'"""):
        bnames[str(pid)].add(n)
    manual = {str(r[0]) for r in conn.execute(
        f"SELECT entity_id FROM {s}.field_source WHERE entity_type = 'work' AND field = 'kind' AND source = 'manual'")}
    return works, authors, pubs, pnames, bnames, manual


def name_fold(s: str | None) -> str | None:
    """A person or publisher name for comparison: like catalog.title_key's spelling folds
    (ী=ি, ূ=ু, ণ=ন, ষ=স=শ, ঙ=ং, ৎ=ত; nukta, chandrabindu, visarga, hasanta, spaces and punctuation
    ignored), in Python because names are many: শামসুদ্দিন নওয়াব = শামসুদ্দীন নওয়াব."""
    if not s:
        return None
    t = unicodedata.normalize("NFC", s).lower().replace(NUKTA, "")
    t = t.translate(str.maketrans("ীূঈঊণষসঙৎ", "িুইউনশশংত", "ঁঃ্\u200c\u200d"))
    t = re.sub(r"[^0-9a-zঀ-৿]+", "", unicodedata.normalize("NFKD", t) if not is_bangla(t) else t)
    return t or None


_PARENS = re.compile(r"\s*\([^()]*\)\s*")
_RANGE = re.compile(r"(\d{1,3})-(\d{1,3})")


def _bundles(conn, s: str) -> dict:
    if not conn.execute("SELECT to_regclass(%s)", (f"{s}.bundle",)).fetchone()[0]:
        return {}
    return {(a, b, c): (t, list(au or ())) for a, b, c, t, au in
            conn.execute(f"SELECT source, source_id, isbn13, title, authors FROM {s}.bundle")}


def bundle_links(bundle_title: dict, bundle_info: dict, bundle_authors: dict, info: dict, by_title: dict,
                 authors: dict, tkey, entry: set, stats: Counter) -> dict:
    """A store bundle (catalog.bundle) → the works it bundles, in order: {bundle key: [work ids]}.
    Its title, without the store's words (text.strip_bundle_marker), names them:
      * a range of volumes ("মিসির আলি অমনিবাস (১ম-৩য় খণ্ড)", "মিসির আলি সমগ্র ১ম ও ২য় খণ্ড"): each
        number links to the one work titled <base> + that number (any volume marker) by a shared
        author;
      * otherwise, or when no volume is found, the one work titled like the bundle (or its base, or
        the title without parentheses) by a shared author.
    A bundle whose credited authors match no person links nothing; two candidates for one slot
    link nothing (precision first)."""
    vol_index: dict[tuple, list] = defaultdict(list)
    for x, i in info.items():
        if x in entry or i.multi or not i.base or not (i.vol_key or "").isdigit():
            continue
        if i.marker in ("vol", "part", "trail", "lead"):
            k = tkey(i.base)
            if k:
                vol_index[(k, int(i.vol_key))].append(x)
    out = {}
    for w, t in bundle_title.items():
        au = bundle_authors.get(w) or set()
        if not au:
            stats["bundles: no author, not linked"] += 1
            continue

        def one(ws):
            ok = [x for x in dict.fromkeys(ws) if x != w and au & set(authors.get(x, ()))]
            return ok[0] if len(ok) == 1 else None
        bi = bundle_info[w]
        rows = []
        m = _RANGE.fullmatch(bi.vol_key or "") if bi.multi and bi.base else None
        if m and int(m.group(1)) < int(m.group(2)) <= int(m.group(1)) + 60:
            bk = tkey(bi.base)
            for n in range(int(m.group(1)), int(m.group(2)) + 1):
                x = one(vol_index.get((bk, n), ()))
                if x:
                    rows.append(x)
        if not rows:
            for cand in (t, bi.base if bi.multi else None, _PARENS.sub(" ", t)):
                x = one(by_title.get(tkey(cand) or "", ())) if cand else None
                if x:
                    rows.append(x)
                    break
        stats["bundles with linked books" if rows else "bundles: books not found"] += 1
        stats["bundle contains links"] += len(rows)
        out[w] = list(dict.fromkeys(rows))
    return out


WHOLE_SORT = 5000   # the whole work in one listing comes after its volumes and collections


def _set_base(w: str) -> str:
    """The set's name: 'আল মাহমুদ রচনাবলি ১ - ১৩খণ্ড' → 'আল মাহমুদ রচনাবলি' (matching form)."""
    t = re.split(r"[\s\-–—:,]*[(\[]|[\s\-–—:,]+(?:\d|প্রথম|সকল|সব|দুই|বক্স)", w, maxsplit=1)[0]
    return _strip(t) or w


_NAMED_NO = re.compile(r"^[^:()]{4,}?\s*:\s*(\d{1,3})[\s\-–]+[^\d\s]|,?\s*no\.?\s*(\d{1,3})\s*\)?\s*$")


def _named_series(w: str) -> list[str]:
    """Series names a title states without a number (matching form): the words before its first colon or
    spaced dash, and the name in "( কিশোর মুসা রবিন সিরিজ )", "(Fear Street Seniors, No. 9)"."""
    out = []
    m = re.match(r"^([^:()]{4,}?)(?:\s*:\s*|\s+[-–—]\s+)\S", w)
    if m:
        out.append(re.sub(r"\s*(?:সিরিজ|series)$", "", _strip(m.group(1))))
    m = re.search(r"\(\s*([^()]{4,}?)\s*(?:সিরিজ|series|,?\s*no\.?\s*\d+)\s*\)?\s*$", w)
    if m:
        out.append(_strip(m.group(1)))
    return [x for x in out if len(x) >= 4]


def series_fixes(conn) -> list[dict]:
    """Live series_* / same_series decisions, oldest first: [{kind, series, into, work, data}]. series
    and into are natural keys, which survive a merge as the id does not: those stored with the decision
    (data.keys, data.into_keys), else the id's in catalog.key_map. A merged work is followed."""
    rows = conn.execute("""
        SELECT d.kind, d.data, coalesce(r.new_id, d.object_id)::text,
               (SELECT array_agg(k.natural_key ORDER BY k.natural_key) FROM catalog.key_map k
                WHERE k.entity_type = 'series' AND k.id = d.subject_id),
               (SELECT array_agg(k.natural_key ORDER BY k.natural_key) FROM catalog.key_map k
                WHERE k.entity_type = 'series' AND k.id = d.object_id)
        FROM catalog.decision d
        LEFT JOIN catalog.redirect r ON r.entity_type = 'work' AND r.old_id = d.object_id
        WHERE d.revoked_at IS NULL AND (starts_with(d.kind, 'series_') OR d.kind = 'same_series')
        ORDER BY d.id""").fetchall()
    return [{"kind": k, "data": d or {}, "work": w, "series": (d or {}).get("keys") or s or [],
             "into": (d or {}).get("into_keys") or i or []} for k, d, w, s, i in rows]


def held_books(conn, works) -> dict[str, list[tuple[str, str | None]]]:
    """Live `holds` decisions, the newest a collection: {collection: [(title, work or None)]}. Merges are followed; a book that
    is gone, or became the collection itself, keeps its line without a link."""
    into = dict(conn.execute("SELECT old_id::text, new_id::text FROM catalog.redirect WHERE entity_type = 'work'").fetchall())

    def now(i):
        seen = set()
        while i in into and i not in works and i not in seen:
            seen.add(i)
            i = into[i]
        return i
    out = {}
    for c, d in conn.execute("SELECT subject_id::text, data FROM catalog.decision WHERE kind = 'holds' AND revoked_at IS NULL ORDER BY id"):
        c, items = now(c), []
        for x in (d or {}).get("items") or []:
            w = now(x.get("work"))
            items.append((x["title"], w if w in works and w != c else None))
        if c in works and items:
            out[c] = items
    return out


def _patch_dropped_authors(conn, schema: str) -> set:
    """(work, person) of author credits a person removed with a clean.patch (`drop` on a record's
    authors): series author inference must not add them back, as with drop_credit decisions."""
    if not conn.execute("SELECT to_regclass('clean.patch')").fetchone()[0]:
        return set()
    rows = conn.execute(
        f"""SELECT DISTINCT p.value #>> '{{}}', e.work_id::text FROM clean.patch p
            JOIN {schema}.identifier i ON i.entity_type = 'edition'
                 AND i.scheme = CASE p.source WHEN 'rokomari' THEN 'rokomari_id' ELSE p.source END AND i.value = p.source_id
            JOIN {schema}.edition e ON e.id = i.entity_id
            WHERE p.op = 'drop' AND p.field = 'authors' AND p.revoked_at IS NULL""").fetchall()
    if not rows:
        return set()
    from .build import node_name_key
    norm = Normalizer(conn)
    keys = {name: "n:" + k for name, _ in rows if (k := node_name_key(norm, name))}
    pid = dict(conn.execute(
        """SELECT k.natural_key, coalesce(r.new_id, k.id)::text FROM catalog.key_map k
           LEFT JOIN catalog.redirect r ON r.old_id = k.id
           WHERE k.entity_type = 'person' AND k.natural_key = ANY(%s)""", (list(set(keys.values())),)).fetchall())
    return {(w, pid[keys[name]]) for name, w in rows if keys.get(name) in pid}


def edition_info(title: str, info: TitleInfo, edition_titles, tkey) -> tuple[TitleInfo, str]:
    """The series number of a work whose own title has none, from an edition's title: রত্ন দ্বীপ, sold also
    as "সাইমুম সিরিজ ৫৮ : রত্ন দ্বীপ" (a merge keeps the plain title). Only when what is left of the
    edition's title is the work's title ("The 1-Page Marketing Plan" is no #1 of "The"), and only
    when the editions agree on one series and number. → (info, the title it was read from)"""
    if info.marker:
        return info, title
    squash = lambda t: (tkey(t) or "").replace(" ", "")
    own, found = squash(title), {}
    for t in edition_titles:
        i = parse_title(t)
        if i.marker in ("series", "lead") and i.series and i.base and not i.multi and own and squash(i.base) == own:
            found.setdefault((squash(i.series), i.vol_key), (i, t))
    return next(iter(found.values())) if len(found) == 1 else (info, title)


def compute(conn, schema: str = "catalog", series_ids=None, tkey: Normalizer | None = None,
            verbose: bool = False, merged=()) -> dict:
    """Everything part B derives, as rows (nothing written). merged: people and publishers this build merged,
    not in catalog.redirect yet, as (old id, new id). series_ids: a build.Resolver for
    entity 'series' (a fresh one when None); tkey: a catalog.title_key Normalizer whose cache
    already holds the work titles (build passes its own; otherwise it is seeded from
    serving.book_search.title_key)."""
    import time
    from .build import Resolver
    t0 = time.monotonic()
    works, authors, pubs, pnames, bnames, manual = _load(conn, schema)
    resolver = series_ids or Resolver(conn, "series")
    editors: dict[str, list[str]] = defaultdict(list)
    for w, p in conn.execute(f"""SELECT DISTINCT e.work_id::text, c.person_id::text FROM {schema}.edition e
            JOIN {schema}.contribution c ON c.edition_id = e.id AND c.role = 'editor' ORDER BY 1, 2"""):
        editors[w].append(p)
    lists = {d.get("series"): d for _, d in conn.execute(
        "SELECT source_id, data FROM raw.record WHERE source = 'wikipedia_list'") if d.get("series")}
    if tkey is None:
        tkey = Normalizer(conn, "catalog.title_key")
        tkey.cache.update(conn.execute("SELECT built_title, title_key FROM serving.book_search").fetchall())
    info = {w: parse_title(t) for w, (t, _) in works.items()}
    read_from = {w: t for w, (t, _) in works.items()}   # the title each info was read from
    others: dict[str, list[str]] = defaultdict(list)
    for w, t in conn.execute(f"""SELECT DISTINCT e.work_id::text, e.title FROM {schema}.edition e JOIN {schema}.work w ON w.id = e.work_id
                                 WHERE e.title <> w.title AND e.title ~ '[0-9০-৯]' ORDER BY 1, 2"""):
        others[w].append(t)
    for w, ts in others.items():
        if w in info:
            info[w], read_from[w] = edition_info(works[w][0], info[w], ts, tkey)
    wtext = {w: work_text(t) for w, (t, _) in works.items()}
    entry = {w for w, (_, k) in works.items() if k in ENTRY_KINDS}   # not works: no series, no contents
    bundle_rows = _bundles(conn, schema)   # (source, source_id, isbn13) → (title, author names)
    bundle_title = {b: strip_bundle_marker(t) for b, (t, _) in bundle_rows.items()}
    bundle_info = {b: parse_title(t) for b, t in bundle_title.items()}
    parsed_lists = {k: parse_wiki_list(k, d.get("wikitext") or "") for k, d in lists.items() if k in WIKI_SERIES}
    for k, cfg in WIKI_SERIES.items():
        if cfg.get("books"):
            parsed_lists[k] = own_list(cfg)
    prime = [t for t, _ in works.values()]
    prime += [x for i in info.values() for x in (i.base, i.series) if x]
    prime += [*bundle_title.values(), *(_PARENS.sub(" ", t) for t in bundle_title.values()),
              *(i.base for i in bundle_info.values() if i.base)]
    for k, cfg in WIKI_SERIES.items():
        prime += [cfg["name"], *cfg["aliases"]]
    for pl in parsed_lists.values():
        prime += [m[2] for m in pl["members"]] + [t for v in pl["volumes"].values() for t, _ in v]
        prime += list(pl["collections"]) + [t for v in pl["collections"].values() for t, _ in v]
        prime += [t for v in pl["doubles"].values() for t, _ in v]
    tkey.prime(prime)
    if verbose:
        print(f"series: loaded and keyed in {time.monotonic() - t0:.0f}s")
    review: list = []
    unsure_sets: list = []
    stats: Counter = Counter()
    # longest edition and dearest price of each work, and the publisher of most of its editions
    evidence = {str(w): (pg, float(pr) if pr is not None else None) for w, pg, pr in conn.execute(
        f"SELECT work_id, max(pages), max(price_bdt) FROM {schema}.edition GROUP BY 1")}
    main_pub = {str(w): str(p) for w, p in conn.execute(
        f"""SELECT DISTINCT ON (work_id) work_id, publisher_id FROM {schema}.edition WHERE publisher_id IS NOT NULL
            GROUP BY 1, 2 ORDER BY work_id, count(*) DESC, publisher_id""")}

    # person / publisher keys (every spelling, folded)
    pkeys = {p: {name_fold(n) for n in ns} - {None} for p, ns in pnames.items()}
    bkeys = {p: {name_fold(n) for n in ns} - {None} for p, ns in bnames.items()}
    by_title: dict[str, list[str]] = defaultdict(list)
    for w, (t, _) in works.items():
        k = tkey(t)
        if k and w not in entry:
            by_title[k].append(w)

    def author_keys(w: str) -> set:
        return {k for p in authors.get(w, ()) for k in pkeys.get(p, ())}

    def listed_authors(a: str | None) -> frozenset:   # "টিপু কিবরিয়া/শামসুদ্দীন নওয়াব": either name
        return frozenset(k for x in (a or "").split("/") if (k := name_fold(x)))

    def pub_keys(w: str) -> set:
        return {k for p in pubs.get(w, ()) for k in bkeys.get(p, ())}

    cfg_keys = {}
    for key, cfg in WIKI_SERIES.items():
        cfg_keys[key] = ({tkey(x) for x in [cfg["name"], *cfg["aliases"]]} - {None},
                         {name_fold(x) for x in cfg["authors"]} - {None}, {name_fold(x) for x in cfg["publishers"]} - {None})
    name_to_cfg = {k: key for key, (names, _, _) in cfg_keys.items() for k in names}

    def cfg_evidence(key: str, w: str, need_author: bool = False) -> bool:
        _, ak, bk = cfg_keys[key]
        if author_keys(w) & ak:
            return True
        return not need_author and bool(pub_keys(w) & bk)

    kind = {w: (works[w][1] if w in entry else i.kind) for w, i in info.items()}
    for w in entry:
        stats[f"entries: {works[w][1]}"] += 1
    entries: dict[tuple, tuple] = {}     # (series natural key, work) → (position, sort_key, is_collection, source)
    named_before: dict[str, set] = defaultdict(set)   # a title series → the keys its other people would give it
    series_meta: dict[str, tuple] = {}   # natural key → (title, title_rom, source)
    contents: dict[str, list] = {}       # collection work → [(title, author, linked work | None)]
    content_src: dict[str, str] = {}
    content_cfg: dict[str, str] = {}     # collection work → its configured series (WIKI_SERIES key)

    def add_entry(nk: str, w: str, pos: str, sk, coll: bool, src: str) -> None:
        old = entries.get((nk, w))
        if old and old[3] == "wikipedia" and src != "wikipedia":
            return
        entries[(nk, w)] = (pos, sk, coll, src)

    # ── 1. configured series (Wikipedia lists) ──
    for key, cfg in WIKI_SERIES.items():
        nk = "wiki:" + key
        series_meta[nk] = (cfg["name"], cfg["rom"], "wikipedia" if key in parsed_lists and not cfg.get("books") else "title")
    for key, pl in parsed_lists.items():
        nk = "wiki:" + key
        cfg = WIKI_SERIES[key]
        names, ak, _ = cfg_keys[key]
        # members: unique title_key in the list; work by that title (or its series-stripped base)
        # with a configured author
        by_key: dict[str, list] = defaultdict(list)
        for pos, sk, t, a in pl["members"]:
            k = tkey(t)
            if k:
                by_key[k].append((pos, sk, listed_authors(a)))
        prefixes = sorted({work_text(x) for x in [cfg["name"], *cfg["aliases"]]}, key=len, reverse=True)
        tkey.prime([_strip(tt[len(pf):]) for tt in wtext.values() for pf in prefixes if tt.startswith(pf)])
        for w, i in info.items():
            if w in entry:
                continue
            cands = {tkey(works[w][0])}
            if i.base and i.series and i.marker in ("series", "lead", "trail") and tkey(i.series) in names:
                cands.add(tkey(i.base))   # "মাসুদ রানা ৪৫২ : কালো কুয়াশা" → কালো কুয়াশা (never a volume's base)
            if cfg.get("books") and i.base and i.marker in ("series", "trail"):
                cands.add(tkey(i.base))   # "Harry Potter and the Goblet of Fire - 4", "… (Series -2)"
            if i.marker == "vol":
                continue
            tt = wtext[w]
            for pf in prefixes:   # "মাসুদ রানা : অগ্নিশপথ", "মাসুদ রানা সিরিজ বিষনাগিনী"
                if tt.startswith(pf) and len(tt) > len(pf) + 1:
                    cands.add(tkey(re.sub(r"^(?:সিরিজ|series)\s*", "", _strip(tt[len(pf):]))))
                    break
            hits = {k for k in cands if k and k in by_key}
            if not hits:
                continue
            if not cfg_evidence(key, w, need_author=True):
                continue
            if cfg.get("books") and _BOOKS_IN_SET.search(works[w][0]):
                continue                  # "… Chamber of Secrets (Series -2) (7 Book in One Set)"
            # the author the list names, not just any of the series' (রকিব হাসান's own দুর্গ রহস্য is not
            # শামসুদ্দীন নওয়াব's no. 179)
            who = author_keys(w)
            opts = {(pos, sk) for k in hits for pos, sk, need in by_key[k] if not need or need & who}
            if not opts:
                stats[f"{key}: title of a list entry by another author"] += 1
                continue
            if len(opts) != 1:
                stats[f"{key}: title fits several list entries"] += 1
                continue
            pos, sk = next(iter(opts))
            add_entry(nk, w, pos, sk, kind[w] == "collection", "wikipedia")
            stats[f"{key}: members from list"] += 1
        # numbered omnibus volumes (তিন গোয়েন্দা ভলিউম N): match the title's volume number
        for w, i in info.items():
            if i.marker != "vol" or not i.base or tkey(i.base) not in names or i.vol_key not in pl["volumes"] or w in entry:
                continue
            if not cfg_evidence(key, w):
                continue
            kind[w] = "collection"
            add_entry(nk, w, i.position, i.sort_key, True, "wikipedia")
            items = []
            for t, a in pl["volumes"][i.vol_key]:
                items.append((t, a, None))
            contents[w] = items
            content_src[w] = "wikipedia"
            content_cfg[w] = key
            stats[f"{key}: volumes with contents"] += 1
        # named collections (Feluda's গ্রন্থভুক্তি, Holmes story collections): title + configured author
        for ctitle, items in pl["collections"].items():
            # Only collections of this series alone (their title names it: পাহাড়ে ফেলুদা, ফেলুদার
            # সপ্তকাণ্ড), so the list is complete; a mixed anthology (এক ডজন গপ্পো) would show a
            # partial contents list, and a single story's own book (বাদশাহী আংটি) is not a collection.
            if len(items) < 2 or not any(pf in work_text(ctitle) for pf in prefixes):
                stats[f"{key}: list collections skipped (one story or mixed anthology)"] += 1
                continue
            ws = [w for w in by_title.get(tkey(ctitle) or "", ()) if cfg_evidence(key, w, need_author=True)]
            if len(ws) != 1:
                if len(ws) > 1:
                    review.append(("collection_link", f"collection_link:{key}:{tkey(ctitle)}",
                                   {"series": cfg["name"], "title": ctitle, "works": ws[:5],
                                    "rule": "list collection title matches several works by the author"}))
                continue
            w = ws[0]
            kind[w] = "collection"
            contents[w] = [(t, None, None) for t, _ in items]
            content_src[w] = "wikipedia"
            content_cfg[w] = key
            stats[f"{key}: named collections with contents"] += 1

    # ── 2. series from titles ──
    # "তাসের দেশ (স্বরলিপি - সহ) - স্বরবিতান ১২": the number belongs to the configured series
    # named after the last " - "; the book's own title is what comes before it
    for w, i in info.items():
        if i.marker == "trail" and not i.series and i.base and " - " in i.base:
            left, right = i.base.rsplit(" - ", 1)
            if tkey(right) in name_to_cfg and _strip(left):
                i.series, i.base = right, _strip(left)
                stats["series number after ' - <configured series>'"] += 1
    pos_override: dict[str, tuple] = {}   # work → (position, sort_key) as a collection of its series

    def series_coll(name: str | None) -> tuple | None:
        """'মিসির আলি অমনিবাস' → (name key of মিসির আলি, 'অমনিবাস') for configured series only."""
        m = _SERIES_COLL.match(name or "")
        if not m:
            return None
        k = tkey(m.group("core"))
        cw = re.sub(r"\s+", " ", m.group("cw"))
        return (k, cw) if k in name_to_cfg else None
    groups: dict[str, list[str]] = defaultdict(list)    # series name key → works
    for w, i in info.items():
        if works[w][1] == "academic" or w in entry or _BOOKS_IN_SET.search(works[w][0]):
            continue
        name = i.series or (i.base if i.marker in ("vol", "trail", "part") else None)
        if i.marker == "series" and not i.series:
            continue   # "(Series -2)" without a name: grouped by author below
        k = tkey(name) if name else None
        if k and k not in name_to_cfg:
            sc = series_coll(name)
            if sc and kind[w] in ("collection", "part"):
                k, cw = sc
                kind[w] = "collection"
                pos_override[w] = (f"{cw} {i.position}" if i.position else cw,
                                   SERIES_COLLECTION_WORDS.get(cw, 3000) + (i.sort_key or 0))
                stats["collections attached to their configured series"] += 1
        elif not k and kind[w] == "collection":
            # an unnumbered "হিমু সমগ্র", "শার্লক হোমস সমগ্র (সটীক সংস্করণ)"
            sc = series_coll(wtext[w])
            if sc:
                k, cw = sc
                pos_override[w] = (cw, SERIES_COLLECTION_WORDS.get(cw, 3000))
                i.vol_key = "c:" + cw
                stats["collections attached to their configured series"] += 1
        if k and len(k) >= 3:
            groups[k].append(w)
    listed = {w for _, w in entries}   # placed by a list already
    # "(Series -N)" with no name: the series is the common start of the author's titles
    unnamed: dict[str, list[str]] = defaultdict(list)
    for w, i in info.items():
        if i.marker == "series" and not i.series and authors.get(w) and w not in entry and w not in listed \
                and not _BOOKS_IN_SET.search(works[w][0]):
            head = " ".join((i.base or "").split()[:2])   # one odd title ("Family Four Pack:...") must
            unnamed[(authors[w][0], head)].append(w)      # not empty the whole author's prefix
    for _, ws in unnamed.items():
        nums = {info[w].vol_key for w in ws}
        if len(nums) < 2:
            continue
        words = [info[w].base.split() for w in ws if info[w].base]
        pre = []
        for col in zip(*words):
            if len(set(col)) != 1:
                break
            pre.append(col[0])
        while pre and pre[-1] in ("and", "the", "of", "a", "ও", "এবং", "অ্যান্ড", "এন্ড", "এণ্ড", "দ্য", "দি"):
            pre.pop()
        if len(pre) >= 2:
            k = tkey(" ".join(pre))
            for w in ws:
                info[w].series = " ".join(pre)
                groups[k].append(w)
            stats["unnamed '(Series N)' groups named by common prefix"] += 1
    for k, ws in groups.items():
        cfg = name_to_cfg.get(k)
        # components joined by shared main author or shared publisher
        parent = {w: w for w in ws}

        def find(x):
            while parent[x] != x:
                parent[x] = parent[parent[x]]
                x = parent[x]
            return x
        # A configured series is one component (its evidence is checked per work below). Otherwise
        # works join on a shared main author; a work with no author joins on a shared publisher.
        # Publishers never join two authors: "উপন্যাস সমগ্র ২য় খণ্ড" of two writers at one
        # publisher are two series. A volume with no author, or an anthology (3+ authors), also joins
        # on its editor, whom another volume may credit as the author (জনগল্প ৭১, রহস্যলীনা).
        seen_a, seen_p = {}, {}
        people = defaultdict(list)
        for w in ws:
            for p in {*authors.get(w, ()), *editors.get(w, ())}:
                people[p].append(w)
        for w in ws:
            if cfg:
                parent[find(w)] = find(ws[0])
                continue
            for a in authors.get(w, ()):
                if a in seen_a:
                    parent[find(w)] = find(seen_a[a])
                else:
                    seen_a[a] = w
            if not 1 <= len(authors.get(w, ())) <= 2:
                for p in editors.get(w, ()):
                    for x in people[p]:
                        if p in authors.get(x, ())[:1] or not 1 <= len(authors.get(x, ())) <= 2:
                            parent[find(w)] = find(x)
            if not authors.get(w):
                for p in pubs.get(w, ()):
                    if p in seen_p:
                        parent[find(w)] = find(seen_p[p])
                    else:
                        seen_p[p] = w
        comps: dict[str, list] = defaultdict(list)
        for w in ws:
            comps[find(w)].append(w)
        for comp in comps.values():
            if cfg:
                comp = [w for w in comp if cfg_evidence(cfg, w)]
            positions = {info[w].vol_key for w in comp}
            if len(positions) < 2:
                continue
            if cfg:
                nk = "wiki:" + cfg
            else:
                anchors = (Counter(a for w in comp for a in authors.get(w, ())[:1])
                           or Counter(p for w in comp for p in pubs.get(w, ()))
                           or Counter(p for w in comp for p in editors.get(w, ())))
                anchor = pick_anchor(anchors, lambda a: resolver.created.get(resolver.key_to_id.get(f"t:{k}|{a}")))
                nk = f"t:{k}|{anchor}"
                named_before[nk] |= {f"t:{k}|{a}" for a in anchors if a != anchor}
                if nk not in series_meta:
                    names = Counter(clean(info[w].series or info[w].base) for w in comp)
                    spelt = Counter(_display_name(read_from[w], info[w]) for w in comp)
                    # the commonest spelling; a tie goes by the text, so a rebuild never flips the name
                    disp = max(spelt, key=lambda n: (spelt[n], n or ""))
                    series_meta[nk] = (disp or names.most_common(1)[0][0], None, "title")
            distinct = bool(cfg and WIKI_SERIES[cfg].get("distinct_volumes"))
            for w in comp:
                i = info[w]
                if distinct and kind[w] == "part":
                    kind[w] = "single"   # a volume of a set of distinct books (docs/catalog/series.md: part vs volume)
                    stats["volumes of distinct-volume series: single"] += 1
                if w in pos_override:
                    # "<series> অমনিবাস-১": numbered among the series' collections, even where the
                    # list counts it among the books (মিসির আলি's list: অমনিবাস-১ as no. 9)
                    pos, sk = pos_override[w]
                    old = entries.get((nk, w))
                    entries[(nk, w)] = (pos, sk, True, old[3] if old else "title")
                    continue
                add_entry(nk, w, i.position, i.sort_key, kind[w] == "collection", "title")
            stats["series entries from titles"] += len(comp)

    # same book under its plain title: "গ্যাংটকে গন্ডগোল ( ফেলুদা সিরিজ ৫ )" → the work "গ্যাংটকে গণ্ডগোল"
    # by the same main author gets the same position (only for titles that name the series)
    in_series: dict[str, set] = defaultdict(set)
    for (nk, w) in entries:
        in_series[w].add(nk)
    for (nk, w), (pos, sk, coll, src) in list(entries.items()):
        i = info[w]
        if i.marker not in ("series", "lead") or not i.base or i.multi:
            continue
        for t in by_title.get(tkey(i.base) or "", ()):
            if t != w and not in_series[t] and info[t].marker is None and kind[t] == "single" \
                    and set(authors.get(t, ())[:1]) & set(authors.get(w, ())):
                add_entry(nk, t, pos, sk, False, src)
                in_series[t].add(nk)
                stats["series entries: same title without the series tag"] += 1

    # ── 2b'. series set by a person (override work.series / series_pos, applied by build before this
    # step): the work joins the series of that name (an existing series of the same title_key, else a
    # new one) at that number; its other series entries stay. ──
    # Of two spellings with one key ("Boy", "The Boy") the one more books give names the series; unordered it was now one, now the other.
    for w, name, pos in conn.execute(f"""SELECT id::text, series, series_pos FROM {schema}.work WHERE series IS NOT NULL
                                         ORDER BY count(*) OVER (PARTITION BY series) DESC, series, id"""):
        name = clean(name)
        k = tkey(name) if name else None
        if not k or w not in works:
            continue
        nk = next((x for x, m in series_meta.items() if tkey(m[0]) == k), None) or f"o:{k}"
        series_meta.setdefault(nk, (name, None, "manual"))
        n = float(pos) if pos is not None else None
        # a volume is "৩য় খণ্ড"; a story of its own (আশাপূর্ণা দেবীর সুবর্ণলতা) only has a number
        label = ("" if n is None else bn_ordinal(int(n)) + " খণ্ড" if kind[w] != "single" and is_bangla(works[w][0]) and n == int(n) and n > 0
                 else _digits(f"{n:g}", is_bangla(works[w][0])))
        entries[(nk, w)] = (label, n, kind[w] == "collection", "manual")
        stats["series entries from overrides"] += 1

    # ── 2c'. what a book holds, set by a person with the links (decision `holds`; written in 4d): it is a collection ──
    holds = held_books(conn, works)
    for w in holds:
        if w not in entry and w not in manual and kind[w] == "single":
            kind[w] = "collection"
            for (nk, x), e in list(entries.items()):
                if x == w:
                    entries[(nk, x)] = (e[0], e[1], True, *e[3:])

    # ── 2d. volumes sold together (docs/catalog/series.md "Sets of volumes"): never a volume of the series. The
    # complete set stays, as the whole work, unless half its volumes are listed; a part of a set never does. ──
    of_work: dict[str, list] = defaultdict(list)
    for (nk, w) in entries:
        of_work[w].append(nk)
    nums_of: dict[str, set] = defaultdict(set)      # series → its volume numbers, listed one by one
    for (nk, w) in entries:
        if not info[w].multi and (info[w].vol_key or "").isdigit() and verdict(wtext[w], info[w], *evidence.get(w, (None, None)), 0) is None:
            nums_of[nk].add(int(info[w].vol_key))
    nk_by_name: dict[tuple, str] = {}               # (series name key, author) → series
    for (nk, w) in entries:
        for a in authors.get(w, ())[:1]:
            nk_by_name.setdefault((tkey(series_meta[nk][0]), a), nk)
    tkey.prime([_set_base(wtext[w]) for w, k in kind.items() if k in ("collection", "part")])
    set_rows = []      # (work, series natural key | None, title, first, last)
    whole_rows = []    # the same for sets kept: build.exclude_unbacked needs to know them, exclude_sets clears them
    top_of: dict[tuple, int] = defaultdict(int)     # (set name key, author) → the highest volume any title names
    found = []
    for w in works:
        if w in entry or w in manual or not (kind[w] in ("collection", "part") or stated_count(wtext[w])):
            continue
        nk = next(iter(of_work.get(w, ())), None) or next(
            (x for a in authors.get(w, ()) if (x := nk_by_name.get((tkey(_set_base(wtext[w])), a)))), None)
        pages, price = evidence.get(w, (None, None))
        pre = verdict(wtext[w], info[w], pages, price, 0)
        if not pre:
            continue
        a, b = pre[1]
        known = len([n for n in nums_of.get(nk, ()) if n >= a and (b is None or n <= b)]) if nk else 0
        what, _ = verdict(wtext[w], info[w], pages, price, known)
        stats[f"sets: {what}"] += 1
        if what == "unsure":
            unsure_sets.append((w, works[w][0], nk))
        # (an Arabic title before the bracket has no key: its own volumes only)
        for author in authors.get(w, ()) if tkey(_set_base(wtext[w])) else ():
            key = (tkey(_set_base(wtext[w])), author)
            top_of[key] = max(top_of[key], b or 0)
        if what == "set":
            found.append((w, nk, a, b))
    for w, nk, a, b in found:
        kind[w] = "collection"
        listed = nums_of.get(nk, set()) if nk else set()
        top = max([0, *listed, *(top_of[(tkey(_set_base(wtext[w])), x)] for x in authors.get(w, ()) if tkey(_set_base(wtext[w])))])
        if not keep_set(a, b, listed, top):
            set_rows.append((w, nk, works[w][0], a, b, top))
            for x in of_work.get(w, ()):
                entries.pop((x, w), None)
            contents.pop(w, None)
        else:
            stats["sets kept as the whole work"] += 1
            whole_rows.append((w, nk, works[w][0], a, b, top))
            for x in of_work.get(w, ()):
                old = entries[(x, w)]
                entries[(x, w)] = (f"{_digits(str(a), True)}–{_digits(str(b), True)} খণ্ড" if b and is_bangla(works[w][0]) else None,
                                   WHOLE_SORT + a, True, old[3])
    stats["sets removed (no entry)"] = len(set_rows)

    # ── 2e. a book its title puts in a series by the same author, without a number: "সাইমুম সিরিজ-১২:
    # …" found its place above; "আর্টেমিস ফাউল: দ্য টাইম প্যারাডক্স", "… ( কিশোর মুসা রবিন সিরিজ )" get
    # an unnumbered one. Only series of 3+ books, never a set or a collection. ──
    size = Counter(nk for nk, _ in entries)
    placed = {w for _, w in entries} | {r[0] for r in set_rows}
    by_name: dict[str, list] = defaultdict(list)
    for nk in size:
        if size[nk] >= 3:
            for nm in {series_meta[nk][0], *(WIKI_SERIES[nk[5:]]["aliases"] if nk.startswith("wiki:") else ())}:
                by_name[tkey(re.sub(r"\s*(?:সিরিজ|series)$", "", nm, flags=re.I))].append(nk)
    series_authors: dict[str, set] = defaultdict(set)
    for (nk, w) in entries:
        series_authors[nk].update(authors.get(w, ())[:1])
    named = {w: ns for w in works if w not in placed and w not in entry and kind[w] == "single" and works[w][1] != "academic"
             and (ns := _named_series(wtext[w]))}
    tkey.prime([n for ns in named.values() for n in ns])
    numbered: dict[tuple, list] = defaultdict(list)
    for w, ns in named.items():
        hit = {nk for n in ns for nk in by_name.get(tkey(n) or "", ()) if series_authors[nk] & set(authors.get(w, ()))}
        if len(hit) == 1:
            nk = hit.pop()
            m = _NAMED_NO.search(wtext[w])      # "Goosebumps : 27 A Night In …", "(Fear Street, No. 13)"
            n = int(m.group(1) or m.group(2)) if m else 0
            numbered[(nk, n)].append(w)
            entries[(nk, w)] = (None, None, False, "title")
            stats["series entries: named in the title"] += 1
    # its number counts only when one book claims it (Goosebumps has several lines, each from 1)
    taken = {(nk, e[1]) for (nk, _), e in entries.items()}
    for (nk, n), ws in numbered.items():
        if n and len(ws) == 1 and (nk, float(n)) not in taken:
            entries[(nk, ws[0])] = (_digits(str(n), is_bangla(works[ws[0]][0])), float(n), False, "title")
            stats["series entries: number read from the title"] += 1

    # a series left with one book is no series (its other entries were sets)
    size = Counter(nk for nk, _ in entries)
    for (nk, w) in list(entries):
        if size[nk] < 2 and entries[(nk, w)][3] == "title":
            del entries[(nk, w)]
            stats["series dropped: one book left"] += 1

    # ── 2e'. fixes people made on series pages (catalog.decision series_*; app review.ts) ──
    fixes = series_fixes(conn)
    fixed_kind: dict[str, str] = {}
    joined: dict[str, str] = {}   # a merged series' key → the key it went into

    def fixed_key(keys: list[str]) -> str | None:
        """The series a fix means, among the keys its id had: the one that exists now."""
        for k in keys:
            while k in joined:
                k = joined[k]
            if k in series_meta:
                return k
        return None

    for f in fixes:
        nk, w = fixed_key(f["series"]), f["work"]
        if nk is None:
            stats["fixes: series is gone"] += 1
            continue
        if f["kind"] == "same_series":
            into = fixed_key(f["into"])
            if into is None or into == nk:
                stats["fixes: series is gone"] += 1
                continue
            for (x, y) in [k for k in entries if k[0] == nk]:
                e = entries.pop((x, y))
                entries.setdefault((into, y), e)
            joined[nk] = into
        elif f["kind"] == "series_drop":
            entries.pop((nk, w), None)
        elif f["kind"] == "series_add" and w in works and nk in series_meta:
            n = f["data"].get("pos")
            old = entries.get((nk, w))
            pos = (bn_ordinal(int(n)) + " খণ্ড" if kind[w] != "single" and is_bangla(works[w][0]) and float(n).is_integer()
                   else _digits(f"{n:g}", is_bangla(works[w][0]))) if n else (old[0] if old else None)
            entries[(nk, w)] = (pos, float(n) if n else (old[1] if old else None), kind[w] == "collection", "manual")
        elif f["kind"] == "series_name" and nk in series_meta:
            series_meta[nk] = (f["data"]["title"], None, series_meta[nk][2])
        elif f["kind"] == "series_kind":
            fixed_kind[nk] = f["data"]["kind"]
        else:
            continue
        stats[f"fixes: {f['kind']}"] += 1

    # ── 2f. kind of series; each publisher's own set ──
    in_nk: dict[str, list] = defaultdict(list)
    for (nk, w) in entries:
        in_nk[nk].append(w)
    skind: dict[str, str] = {}
    lines: dict[tuple, tuple] = {}
    for nk, ws in in_nk.items():
        cfg = WIKI_SERIES.get(nk[5:]) if nk.startswith("wiki:") else None
        skind[nk] = k = series_kind([(kind[w], (authors.get(w) or [None])[0], entries[(nk, w)][2]) for w in ws],
                                    bool(cfg and cfg.get("distinct_volumes")))
        skind[nk] = k = fixed_kind.get(nk, k)
        stats[f"series kind {k}"] += 1
        if k not in ("set", "parts"):
            continue
        vols = [(w, info[w].vol_key, main_pub.get(w), line_tag(wtext[w])) for w in ws
                if not info[w].multi and (info[w].vol_key or "").isdigit()]
        got = set_lines(vols)
        stats["series with several publishers' sets"] += bool(got)
        for w, ln in got.items():
            lines[(nk, w)] = ln
        for w, v, _, _ in vols:      # "১০" and "১০ম খণ্ড" are one way of saying it
            pos, sk, coll, src = entries[(nk, w)]
            if pos and re.fullmatch(r"[০-৯]+", pos) and w not in pos_override:
                entries[(nk, w)] = (bn_ordinal(int(v)) + " খণ্ড", sk, coll, src)

    # ── 2g. magazines: a page each, their issues inside (magazines.py). Not series of books: none of the above ──
    about: dict[str, dict] = {}
    has_cover = {str(w) for (w,) in conn.execute(
        f"SELECT DISTINCT e.work_id FROM {schema}.edition e JOIN {schema}.cover c ON c.edition_id = e.id")}
    ours = {str(w) for (w,) in conn.execute(f"""SELECT e.work_id FROM {schema}.edition e JOIN {schema}.identifier i
        ON i.entity_type = 'edition' AND i.entity_id = e.id AND i.scheme = 'purok'""")}
    mags = {m["key"]: m for m in magazines.listed()}
    for key, issues in magazines.place({w: (works[w][0], w in has_cover) for w in entry}, ours & entry).items():
        nk = "mag:" + key
        series_meta[nk] = (mags[key]["name"], mags[key].get("name_en"), "manual")
        skind[nk] = "magazine"
        about[nk] = {k: v for k, v in mags[key].items() if k in magazines.ABOUT and v}
        for w, pos, sk in issues:
            entries[(nk, w)] = (pos, sk, False, "title")
        stats["magazines"] += 1
        stats["magazine issues"] += len(issues)

    # ── 2c. series author inference (docs/catalog/series.md): a member with no credited author, whose title
    # contains the series name, gets the author that 3+ other members all credit alone ──
    inferred = []   # (work, person, series natural key)
    dropped = {(str(a), str(b)) for a, b in conn.execute(
        "SELECT coalesce(r.new_id, d.subject_id), d.object_id FROM catalog.decision d "
        "LEFT JOIN catalog.redirect r ON r.old_id = d.subject_id "
        "WHERE d.kind = 'drop_credit' AND d.revoked_at IS NULL")}
    dropped |= _patch_dropped_authors(conn, schema)
    members: dict[str, list] = defaultdict(list)
    for (nk, w) in entries:
        members[nk].append(w)
    for nk, ws in members.items():
        cfg = nk[5:] if nk.startswith("wiki:") else None
        names = cfg_keys[cfg][0] if cfg else {tkey(series_meta[nk][0])} - {None}
        for w in ws:
            if authors.get(w):
                continue
            credited = [authors[x] for x in ws if x != w and authors.get(x)]
            if len(credited) < 3 or any(len(a) != 1 for a in credited) or len({a[0] for a in credited}) != 1:
                continue
            p = credited[0][0]
            tk = tkey(works[w][0]) or ""
            if not any(n and len(n) >= 3 and n in tk for n in names) or (w, p) in dropped:
                continue
            inferred.append((w, p, nk))
    stats["authors inferred from series"] = len(inferred)

    # ── 3. parts → the whole work (same title without the part marker, same main author) ──
    relations = []
    for w, i in info.items():
        if i.marker != "part" or kind[w] != "part" or not i.base:
            continue
        targets = [t for t in by_title.get(tkey(i.base) or "", ())
                   if t != w and info[t].marker is None and set(authors.get(t, ())) & set(authors.get(w, ()))]
        if len(targets) == 1:
            relations.append((w, targets[0], "part_of", i.position))
        elif len(targets) > 1:
            review.append(("part_of", f"part_of:{w}", {"work": w, "title": works[w][0], "candidates": targets[:5],
                                                         "rule": "part title matches several whole works"}))

    # ── 3b. a store's bundle → the books it bundles (docs/catalog/taking-in.md "What is a catalog entry") ──
    p_by_name: dict[str, set] = defaultdict(set)
    for p, ks in pkeys.items():
        for k in ks:
            p_by_name[k].add(p)
    bundle_authors = {b: {p for n in names for p in p_by_name.get(name_fold(n), ())}
                      for b, (_, names) in bundle_rows.items()}
    bundle_contains = bundle_links(bundle_title, bundle_info, bundle_authors, info, by_title, authors, tkey, entry, stats)

    # ── 4. Wikidata P527 has part / P179 series (only in records that carry them) ──
    for qid, d in conn.execute("SELECT source_id, data FROM raw.record WHERE source = 'wikidata_work' "
                               "AND (data ? 'parts' OR data ? 'series')"):
        stats["wikidata records with parts/series"] += 1   # linking needs matched works: see README (gap)

    # ── 4b. contents a library cataloguer typed (Open Library, contents.py): the longest list of a
    # work's editions; a Wikipedia list of the configured series stays ──
    typed: dict[str, list] = {}
    for w, toc in conn.execute(f"""SELECT e.work_id::text, r.data->'table_of_contents' FROM raw.record r
            JOIN {schema}.identifier i ON i.entity_type = 'edition' AND i.scheme = 'ol_edition' AND i.value = r.source_id
            JOIN {schema}.edition e ON e.id = i.entity_id
            WHERE r.source = 'ol_edition' AND r.data ? 'table_of_contents' ORDER BY r.source_id"""):
        items, why = read_list(toc)
        if why:
            stats[f"contents lists not used: {why}"] += 1
        elif w in works and w not in entry and w not in contents and len(items) > len(typed.get(w, ())):
            typed[w] = items
    tkey.prime([t for items in typed.values() for t, _ in items])
    for w, items in typed.items():
        contents[w] = [(t, a, None) for t, a in items]
        content_src[w] = "openlibrary"
    stats["contents lists from library records"] = len(typed)

    # ── 4c. a book's printed contents (Bangla Wikisource) or its article's list (Bangla Wikipedia): only for
    # the one work of that title whose only author the item names; a library's list stays ──
    recs = [d for d, in conn.execute("SELECT data FROM raw.record WHERE source = 'wiki_book_contents' ORDER BY source_id")]
    of_qid: dict[str, list] = defaultdict(list)
    for p, q, *names in conn.execute(f"SELECT id::text, wikidata_qid, name_bn, name_rom FROM {schema}.person WHERE wikidata_qid IS NOT NULL"):
        of_qid[q].append((p, {n for n in names if n}))
    novels = {w for w, in conn.execute(f"""SELECT work_id::text FROM {schema}.subject GROUP BY work_id
              HAVING bool_or(subject ~* 'novel') AND NOT bool_or(subject ~* 'collection|compilation')""")}
    # a poem or a memoir's chapter named like another book of the author is not that book (the poem
    # ছিন্ন পত্র, the letters ছিন্নপত্র): their titles are shown without links
    unlinked = {w for w, in conn.execute(f"SELECT DISTINCT work_id::text FROM {schema}.subject WHERE subject ~* 'poe[mt]|rhyme|music|biograph|memor'")}
    wiki_found: dict[str, tuple] = {}
    for d in recs:
        who = of_qid.get((d.get("authors") or [""])[0], ())
        if len(d.get("authors") or ()) != 1 or not who:
            continue
        items, src, why = wiki_book_list(d, set().union(*(n for _, n in who)))
        if not items:
            stats[f"wiki lists not used: {why}"] += why != "no list"
            continue
        # "(কাব্যগ্রন্থ)" tells articles apart; "(তৃতীয় খণ্ড)" is one volume, never the whole গল্পগুচ্ছ
        names = {re.sub(r"\s*\((?![^)]*(?:খণ্ড|খন্ড|ভাগ|পর্ব)).*?\)\s*$", "", n) for n in (d.get("label_bn"), (d.get("bnwiki") or {}).get("title")) if n}
        hits = {w for n in names for w in by_title.get(tkey(n) or "", ()) if authors.get(w) in [[p] for p, _ in who] and w not in entry}
        if len(hits) != 1:
            stats["wiki lists not used: no single work of that title"] += 1
            continue
        w = hits.pop()
        if w in novels:
            stats["wiki lists not used: a novel's chapters"] += 1
            continue
        # two items of one book (the article, the Wikisource edition): the printed contents win
        if w not in contents and (w not in wiki_found or (src == "wikisource" and wiki_found[w][1] == "wikipedia")):
            wiki_found[w] = (items, src)
    tkey.prime([t for items, _ in wiki_found.values() for t, _ in items])
    for w, (items, src) in wiki_found.items():
        contents[w] = [(t, a, None) for t, a in items]
        content_src[w] = src
    stats["contents lists from Wikipedia and Wikisource"] = len(wiki_found)

    # ── 4d. what a person says a book holds, with the books themselves: before every list above ──
    for w, items in holds.items():
        if w not in entry:
            contents[w], content_src[w] = [(t, None, x) for t, x in items], "manual"
            wiki_found.pop(w, None)
    stats["contents lists set by hand"] = len(holds)

    # ── 5. link contents to works: the book at the story's own number in the series' list, else
    # title_key + the same author ──
    at_number: dict[tuple, list] = defaultdict(list)
    for (nk, w), (_pos, sk, coll, _src) in entries.items():
        if nk.startswith("wiki:") and not coll and sk is not None:
            at_number[(nk[5:], float(sk))].append(w)
    story_book: dict[tuple, str] = {}    # (series key, listed title) → its own book
    for key, pl in parsed_lists.items():
        for t, n in numbered_once(pl).items():
            if len(ws := at_number.get((key, n), ())) == 1:
                story_book[(key, t)] = ws[0]
        for n, items in pl["doubles"].items():     # two stories in one numbered book
            for w in at_number.get((key, float(n)), ()):
                if w not in contents:
                    contents[w] = [(t, a, None) for t, a in items]
                    content_src[w], content_cfg[w] = "wikipedia", key
                    stats[f"{key}: two-in-one books with contents"] += 1
    rows_content, n_linked = [], 0
    for cw, items in contents.items():
        cauth = author_keys(cw)
        series_auth = cauth | (cfg_keys[content_cfg[cw]][1] if cw in content_cfg else set())
        out = []
        for pos, (t, a, linked) in enumerate(items, 1):
            k = tkey(t)
            if linked:
                n_linked += 1
            elif k and len(k) >= 3 and not (cw in wiki_found and cw in unlinked):
                need = ({name_fold(a)} - {None}) if a else cauth
                ws = [x for x in by_title.get(k, ()) if x != cw and kind.get(x) != "collection"]
                ok = [x for x in ws if author_keys(x) & need]
                # "same title, other author" is worth a look only when a candidate shares an author
                # with the collection or its series (a রকিব হাসান single-story edition of a story in
                # a তিন গোয়েন্দা volume credited to শামসুদ্দীন নওয়াব); other writers' books that
                # happen to share a story title (51 of 57 in curation run 12) stay unlinked, as with
                # no candidate
                kin = [x for x in ws if author_keys(x) & series_auth]
                own = story_book.get((content_cfg.get(cw), t))
                if own and own != cw:
                    linked = own
                    n_linked += 1
                elif cw in content_src and k == tkey(works[cw][0]):
                    pass        # a collection named after its story: a work of that name is the collection again
                elif len(ok) == 1:
                    linked = ok[0]
                    n_linked += 1
                elif len(ok) > 1 or (kin and len(k) >= 6 and not ok and len(ws) <= 3):
                    review.append(("contains_link", f"contains_link:{cw}:{pos}", {
                        "collection": cw, "title": t, "candidates": sorted(ok or ws)[:5],
                        "rule": "several works by the author" if ok else "same title, other author"}))
            out.append((cw, pos, t, a, linked, content_src.get(cw, "wikipedia")))
            if linked:
                relations.append((cw, linked, "contains", str(pos)))
        rows_content += out

    # kinds: manual overrides win (apply_overrides already wrote them)
    for w in manual:
        kind.pop(w, None)

    # ── romanized names and search keys (docs/catalog/series.md "Series search") ──
    used = sorted({nk for nk, _ in entries})
    members_of: dict[str, list[str]] = defaultdict(list)
    for (nk, w) in entries:
        members_of[nk].append(w)
    lat = _latin_titles(conn, schema)
    extra: dict[str, tuple] = {}
    n_rom = Counter()
    for nk in used:
        title, rom, src = series_meta[nk]
        spellings: list[str] = []
        if is_bangla(title):
            r, spellings, found = series_rom(title, [r for w in members_of[nk] for r in lat.get(w, ())])
            if not rom:
                rom = r
                n_rom["from member titles" if found else "romanized by rule"] += 1
                series_meta[nk] = (title, rom, src)
            elif r.lower() != rom.lower():
                spellings.append(r)
        cfg = nk[5:] if nk.startswith("wiki:") else None
        names = [title, rom, *(mags[nk[4:]].get("aliases", ()) if nk.startswith("mag:") else ()), *(WIKI_SERIES[cfg]["aliases"] if cfg else ()), *spellings]
        names += [m.group(1) for x in list(names) if x and (m := _SERIES_WORD.match(x))]   # "সাইমুম সিরিজ" → সাইমুম
        names = list(dict.fromkeys(x for x in names if x))
        phon = list(dict.fromkeys(k for x in names for k in title_phon_keys(x, min_len=SERIES_PHON_MIN)))
        extra[nk] = (names, phon)
    for k, v in n_rom.items():
        stats[f"series title_rom {k}"] = v

    # ── ids ──
    # a merged series' id redirects to the one it went into: its links, hearts and reviews follow
    into_keys: dict[str, list[str]] = defaultdict(list)
    for k in joined:
        end = k
        while end in joined:
            end = joined[end]
        into_keys[end].append(k)
    # an id the series had under another of its people redirects to the one it keeps
    taken = {*used, *joined}
    for k, others in named_before.items():
        while k in joined:
            k = joined[k]
        into_keys[k] += sorted(o for o in others if o in resolver.key_to_id and o not in taken)
    known = conn.execute("SELECT old_id, new_id FROM catalog.redirect WHERE entity_type IN ('person', 'publisher')").fetchall()
    for k, old in keys_before(used, resolver.key_to_id, [*known, *merged]).items():
        into_keys[k] += [o for o in old if o not in taken and o not in into_keys[k]]
    keep = {str(resolver.key_to_id[nk]) for nk in into_keys if nk in resolver.key_to_id}
    ids = dict(zip(used, resolver.resolve([[nk, *into_keys.get(nk, ())] for nk in used], prefer=keep)))
    series_rows = [(ids[nk], *series_meta[nk], *extra[nk], skind[nk],
                    json.dumps(about[nk], ensure_ascii=False) if nk in about else None) for nk in used]
    entry_rows = [(ids[nk], w, pos, sk, coll, src, *lines.get((nk, w), (None, None)))
                  for (nk, w), (pos, sk, coll, src) in entries.items()]
    set_works = [(w, ids.get(fixed_key([nk]) if nk else None), t, a, b, top) for w, nk, t, a, b, top in set_rows + whole_rows]
    stats["series"] = len(series_rows)
    stats["series entries"] = len(entry_rows)
    stats["collections with contents"] = len(contents)
    stats["content items"] = len(rows_content)
    stats["content items linked"] = n_linked
    stats["part_of"] = sum(1 for r in relations if r[2] == "part_of")
    for k in KINDS:
        stats[f"kind {k}"] = sum(1 for v in kind.values() if v == k)
    return {"kind": {w: k for w, k in kind.items() if k != "single"}, "relations": relations, "series": series_rows,
            "entries": entry_rows, "contents": rows_content, "review": review, "stats": dict(stats),
            "inferred_authors": [(w, p, ids[nk]) for w, p, nk in inferred], "bundle_contains": bundle_contains,
            "sets": set_works, "unsure_sets": unsure_sets, "resolver": resolver, "info": info}


# Series search (docs/catalog/series.md "Series search"): a phonetic key shorter than this is never compared
# (হিমু = "hm" would equal many names); the folded name (catalog.series_fold) still matches.
SERIES_PHON_MIN = 4
_SERIES_WORD = re.compile(r"^(.+?)[\s\-–—:]*(?:সিরিজ|series)$", re.I)


def _latin_titles(conn, s: str) -> dict[str, set]:
    """work → its Latin spellings: the work's title_rom and its editions' (registry, Open Library)."""
    out: dict[str, set] = defaultdict(set)
    for w, r in conn.execute(f"""SELECT id, title_rom FROM {s}.work WHERE title_rom IS NOT NULL UNION
                                SELECT work_id, title_rom FROM {s}.edition WHERE title_rom IS NOT NULL"""):
        if r and not is_bangla(r):
            out[str(w)].add(r)
    return out


def _cap(s: str) -> str:
    """'misir ali', 'MISIR ALI' → 'Misir Ali'; mixed case kept as written."""
    return " ".join(w[:1].upper() + w[1:].lower() for w in s.split()) if s == s.lower() or s == s.upper() else s


def latin_spellings(name: str, titles: list[str]) -> list[tuple[str, int]]:
    """How members' Latin titles spell a Bangla series name, most common first, with their vote
    counts: in each title the run of words (as many as the name, ±1) whose folded spelling is
    closest to the name's (text.title_rom_close, exact first). "Misir Ali Dosh", "Amii Misir Ali"
    → [("Misir Ali", 2)]. Each title votes once."""
    from difflib import SequenceMatcher
    n = len(re.findall(r"[ঀ-৿A-Za-z0-9]+", name))
    target = rom_fold(name)
    if len(target) < 3 or not n:
        return []
    votes: Counter = Counter()
    shown: dict[str, Counter] = defaultdict(Counter)
    for t in titles:
        words = re.findall(r"[A-Za-z][A-Za-z']*", unicodedata.normalize("NFKD", t))
        best, best_r = None, 0.0
        for k in (n, n - 1, n + 1):
            for i in range(len(words) - k + 1) if k >= 1 else ():
                w = " ".join(words[i:i + k])
                f = rom_fold(w)
                r = 1.0 if f == target else SequenceMatcher(None, f, target).ratio() if len(target) >= 4 else 0
                if r >= 0.85 and r > best_r:
                    best, best_r = w, r
        if best:
            votes[best.lower()] += 1
            shown[best.lower()][best] += 1
    # a tie goes by the text, never by the order the rows came in: a rebuild must not flip the name
    return [(_cap(min(shown[k], key=lambda x: (-shown[k][x], x))), v)
            for k, v in sorted(votes.items(), key=lambda kv: (-kv[1], str(kv[0])))]


def series_rom(title: str, titles: list[str]) -> tuple[str, list[str], bool]:
    """(romanized name, other Latin spellings seen 2+ times, whether member titles gave it).
    A trailing সিরিজ is spelled "Series" (সাইমুম সিরিজ → Saimum Series)."""
    m = _SERIES_WORD.match(title)
    core = m.group(1) if m else title
    sp = latin_spellings(core, titles)
    rom = sp[0][0] if sp else _cap(romanize_bn(core))
    others = [x for x, v in sp[1:4] if v >= 2]
    if m:
        rom, others = f"{rom} Series", [*others, rom]
    return rom, others, bool(sp)


def _display_name(title: str, i: TitleInfo) -> str | None:
    """The series name as the title spells it (original script, digits and nukta kept)."""
    name = i.series or i.base
    if not name:
        return None
    t = unicodedata.normalize("NFC", title)
    # find the name's words at the start of the original title (case-insensitive, nukta-insensitive)
    plain = work_text(t)
    j = plain.find(name)
    if j < 0:
        return clean(name)
    # map plain index back to the original: walk both strings
    out, pi = [], 0
    for ch in t:
        if pi >= j + len(name):
            break
        c = work_text(ch)
        if pi >= j:
            out.append(ch)
        pi += len(c) if c else (1 if ch == " " else 0)
    return clean("".join(out)) or clean(name)


SERIES_TABLES = {
    "series": "id, title, title_rom, source, names, phon, kind, about",
    "series_entry": "series_id, work_id, position, sort_key, is_collection, source, set_publisher_id, set_tag",
    "work_content": "work_id, position, title, author, contained_work_id, source",
}


def write(conn, res: dict, schema: str = "catalog") -> None:
    """Replace part B rows in `schema` (no commit). In build: the staging schema. Contents set by
    people (override 'contents') then replace the source's list (build.apply_contents)."""
    from .build import _copy, apply_contents
    from .db import SQL_DIR
    # columns and functions this step writes (idempotent; also run by `migrate`)
    conn.execute((SQL_DIR / "004_series.sql").read_text(encoding="utf-8"))
    if schema != "catalog":
        conn.execute(f"ALTER TABLE {schema}.series ADD COLUMN IF NOT EXISTS names text[], "
                     "ADD COLUMN IF NOT EXISTS phon text[], ADD COLUMN IF NOT EXISTS search text, ADD COLUMN IF NOT EXISTS kind text, "
                     "ADD COLUMN IF NOT EXISTS about jsonb")
        conn.execute(f"ALTER TABLE {schema}.series_entry ADD COLUMN IF NOT EXISTS set_publisher_id uuid, "
                     "ADD COLUMN IF NOT EXISTS set_tag text")
    conn.execute(f"DELETE FROM {schema}.work_relation WHERE kind IN ('contains', 'part_of')")
    for t in SERIES_TABLES:
        conn.execute(f"DELETE FROM {schema}.{t}")
    _copy(conn, f"{schema}.series ({SERIES_TABLES['series']})", res["series"])
    # search names folded like the app's query (catalog.series_fold, sql/004_series.sql)
    conn.execute(f"""UPDATE {schema}.series SET names = ARRAY(SELECT DISTINCT f FROM unnest(names) x,
                     catalog.series_fold(x) f WHERE length(f) >= 2)""")
    conn.execute(f"UPDATE {schema}.series SET search = array_to_string(names, ' ')")
    _copy(conn, f"{schema}.series_entry ({SERIES_TABLES['series_entry']})", res["entries"])
    # a build finds every set again, in its own schema; on the live catalog (`series`) the sets that left stay known
    conn.execute(f"DELETE FROM {schema}.set_bundle WHERE work_id = ANY(%s::uuid[])", ([r[0] for r in res["sets"]],))
    _copy(conn, f"{schema}.set_bundle (work_id, series_id, title, first_vol, last_vol, top_vol)", res["sets"])
    _copy(conn, f"{schema}.work_content ({SERIES_TABLES['work_content']})", res["contents"])
    _copy(conn, f"{schema}.work_relation (work_id, related_work_id, kind, detail)",
          list({(a, b, k): (a, b, k, d) for a, b, k, d in res["relations"]}.values()))
    conn.execute("CREATE TEMP TABLE _kind (id uuid, kind text) ON COMMIT DROP")
    _copy(conn, "_kind", list(res["kind"].items()))
    manual = f"""NOT EXISTS (SELECT 1 FROM {schema}.field_source f WHERE f.entity_type = 'work'
                 AND f.entity_id = w.id AND f.field = 'kind' AND f.source = 'manual')"""
    conn.execute(f"UPDATE {schema}.work w SET kind = 'single' WHERE kind <> 'single' AND {manual}")
    conn.execute(f"UPDATE {schema}.work w SET kind = k.kind FROM _kind k WHERE k.id = w.id AND {manual}")
    conn.execute("DROP TABLE _kind")
    # inferred author credits (marked field_source 'inferred', source_id 'series:<id>'): replaced
    # every run, on every edition of the work that credits no author
    conn.execute(f"""DELETE FROM {schema}.contribution c USING {schema}.field_source f
                     WHERE f.entity_type = 'edition' AND f.entity_id = c.edition_id AND f.field = 'author'
                       AND f.source = 'inferred' AND c.role = 'author'""")
    conn.execute(f"DELETE FROM {schema}.field_source WHERE entity_type = 'edition' AND field = 'author' AND source = 'inferred'")
    n_inf = 0
    for w, p, sid in res.get("inferred_authors", ()):
        cur = conn.execute(
            f"""INSERT INTO {schema}.contribution (edition_id, person_id, role, position)
                SELECT e.id, %s, 'author', 0 FROM {schema}.edition e
                WHERE e.work_id = %s AND NOT EXISTS (SELECT 1 FROM {schema}.contribution c
                                                     WHERE c.edition_id = e.id AND c.role = 'author')
                ON CONFLICT DO NOTHING RETURNING edition_id""", (p, w))
        eids = [r[0] for r in cur.fetchall()]
        for eid in eids:
            conn.execute(f"INSERT INTO {schema}.field_source (entity_type, entity_id, field, source, source_id) "
                         "VALUES ('edition', %s, 'author', 'inferred', %s) ON CONFLICT DO NOTHING", (eid, f"series:{sid}"))
        n_inf += len(eids)
    res["stats"]["editions with an inferred author"] = n_inf
    res["stats"]["contents from overrides"] = apply_contents(conn, schema)
    if res.get("bundle_contains"):
        conn.execute(f"UPDATE {schema}.bundle SET contains_work_ids = '{{}}'")
        conn.execute("CREATE TEMP TABLE _bc (source text, source_id text, isbn13 text, ids uuid[]) ON COMMIT DROP")
        _copy(conn, "_bc", [(*k, v) for k, v in res["bundle_contains"].items() if v])
        conn.execute(f"""UPDATE {schema}.bundle b SET contains_work_ids = c.ids FROM _bc c
                         WHERE (b.source, b.source_id, b.isbn13) = (c.source, c.source_id, c.isbn13)""")
        conn.execute("DROP TABLE _bc")


def run(conn, dry: bool = False, verbose: bool = True) -> dict:
    """`python -m boio_catalog series`: recompute part B on the live catalog and swap it in."""
    res = compute(conn, verbose=verbose)
    if verbose:
        for k, v in sorted(res["stats"].items()):
            print(f"series: {k:55} {v:>8,}")
    conn.rollback()
    if dry:
        return res
    with conn.transaction():
        conn.execute("SET LOCAL lock_timeout = '10s'")
        res["resolver"].flush(conn)
        write(conn, res, "catalog")
        conn.execute("DELETE FROM catalog.review_queue WHERE status = 'open' AND kind IN ('contains_link', 'collection_link', 'part_of') "
                     "AND NOT (dedupe_key = ANY(%s))", ([k for _, k, _ in res["review"]],))
        from .build import exclude_sets
        gone = exclude_sets(conn)
        for kind, key, payload in res["review"]:
            conn.execute("INSERT INTO catalog.review_queue (kind, dedupe_key, payload) VALUES (%s, %s, %s) "
                         "ON CONFLICT (dedupe_key) DO NOTHING", (kind, key, json.dumps(payload, ensure_ascii=False)))
    if gone["works"]:
        from .search import refresh_serving
        refresh_serving(conn)
    if verbose:
        print(f"series: written; sets of volumes excluded {gone}")
    return res
