"""Magazines (docs/catalog/taking-in.md "Magazines", D-076): one page per magazine, its issues inside.

A magazine is a catalog.series row of kind 'magazine'; its issues are the works of kind 'periodical'. Which
magazines have a page is a list people keep (magazines.json, each with the sources it was read from), never
guessed from titles: a shop files calendars, exam digests and trade papers beside them. An issue of any other
magazine stays out of the catalog (docs/catalog/taking-in.md "Backed").
"""
from __future__ import annotations

import json
import re
import unicodedata
from functools import lru_cache
from pathlib import Path

LIST = Path(__file__).with_name("magazines.json")
ABOUT = ("publisher", "editor", "founded", "ended", "frequency", "url")   # shown on the page (catalog.series.about)
MIN_SHOP_ISSUES = 6     # from the shops' and libraries' records alone (user, 2026-12-22); purok issues have no minimum

_BN = str.maketrans("০১২৩৪৫৬৭৮৯", "0123456789")
_TO_BN = str.maketrans("0123456789", "০১২৩৪৫৬৭৮৯")


def _n(s: str) -> str:
    return unicodedata.normalize("NFC", s)


# month → (number, spellings); the first spelling is the one shown
_MONTHS = [["জানুয়ারি", "জানুয়ারী", "জানুয়রি", "জানূয়ারী", "january", "jan"], ["ফেব্রুয়ারি", "ফেব্রুয়ারী", "ফেব্রয়ারি", "ফেব্রুয়রি", "ফ্রেব্রুয়ারি", "february", "feb"],
           ["মার্চ", "march"], ["এপ্রিল", "april"], ["মে", "may"], ["জুন", "june"], ["জুলাই", "july"],
           ["আগস্ট", "আগষ্ট", "অগস্ট", "august"], ["সেপ্টেম্বর", "সেপ্টেম্ব", "september"], ["অক্টোবর", "আক্টোবর", "october"],
           ["নভেম্বর", "নভেম্ভর", "নভেস্বর", "november"], ["ডিসেম্বর", "ডিসিম্বর", "december"]]
_BN_MONTHS = [["বৈশাখ"], ["জ্যৈষ্ঠ", "জৈষ্ঠ্য", "জ্যৈষ্ঠ্য"], ["আষাঢ়"], ["শ্রাবণ"], ["ভাদ্র"], ["আশ্বিন"], ["কার্তিক"], ["অগ্রহায়ণ"],
              ["পৌষ"], ["মাঘ"], ["ফাল্গুন"], ["চৈত্র"]]
_MONTH = {_n(w): (i, _n(ws[0])) for ms in (_MONTHS, [[]] * 12 + _BN_MONTHS) for i, ws in enumerate(ms, 1) for w in ws}  # 13+ Bangla
_MW = "|".join(sorted(map(re.escape, _MONTH), key=len, reverse=True))
_E = r"(?![ঀ-৿a-z])"
_Q = r"[\s,:;.\-–—()'‘’`]*"
_DATE = re.compile(rf"(?:(?P<d>\d{{1,2}})\s*(?:[-–]\s*(?P<d2>\d{{1,2}})\s*)?)?(?P<m>{_MW}){_E}"
                   rf"(?:\s*[-–/]\s*(?P<m2>{_MW}){_E})?(?:{_Q}(?:সংখ্যা|ঈদ\s*সংখ্যা|বিশেষ\s*সংখ্যা))?{_Q}(?P<y>\d{{4}}|\d{{2}})?(?!\d)")
_YEAR = re.compile(r"(?<!\d)(1[34]\d\d|19\d\d|20[0-3]\d)(?!\d)")
_ORD = {"প্রথম": 1, "দ্বিতীয়": 2, "তৃতীয়": 3, "চতুর্থ": 4, "পঞ্চম": 5, "ষষ্ঠ": 6, "সপ্তম": 7, "অষ্টম": 8, "নবম": 9, "দশম": 10,
        "একাদশ": 11, "দ্বাদশ": 12, "ত্রয়োদশ": 13, "চতুর্দশ": 14, "পঞ্চদশ": 15}
_ORD = {_n(k): v for k, v in _ORD.items()}
_NUM = rf"(?:(\d{{1,3}})\s*(?:ম|{_n('য়')}|র্থ|ষ্ঠ|তম)?|({'|'.join(_ORD)}))"
_VOL = (re.compile(rf"{_NUM}\s*বর্ষ"), re.compile(r"বর্ষ\s*[-–:]?\s*(\d{1,3})()"))
_ISS = (re.compile(rf"{_NUM}\s*সংখ্যা"), re.compile(r"সংখ্যা\s*[-–:]?\s*(\d{1,3})()(?!\d)"))
_SPECIAL = re.compile("|".join(map(_n, ("ঈদ", "পুজো", "পূজা", "পূজাবার্ষিকী", "শারদীয়", "শারদীয়া", "বর্ষশুরু", "নববর্ষ", "বিশেষ সংখ্যা"))))


def _num(ps, t: str) -> int | None:
    for p in ps:
        if m := p.search(t):
            return int(m[1]) if m[1] else _ORD[m[2]]
    return None


def issue(title: str) -> tuple[str | None, int | None]:
    """What an issue's title says after the magazine's name → (position as shown, sort key), oldest first:
    '- ৫ জুন ‘ ১৩' → ('৫ জুন ২০১৩', 20130605); 'আষাঢ় ১৪২০' → ('আষাঢ় ১৪২০', 20130600);
    '৭ম বর্ষ তৃতীয় সংখ্যা' → ('৭ম বর্ষ, ৩য় সংখ্যা', 7003). Nothing readable → (None, None)."""
    from .series import bn_ordinal
    t = re.sub(r"\s+", " ", _n(title).translate(_BN).lower())
    vol, num = _num(_VOL, t), _num(_ISS, t)
    numbered = f"{bn_ordinal(vol)} বর্ষ, {bn_ordinal(num)} সংখ্যা" if vol and num else None
    for m in _DATE.finditer(t):
        y = m["y"] or next(iter(_YEAR.findall(t)), None)
        if not y:
            continue
        y, (mo, name) = int(y), _MONTH[m["m"]]
        if y < 100:
            y += 2000
        shown = name + (f"–{_MONTH[m['m2']][1]}" if m["m2"] else "") + f" {y}"
        d, d2 = int(m["d"] or 0), int(m["d2"] or 0)
        if d > 31 or d2 > 31:
            d = d2 = 0
        if d:
            shown = (f"{d}–{d2} " if d2 else f"{d} ") + shown
        if mo > 12:                 # a Bangla month starts mid-month: বৈশাখ ১৪২০ = April 2013
            if y > 1700:            # "বৈশাখ ২০১৮"
                g, gm = y, mo - 12 + 3
            else:
                g, gm = y + 593, mo - 12 + 3
            if gm > 12:
                g, gm = g + 1, gm - 12
            return shown.translate(_TO_BN), g * 10000 + gm * 100 + d
        if y < 1700:
            continue
        return shown.translate(_TO_BN), y * 10000 + mo * 100 + d
    if numbered:
        return numbered, vol * 1000 + num
    if m := _YEAR.search(t):
        y = int(m[1])
        g = (y + 593 if y < 1700 else y) * 10000
        if num:                 # "নবপর্যায় ৭৯তম সংখ্যা, ২০১৯"
            return f"{bn_ordinal(num)} সংখ্যা, {y}".translate(_TO_BN), g + min(num, 99)
        own = re.sub(r"\s+", " ", re.sub(r"[()\[\]:;,|‘’'\"–—-]", " ", t)).strip()     # "ঈদ ফ্যাশন ২০১২"
        return (own if _SPECIAL.search(t) and len(own) <= 40 else str(y)).translate(_TO_BN), g
    if num:
        return f"{bn_ordinal(num)} সংখ্যা", num
    if m := re.fullmatch(r"\W*(\d{1,3})\W*", t):      # "উন্মাদ ২৮৮"
        return f"{bn_ordinal(int(m[1]))} সংখ্যা", int(m[1])
    return None, None


def _key(s: str) -> str:
    return re.sub(r"[^0-9a-zঀ-৿]+", "", _n(s).lower().replace("়", "").replace("ন্ঠ", "ণ্ঠ"))


@lru_cache(maxsize=1)
def listed() -> list[dict]:
    return json.loads(LIST.read_text(encoding="utf-8")) if LIST.exists() else []


_PERIOD = re.compile("^(?:মাসিক|পাক্ষিক|সাপ্তাহিক|ত্রৈমাসিক|দ্বিমাসিক|ষাণ্মাসিক)\\s+")


def magazine_of(title: str, magazines: list[dict] | None = None) -> tuple[dict, str] | None:
    """The magazine a title is an issue of, and the rest of the title. The title starts with one of its names,
    and what follows is not more of a name: 'দেশ - মে ১২' is দেশ, 'দেশ বিদেশ - মে ১২' is not."""
    t = _n(title).strip()
    best = None
    for m in listed() if magazines is None else magazines:
        for name in (m["name"], *m.get("aliases", [])):
            for s in (t, _PERIOD.sub("", t)):
                words, want = s, _key(name)
                # the shortest beginning of the title with the name's letters
                for j in range(1, len(words) + 1):
                    k = _key(words[:j])
                    if k == want and (j == len(words) or not re.match(r"[ঀ-৿a-zA-Z]", words[j])):
                        rest = words[j:]
                        nxt = re.match(r"[\s\-–—:,.()'‘’/|]*([ঀ-৿a-zA-Z]*)", rest)
                        w = _n(nxt[1]).lower()
                        ok = not w or w in _MONTH or w in _ORD or w in ("সংখ্যা", "বর্ষ", "issue", "vol", "volume") \
                            or _SPECIAL.match(w) or bool(re.match(r"\s*[-–—:,(|]", rest)) or w.translate(_BN)[:1].isdigit()
                        if ok and (best is None or len(want) > best[2]):
                            best = (m, rest, len(want))
                        break
                    if len(k) > len(want):
                        break
    return best and best[:2]


def place(works: dict[str, tuple[str, bool]], ours: set[str], magazines: list[dict] | None = None):
    """works: periodical work → (title, has a cover); ours: those purok added → {magazine key: [(work, position, sort key)]}.
    One entry per issue (a shop lists some twice: the one with a cover stays), and none for a magazine known
    from the shops alone with fewer than MIN_SHOP_ISSUES, unless the list marks it popular."""
    popular = {m["key"] for m in (listed() if magazines is None else magazines) if m.get("popular")}
    out: dict[str, dict] = {}
    seen: dict[str, dict] = {}
    for w, (title, cover) in sorted(works.items(), key=lambda x: (x[0] in ours, not x[1][1], x[1][0], x[0])):
        hit = magazine_of(title, magazines)
        if not hit:
            continue
        mag, rest = hit
        pos, sk = issue(rest)
        # আষাঢ় ১৪২০ and জুন ২০১৩ are one monthly issue
        slot = sk if sk and sk >= 1e7 and sk % 100 == 0 and sk % 10000 and "–" not in pos else pos or _key(rest)
        if slot in seen.setdefault(mag["key"], {}):
            continue
        seen[mag["key"]][slot] = w
        out.setdefault(mag["key"], {})[w] = (pos, sk)
    return {k: [(w, *v) for w, v in sorted(es.items(), key=lambda e: (e[1][1] is None, e[1][1] or 0, e[0]))]
            for k, es in out.items() if len(es) >= MIN_SHOP_ISSUES or k in popular or any(w in ours for w in es)}
