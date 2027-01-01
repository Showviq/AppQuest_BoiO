"""Volumes sold together, and how a series is laid out (docs/catalog/series.md "Sets of volumes", "Kinds of series").

"রবীন্দ্র-রচনাবলি (১-৩০খণ্ড)" is 30 books in one listing, not a book; "বেহেশতী জেওর (১-১১ খণ্ড একত্রে)" is one
book. The title cannot tell them apart ("রচনাবলী (২৫ খন্ড একত্রে)" is 9,733 pages), so a person
decides; what is here only reads how many volumes a title says it has. Pure functions.
"""
from __future__ import annotations

import re

_VOL = r"(?:খণ্ড|খন্ড)"
_AGES = re.compile(r"\d\s*(?:years?|yrs?|বছর)", re.I)     # "Box Set (9 - 16 Years)"
_STORIES = re.compile(r"[^\d:(]{3,}\d{1,3}(?:\s*(?:,|ও)\s*\d{1,3})+\s*:")   # "মাসুদ রানা ১২৬, ১২৭ ও ১২৮ : সংকেত"
_ALL = re.compile(rf"(?:সকল|সব|সমস্ত) {_VOL}")
# How many volumes, not which one: "(৩০ খণ্ড)", "(২ খন্ড, বক্স সেট)", "(২৫ খণ্ডে সমাপ্ত)", "১০ খণ্ড একত্রে".
# "(১ খণ্ড)" is volume 1; a number with its ordinal ("৩০তম খণ্ড") is always a volume.
COUNT_RE = re.compile(rf"\(\s*(?P<a>\d{{1,2}})\s*(?:টি\s*)?{_VOL}\s*[,)]|(?<!\d)(?P<b>\d{{1,2}})\s*{_VOL}ে সমাপ্ত"
                      rf"|(?<!\d)(?P<c>\d{{1,2}})\s*{_VOL}\s*(?:একত্রে|সেট)")
# "বঙ্কিম রচনাবলি - ১০ খণ্ড": volume 10 or ten volumes; only the price or the pages tell
_BARE = re.compile(rf"[^\d\s\-–][\s\-–]+(?P<n>\d{{1,2}})\s*{_VOL}(?![ঀ-৿])")
_LOOSE = re.compile(r"\(\s*(?P<a>\d{1,2})\s*(?:-|–|ও|,)\s*(?P<b>\d{1,2})(?!\d)[^()]*\)")
_RANGE = re.compile(r"(\d{1,3})-(\d{1,3})")


def stated_count(w: str) -> int | None:
    """'রবীন্দ্র-রচনাবলি (৩০ খণ্ড) রেক্সিন বাঁধাই' → 30 (matching form in, series_titles.work_text)."""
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
