"""Text helpers: ISBN validation, script detection, name cleanup.

Search normalization lives in SQL (catalog.norm) so the app and the pipeline share
one definition; Normalizer below batches strings through it.
"""
from __future__ import annotations

import re
import unicodedata

import psycopg

BN_DIGITS = str.maketrans("০১২৩৪৫৬৭৮৯", "0123456789")
_BN = re.compile(r"[ঀ-৿]")
_LATIN = re.compile(r"[A-Za-z]")


def isbn13(value: object) -> str | None:
    """Any ISBN-10/13 spelling (hyphens, Bangla digits) → valid ISBN-13, else None."""
    if value is None:
        return None
    s = re.sub(r"[^0-9X]", "", str(value).translate(BN_DIGITS).upper())
    if len(s) == 10:
        if not s[:9].isdigit():
            return None
        total = sum((10 - i) * int(c) for i, c in enumerate(s[:9]))
        check = 10 if s[9] == "X" else (int(s[9]) if s[9].isdigit() else -1)
        if (total + check) % 11:
            return None
        s = "978" + s[:9]
        return s + str(_ean_check(s))
    if len(s) == 13 and s.isdigit() and s[:3] in ("978", "979"):
        return s if _ean_check(s[:12]) == int(s[12]) else None
    return None


def _ean_check(twelve: str) -> int:
    return (10 - sum(int(c) * (1 if i % 2 == 0 else 3) for i, c in enumerate(twelve)) % 10) % 10


def is_bangla(s: str | None) -> bool:
    return bool(s) and len(_BN.findall(s)) >= max(1, len(_LATIN.findall(s)))


def clean(s: object) -> str | None:
    if s is None:
        return None
    s = unicodedata.normalize("NFC", str(s))
    s = re.sub(r"\s+", " ", s).strip(" ,;:-–—|")
    return s or None


_HONORIFICS = re.compile(
    r"^(?:(?:dr|prof|professor|md|mohammad|muhammad|mr|mrs|ms|engr|sheikh|shaikh)\.?\s+)+", re.I
)


def split_names(s: str | None) -> list[str]:
    """'A, B ও C' / 'A & B' → [A, B, C]."""
    if not s:
        return []
    parts = re.split(r"\s*(?:,|;|&|\band\b|\s+ও\s+|\s+এবং\s+|/)\s*", s)
    return [p for p in (clean(x) for x in parts) if p and len(p) > 1]


class Normalizer:
    """Batch-normalizes via a SQL function (catalog.norm by default) with a local cache."""

    def __init__(self, conn: psycopg.Connection, fn: str = "catalog.norm"):
        assert fn in ("catalog.norm", "catalog.title_key")
        self.conn = conn
        self.fn = fn
        self.cache: dict[str, str | None] = {}

    def prime(self, values) -> None:
        todo = list({v for v in values if v and v not in self.cache})
        for i in range(0, len(todo), 20000):
            chunk = todo[i : i + 20000]
            rows = self.conn.execute(
                f"SELECT t, {self.fn}(t) FROM unnest(%s::text[]) AS t", (chunk,)
            ).fetchall()
            self.cache.update(rows)

    def __call__(self, value: str | None) -> str | None:
        if not value:
            return None
        if value not in self.cache:
            self.prime([value])
        return self.cache[value]


# ───────────── names across scripts: Bangla → Latin, and a phonetic key ─────────────
# NANL and Open Library often spell authors in English only ("Bibhutibushan bandopadhyay",
# "BIVUTIVUSHON BONDOPADDHAY", OL's "Bibhūtibhūshaṇa Bandyopādhyāẏa") while others use Bangla.
# name_key() maps both scripts to a consonant skeleton so these spellings compare equal. The key
# is deliberately coarse: it is only ever used together with a shared book title (build step 3b),
# never as proof of identity on its own.

_BN_CONS = {
    "ক": "k", "খ": "kh", "গ": "g", "ঘ": "gh", "ঙ": "ng", "চ": "ch", "ছ": "chh", "জ": "j", "ঝ": "jh",
    "ঞ": "n", "ট": "t", "ঠ": "th", "ড": "d", "ঢ": "dh", "ণ": "n", "ত": "t", "থ": "th", "দ": "d",
    "ধ": "dh", "ন": "n", "প": "p", "ফ": "ph", "ব": "b", "ভ": "bh", "ম": "m", "য": "j", "র": "r",
    "ল": "l", "শ": "sh", "ষ": "sh", "স": "s", "হ": "h", "ড়": "r", "ঢ়": "rh", "য়": "y",
}
_BN_NUKTA = {"ড": "r", "ঢ": "rh", "য": "y"}  # NFC splits ড় ঢ় য় into letter + ় (U+09BC)
_BN_VOWEL = {
    "অ": "a", "আ": "a", "ই": "i", "ঈ": "i", "উ": "u", "ঊ": "u", "ঋ": "ri", "এ": "e", "ঐ": "oi",
    "ও": "o", "ঔ": "ou",
}
_BN_SIGN = {
    "া": "a", "ি": "i", "ী": "i", "ু": "u", "ূ": "u", "ৃ": "ri", "ে": "e", "ৈ": "oi", "ো": "o", "ৌ": "ou",
}
_BN_OTHER = {"ৎ": "t", "ং": "ng", "ঃ": "h", "ঁ": ""}
_HASANTA = "্"


def romanize_bn(s: str) -> str:
    """Rule-based Bangla → Latin (no diacritics), close to how Bangladeshis spell names in English.
    Inherent vowel is written 'a' (never at a word end); ya-phala → 'y', ba-phala → 'w'
    (বিশ্বাস → bishwas), both of which name_key() drops."""
    s = unicodedata.normalize("NFC", s)
    out: list[str] = []
    i, n = 0, len(s)
    while i < n:
        ch = s[i]
        nxt = s[i + 1] if i + 1 < n else ""
        if ch in _BN_CONS:
            if nxt == "়":
                lat = _BN_NUKTA.get(ch, _BN_CONS[ch])
                i += 1
                nxt = s[i + 1] if i + 1 < n else ""
            else:
                lat = _BN_CONS[ch]
            prev = s[i - 1] if i else ""
            if prev == _HASANTA:  # a conjunct's second letter (or অ্যা = "æ")
                if ch == "য":
                    lat = "y"
                elif ch == "ব" and i >= 2 and s[i - 2] in _BN_CONS and s[i - 2] not in ("ম", "র"):
                    lat = "w"  # ম্ব keeps its b (অম্বর ambar), so does reph র্ব (নির্বাচিত nirbachita)
            out.append(lat)
            if nxt in _BN_SIGN or nxt == _HASANTA:
                pass
            elif nxt and (nxt in _BN_CONS or nxt in _BN_OTHER):
                out.append("a")  # inherent vowel inside a word
        elif ch in _BN_SIGN:
            out.append(_BN_SIGN[ch])
        elif ch in _BN_VOWEL:
            out.append(_BN_VOWEL[ch])
        elif ch in _BN_OTHER:
            out.append(_BN_OTHER[ch])
        elif ch in (_HASANTA, "়", "\u200c", "\u200d"):
            pass
        else:
            out.append(ch.translate(BN_DIGITS))
        i += 1
    return "".join(out)


# Words that are titles/honorifics in either script, not part of the name.
_NAME_STOP = {
    "md", "mohd", "mohammad", "mohammed", "muhammad", "muhammed", "mohammod", "mohamad", "muhamad",
    "muhammod", "mst", "most", "mosammat", "mosammot", "mrs", "mr", "ms", "dr", "doctor", "prof",
    "professor", "engr", "maulana", "mawlana", "moulana", "maolana", "mowlana", "mufti", "hafez",
    "hafiz", "allama", "shaikh", "sheikh",
    # romanized Bangla: মোঃ মো ডা ডাঃ ডক্টর প্রফেসর অধ্যাপক শেখ মুফতি হাফেজ মোছাঃ
    "moh", "mo", "da", "dah", "daktar", "praphesar", "adhyapak", "shekh", "muphati", "haphej", "mochhah",
    # honorific suffixes: (রহঃ) (রহ.) রাহ. (রা.) (Rh.), Sir / স্যার
    "rah", "rahah", "rh", "ra", "sir", "syar",
}
# Bangla-spelled initials (এস এম = S. M.): a Latin spelling has single letters there, dropped too.
_BN_INITIALS = {"e", "es", "em", "ke", "bi", "je", "di", "ti", "ar", "eich", "en", "eph", "el", "ji",
                "pi", "o", "si", "ai", "bhi", "kiu"}
# English spellings of the same Bangla surname (genuine anglicizations of one name, not
# different surnames): Banerjee = বন্দ্যোপাধ্যায়, Tagore = ঠাকুর, …
_SURNAME = {
    "banerjee": "bandopadhyay", "banerji": "bandopadhyay", "bannerjee": "bandopadhyay",
    "chatterjee": "chattopadhyay", "chatterji": "chattopadhyay",
    "mukherjee": "mukhopadhyay", "mukherji": "mukhopadhyay", "mukerji": "mukhopadhyay",
    "ganguly": "gangopadhyay", "ganguli": "gangopadhyay",
    "tagore": "thakur",
    "bhuiyan": "bhuiya", "bhuyan": "bhuiya", "bhuian": "bhuiya", "bhuyian": "bhuiya",  # ভুঁইয়া
}
_VOWELS = set("aeiou")


def _fold_word(w: str, latin: bool, ch_k: bool = False) -> str:
    """One lower-case word → consonant skeleton (shared by name and title keys)."""
    w = w.replace("x", "ks").replace("q", "k").replace("ck", "k").replace("z", "j")
    if latin:
        # Bangla romanization never yields a bare c (চ = ch): an English c is k, or s before e/i/y
        # (Victor = ভিক্টর, Conan = কোনান, Cecil = সেসিল).
        w = re.sub(r"c(?!h)(?=[eiy])", "s", w)
        w = re.sub(r"c(?!h)", "k", w)
        if ch_k:  # Greek/foreign ch = k: Michael = মাইকেল, Alchemist = আলকেমিস্ট, Christie = ক্রিস্টি
            w = w.replace("ch", "k")
    w = w.replace("ph", "f").replace("f", "p").replace("v", "b").replace("w", "").replace("y", "")
    w = w.replace("sh", "s").replace("chh", "c").replace("ch", "c")
    w = re.sub(r"ng(?=[kg])", "n", w)  # ঙ্ক: Tarashankar = তারাশঙ্কর (tarashangkar)
    if len(w) > 1 and w.endswith("h"):  # Abdullah = Abdulla, শাহ্ = Shah
        w = w[:-1]
    k = []
    for j, c in enumerate(w):
        if c in _VOWELS:
            if j == 0:
                k.append("a")
        elif c == "h" and j and w[j - 1] not in _VOWELS:
            continue  # aspirate: bh dh th kh gh jh rh → b d t k g j r
            # (an h after a vowel stays: Tuhin ≠ Tonoy, রাহী ≠ Roy)
        elif not k or k[-1] != c:
            k.append(c)
    return "".join(k)


# Library (ALA-LC) romanization, as in Open Library: c is চ (Caudhurī, Nirbācita), so the
# English c rules must not apply. Recognised by its diacritics.
_ALA = re.compile(r"[āīūṛṝḷśṣṇṅñṭḍṃḥẏ]")


def _ascii_lower(s: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFKD", s.lower()) if not unicodedata.combining(c))


def name_keys(name: str | None) -> list[str]:
    """Phonetic keys of a person's name in either script: consonant skeleton with spelling
    variation folded (bh/v→b, sh→s, z→j, ph/f→p, aspirate h dropped, y/w dropped, doubles
    collapsed, vowels dropped except a word-initial one, written 'a'). Word breaks are ignored
    ("Bibhuti Bhushan" = "Bibhutibhushan"). First key is the main one; a Latin name with "ch"
    also gets a ch=k variant (Michael = মাইকেল). Empty when too little is left to compare."""
    if not name:
        return []
    bn = bool(_BN.search(name))
    if not bn and name.count(",") == 1:  # library order: "Mukhopadhyay, Ashutosh"
        last, first = name.split(",")
        name = f"{first} {last}"
    ala = not bn and bool(_ALA.search(name.lower()))
    english = not bn and not ala
    s = _ascii_lower(romanize_bn(name) if bn else name)
    words = [_SURNAME.get(w, w) for w in re.findall(r"[a-z]+", s)
             if not (w in _NAME_STOP or len(w) == 1 or (bn and w in _BN_INITIALS))]  # initials: not comparable
    if ala:  # library romanization writes the silent inherent vowel: Guha = গুহ, Buddhadeba = বুদ্ধদেব
        words = [re.sub(r"(?<=[^aeiou])a$", "", w) for w in words]
    out = []
    for ch_k in ((False, True) if english and any("ch" in w for w in words) else (False,)):
        key = re.sub(r"(.)\1+", r"\1", "".join(_fold_word(w, english, ch_k) for w in words))
        if len(key) >= 4 and key not in out:
            out.append(key)
    return out


def _loose_words(name: str) -> list[list[str]]:
    """Per-word skeletons with nothing dropped but initials (Md., Muhammad kept), for each
    c/ch reading; used only to vet links (names_compatible), never to make them."""
    bn = bool(_BN.search(name))
    ala = not bn and bool(_ALA.search(name.lower()))
    english = not bn and not ala
    s = _ascii_lower(romanize_bn(name) if bn else name.replace(",", " "))
    raw = [w for w in re.findall(r"[a-z]+", s) if not (len(w) == 1 or (bn and w in _BN_INITIALS))]
    variants = [raw, [_SURNAME.get(w, w) for w in raw]]  # ব্যানার্জী is spelled out, Banerjee mapped
    if not bn:  # a written inherent vowel (Buddhadeba Guha = বুদ্ধদেব গুহ), common in library style
        variants.append([re.sub(r"(?<=[^aeiou])a$", "", w) for w in raw])
    out = []
    for words in variants:
        for ch_k in ((False, True) if english else (False,)):
            ws = [k for k in (re.sub(r"(.)\1+", r"\1", _fold_word(w, english, ch_k)) for w in words) if k]
            if ws and ws not in out:
                out.append(ws)
    return out


def name_key(name: str | None) -> str | None:
    """Main phonetic key of a name (see name_keys); None when too little is left to compare."""
    keys = name_keys(name)
    return keys[0] if keys else None


def names_compatible(a: str | None, b: str | None) -> bool:
    """Could these two spellings be one person? Phonetic keys equal or one edit apart, or one
    key is the start/end of the other (a name with or without a surname/pen-name part:
    "Rabindranath" / "Rabindranath Tagore"). Used to vet single-ISBN cross-source links."""
    ka, kb = name_keys(a), name_keys(b)
    for x in ka:
        for y in kb:
            if keys_close(x, y):
                return True
            s, l = sorted((x, y), key=len)
            if len(s) >= 6 and (l.startswith(s) or l.endswith(s)):
                return True
    # Short names and honorific-heavy ones (Shashi Tharoor, Muhammad Zamir = Muhammed Zamir,
    # V. I. Lenin): compare every word, in any order (Anoyara Haka Saiyada = আনোয়ারা সৈয়দ হক).
    if not a or not b:
        return False
    for wa in _loose_words(a):
        for wb in _loose_words(b):
            ja, jb = "".join(wa), "".join(wb)
            if len(min(ja, jb, key=len)) < 3:
                continue
            if ja == jb or sorted(wa) == sorted(wb):
                return True
            s, l = sorted((ja, jb), key=len)
            if len(s) >= 5 and (l.startswith(s) or l.endswith(s)):
                return True
    return False


def keys_close(a: str, b: str) -> bool:
    """Phonetic keys at most one edit apart (insert, delete or substitute), both reasonably long:
    catches what the folding misses (Tarashankar/Tarasankar typos, a dropped letter)."""
    if a == b:
        return True
    if min(len(a), len(b)) < 7 or abs(len(a) - len(b)) > 1:
        return False
    if len(a) == len(b):
        return sum(x != y for x, y in zip(a, b)) == 1
    if len(a) > len(b):
        a, b = b, a
    i = 0
    while i < len(a) and a[i] == b[i]:
        i += 1
    return a[i:] == b[i + 1:]


# ───────────── titles across scripts: a phonetic key, and adaptation markers ─────────────
# A translated book often keeps the original title, transliterated: দ্য আলকেমিস্ট = The Alchemist,
# Pother Panchali = Pather Panchali. title_phon_keys() reduces a title in either script to the same
# consonant skeleton as name_keys(), with function words (the/of/and … and their Bangla
# transliterations) dropped and d=t folded (English th/d ↔ Bangla দ/ড). Like name_key it is
# coarse on purpose: build step 5 only uses it together with a shared author.

_TITLE_STOP = {
    "the", "a", "an", "of", "and", "in", "on", "to", "for", "at", "by", "&",
    "দ্য", "দি", "দ্যা", "দা", "অব", "অফ", "অভ", "এন্ড", "অ্যান্ড", "এ্যান্ড", "অ্যাণ্ড", "ইন", "অন", "টু", "ফর",
}
_ROMAN = {r: str(i) for i, r in enumerate(
    "i ii iii iv v vi vii viii ix x xi xii xiii xiv xv".split(), 1)}
# Parentheses that say nothing about which book it is (same list as catalog.title_key's tags).
_PHON_DROP = re.compile(r"\((?:[^()]*(?:copies sold|best ?sell|nobel prize|edition|পুরস্কারপ্রাপ্ত)[^()]*"
                        r"|সাদা|নিউজ|অফসেট|রঙিন|অখণ্ড|অখন্ড|সম্পূর্ণ|অনুবাদ|অনূদিত|bengali|bangla|বাংলা)\)", re.I)
TITLE_PHON_MIN = 6  # shorter skeletons ("Lost" = "Last" = lst) are too easy to share

# Subtitle tags that only say "this is a novel" (same rule as catalog.title_key): ": A Novel",
# "- A Novel", "...A Novel", "(A Novel)", "(Novel)", "(উপন্যাস)", ": উপন্যাস", " - উপন্যাস". A bare
# trailing "A Novel" / "উপন্যাস" without a separator is kept: "How to Write a Novel", "দশটি উপন্যাস",
# "কিশোর উপন্যাস" are titles, not tags. Kept after a collection or volume word ("রচনাবলী ১ম খণ্ড
# (উপন্যাস)", "কিশোর রচনা সমগ্র: উপন্যাস"): there it names a sub-volume.
_SUBTITLE_TAG = re.compile(
    r"^(.*\S)\s*(?:\(\s*(?:an? )?novel\s*\)|(?:[:\-–—,|]|\.{2,}|…)\s*a novel|\(\s*উপন্যাস\s*\)"
    r"|(?:[:|]|\s[-–—])\s*উপন্যাস)\s*$", re.I)
_SUBTITLE_KEEP = re.compile(r"(?:সমগ্র|রচনাবলী|রচনাবলি|রচনাসমগ্র|সংকলন|অমনিবাস|খণ্ড|খন্ড|collection|omnibus)\S*"
                            r"\s*(?:[:|\-–—]\s*)?\(?\s*উপন্যাস\s*\)?\s*$", re.I)


def strip_subtitle_tag(title: str | None) -> str | None:
    """"The Vegetarian - A Novel" → "The Vegetarian"; "ক্ষণিকের অতিথি (উপন্যাস)" → "ক্ষণিকের অতিথি"."""
    if not title:
        return title
    t = unicodedata.normalize("NFC", title).strip()
    if _SUBTITLE_KEEP.search(t):
        return t
    m = _SUBTITLE_TAG.match(t)
    return m.group(1).rstrip(" :|-–—,.") if m else t


def strip_title_tags(title: str | None) -> str | None:
    """Title minus marketing/edition parentheses and a novel tag: "The Alchemist (About 65 Million
    Copies Sold)" → "The Alchemist"."""
    return clean(re.sub(r"\s+", " ", _PHON_DROP.sub(" ", strip_subtitle_tag(title)))) if title else None


def title_words(title: str | None) -> str:
    """A Latin title's spelling with only articles/of/and and uninformative parentheses removed
    (vowels kept): "The Hound of Baskervilles" = "Hound of the Baskervilles", but
    Microeconomics ≠ Macroeconomics. Tells apart English titles that share a phonetic key."""
    s = _PHON_DROP.sub(" ", unicodedata.normalize("NFC", strip_subtitle_tag(title) or ""))
    return "".join(w for w in re.findall(r"[a-z0-9]+", _ascii_lower(s)) if w not in _TITLE_STOP)


def title_rom(title: str | None) -> str:
    """A title as plain Latin letters with common romanization variants folded (vowels kept):
    ময়ূরাক্ষী, Mayurakshi and Moyurakkhi come out alike. Only for checking short titles whose
    phonetic key is too short to trust on its own (build: short phonetic rule)."""
    if not title:
        return ""
    t = strip_title_tags(title) or ""
    s = _ascii_lower(romanize_bn(t) if _BN.search(t) else t)
    s = re.sub(r"[^a-z]", "", s)
    for a, b in (("ksh", "k"), ("kh", "k"), ("sh", "s"), ("ph", "f"), ("bh", "b"), ("dh", "d"), ("th", "t"),
                 ("gh", "g"), ("jh", "j"), ("chh", "c"), ("ch", "c"), ("ee", "i"), ("oo", "u"), ("v", "b"),
                 ("w", "o"), ("y", "i"), ("o", "a"), ("z", "j"), ("q", "k")):
        s = s.replace(a, b)
    return re.sub(r"(.)\1+", r"\1", s)


def title_rom_close(a: str | None, b: str | None) -> bool:
    """Do two titles (either script) spell the same words? title_rom forms ≥ 85% alike."""
    from difflib import SequenceMatcher
    x, y = title_rom(a), title_rom(b)
    return len(x) >= 4 and len(y) >= 4 and SequenceMatcher(None, x, y).ratio() >= 0.85


def title_phon_keys(title: str | None, min_len: int = TITLE_PHON_MIN) -> list[str]:
    """Phonetic keys of a title (main key first, a ch=k variant for Latin titles with 'ch');
    empty when the skeleton is shorter than min_len (TITLE_PHON_MIN). Digits are kept (volume
    numbers)."""
    if not title:
        return []
    s = strip_subtitle_tag(title).replace("\u200c", "").replace("\u200d", "")
    s = s.replace("ঁ", "ন")  # chandrabindu is written n in English: পাঁচালী = Panchali
    s = _PHON_DROP.sub(" ", s)
    words = [w for w in re.findall(r"[\wঀ-৿]+", s.lower()) if w not in _TITLE_STOP]
    ala = bool(_ALA.search(s.lower()))
    out = []
    has_ch = not ala and any(not _BN.search(w) and "ch" in w for w in words)
    for ch_k in ((False, True) if has_ch else (False,)):
        parts = []
        for w in words:
            bn = bool(_BN.search(w))
            w = _ascii_lower(romanize_bn(w) if bn else w)
            for tok in re.findall(r"[a-z]+|[0-9]+", w):
                if not bn and tok in _ROMAN:  # Vol. II ≠ Vol. I (vowels alone would vanish)
                    tok = _ROMAN[tok]
                if tok.isdigit():
                    parts.append(tok)
                    continue
                if not bn:
                    tok = tok.replace("tion", "shan")                      # -tion = শন
                    tok = re.sub(r"(?<=.)gh", "", tok)                     # night = নাইট
                    tok = re.sub(r"^kn", "n", tok)                         # know = নো
                parts.append(_fold_word(tok, not bn and not ala, ch_k).replace("d", "t"))
        key = re.sub(r"(.)\1+", r"\1", "".join(parts))
        if len(key) >= min_len and key not in out:
            out.append(key)
    return out


# A title that repeats itself after a separator: "1984 : Nineteen Eighty Four", "দেয়াল : Deyal",
# "এক পুলিশের ডায়েরি - পেপারব্যাক". Build step 5 keys such an edition also by its main part
# (RULES.md "Merging works": self-subtitle), so it joins the same author's work of that title. Only
# when the part after the separator says nothing new: the main part spelled out in words, the same
# title in another script or spelling, or a binding/format word. A real subtitle ("Diary of a Wimpy
# Kid: Rodrick Rules", "মাসুদ রানা : কালো কুয়াশা", "ভাষা আন্দোলন : ইতিহাস ও তাৎপর্য") never counts.
_ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen " \
        "sixteen seventeen eighteen nineteen".split()
_TENS = "_ _ twenty thirty forty fifty sixty seventy eighty ninety".split()
_FORMAT_TAG = re.compile(r"^\(?\s*(?:পেপারব্যাক|পেপারব্যাক সংস্করণ|হার্ডকভার|হার্ডকাভার|হার্ডব্যাক|paperback|paper ?back"
                         r"|hard ?cover|hard ?back|hardbound|text|টেক্সট)\s*\)?$", re.I)


def _words_lt100(n: int) -> str:
    return _ONES[n] if n < 20 else _TENS[n // 10] + ("" if n % 10 == 0 else " " + _ONES[n % 10])


def number_words(n: int) -> set[str]:
    """English spellings of a number, letters only: 1984 → {"nineteeneightyfour",
    "onethousandninehundred(and)eightyfour"}; 7 → {"seven"}."""
    if n < 0 or n > 9999:
        return set()
    out = set()
    if n < 100:
        out.add(_words_lt100(n))
    else:
        th, h, r = n // 1000, n // 100 % 10, n % 100
        for conj in ("", "and "):
            w = (f"{_ONES[th]} thousand " if th else "") + (f"{_ONES[h]} hundred " if h else "") \
                + (conj + _words_lt100(r) if r else "")
            out.add(w)
        if 1100 <= n and h:   # years: nineteen eighty four, nineteen hundred
            out.add(_words_lt100(n // 100) + " " + (_words_lt100(r) if r else "hundred"))
    return {re.sub(r"[^a-z]", "", w) for w in out}


_WN: dict = {}


def _WORDS_NUM() -> dict:
    """letters-only English spelling → number (1..9999), built once."""
    if not _WN:
        for n in range(1, 10000):
            for w in number_words(n):
                _WN.setdefault(w, n)
    return _WN


def self_subtitle_main(title: str | None) -> str | None:
    """The main part of "MAIN : SUB" / "MAIN - SUB" when SUB only repeats it (see above), else None:
    "1984 : Nineteen Eighty Four" → "1984"; "1984 Nineteen Eighty Four - (Text)" → "1984";
    "Diary of a Wimpy Kid: Old School" → None."""
    if not title or adaptation(title):
        return None
    t = clean(unicodedata.normalize("NFC", title)) or ""
    # "Nineteen Eighty-Four (Dystopian Novel)": a title that only spells a number (3+ digits)
    m = re.match(r"^([A-Za-z][A-Za-z\s-]+?)\s*(?:\((?:[A-Za-z]+ )?novel\))?$", t, re.I)
    if m:
        n = _WORDS_NUM().get(re.sub(r"[^a-z]", "", m.group(1).lower()))
        if n is not None and n >= 100:
            return str(n)
    found = False
    for _ in range(3):
        m = re.match(r"^(.+?)(?:\s*[:：|]\s*|\s+[-–—]+\s*|\s*[-–—]+\s+)([^:：|]+)$", t)
        if not m:
            break
        main, sub = m.group(1).strip(), m.group(2).strip()
        if _FORMAT_TAG.match(sub):
            t, found = main, True
            continue
        if _same_title(main, sub):
            return main
        break
    # "1984 Nineteen Eighty Four": a number followed by its own spelling
    m = re.match(r"^([0-9০-৯]{1,4})\s+([A-Za-z][A-Za-z\s-]+)$", t)
    if m and re.sub(r"[^a-z]", "", m.group(2).lower()) in number_words(int(m.group(1).translate(BN_DIGITS))):
        return m.group(1)
    return t if found else None


def _same_title(a: str, b: str) -> bool:
    """Is b the same title as a, in words, in another script or spelled differently?"""
    da = a.translate(BN_DIGITS)
    if re.fullmatch(r"\d{1,4}", da):
        return re.sub(r"[^a-z]", "", b.lower()) in number_words(int(da))
    if re.search(r"\d", da + b.translate(BN_DIGITS)):
        return False   # volume / issue numbers: never by sound
    if is_bangla(a) == is_bangla(b):
        return False   # same script: a second title, not a transliteration
    ka, kb = set(title_phon_keys(a)), set(title_phon_keys(b))
    if ka & kb:
        return True
    ra, rb = title_rom(a), title_rom(b)
    return len(ra) >= 4 and ra == rb


# Adaptations (graphic novel, abridged, young readers', stage/screen version) are separate works
# linked to the original (catalog.work_relation), never editions of it. Detected from a marker in
# a title segment: a parenthesis, the part after the last ':' / ' - ', or a leading "Abridged
# Classics:"-style segment.
_ADAPT = [
    ("graphic_novel", r"গ্রাফিক্?স? (?:নভেল|উপন্যাস)|graphic novel|manga"),
    ("comic", r"কমিক্?স|কমিকস|কমিক|comics?"),
    ("abridged", r"সংক্ষিপ্ত(?: সংস্করণ| রূপ)?|সংক্ষেপিত|(?<!un)abridged(?: edition| version| classics)?"),
    ("young_readers", r"কিশোর (?:সংস্করণ|সংস্করন|উপযোগী|রূপান্তর)|ছোটদের (?:জন্য|সংস্করণ)|শিশুতোষ সংস্করণ"
                      r"|young readers'? edition|retold|classic starts"),
    ("dramatization", r"নাট্যরূপ|চিত্রনাট্য|(?:the )?(?:original )?screenplay"),
]
_ADAPT_RE = [(k, re.compile(rf"^(?:a |the |an )?(?:{p})$", re.I)) for k, p in _ADAPT]


def adaptation(title: str | None) -> tuple[str, str] | None:
    """(kind, base title) when the title marks an adaptation, e.g.
    'দি আলকেমিস্ট (গ্রাফিক নভেল)' → ('graphic_novel', 'দি আলকেমিস্ট'); else None."""
    if not title:
        return None
    t = clean(unicodedata.normalize("NFC", title)) or ""

    def kind_of(seg: str) -> str | None:
        seg = re.sub(r"\s+", " ", seg.strip(" .,;:-–—")).strip()
        for k, rx in _ADAPT_RE:
            if rx.match(seg):
                return k
        return None

    # every parenthetical: "Huckleberry Finn (Abridged) (Abridged Classics)"
    for m in re.finditer(r"\(([^()]*)\)", t):
        k = kind_of(m.group(1))
        if k:
            base = clean(re.sub(r"\(([^()]*)\)", lambda x: "" if kind_of(x.group(1)) else x.group(0), t))
            return (k, base) if base else None
    m = re.match(r"^(.+?)(?:\s*[:|]\s*|\s+[-–—]\s+)([^:|]+)$", t)   # "The Alchemist: A Graphic Novel"
    if m:
        k = kind_of(m.group(2))
        if k:
            return k, clean(m.group(1))
        k = kind_of(m.group(1))                                       # "Abridged Classics : Little Women"
        if k:
            return k, clean(m.group(2))
    return None


# ───────────── visibility: which works the app lists (RULES.md "Visibility") ─────────────

def title_script(title: str | None) -> str:
    """Main script of a title's letters: 'bn', 'latin', 'arabic' (Arabic and Urdu) or 'other'
    (Korean, Chinese, Japanese, Devanagari, Cyrillic …); 'none' when it has no letters."""
    counts = {"bn": 0, "latin": 0, "arabic": 0, "other": 0}
    for ch in title or "":
        o = ord(ch)
        if 0x0980 <= o <= 0x09FF:
            counts["bn"] += 1
        elif not unicodedata.category(ch).startswith("L"):
            continue
        elif o < 0x0250 or 0x1E00 <= o <= 0x1EFF:
            counts["latin"] += 1
        elif 0x0600 <= o <= 0x06FF or 0x0750 <= o <= 0x077F or 0x08A0 <= o <= 0x08FF or 0xFB50 <= o <= 0xFEFF:
            counts["arabic"] += 1
        else:
            counts["other"] += 1
    best = max(counts, key=lambda k: counts[k])
    return best if counts[best] else "none"


# Exam guides, school/college textbooks, job and admission test prep. Title patterns are kept
# narrow: "ক্লাস" or "শ্রেণি" alone is not enough (ক্লাস ক্যাপটেন, শাসক শ্রেণীর সংকট are books).
_BN_ORD = (r"(?:[০-৯0-9]{1,2}(?:ম|য়|য|র্থ|ষ্ঠ|তম)?|প্রথম|দ্বিতীয়|দ্বিতীয|তৃতীয়|তৃতীয|চতুর্থ|পঞ্চম|ষষ্ঠ|সপ্তম|অষ্টম|নবম"
           r"|দশম|একাদশ|একদশ|দ্বাদশ|দাদ্বশ|প্লে|শিশু|নার্সারি|কেজি)")
_EN_NUM = r"(?:[0-9]{1,2}|[ivx]{1,4}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)"
_BN_CLASS_NUM = r"(?:[০-৯0-9]{1,2}|ওয়ান|টু|থ্রি|ফোর|ফাইভ|সিক্স|সেভেন|এইট|নাইন|টেন)"
_ACADEMIC_TITLE = re.compile(
    rf"{_BN_ORD}(?:\s*(?:[-–—,/]|ও|থেকে)\s*{_BN_ORD})*\s*শ্রেণ[িী](?!বিন্যাস|কক্ষ|সংগ্রাম|চেতনা|র(?!\s+জন্য))"
    rf"|[-–(]\s*ক্লাস\s*[-–]?\s*{_BN_CLASS_NUM}(?![ঀ-৿])"
    r"|এসএসসি|এইচএসসি|জেএসসি|জেডিসি|পিইসি|বিসিএস|এমসিকিউ|বাউবি|ইবতেদায়ি|ইবতেদায়ী|দাখিল"
    r"|সাজেশন|মডেল টেস্ট|টেস্ট পেপার|প্রশ্নব্যাংক|প্রশ্ন ব্যাংক|বোর্ড বই|একের ভিতর সব|একের ভেতর সব"
    r"|পাঠ্য? সহায়িকা|ভর্তি (?:গাইড|পরীক্ষা|প্রস্তুতি|সহায়িকা|সহায়িকা)|(?:অ্যাডমিশন|এডমিশন) গাইড"
    r"|নিয়োগ (?:গাইড|পরীক্ষা|প্রস্তুতি)|চাকরির প্রস্তুতি|চাকুরির প্রস্তুতি|শিক্ষক নিবন্ধন|ভাইভা গাইড|ডিপ্লোমা গাইড"
    r"|\(গাইড\)|[১২1-2](?:ম|য়|য|st|nd)\s*পত্র|[-–(]\s*(?:প্রথম|দ্বিতীয়|দ্বিতীয) পত্র"
    rf"|(?i:\bclass\s*[-–]?\s*{_EN_NUM}\b|\bclasses\s+{_EN_NUM}\s*(?:-|to|and)\s*{_EN_NUM}\b)"
    r"|(?i:\bquestion bank\b|\bmodel tests?\b|\btest papers?\b|\bsuggestions?\b|\badmission test\b"
    r"|\bsample (?:question )?papers\b|\bsolved papers\b|\bexam(?:ination)? guide\b|\bmcqs?\b"
    r"|\bpreliminary (?:exam|test)\b)"
    r"|\b(?:SSC|HSC|JSC|JDC|BCS|CBSE|ICSE|JEE|NEET)\b")
_ACADEMIC_SUBJECT = re.compile(
    r"^(?:Class\s*-?\s*\d|English Medium: Class|HSC|SSC|JSC|PSC|Class-5|BCS|Bank Job|Others Job Preparation"
    r"|Engineering Job|Techniques of Getting Job|Medical: Exams|Exam Preparation|Dakhil|Qawmi: Class|Alim"
    r"|Polytechnic|Diploma in Engineering|Banking Diploma|Academic|Bangladesh Open University"
    r"|Nursing, IHT|Admission|.*\bAdmission\b|.*Job Preparation|.*Recruitment|.*Entrance (?:Exam|Preparation)"
    r"|Primary Preliminary|.*: Honou?rs \d)", re.I)
# A title marker is not enough on a book the seller files as fiction or poetry
# (ক্লাস সেভেন ১৯৭৮ is a novel).
_LITERARY_SUBJECT = re.compile(r"novel|story|stories|poem|poetry|rhymes|fiction|thriller|mystery|horror|fables|drama", re.I)


def is_academic(title: str | None, subjects=()) -> bool:
    """Exam guide, school textbook or test-prep book (title marker, or a seller category)."""
    subjects = [s for s in subjects or () if s]
    if any(_ACADEMIC_SUBJECT.match(s) for s in subjects):
        return True
    return bool(title and _ACADEMIC_TITLE.search(unicodedata.normalize("NFC", title))
                and not any(_LITERARY_SUBJECT.search(s) for s in subjects))


def visibility(title: str | None, *, verified: bool, popular: bool, ol_only: bool, has_984: bool,
               has_bangla: bool, academic: bool) -> str:
    """'listed' | 'unlisted' | 'hidden' (RULES.md "Visibility"); overrides are applied later."""
    script = title_script(title)
    if script == "other" and not (verified and popular):
        return "hidden"
    if script == "arabic" or academic or (ol_only and not has_984 and not has_bangla):
        return "unlisted"
    return "listed"
