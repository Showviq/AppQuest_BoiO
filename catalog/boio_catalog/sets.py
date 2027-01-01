"""Volumes sold together, and how a series is laid out (docs/catalog/series.md "Sets of volumes", "Kinds of series").

"রবীন্দ্র-রচনাবলি (১-৩০খণ্ড)" is 30 books in one listing, not a book; "বেহেশতী জেওর (১-১১ খণ্ড একত্রে)" is one
book. The title cannot tell them apart ("রচনাবলী (২৫ খন্ড একত্রে)" is 9,733 pages), so the verdict also
reads the page count, the price and which numbered volumes the catalog lists. Pure functions: series.py
gathers the evidence and applies the verdict.
"""
from __future__ import annotations

import re
from collections import Counter

_VOL = r"(?:খণ্ড|খন্ড)"
_TOGETHER = re.compile(r"একত্রে|এক ?মলাটে|(?<![ঀ-৿])অখণ্ড")
_AGES = re.compile(r"\d\s*(?:years?|yrs?|বছর)", re.I)     # "Box Set (9 - 16 Years)"
_STORIES = re.compile(r"[^\d:(]{3,}\d{1,3}(?:\s*(?:,|ও)\s*\d{1,3})+\s*:")   # "মাসুদ রানা ১২৬, ১২৭ ও ১২৮ : সংকেত"
# the title itself says separate books: "(১-৭ খণ্ড সেট)", "বক্সসেট", "আলাদা খণ্ড"
_SEPARATE = re.compile(r"সেট(?![ঀ-৿])|(?<![a-z])(?:box(?:ed)? ?set|set)(?![a-z])|আলাদা " + _VOL)
_ALL = re.compile(rf"(?:সকল|সব|সমস্ত) {_VOL}")
# How many volumes, not which one: "(৩০ খণ্ড)", "(২ খন্ড, বক্স সেট)", "(২৫ খণ্ডে সমাপ্ত)", "১০ খণ্ড একত্রে".
# "(১ খণ্ড)" is volume 1; a number with its ordinal ("৩০তম খণ্ড") is always a volume.
COUNT_RE = re.compile(rf"\(\s*(?P<a>\d{{1,2}})\s*(?:টি\s*)?{_VOL}\s*[,)]|(?<!\d)(?P<b>\d{{1,2}})\s*{_VOL}ে সমাপ্ত"
                      rf"|(?<!\d)(?P<c>\d{{1,2}})\s*{_VOL}\s*(?:একত্রে|সেট)")
# "বঙ্কিম রচনাবলি - ১০ খণ্ড": volume 10 or ten volumes; only the price or the pages tell
_BARE = re.compile(rf"[^\d\s\-–][\s\-–]+(?P<n>\d{{1,2}})\s*{_VOL}(?![ঀ-৿])")
_LOOSE = re.compile(r"\(\s*(?P<a>\d{1,2})\s*(?:-|–|ও|,)\s*(?P<b>\d{1,2})(?!\d)[^()]*\)")
_RANGE = re.compile(r"(\d{1,3})-(\d{1,3})")

SET_PAGES = 2000        # no single binding in the catalog has more (longest read: ঢাকার ইতিহাস, 1,680)
SET_PAGES_LOOSE = 1000  # 3+ volumes and no "একত্রে"
SET_PRICE = 2400        # taka; one volume of a collected works costs 300–1,500
BOOK_PRICE = 400        # cheaper than this is one thin book ("রাহে আমল (১-২খন্ড)", 220 taka)


def stated_count(w: str) -> int | None:
    """'রবীন্দ্র-রচনাবলি (৩০ খণ্ড) রেক্সিন বাঁধাই' → 30 (matching form in, series.work_text)."""
    m = COUNT_RE.search(w)
    n = int(m.group("a") or m.group("b") or m.group("c")) if m else 0
    return n if n >= 2 else None


def span(w: str, info) -> tuple[int, int | None, str] | None:
    """The volumes a title covers: (first, last or None when not said, 'sure' | 'bare' | 'loose')."""
    if info.marker == "lead" or _STORIES.match(w):
        return None         # "মাসুদ রানা ১০১ ও ১০২": two stories in one book
    m = _RANGE.fullmatch(info.vol_key or "") if info.multi else None
    if m and int(m.group(1)) < int(m.group(2)):
        a, b = int(m.group(1)), int(m.group(2))
        while a > 1 and re.search(rf"(?<!\d){a - 1}(?:ম|য়|য|র্থ)?\s*,\s*{a}(?!\d)", w):
            a -= 1          # "(১ম, ২য়, ৩য় খণ্ড)" names every volume; the title's range is its last two
        return a, b, "sure"
    if n := stated_count(w):
        return 1, n, "sure"
    if _ALL.search(w):
        return 1, None, "sure"
    m = _LOOSE.search(w)
    if m and int(m.group("a")) < int(m.group("b")) and not info.vol_key and not _AGES.search(m.group()):
        return int(m.group("a")), int(m.group("b")), "loose"
    m = _BARE.search(w)
    if m and int(m.group("n")) >= 2:
        return 1, int(m.group("n")), "bare"
    return None


def verdict(w: str, info, pages: int | None, price: float | None, known: int) -> tuple[str, tuple] | None:
    """('set' | 'book' | 'unsure', (first, last)) for a title that covers several volumes, else None.
    known: how many volumes of that range the catalog lists one by one."""
    s = span(w, info)
    if not s:
        return None
    a, b, how = s
    pages, price = pages or 0, price or 0
    n = b - a + 1 if b else 0
    together = bool(_TOGETHER.search(w))
    if how == "bare":       # volume N, unless it is too long or too dear to be one volume
        return ("set", (a, b)) if pages >= SET_PAGES - 200 or price >= SET_PRICE else None
    if pages >= SET_PAGES:
        return "set", (a, b)
    if _SEPARATE.search(w):
        return "set", (a, b)
    if how == "loose":      # "(১-২০)" may count anything: only the page count or "সেট" speak
        return None
    if together:
        return "book", (a, b)
    if pages >= SET_PAGES_LOOSE and n >= 3:
        return "set", (a, b)
    if pages:
        return "book", (a, b)
    if 0 < price < BOOK_PRICE:
        return "book", (a, b)
    if price >= SET_PRICE or known >= 2:
        return "set", (a, b)
    return ("unsure" if n >= 3 else "book"), (a, b)


def keep_set(first: int, last: int | None, listed: set[int], top: int) -> bool:
    """Does a set of volumes get an entry? The complete set does, as the whole work, unless its volumes
    are there to read one by one (half of them or more). A part of a set ("১১-২০ খণ্ড", or ১-৫ of ten) is a
    shop's bundle: never. listed: the volume numbers the catalog lists; top: the highest volume
    known of this name and author, in any title."""
    if first > 1 or (last is not None and last < top):
        return False
    if last is None:
        return len(listed) < 2
    return 2 * len([n for n in listed if n <= last]) < last


# ───────────────────────── kinds of series ─────────────────────────

SERIES_KINDS = ("story", "set", "parts", "list")


def series_kind(members: list[tuple[str, str | None, bool]], distinct_volumes: bool = False) -> str:
    """story: books in reading order (হিমু) · set: numbered volumes of collected works (রবীন্দ্র-রচনাবলি) ·
    parts: one long work in volumes (শ্রীকান্ত) · list: a publisher's or a theme's series, no one author.
    members: (work kind, main author, counted among the collections)."""
    if distinct_volumes:
        return "set"
    n = Counter("collection" if c else k for k, _, c in members)
    total = sum(n.values())
    authors = Counter(a for _, a, _ in members if a)
    if total >= 4 and len(authors) >= 3 and authors.most_common(1)[0][1] * 2 < sum(authors.values()):
        return "list"
    if n["single"] * 3 >= total:
        return "story"
    return "set" if n["collection"] >= n["part"] else "parts"


_LINE_TAG = re.compile(r"\((কালানুক্রমিক|সুলভ(?: সংস্করণ)?)\)|(?<![ঀ-৿])(সুলভ সংস্করণ)")


def line_tag(w: str) -> str:
    """A second arrangement of a set by the same publisher: 'রবীন্দ্র-রচনাবলী : ১ম খন্ড (কালানুক্রমিক)'."""
    m = _LINE_TAG.search(w)
    return (m.group(1) or m.group(2)) if m else ""


def set_lines(vols: list[tuple[str, str, str | None, str]]) -> dict[str, tuple[str | None, str]]:
    """Which publisher's set each volume is in: {work: (publisher, tag)}, empty when the series has one
    set. Volume 5 of ঐতিহ্য's রবীন্দ্র-রচনাবলি is not volume 5 of বিশ্বভারতী's. vols: (work, volume number,
    publisher, tag). Split only when two publishers (or arrangements) both number the same volume and
    hold 2+ volumes; else the volumes are one set whose publisher changed."""
    held: dict[tuple, set] = {}
    for _, num, pub, tag in vols:
        if pub:
            held.setdefault((pub, tag), set()).add(num)
    big = [nums for nums in held.values() if len(nums) >= 2]
    if not any(x & y for i, x in enumerate(big) for y in big[i + 1:]):
        return {}
    return {w: (pub, tag) for w, _, pub, tag in vols}


def fill_sets(vols: list[tuple[str, float | None, str | None, str | None]]) -> dict[str, str]:
    """The publisher whose set each volume of one series is in, where none is stated: {work: publisher}. Once the same number
    is held by two publishers, the volumes are not one row: আনন্দ's কাকাবাবু সমগ্র ১ is not অর্ঘ্য's. One volume is enough to
    show it. vols: (work, number, the book's publisher, the set's stated publisher)."""
    by: dict[float, set] = {}
    for _, n, pub, own in vols:
        if n is not None and (own or pub):
            by.setdefault(n, set()).add(own or pub)
    if not any(own for *_, own in vols) and not any(len(p) > 1 for p in by.values()):
        return {}
    return {w: pub for w, _, pub, own in vols if pub and not own}
