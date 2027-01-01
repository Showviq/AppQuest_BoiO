"""Library (ALA-LC) Bengali romanization → Bangla script.

Open Library and the national library's records spell Bangla names and titles in ALA-LC
romanization ("Tārāśaṅkara Bandyopādhyāẏa", "Bāṃlādeśera itihāsa"). The scheme writes every
inherent vowel ("a") and marks each letter, so it is close to reversible:

  - a consonant followed by "a" carries the inherent vowel (no sign); followed by another vowel,
    that vowel's sign; followed directly by a consonant, a conjunct (hasanta): Bandyo = বন্দ্যো;
  - a vowel at the start of a word or after another vowel is the independent letter (আ, ই, উ …);
  - ś = শ, sh = ষ (ALA-LC Bengali; Sanskrit's ṣ is accepted too), s = স; c = চ, ch = ছ; ẏ = য়,
    y = য (য-ফলা after a consonant); v = ব (ব-ফলা: Biśvāsa); ṛ = ড়, ṛh = ঢ়; r̥ = ঋ / ৃ;
    ṃ = ং, m̐ = ঁ, ḥ = ঃ; t̲ = ৎ (and a bare word-final t, which the scheme would write "ta").

to_bangla(text) returns None when the text is not confidently ALA-LC: no diacritic at all, an
English word, a letter the scheme never uses (f q w x z), or a word it cannot read.
Used for matching and search; shown as a work's title only under docs/catalog/names.md "Library titles shown
in Bangla" (displayable, below).
"""
from __future__ import annotations

import re
import unicodedata

# consonants: longest first
_CONS = [
    ("kh", "খ"), ("gh", "ঘ"), ("ch", "ছ"), ("jh", "ঝ"), ("ṭh", "ঠ"), ("ḍh", "ঢ"), ("th", "থ"), ("dh", "ধ"),
    ("ph", "ফ"), ("bh", "ভ"), ("ṛh", "ঢ়"), ("sh", "ষ"),
    ("k", "ক"), ("g", "গ"), ("ṅ", "ঙ"), ("c", "চ"), ("j", "জ"), ("ñ", "ঞ"), ("ṭ", "ট"), ("ḍ", "ড"), ("ṇ", "ণ"),
    ("t̲", "ৎ"), ("ṯ", "ৎ"), ("t", "ত"), ("d", "দ"), ("n", "ন"), ("p", "প"), ("b", "ব"), ("v", "ব"), ("m", "ম"), ("y", "য"),
    ("r", "র"), ("l", "ল"), ("ś", "শ"), ("ṣ", "ষ"), ("s", "স"), ("h", "হ"), ("ṛ", "ড়"), ("ẏ", "য়"),
]
# vowels: (latin, independent, sign); "a" after a consonant is the inherent vowel
_VOW = [
    ("ai", "ঐ", "ৈ"), ("au", "ঔ", "ৌ"), ("ā", "আ", "া"), ("ī", "ঈ", "ী"), ("ū", "ঊ", "ূ"), ("r̥", "ঋ", "ৃ"),
    ("a", "অ", ""), ("i", "ই", "ি"), ("u", "উ", "ু"), ("e", "এ", "ে"), ("o", "ও", "ো"),
]
_OTHER = [("m̐", "ঁ"), ("n̐", "ঁ"), ("ṃ", "ং"), ("ḥ", "ঃ")]
_TOKENS = sorted([(l, "C", b) for l, b in _CONS] + [(l, "V", (i, s)) for l, i, s in _VOW] + [(l, "O", b) for l, b in _OTHER],
                 key=lambda t: -len(t[0]))
_HASANTA = "্"
_DIGITS = str.maketrans("0123456789", "০১২৩৪৫৬৭৮৯")

_DIACRITIC = re.compile(r"[āīūṛṝśṣṇṅñṭḍṃḥẏ]|r̥|m̐|t̲")
# ISO 15919 / typing variants seen in the records → the ALA-LC letter
_VARIANTS = [("ē", "e"), ("ō", "o"), ("ṁ", "ṃ"), ("n̆", "n̐"), ("ạ", "a"), ("ta̲", "t̲"), ("ṯ", "t̲"), ("\u0304", ""), ("\u200c", ""),
             ("'", ""), ("’", ""), ("ʻ", "")]
# ৎ before these (OL writes a plain t: Śaratcandra = শরৎচন্দ্র, utsaba = উৎসব); ত's own conjuncts
# are ত্ত ত্থ ত্ন ত্ম ত্র ত্য ত্ব
_KHANDA_BEFORE = ("k", "c", "p", "b", "s", "ś", "g", "j", "ḍ", "ṭ", "h", "ph", "bh")
# consonant letters (a word ending in one is not ALA-LC, which writes the inherent vowel)
_CONS_END = re.compile(r"(?:[bcdghjklmnprsśṣtvyẏṭḍṇṅñṛ])$")
_LETTERS = re.compile(r"[^\W\d_]+(?:[̀-ͯ][^\W\d_]*)*")
_NOT_ALA = re.compile(r"[fqwxz]|ee|oo|ou")
# English words that turn up in mixed records ("Selected poems of …", "and", "of")
_ENGLISH = {"the", "of", "and", "in", "on", "for", "to", "with", "by", "from", "an", "my", "is", "at", "as",
            "selected", "poems", "poetry", "stories", "story", "novel", "collection", "complete", "works",
            "history", "life", "edition", "vol", "volume", "part", "book", "books", "introduction",
            "bangladesh", "bengali", "bangla", "dhaka", "kolkata", "calcutta", "university", "press"}


def _nfc(s: str) -> str:
    return unicodedata.normalize("NFC", s)


def _word(w: str) -> str | None:
    """One lower-case ALA-LC word → Bangla, or None if it does not parse."""
    if len(w) > 1 and _CONS_END.search(w) and not w.endswith("t"):
        return None                                       # the scheme writes the final inherent "a"
    # a + i / a + u that are two letters: word-final "ai" (bai = বই, sātai = সাতই), "-auddīna" (উদ্দীন)
    w = re.sub(r"(?<=[^aeiouāīū])ai$", "a\x00i", w)
    w = re.sub(r"(?<=[^aeiouāīū])a(?=udd[iī]n|ull[aā]h)", "a\x00", w)
    w = w.replace("t̲a", "t̲")                            # Biśvajit̲a = বিশ্বজিৎ
    out: list[str] = []
    i, n = 0, len(w)
    prev = None          # "C" consonant waiting for its vowel, "V" vowel / sign, None at start
    while i < n:
        if w[i] == "\x00":                               # a vowel that starts a new syllable
            i += 1
            prev = "O"
            continue
        for lat, kind, val in _TOKENS:
            if w.startswith(lat, i):
                break
        else:
            return None
        i += len(lat)
        if kind == "C":
            if lat == "t" and i < n and any(w.startswith(x, i) for x in _KHANDA_BEFORE):
                out.append("ৎ")                           # khanda ta before another consonant
                prev = "O"
                continue
            if lat == "y" and prev == "V" and re.fullmatch(r"[aāeiīo]", w[i:]):
                val = "য়"                                 # older records: a final -āya = য় (Caṭṭopādhyāya, Rāya)
            if prev == "C":
                out.append(_HASANTA)                      # conjunct
            out.append(val)
            prev = "C" if val != "ৎ" else "O"
        elif kind == "V":
            ind, sign = val
            if prev == "C":
                out.append(sign)                          # "a" = inherent vowel: no sign
            else:
                out.append(ind)
            prev = "V"
        else:  # ṃ m̐ ḥ
            out.append(val)
            prev = "O"
    s = "".join(out)
    # a bare word-final t is ৎ (the scheme writes the inherent vowel: "ta" = ত)
    if s.endswith("ত") and not w.endswith("a") and w.endswith("t"):
        s = s[:-1] + "ৎ"
    return s


def is_alalc(text: str | None) -> bool:
    return bool(text) and bool(_DIACRITIC.search(_nfc(text).lower()))


def to_bangla(text: str | None, sure: bool = False) -> str | None:
    """ALA-LC romanized Bangla → Bangla script; None when not confidently ALA-LC (see module doc).
    sure: the text around it is ALA-LC, so a title without a diacritic ("Kanaka") is read too."""
    if not text:
        return None
    s = _nfc(text).lower()
    for a, b in _VARIANTS:
        s = s.replace(a, b)
    s = _nfc(s)
    if re.search(r"[\u0300-\u036f]{2}", unicodedata.normalize("NFD", s).replace("\u0323\u0304", "").replace("\u0304\u0323", "")):
        return None                                       # stacked marks: a garbled record (Khm̄̐)
    s = re.sub(r"(?<=[^\W\d_][^\W\d_\u0300-\u036f]|[^\W\d_][\u0300-\u036f])\.$", "", s.strip())   # closing full stop
    s = re.sub(r"(?<=[^\W\d_])ṛ(?=[^aāiīuūeoṃḥ\W\d_]|$)", "r̥", s)   # bṛttānta: ṛ before a consonant is ঋ-kar
    s = re.sub(r"n(?=[gk])", "ṅ", s)                   # Bangīẏa = বঙ্গীয় (ন্গ, ন্ক do not occur)
    s = re.sub(r"\bb([āa])ml", r"b\1ṃl", s)            # Bāmlā = বাংলা (m written for ṃ)
    if not sure and not _DIACRITIC.search(s):
        return None
    words = _LETTERS.findall(s)
    if not words:
        return None
    for w in words:
        if w in _ENGLISH or _NOT_ALA.search(unicodedata.normalize("NFD", w).encode("ascii", "ignore").decode()):
            return None
    out: list[str] = []
    pos = 0
    for m in _LETTERS.finditer(s):
        out.append(s[pos:m.start()].translate(_DIGITS))
        b = _word(m.group())
        if b is None:
            return None
        out.append(b)
        pos = m.end()
    out.append(s[pos:].translate(_DIGITS))
    return _nfc("".join(out).replace("ঃ.", "ঃ"))


def to_bangla_name(name: str | None) -> str | None:
    """A person's name: library order "Surname, Given" is turned first (Rāẏa, Sukumāra = সুকুমার রায়);
    a trailing date or "*" from the catalogue heading is dropped."""
    if not name:
        return None
    from .text import uninvert_name
    n = re.sub(r"[\s,]*\d{3,4}\s*-\s*(?:\d{3,4})?\.?\*?$|\.?\*$", "", _nfc(name).strip())
    return to_bangla(uninvert_name(n))


# ───────────── display (docs/catalog/names.md "Library titles shown in Bangla") ─────────────
# A converted title is shown only when every Bangla word in it is a word real Bangla titles use:
# the conversion is faithful to the cataloguer's romanization, so their slips come through as
# misspellings (Shātera = ষাতের for ষাটের, Nādīra = নাদীর for নদীর); a word no Bangla title uses
# keeps the romanized title on the page.
_BN_WORD = re.compile(r"[\u0980-\u09FF]+")
LEXICON_MIN_TITLES = 3


def bangla_words(text: str | None) -> list[str]:
    return _BN_WORD.findall(_nfc(text or ""))


def title_lexicon(titles, min_titles: int = LEXICON_MIN_TITLES) -> set[str]:
    """Words found in at least `min_titles` distinct Bangla-script titles (one store's typo is not a word)."""
    from collections import Counter
    n: Counter = Counter()
    for t in set(titles):
        n.update(set(bangla_words(t)))
    return {w for w, k in n.items() if k >= min_titles}


def displayable(converted: str | None, lexicon: set[str]) -> bool:
    """A converted title the app may show: it has Bangla words and all of them are in the lexicon."""
    ws = bangla_words(converted)
    return bool(ws) and all(w in lexicon for w in ws)
