"""Series and volumes as titles and Wikipedia lists say them. docs/catalog/series.md."""
from __future__ import annotations

import re
import unicodedata
from collections import defaultdict
from dataclasses import dataclass

from .sets import stated_count
from .text import clean, is_bangla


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


# Series search (docs/catalog/series.md "Series search"): a phonetic key shorter than this is never compared
# (হিমু = "hm" would equal many names); the folded name (catalog.series_fold) still matches.
SERIES_PHON_MIN = 4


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
