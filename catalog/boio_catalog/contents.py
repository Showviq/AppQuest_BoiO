"""What a book holds, from lists a cataloguer typed (docs/catalog/series.md "Contents lists").

Open Library copies the contents notes of library records ("Aśru-bhejā patha calate -- Asvasti --
Jarimānā"): the titles of a book's stories, poems or plays, in library (ALA-LC) romanization, which
converts back to Bangla (alalc.py). A list is used whole or not at all: a partial list would mislead.
Pure functions; series.compute reads the records and links the titles.
"""
from __future__ import annotations

import re
import unicodedata

from .alalc import is_alalc, to_bangla

MIN_ITEMS, MAX_ITEMS = 3, 120
_NUM = re.compile(r"^\s*(?:\[?([\d০-৯]{1,3})\]?\s*[.):]\s*|\[(\d{1,3})\]\s+)")
_VOLUME = re.compile(r"^\W*(?:v|vol|vols|volume|pt|part|kha|khaṇḍa|bhāga|disc|cd)\b\.?\s*\d*", re.I)
_PAGE = re.compile(r"[\s.…]*\t\s*[\d০-৯]{1,4}\s*$|(?<=[^\d০-৯\s])\s+[\d০-৯]{1,3}\s*$")
_YEAR = re.compile(r"\s*\(?(?<!\d)(?:1[89]|20|১[৮৯]|২০)[\d০-৯]{2}\)?\s*$")
_BN = re.compile(r"[ঀ-৿]")
_VERSE = re.compile(r"[,;।–—-]\s*$")
_NOT_TITLE = re.compile(r"^(?:উৎসর্গ|উৎসগ'?|ভূমিকা|সূচি(?:পত্র)?|সূচী(?:পত্র)?|contents|index|bhūmikā|includes?\b.*|\W*)$", re.I)
_BROKEN = re.compile(r"অঅ|(?<![ঀ-৿])ঙ")          # no word starts so: a garbled record
# the cataloguers' own typing slips, read one by one (2026-12-22); a word not here stays as recorded
_SLIPS = {
    "সম্রাত": "সম্রাট", "কয়েকতি": "কয়েকটি", "তাইগার": "টাইগার", "রত্রি": "রাত্রি", "রঙ্গলয়": "রঙ্গালয়", "সূন্যতা": "শূন্যতা",
    "ভট্টচার্য": "ভট্টাচার্য", "হাবনায়": "ভাবনায়", "ডাযরি": "ডায়রি", "ছোঁযার": "ছোঁয়ার", "ছুঁযে": "ছুঁয়ে", "যাওয়": "যাওয়া",
    "কমরেদ": "কমরেড", "কাকাতাড়ুয়": "কাকতাড়ুয়া", "রাক্ষন": "রাক্ষস", "মনুষ": "মানুষ", "ভলোবাসা": "ভালোবাসা", "চীরায়ত": "চিরায়ত",
    "ফেলূদার": "ফেলুদার", "আনুস্তানিক": "আনুষ্ঠানিক",
    "যাথ্রা": "যাত্রা", "অয়োজন": "আয়োজন", "ভরতীয়": "ভারতীয়", "বিদেষী": "বিদেশী", "তৃতিয়": "তৃতীয়", "ইন্টরভিউ": "ইন্টারভিউ",
    "শ্বপ্নের": "স্বপ্নের", "পণ্দিত": "পণ্ডিত", "ঠিকানর": "ঠিকানার", "একটী": "একটি", "সঙ্বাদ": "সংবাদ"}
_FIX = {unicodedata.normalize("NFC", k): unicodedata.normalize("NFC", v) for k, v in _SLIPS.items()}
_WORDS = re.compile(r"[ঀ-৿]+")
_BN_VOLUME = re.compile(r"খ[ণন]্[ডদ](?![ঀ-৿])")


def fix_slips(t: str) -> str:
    """ষ্ঞ is never Bangla (ṣñ typed for ṣṇ: কৃষ্ঞ = কৃষ্ণ); then the listed words."""
    return _WORDS.sub(lambda m: _FIX.get(m.group(), m.group()), t.replace("ষ্ঞ", "ষ্ণ"))


def raw_items(toc) -> list[str]:
    """Open Library's table_of_contents (strings, or {title | value}) → the lines, in order."""
    out = []
    for x in toc if isinstance(toc, list) else ():
        t = x if isinstance(x, str) else (x.get("title") or x.get("value") or "") if isinstance(x, dict) else ""
        t = unicodedata.normalize("NFC", re.sub(r"[ \r\n]+", " ", str(t))).strip()
        if t:
            out.append(t)
    if len(out) == 1:       # one note holding the whole list: "Contents: Nildangshan - Duratwa - Khelaram"
        t = re.sub(r"^contents\s*:\s*", "", out[0], flags=re.I)
        for sep in (" -- ", " - "):
            if t.count(sep) >= MIN_ITEMS - 1:
                return [p.strip() for p in t.split(sep) if p.strip()]
    return out


def read_list(toc) -> tuple[list[tuple[str, str | None]], str]:
    """→ ([(title, author | None)], why it is not used | ''). Library romanization comes out in Bangla."""
    lines = raw_items(toc)
    if not MIN_ITEMS <= len(lines) <= MAX_ITEMS:
        return [], "too few or too many lines"
    if sum(bool(_VOLUME.match(x)) for x in lines) * 3 >= len(lines):
        return [], "names volumes"
    nums = [int(m.group(1) or m.group(2)) for x in lines if (m := _NUM.match(x))]
    if nums and (len(nums) * 2 >= len(lines) or nums[0] != 1) and nums != list(range(1, len(nums) + 1)):
        return [], "numbers skip: a partial list"
    out: list[tuple[str, str | None]] = []
    bangla = sum(bool(_BN.search(x)) for x in lines) * 2 > len(lines)
    if not bangla and sum(is_alalc(x) for x in lines) * 2 < len(lines):
        return [], "not library romanization"
    for x in lines:
        t = _YEAR.sub("", _PAGE.sub("", _NUM.sub("", x))).strip()
        t = re.sub(r"[\s.]*(?:--|—)?\s*$", "", t).strip(" \"“”") if not bangla else t.strip(" \"“”")
        if _NOT_TITLE.match(t):
            continue
        author = None
        if t.count(" / ") == 1:
            t, author = (p.strip() for p in t.split(" / "))
        if bangla:
            if _VERSE.search(t) or len(t.split()) > 8 or not _BN.search(t):
                return [], "lines of text, not titles"
        else:
            b = to_bangla(t, sure=True)
            if not b:
                return [], "a title that does not convert"
            if ". " in b:       # "Pūrbārdha. aparārdha, … (2 ba.)": a cataloguer's note, not a title
                return [], "notes, not titles"
            t, author = b, (to_bangla(author, sure=True) if author else None)
        if _BROKEN.search(t):
            return [], "garbled"
        out.append((fix_slips(unicodedata.normalize("NFC", t)), author))
    if sum(bool(_BN_VOLUME.search(t)) for t, _ in out) >= 2:
        return [], "names volumes"
    return (out, "") if len(out) >= MIN_ITEMS else ([], "too few titles")


# ───────────────────────── Bangla Wikipedia / Wikisource (raw wiki_book_contents) ─────────────────────────

_SOME = re.compile(r"(?:উল্লেখযোগ্য|নির্বাচিত|বিখ্যাত|কয়েকটি|কিছু)\s+(?:কবিতা|গল্প|প্রবন্ধ)")
_SAID = re.compile(r"([\d০-৯]+)\s*(?:টি|খানা|খানি)\s*(?:\[\[)?(?:ছোট\s*)?(?:কবিতা|গল্প|প্রবন্ধ)")
_ORD = r"(?:প্রথম|দ্বিতীয়|তৃতীয়|চতুর্থ|পঞ্চম|ষষ্ঠ|সপ্তম|অষ্টম|নবম|দশম|একাদশ|দ্বাদশ|ত্রয়োদশ|চতুর্দশ|পঞ্চদশ|ষোড়শ|সপ্তদশ|অষ্টাদশ|ঊনবিংশ|বিংশ|শেষ|[^ ]*বিংশ|[^ ]*ত্রিংশ|[^ ]*তম)"
_CHAPTER = re.compile(unicodedata.normalize("NFC", rf"^(?:(?:.*\s)?{_ORD}\s+(?:সর্গ|দৃশ্য|অধ্যায়|পরিচ্ছেদ|অঙ্ক|প্রস্তাব|পর্ব)|এক|দুই|তিন|চার|পাঁচ|ছয়|সাত|আট|নয়|দশ|এগারো?|বারো?|তেরো?|চৌদ্দ|পনেরো?|ষোলো?|সতেরো?|আঠারো?|উনিশ|কুড়ি|বিশ|[\d০-৯]+)$"))
_NUMBER = re.compile(r"^[\s\d০-৯.,।–—-]+$|^\{\{SIC\|[\d০-৯]+\|[\d০-৯]+\}\}$")
_VOL_WORD = re.compile(r"(?:খ[ণন]্[ডদ]|ভাগ|পর্ব)(?![ঀ-৿])")


def _spell(name: str) -> str:
    """হুমায়ুন = হুমায়ূন, শংকর = শঙ্কর."""
    return unicodedata.normalize("NFC", name).replace("ূ", "ু").replace("ী", "ি").replace("ঙ্", "ং")


def wiki_book_list(d: dict, person_names: set[str]) -> tuple[list[tuple[str, None]], str, str]:
    """One book item stored by `piece-lists fetch` → (titles, source, why it is not used | ''). The printed
    table of contents of a Wikisource edition first, else the article's list. Whole or not at all."""
    from .piece_lists import HEAD_WORDS, NOT_PIECES, clean_title, infobox, title_problem, wiki_lists, wikisource_toc

    def titles(raw: list[str]) -> tuple[list[tuple[str, None]], str]:
        out: list[tuple[str, None]] = []
        for x in raw:
            t = clean_title(x)
            if t and (_NOT_TITLE.match(t) or t in HEAD_WORDS):
                continue
            if not t or title_problem(t) or any(t.count(a) != t.count(b) for a, b in ("‘’", "“”")):
                return [], "an unclear title"
            out.append((t, None))
        if sum(bool(_CHAPTER.match(t)) for t, _ in out) * 2 >= len(out) > 0:
            return [], "chapter numbers"
        if len({t for t, _ in out}) != len(out):
            return [], "a title twice"
        return (out, "") if MIN_ITEMS <= len(out) <= MAX_ITEMS else ([], "too few or too many titles")

    why = "no list"
    ws = d.get("wikisource")
    if ws:
        # only the first contents page is stored, so a table over several pages would be cut short; and an
        # index of one volume says nothing about the book as a whole
        pages = len(re.findall(r"\{\{পাতা:", ws.get("text") or ""))
        if _VOL_WORD.search(ws["index"]) and not _VOL_WORD.search(d.get("label_bn") or ""):
            why = "one volume's contents"
        elif ws.get("toc") and pages != 1:
            why = "a table over several pages"
        elif raw := wikisource_toc(ws):
            # the page number beside each title is a link too; more numbers than titles are chapters
            named = [x for x in raw if not _NUMBER.match(x)]
            items, why = titles(named) if 2 * len(named) >= len(raw) else ([], "chapter numbers")
            if items:
                return items, "wikisource", ""
    art = d.get("bnwiki")
    if art:
        box = infobox(art["text"])
        writer = box.get("author") or box.get("লেখক")
        if writer and not any(_spell(n) in _spell(writer) for n in person_names):
            return [], "", "the article names another author"
        if NOT_PIECES.search(" ".join(filter(None, [box.get("genre"), box.get("ধরন")]))):
            return [], "", "a novel, play or song book"
        raw = [x for _, items in wiki_lists(art["text"]) for x in items]
        if raw:
            items, why = titles(raw)
            # ছায়ানট's article lists 8 "notable poems" and says the book has 50
            said = {int(n) for n in _SAID.findall(art["text"])}
            if items and (_SOME.search(art["text"]) or said and len(items) not in said):
                return [], "", "a part of the contents"
            if items:
                return items, "wikipedia", ""
    return [], "", why
