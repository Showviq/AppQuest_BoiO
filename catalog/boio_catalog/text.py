"""Text helpers: ISBN validation, script detection, name cleanup.

Search normalization lives in SQL (catalog.norm) so the app and the pipeline share
one definition; Normalizer below batches strings through it.
"""
from __future__ import annotations

import re
import unicodedata
from difflib import SequenceMatcher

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


_DOUBLE_SIGN = re.compile("([\u09be-\u09cc])\\1+")


def fix_typing(s: str | None) -> str | None:
    """Letter sequences that are never Bangla, only slips of the keyboard: a vowel sign typed twice (জীবনমুুখী), ৌ made
    of ে and ী (কেীশল), চট্র/ভট্রাচার্য for চট্ট/ভট্টাচার্য. Others (উঠােনে, পাহােড়) have more than one reading: a person or
    a patch decides."""
    if not s:
        return s
    s = _DOUBLE_SIGN.sub(r"\1", s).replace("\u09c7\u09c0", "\u09cc")
    return s.replace("চট্র", "চট্ট").replace("ভট্রা", "ভট্টা")


_HONORIFICS = re.compile(
    r"^(?:(?:dr|prof|professor|md|mohammad|muhammad|mr|mrs|ms|engr|sheikh|shaikh)\.?\s+)+", re.I
)


_NAME_SEP = re.compile(r"\s*(?:,|;|&|\band\b|\s+ও\s+|\s+এবং\s+|/)\s*")


def split_names(s: str | None) -> list[str]:
    """'A, B ও C' / 'A & B' → [A, B, C]. Separators inside brackets do not split:
    'সমরেশ বসু (ছদ্মনাম- কালকূট,ভ্রমর)' is one name."""
    if not s:
        return []
    parts, start, depth = [], 0, 0
    for m in re.finditer(r"[(\[]|[)\]]|" + _NAME_SEP.pattern, s):
        t = m.group()
        if t in "([":
            depth += 1
        elif t in ")]":
            depth = max(0, depth - 1)
        elif depth == 0:
            parts.append(s[start:m.start()])
            start = m.end()
    parts.append(s[start:])
    return [p for p in (clean(_PEN_NAME_NOTE.sub(" ", x)) for x in parts) if p and len(p) > 1]


# A pen-name note in a credit: 'সমরেশ বসু (ছদ্মনাম- কালকূট, ভ্রমর)' (77 Rokomari records) is সমরেশ বসু.
_PEN_NAME_NOTE = re.compile(r"\s*[(\[]\s*(?:ছদ্মনাম|ছদ্ম নাম|pen\s*-?\s*names?|pseudonyms?)\b[^)\]]*[)\]]", re.I)


class Normalizer:
    """Batch-normalizes via a SQL function (catalog.norm by default) with a local cache. Big batches of
    title keys are kept in clean.text_key (sql/021), so only new titles are computed."""

    STORE_FROM = 1000   # smaller batches are computed: cheaper than a second connection

    def __init__(self, conn: psycopg.Connection, fn: str = "catalog.norm"):
        assert fn in ("catalog.norm", "catalog.title_key")
        self.conn = conn
        self.fn = fn
        self.cache: dict[str, str | None] = {}
        self._version = None   # of the stored keys; False: nothing is stored

    def _stored_version(self):
        """Names what makes a key: every function of the schema (title_key calls norm) and the server."""
        if self._version is None:
            self._version = False
            if self.fn == "catalog.title_key" and isinstance(self.conn, psycopg.Connection) and self.conn.execute(
                    "SELECT to_regclass('clean.text_key')").fetchone()[0]:
                self._version = self.conn.execute(
                    """SELECT md5(version() || string_agg(pg_get_functiondef(p.oid), '' ORDER BY p.oid::regprocedure::text))::uuid
                       FROM pg_proc p WHERE p.pronamespace = 'catalog'::regnamespace AND p.prokind = 'f'""").fetchone()[0]
        return self._version

    def _prime_stored(self, todo: list, version) -> list:
        """Reads the stored keys; returns the texts that have none."""
        for i in range(0, len(todo), 20000):
            self.cache.update(self.conn.execute(
                "SELECT t, s.k FROM unnest(%s::text[]) AS t JOIN clean.text_key s ON s.h = md5(t)::uuid AND s.v = %s",
                (todo[i : i + 20000], version)).fetchall())
        return [t for t in todo if t not in self.cache]

    def _store(self, texts: list, version) -> None:
        """On a connection of its own: a build's transaction is long, and nobody should wait for its keys."""
        with psycopg.connect(self.conn.info.dsn, password=self.conn.info.password) as c:
            for i in range(0, len(texts), 20000):
                chunk = texts[i : i + 20000]
                c.execute("""INSERT INTO clean.text_key (h, v, k)
                             SELECT DISTINCT ON (1) md5(t)::uuid, %s, k FROM unnest(%s::text[], %s::text[]) AS x(t, k) ORDER BY 1
                             ON CONFLICT (h) DO UPDATE SET v = EXCLUDED.v, k = EXCLUDED.k WHERE clean.text_key.v <> EXCLUDED.v""",
                          (version, chunk, [self.cache[t] for t in chunk]))

    def prime(self, values) -> None:
        todo = list({v for v in values if v and v not in self.cache})
        version = len(todo) >= self.STORE_FROM and self._stored_version()
        if version:
            todo = self._prime_stored(todo, version)
        for i in range(0, len(todo), 20000):
            chunk = todo[i : i + 20000]
            rows = self.conn.execute(
                f"SELECT t, {self.fn}(t) FROM unnest(%s::text[]) AS t", (chunk,)
            ).fetchall()
            self.cache.update(rows)
        if version and todo:
            self._store(todo, version)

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
    # রাহিমাহুল্লাহ / rahimahullah (honorific suffix of scholars); শায়খ spelled out (shayakh)
    "rahimahullah", "rahimahulla", "rahimahumullah", "shayakh", "shaykh", "shayekh", "sayakh",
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
# The Arabic article written joined to the next word after a name (ইবনে রজব আল-হাম্বলী, Ibn Rajab
# al-Hanbali, আব্দুল্লাহ-আল-মিজান) is often left out: dropped. Kept when nothing but honorifics
# comes before it (মোঃ আল-আমিন: Al-Amin is the given name) and as a separate word (আল মাহমুদ).
_HYPHEN_AL = re.compile(r"(?:^|(?<=[\s-]))[ae][lr]-(?=[a-z])")


class _DropAl:
    """_HYPHEN_AL.sub("", s), but only after a word that is not an honorific."""

    @staticmethod
    def sub(_repl: str, s: str) -> str:
        out, named = [], False
        for tok in s.split():
            parts = tok.split("-")
            keep = []
            for i, p in enumerate(parts):
                w = re.sub(r"[^a-z]", "", p)
                if named and w in ("al", "ar", "el", "er") and i + 1 < len(parts) and parts[i + 1]:
                    continue
                keep.append(p)
                if len(w) >= 2 and w not in _NAME_STOP and w not in ("al", "ar", "el", "er"):
                    named = True
            out.append("-".join(keep))
        return " ".join(out)


_HYPHEN_AL = _DropAl()  # noqa: F811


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
    """See _name_keys; an "al-" that is the whole given name (আল-আমিন) is kept."""
    return _name_keys(name, True) or _name_keys(name, False)


def _name_keys(name: str | None, drop_al: bool) -> list[str]:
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
    if drop_al:
        s = _HYPHEN_AL.sub("", s)
    words = [_SURNAME.get(w, w) for w in re.findall(r"[a-z]+", s)
             if not (w in _NAME_STOP or len(w) == 1 or (bn and w in _BN_INITIALS))]  # initials: not comparable
    if ala:  # library romanization writes the silent inherent vowel: Guha = গুহ, Buddhadeba = বুদ্ধদেব;
        # and ব-ফলা as v (Biśvāsa = বিশ্বাস = Biswas)
        words = [re.sub(r"(?<=[^aeiou])a$", "", re.sub(r"(?<=[^aeiouv])v", "", w)) for w in words]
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
    no_al = [w for w in re.findall(r"[a-z]+", _HYPHEN_AL.sub("", s)) if not (len(w) == 1 or (bn and w in _BN_INITIALS))]
    variants = [raw, [_SURNAME.get(w, w) for w in raw]] + ([no_al] if no_al and no_al != raw else [])  # ব্যানার্জী is spelled out, Banerjee mapped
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


def names_compatible(a: str | None, b: str | None, loose: bool = False) -> bool:
    """Could these two spellings be one person? Phonetic keys equal or one edit apart, or one
    key is the start/end of the other (a name with or without a surname/pen-name part:
    "Rabindranath" / "Rabindranath Tagore"), or initials for the given names with the same
    surname ("G. M. Quader" = "Ghulam Muhammed Quader"). Used to vet links, never to make them.
    loose (a single shared ISBN with both sole authors: build `names_ok`) also accepts g = j
    (KESHAB GIPSY = কেশব জিপসী), one edit on keys of 5+ letters (Ashalaa Sen = আশালতা সেন,
    Anarjo = অনার্য) and ঁ written as n (Noor Ankhi = নূর আঁখি)."""
    if loose and a and b:
        alts = [(x, y) for x in {a, a.replace("ঁ", "ন")} for y in {b, b.replace("ঁ", "ন")}]
        return any(_names_compatible(x, y, True) for x, y in alts)
    return _names_compatible(a, b, False)


def _initials_match(a: str, b: str) -> bool:
    """'G. M. Quader' and 'Ghulam Muhammed Quader': a Latin name of initials + one surname whose
    surname sounds like the other's last word and whose initials are the first letters of the
    other's given names, in order (at least two)."""
    if _BN.search(a):
        return False
    words = re.findall(r"[a-z]+", _ascii_lower(a))
    if len(words) < 3 or any(len(w) > 1 for w in words[:-1]) or len(words[-1]) < 3:
        return False
    s = _HYPHEN_AL.sub("", _ascii_lower(romanize_bn(b) if _BN.search(b) else b))
    other = [w for w in re.findall(r"[a-z]+", s) if len(w) > 1]
    if len(other) != len(words):
        return False
    fold = lambda w: re.sub(r"(.)\1+", r"\1", _fold_word(w, True))  # noqa: E731
    return [w[0] for w in other[:-1]] == words[:-1] and fold(other[-1]) == fold(words[-1])


def _names_compatible(a: str | None, b: str | None, loose: bool) -> bool:
    ka, kb = name_keys(a), name_keys(b)
    gj = (lambda k: k.replace("g", "j")) if loose else (lambda k: k)  # noqa: E731
    for x in ka:
        for y in kb:
            x2, y2 = gj(x), gj(y)
            if keys_close(x2, y2) or (loose and _one_edit(x2, y2, 5)):
                return True
            s, l = sorted((x2, y2), key=len)
            if len(s) >= 6 and (l.startswith(s) or l.endswith(s)):
                return True
    # Short names and honorific-heavy ones (Shashi Tharoor, Muhammad Zamir = Muhammed Zamir,
    # V. I. Lenin): compare every word, in any order (Anoyara Haka Saiyada = আনোয়ারা সৈয়দ হক).
    if not a or not b:
        return False
    if _initials_match(a, b) or _initials_match(b, a):
        return True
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


def _one_edit(a: str, b: str, min_len: int) -> bool:
    """keys_close with a lower length floor (loose vetting only)."""
    if a == b:
        return True
    if min(len(a), len(b)) < min_len or abs(len(a) - len(b)) > 1:
        return False
    if len(a) == len(b):
        return sum(x != y for x, y in zip(a, b)) == 1
    if len(a) > len(b):
        a, b = b, a
    i = 0
    while i < len(a) and a[i] == b[i]:
        i += 1
    return a[i:] == b[i + 1:]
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


# Business words of publisher names in either script (and their library romanizations:
# Prakāśana, Pābaliśārsa, Pābalikeśansa, Limiṭeḍa, Sangstha), dropped before two publisher names
# are compared. Matched word by word on the accent-free spelling; the kept words keep theirs
# (names_compatible reads library romanization by its diacritics).
_PUB_BUSINESS_LATIN = re.compile(
    r"pr[ao]k[a-z]*s[a-z]*|publi[a-z]*|pub|pa?ba?li[sc][a-z]*|limited|limiteda|ltd|pvt|private|praibheta"
    r"|laibreri|library|house|press|presa|books?|bukasa|buksa|co|company|and|enda|ayanda|the|of|india|bharat"
    r"|bharata|sangstha|songstha|samstha|sanstha")
_PUB_BUSINESS_BN = re.compile(
    r"প্রকাশ\S*|পাবলি\S*|পাব্লি\S*|লিমিটেড|লিঃ|প্রাঃ|প্রাইভেট|লাইব্রেরি|লাইব্রেরী|হাউস|হাউজ|প্রেস|বুকস|বুক|অ্যান্ড|এন্ড"
    r"|ভারত|সংস্থা")


def publisher_core(name: str | None) -> str:
    """A publisher's name without business words and parentheses: 'আগামী প্রকাশনী' → 'আগামী',
    'Ānanda Pābaliśārsa' → 'ānanda', 'DHAKA PRAKASHANI' → 'dhaka'. Empty when nothing is left."""
    if not name:
        return ""
    s = re.sub(r"\([^)]*\)", " ", unicodedata.normalize("NFC", name)).lower()
    words = re.findall(r"[\wঀ-৿]+", s)
    keep = [w for w in words
            if not (_PUB_BUSINESS_BN.fullmatch(w) if _BN.search(w) else _PUB_BUSINESS_LATIN.fullmatch(_ascii_lower(w)))]
    return " ".join(keep)


def publisher_names_ok(a: str | None, b: str | None) -> bool:
    """Could these two publisher spellings be one house? Their names without business words
    (`publisher_core`) are compatible spellings (`names_compatible`: same sound in either
    script, one edit apart, one the start of the other; or `title_rom_close`: the same letters
    in either script, for short names like Mela = মেলা), or the full names are. Vets a
    single-ISBN link with a romanized side: one shared ISBN had put "DHAKA PRAKASHANI" inside
    আগামী প্রকাশনী and "imusti" inside আনন্দ পাবলিশার্স."""
    if not a or not b:
        return False
    ca, cb = publisher_core(a), publisher_core(b)
    if ca and cb and (ca == cb or names_compatible(ca, cb) or title_rom_close(ca, cb)):
        return True
    return names_compatible(a, b)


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


# What a shop adds to a title to sell the book: a prize or "bestseller" in a last bracket, and the same at the
# end of its Latin name, where the brackets are gone ("occupy the streets award winning authors books").
_SALES_BRACKET = re.compile(r"\s*[(\[][^()\[\]]*(?:পুরস্কার|পুরষ্কার|বেস্ট\s?সেলার|\baward|\bprize\b|best\s?sell|copies sold)[^()\[\]]*[)\]]\s*$", re.I)
_SALES_TAIL = re.compile(
    r"\s+(?:(?:the\s+)?(?:international|antorjatik)\s+(?:award\s+winning|best\s?seller)|award\s+winning(?:\s+authors?\s+books?)"
    r"|(?:rabindhra|rabindra)\s+award|(?:robindro|rabindra|bongkim|bonkim)\s+(?:sahitto\s+)?puros[kh]ar(?:\s?(?:prapto|bijoyi))?"
    r"|nobel\s+prize\s+winner(?:\s+s)?|(?:man\s+)?booker\s+prize(?:\s+winner)?(?:\s+(?:19|20)\d\d)?|pulitzer\s+prize\s+(?:19|20)\d\d"
    r"|commonwealth\s+writers\s+prize\s+\d{4}|(?:kali\s+o\s+kalam|anando|bongkim|jemkon|alaol|ganpith|ghanpith)\s+literary\s+award(?:\s+\d{4})?"
    r"|paperback|hardcover)\s*$", re.I)


def strip_sales_text(title: str | None, latin_name: bool = False) -> str | None:
    """A title without the shop's prize or bestseller words; latin_name: the shop's own Latin name, which has no
    brackets. A title that is nothing else ("Nobel Prize Winners") stays."""
    if not title:
        return title
    t = _SALES_BRACKET.sub("", title)
    if latin_name:
        t = _SALES_TAIL.sub("", t)
    t = re.sub(r"\s+", " ", t).strip(" -–—:|")
    return t if len(t) >= 2 and t != title.strip() else title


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
    x, y = title_rom(a), title_rom(b)
    return len(x) >= 4 and len(y) >= 4 and SequenceMatcher(None, x, y).ratio() >= 0.85


def digits_lost(title: str | None, title_rom: str | None) -> bool:
    """The title states a number in digits (a volume), its romanized form states none."""
    has = re.compile(r"\d").search
    return bool(title and title_rom and has(title) and not has(title_rom))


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
        key = re.sub(r"(\D)\1+", r"\1", "".join(parts))  # letters only: volume 22 is not volume 2
        if len(key) >= min_len and key not in out:
            out.append(key)
    return out


# A title that repeats itself after a separator: "1984 : Nineteen Eighty Four", "দেয়াল : Deyal",
# "এক পুলিশের ডায়েরি - পেপারব্যাক". Build step 5 keys such an edition also by its main part
# (docs/catalog/matching.md "Merging works": self-subtitle), so it joins the same author's work of that title. Only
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


# ───────────── visibility: which works the app lists (docs/catalog/types.md "Visibility") ─────────────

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
# Whole words: "History" is not "story".
_LITERARY_SUBJECT = re.compile(r"\b(?:novels?|story|stories|poems?|poetry|rhymes?|fiction|thrillers?|mystery|horror"
                               r"|fables?|drama)\b", re.I)


def is_academic(title: str | None, subjects=()) -> bool:
    """Exam guide, school textbook or test-prep book (title marker, or a seller category)."""
    subjects = [s for s in subjects or () if s]
    if any(_ACADEMIC_SUBJECT.match(s) for s in subjects):
        return True
    return bool(title and _ACADEMIC_TITLE.search(unicodedata.normalize("NFC", title))
                and not any(_LITERARY_SUBJECT.search(s) for s in subjects))


def work_is_academic(title: str | None, editions) -> bool:
    """Is the WORK an exam guide / textbook / test-prep book? (docs/catalog/types.md "Visibility")

    `editions` = [(edition title, [its subjects])]. A guide or a syllabus listing of one edition
    never makes a literary work academic: পদ্মানদীর মাঝি (67 editions) had one Rokomari listing
    under "HSC 1st Year: Compulsory Subject", মেঘনাদবধ কাব্য one under "Bangla Department: Honors".
    Academic when no seller files any edition as fiction/poetry (`_LITERARY_SUBJECT`) and either
    the work's own title has an academic marker, or at least half of its editions are academic on
    their own (`is_academic` on the edition's title and subjects)."""
    editions = [(t, [s for s in ss or () if s]) for t, ss in editions]
    if any(_LITERARY_SUBJECT.search(s) for _, ss in editions for s in ss):
        return False
    if title and _ACADEMIC_TITLE.search(unicodedata.normalize("NFC", title)):
        return True
    n = sum(1 for t, ss in editions if is_academic(t, ss))
    return bool(editions) and n * 2 >= len(editions)


def visibility(title: str | None, *, verified: bool, popular: bool, ol_only: bool, has_984: bool,
               has_bangla: bool, academic: bool) -> str:
    """'listed' | 'unlisted' | 'hidden' (docs/catalog/types.md "Visibility"); overrides are applied later."""
    script = title_script(title)
    if script == "other" and not (verified and popular):
        return "hidden"
    if script == "arabic" or academic or is_box_set(title) or (ol_only and not has_984 and not has_bangla):
        return "unlisted"
    return "listed"


# ───────────── what is a catalog entry (docs/catalog/taking-in.md "What is a catalog entry") ─────────────
# A catalog entry is a work: a creative or intellectual work in one or more editions or
# translations. A store's bundle of separate books and a non-book product are not catalog entries
# at all (build drops their records at extract; a bundle with an ISBN is kept in catalog.bundle).
# A magazine issue stays, as an unlisted entry of kind 'periodical'.

def _nfc_re(p: str, flags: int = re.I) -> re.Pattern:
    return re.compile(unicodedata.normalize("NFC", p), flags)


_W, _E = r"(?<![ঀ-৿])", r"(?![ঀ-৿])"
# Separate books sold in one box (docs/catalog/taking-in.md "Box sets"). One long work in volumes is not: "(১-৩ খণ্ড সেট)",
# "(2 volume set)", "Volumes 1-4 (Box Set)".
_BOX_SET = _nfc_re(
    r"\bbox(?:ed)?[\s-]*sets?\b|\bslip ?case\b|\bbox of books\b|\bgift (?:set|box)\b|\bcombo set\b"
    r"|\bset of (?:\d+|two|three|four|five|six|seven|eight|nine|ten)\b"
    r"|\b\d+\s*books?\s*(?:in one set|(?:box|collection )?set|collection|pack)\b|\b\d+ books?\)?\s*$|\bpack \(\d+ vol"
    rf"|(?:বক্স|বস্ক) ?সেট{_E}|বইয়ের সেট{_E}|{_W}একসেট বই{_E}")
_ONE_WORK = _nfc_re(rf"খ[ণন]্ড|\bvolumes? \d+\s*[-–]\s*\d+")


def is_box_set(title: str | None) -> bool:
    t = unicodedata.normalize("NFC", title or "")
    return bool(_BOX_SET.search(t)) and not _ONE_WORK.search(t)


# The store says it made the bundle: a retail bundle whatever else the record says.
_BUNDLE_STRONG = _nfc_re(r"রকমারি\s*(?:কালেকশন|প্যাকেজ|কম্বো)|\brokomari\s*(?:collection|package|combo)\b")
# Retail words: a bundle only when the record has no ISBN (a publisher's "Combo Set of 4 Books" or
# box set with its own ISBN is a published collection). Bare "প্যাকেজ" / "package" and bare
# "কালেকশন" are left out (আমলী প্যাকেজ, ফোটন কালেকশন can be book titles).
_BUNDLE_WEAK = _nfc_re(
    rf"{_W}কম্বো{_E}|\bcombo\b|{_W}বান্ডেল{_E}|\bbundle\b(?!\s+of\b)"
    r"|[০-৯0-9]+\s*(?:টি|টা|খানা)\s*বই"
    rf"|{_W}(?:সকল|সব)\s+বই|বই\s*(?:সমূহ|সমুহ){_E}"
    r"|বইয়ের\s*(?:সেট|কালেকশন|প্যাকেজ|কম্বো)|খ[ণন]্ডের\s*(?:সেট|কালেকশন)"
    r"|\bset of (?:\d+|two|three|four|five|six|seven|eight|nine|ten)\b|\b\d+\s*books?\s*(?:set|combo|collection|bundle|pack)\b|\bbooks?\s+(?:set|combo|bundle|pack)\b")


def bundle_marker(title: str | None, has_isbn: bool) -> bool:
    """Does the title say this is a store's bundle of separate books? 'মিসির আলি অমনিবাস
    (১ম-৩য় খণ্ড)(রকমারি কালেকশন)', 'রম্য-বিদ্রুপ কালেকশন -৪টি বই', 'অণুগল্প কম্বো' (no ISBN)."""
    if not title:
        return False
    t = unicodedata.normalize("NFC", title)
    return bool(_BUNDLE_STRONG.search(t) or (not has_isbn and _BUNDLE_WEAK.search(t)))


def strip_bundle_marker(title: str) -> str:
    """The title without the store's bundle words, so its volumes can be read: 'মিসির আলি অমনিবাস
    (১ম-৩য় খণ্ড)(রকমারি কালেকশন)' → 'মিসির আলি অমনিবাস (১ম-৩য় খণ্ড)'; 'তফসীরে নূরুল কোরআন
    (১-৩০ খণ্ডের সেট)' → 'তফসীরে নূরুল কোরআন (১-৩০ খণ্ড)'."""
    t = _BUNDLE_STRONG.sub(" ", unicodedata.normalize("NFC", title))
    t = _BUNDLE_SET.sub(r"\1", t)
    t = re.sub(r"\(\s*[-–—,:]*\s*\)", " ", re.sub(r"[\s\-–—,:]+\)", ")", t))
    return clean(t) or title


_BUNDLE_SET = _nfc_re(r"(খ[ণন]্ড)ের\s*(?:সেট|কালেকশন)")


# Sellers Rokomari credits as Publisher / Author on products that are not books: Sports World
# (football jerseys, balls, boots), Games World (Xbox / PlayStation / Nintendo games and consoles),
# Matador Group (pens). None of them has a single record with an ISBN, page count or edition.
_NON_BOOK_SELLERS = {"sports world", "games world", "matador group"}
# A CD / DVD sold on its own (an audio album, a video course): '(Video CD)', 'মোমবাতি তৈরি -সিডি',
# 'পাইথন পরিচিতি (ডিভিডি)', 'গ্রাফিক্স ডিজাইন( সিডি/ডিভিডি)'. A book that comes with a disc ('(সিডি সহ)',
# '(with CD)', '(বই ও সিডি)', '…শেখার বই (সিডি)') is a book.
_MEDIA_ONLY = _nfc_re(
    r"(?:\(\s*|[-–]\s*)(?:video\s*|ভিডিও\s*)?(?:cd|dvd|vcd|cd-rom|সিডি|ডিভিডি)(?:\s*/\s*(?:dvd|ডিভিডি))?\s*\)?\s*$")
_MEDIA_WITH_BOOK = _nfc_re(r"সহ|সহিত|\bwith\b|\band\b|\bbook\b|বই")
_MEDIA_CATEGORY = re.compile(r"^Multimedia CD/DVD$", re.I)
# Stationery Rokomari files under "Stationary": practice and practical notebooks (খাতা, নোট বুক),
# flashcards, puzzles, wall / wheel charts, matching cards, dominoes, learning pens.
_STATIONERY_CATEGORY = re.compile(r"^Stationa[ry]y$", re.I)
_STATIONERY_TITLE = _nfc_re(rf"খাতা|নোট\s*বুক|কার্ড|পাজেল|পাজল|চার্ট|ডোমিনো|\bpen\b|পেন{_E}|\bnote\s*book\b|\bflash\s*cards?\b|\bpuzzle\b|\bchart\b")
# A sticker sheet, under any category: 'প্রয়োজনীয় দু'আর স্টিকার' (not a book that comes with
# stickers: 'ডোরেমন কমিক্স (… স্টিকারসহ)').
_STICKER_TITLE = _nfc_re(r"স্টিকার(?!\s*সহ)|\bstickers?\b")
_WITH_STICKERS = _nfc_re(r"\bwith\b[^()]*\bstickers?\b")


def is_non_book_product(spec: dict, has_isbn: bool, category: str | None = None,
                        title: str | None = None) -> bool:
    """A Rokomari product that is not a book (docs/catalog/taking-in.md "What is a catalog entry"): no publisher,
    author, translator, editor or ISBN (keyboards, attar, routers …); or, without an ISBN, a
    non-book seller (Sports World, Games World, Matador Group), a CD / DVD sold on its own, a sticker
    sheet, or a stationery item filed under "Stationary" (a খাতা, flashcards, a puzzle, a chart)."""
    if not has_isbn and not any(spec.get(k) for k in ("Publisher", "Author", "Translator", "Editor")):
        return True
    credits = {(clean(spec.get(k)) or "").lower() for k in ("Publisher", "Author")} - {""}
    if credits & _NON_BOOK_SELLERS:
        return True
    if has_isbn:
        return False
    t = unicodedata.normalize("NFC", title or spec.get("Title") or "")
    cat = (category or "").strip()
    if _MEDIA_CATEGORY.search(cat) or (_MEDIA_ONLY.search(t) and not _MEDIA_WITH_BOOK.search(t)):
        return True
    if _STICKER_TITLE.search(t) and not _WITH_STICKERS.search(t):
        return True
    return bool(_STATIONERY_CATEGORY.search(cat) and _STATIONERY_TITLE.search(t))


def rokomari_flags(spec: dict, has_isbn: bool, category: str | None = None, title: str | None = None) -> int:
    """What a Rokomari product record says about itself (bits, see build.Cand.flags):
      1 = a retail bundle: a per-item price list ("No.": "Current Price", "01", "02" … prices of the
          books it bundles) or the publisher "রকমারি কালেকশন";
      2 = not a book (`is_non_book_product`): Rokomari sells keyboards, body spray, jerseys, pens,
          stickers, notebooks and CDs in the same feed."""
    f = 0
    if spec.get("No.") == "Current Price" and sum(1 for k in spec if re.fullmatch(r"\d\d", k)) >= 2:
        f |= 1
    if _BUNDLE_STRONG.search(unicodedata.normalize("NFC", str(spec.get("Publisher") or ""))):
        f |= 1
    if is_non_book_product(spec, has_isbn, category, title):
        f |= 2
    return f


# Magazine issues: a Rokomari category naming a magazine ("Literature Magazine: Monthly",
# "Deshi Magazine", "Computer & IT Magazines"). Special editions (Eid issues, anthologies such as
# সেরা সন্দেশ, often with an ISBN) are left alone.
_MAGAZINE_CATEGORY = re.compile(r"\bmagazines?\b(?!.*special edition)", re.I)


def is_periodical_category(subject: str | None) -> bool:
    return bool(subject and _MAGAZINE_CATEGORY.search(subject))


ENTRY_KINDS = ("periodical",)   # catalog rows that are not works (work.kind_hint → work.kind)


# A magazine issue named as one, from any source (the ISBN registry gives journals ISBNs):
# a volume and an issue number (৫ম বর্ষ, ৫ম সংখ্যা · বর্ষ ৯ সংখ্যা ১ · Vol. 16 No. 2), or a festival
# issue (ঈদ সংখ্যা, শারদীয় সংখ্যা, পূজা সংখ্যা, বৈশাখী সংখ্যা). "বিশেষ সংখ্যা" (special issue) counts only
# with a year: a book can be about one (মুজিব বর্ষের বিশেষ সংখ্যার অভিসন্দর্ভ). সংখ্যা must end the word.
_NUM = r"[0-9০-৯]+"
_ORD = r"(?:ম|য়|য়|র্থ|তম|ষ্ঠ|শ)?"
_ISSUE_END = r"(?![ঀ-৿])"
_VOLUME = _nfc_re(r"বর্ষ\s*[-:,(]?\s*" + _NUM + r"|" + _NUM + r"\s*" + _ORD + r"\s*বর্ষ")
_ISSUE = _nfc_re(r"সংখ্যা\s*[-:(]?\s*" + _NUM + r"|" + _NUM + r"\s*" + _ORD + r"\s*সংখ্যা" + _ISSUE_END)
_FESTIVAL_ISSUE = _nfc_re(r"(?:ঈদ|শারদীয়|শারদীয়|পূজা|পুজো|বৈশাখী)\s*সংখ্যা" + _ISSUE_END)
_SPECIAL_ISSUE = _nfc_re(r"বিশেষ\s*সংখ্যা" + _ISSUE_END)
_EN_VOL_ISSUE = re.compile(r"\bvol(?:ume)?\.?\s*(?:[0-9]+|[ivxlc]+)\b.{0,12}?\b(?:no|issue|number)\.?\s*[0-9]+", re.I)


def is_periodical_title(title: str | None) -> bool:
    """A title that names a magazine or journal issue (see the patterns above)."""
    if not title:
        return False
    t = unicodedata.normalize("NFC", title)
    return bool((_VOLUME.search(t) and _ISSUE.search(t)) or _FESTIVAL_ISSUE.search(t)
                or (_SPECIAL_ISSUE.search(t) and _TITLE_YEAR.search(t)) or _EN_VOL_ISSUE.search(t))


def entry_kind(*, has_isbn: bool, rokomari_only: bool, subjects=(), title: str | None = None) -> str | None:
    """'periodical' (a magazine issue) or None (a work): a Rokomari-only record with no ISBN filed
    under a magazine category, or any record titled as an issue (is_periodical_title). Bundles and
    non-book products never reach a work: build drops them at extract."""
    if rokomari_only and not has_isbn and any(is_periodical_category(s) for s in subjects or ()):
        return "periodical"
    if is_periodical_title(title):
        return "periodical"
    return None


# ───────────── book types (docs/catalog/types.md "Book types") ─────────────
# A work's type (work.kind_hint) decides where the app lists it and what readers can do with it
# (src/lib/book-types.ts): book (NULL) · academic · reference · report · periodical.
# Whole words in both scripts; Bangla case endings allowed (প্রতিবেদনের, জরিপে).
_BN_END = r"(?:ের|এর|ে|র|গুলো|সমূহ)?"
# Strong words name a report on their own; weak ones are also used for studies (Bangla Academy's
# বাংলা কারক সমীক্ষা, "A survey of Bengali literature") and count only with a year in the title.
_REPORT_TITLE = _nfc_re(
    _W + r"(?:প্রতিবেদন|রিপোর্ট|গেজেট)" + _BN_END + _E
    + r"|(?:জরিপ|শুমারি)" + _BN_END + _E      # also closing a compound: ব্যয়জরিপ, কৃষিশুমারি
    + r"|\b(?:reports?|census|proceedings|year\s?book|gazette|working\s+papers?|policy\s+brief)\b")
_REPORT_WEAK = _nfc_re(_W + r"সমীক্ষা" + _BN_END + _E + r"|\b(?:survey|baseline|evaluation|assessment)\b")
_TITLE_YEAR = _nfc_re(r"(?<![0-9০-৯])(?:19|20|১৯|২০)[0-9০-৯]{2}(?![0-9০-৯])")
# Books about writing reports: টেকনিক্যাল রিপোর্ট প্রণয়ন, Report Writing.
_REPORT_HOWTO = _nfc_re(r"(?:রিপোর্ট|প্রতিবেদন)\S*\s+(?:প্রণয়ন|প্রণয়ন|লিখন|লেখা|রচনা)|\breport\s+writing\b|\bhow\s+to\s+write\b")
_REFERENCE_TITLE = _nfc_re(
    _W + r"(?:অভিধান|ডিকশনারি|ডিকশনারী|বিশ্বকোষ|এনসাইক্লোপিডিয়া|এনসাইক্লোপিডিয়া|শব্দকোষ|পরিভাষা)" + _E    # bare: অভিধানের বাইরে is a book
    + r"|\b(?:dictionary|dictionaries|encyclopa?edia|thesaurus|glossary|lexicon)\b"
      r"|\batlas\s+of\b|\b(?:world|colou?r|pocket|mini|student'?s?|school|road|historical|concise)\s+atlas\b")


def is_report(title: str | None, institution: bool, subjects=()) -> bool:
    """A report or document (government/NGO report, census or survey volume, statistical
    yearbook, gazette, proceedings): published by an institution AND titled as one, and no seller
    files it as fiction or poetry. A trade house's "… রিপোর্ট" is a book (মুহিতের গোয়েন্দা রিপোর্ট
    is a novel; হামদুর রহমান কমিশন রিপোর্ট is sold as a book). "Statistics" alone is a subject."""
    if not (institution and title):
        return False
    t = unicodedata.normalize("NFC", title)
    if _REPORT_HOWTO.search(t):
        return False
    if not (_REPORT_TITLE.search(t) or (_REPORT_WEAK.search(t) and _TITLE_YEAR.search(t))):
        return False
    return not any(_LITERARY_SUBJECT.search(s) for s in subjects or () if s)


def is_reference(title: str | None, subjects=()) -> bool:
    """A dictionary, encyclopedia, thesaurus, glossary or atlas. "Atlas" needs its context
    ("Atlas of …", "World Atlas"): Atlas Shrugged and Cloud Atlas are novels. A seller's fiction or
    poetry category vetoes (The Dictionary of Lost Words)."""
    if not (title and _REFERENCE_TITLE.search(unicodedata.normalize("NFC", title))):
        return False
    return not any(_LITERARY_SUBJECT.search(s) for s in subjects or () if s)


def book_type(*, entry: str | None, academic: bool, report: bool, reference: bool) -> str | None:
    """work.kind_hint: periodical > report > academic > reference > book (None)."""
    if entry:
        return entry
    if report:
        return "report"
    if academic:
        return "academic"
    if reference:
        return "reference"
    return None


# ───────────── translator credited as author: titles and credits that prove nothing ─────────────
# (docs/catalog/matching.md "Merging works", translator credited as author)

# A title made only of these words names a genre or a subject, not one book: Bangladesh, Spoken
# English, Nursery Rhymes, রূপকথা, কবিতা, গল্প … (many unrelated books share it).
_GENERIC_TITLE_WORDS = {unicodedata.normalize("NFC", w) for w in """
bangladesh bangla english spoken grammar nursery rhymes rhyme poems poetry stories story tales fairy folk
dictionary vehicles animals birds fruits flowers alphabet abc numbers colours colors shapes my first book
the a an of and for kids children islam quran hadith history science math mathematics biology physics
chemistry essays selected collected complete works
বাংলাদেশ বাংলা ইংরেজি ইংলিশ স্পোকেন গ্রামার ব্যাকরণ নার্সারি রাইমস রাইমস্ রাইম ছড়া কবিতা গল্প গল্পের রূপকথা
রুপকথা উপকথা লোককাহিনি লোককাহিনী গান প্রবন্ধ নাটক উপন্যাস অভিধান ডিকশনারি ইতিহাস বিজ্ঞান গণিত ইসলাম
কুরআন কোরআন হাদিস হাদীস ও এবং আমার প্রথম বই শিশুদের ছোটদের সোনামণিদের মজার সেরা নির্বাচিত শ্রেষ্ঠ সমগ্র
""".split()}


def is_generic_title(title: str | None) -> bool:
    """Every word of the title is a genre / subject word ('Spoken English', 'নার্সারি রাইমস্',
    'বাংলাদেশ', 'রূপকথা'), or nothing is left."""
    words = re.findall(r"[a-z]+|[ঀ-৿]+", unicodedata.normalize("NFC", (title or "").lower()).replace("\u09bc", ""))
    norm = {unicodedata.normalize("NFC", w).replace("\u09bc", "") for w in _GENERIC_TITLE_WORDS}
    return all(w in norm or w.isdigit() for w in words)


# A selection or anthology: "গালিবের কবিতা", "মাহমুদ দারবিশের কবিতা", "চীনের রূপকথা", "তুরস্কের রূপকথা",
# "Selected Poems", "Tales from …", রচনাসমগ্র. Two selections with one title are different books.
_SELECTION = _nfc_re(
    r"[ঀ-৿](?:এর|ের|র|য়ের)\s+(?:শ্রেষ্ঠ\s+|সেরা\s+|নির্বাচিত\s+|নির্বাচিত\s+)?"
    r"(?:কবিতা|গল্প|ছড়া|রূপকথা|রুপকথা|উপকথা|লোককাহিনি|লোককাহিনী|লোককথা|গান|প্রবন্ধ|নাটক|কাহিনি|কাহিনী|কাব্য)"
    r"(?:\s*(?:সংগ্রহ|সংকলন|সমগ্র|গুচ্ছ))?\s*(?:[(\[:\-–].*)?$"
    r"|(?:^|\s)(?:[ঀ-৿]+\s+)?(?:রূপকথা|রুপকথা|উপকথা|লোককাহিনি|লোককাহিনী)\s*$"
    r"|রচনা\s*সমগ্র|রচনাসংগ্রহ|রচনাবল[ীি]"
    r"|\b(?:selected|collected|best|famous|great)\s+(?:poems|stories|short stories|tales|works|writings)\b"
    r"|\b(?:poems|stories|tales|fables|folk ?tales|fairy ?tales)\s+(?:of|from|by)\b|\bfolk ?tales\b|\bfairy ?tales\b")


def is_selection_title(title: str | None) -> bool:
    """A selection / anthology title (above): never the target of a translator credit."""
    return bool(title and _SELECTION.search(unicodedata.normalize("NFC", title)))


# Whoever publishes it chooses what is in it: শ্রেষ্ঠ গল্প, নির্বাচিত কবিতা, উপন্যাসসমগ্র, রচনাবলী, Selected Poems. Two publishers'
# books of that name by one writer are two books, unless a decision says they are the same choice (the user, 2026-12-27).
_GENRE = r"(?:গল্প|কবিতা|উপন্যাস|প্রবন্ধ|রচনা|নাটক|ছড়া|গান|কাব্য|রূপকথা|কিশোর|সাহিত্য|লেখা)"
_CHOSEN = r"(?:শ্রেষ্ঠ|সেরা|নির্বাচিত|বাছাই)"
_PUBLISHERS_CHOICE = _nfc_re(
    rf"{_CHOSEN}.*{_GENRE}|{_GENRE}.*{_CHOSEN}|সমগ্র|রচনাবল[ীি]|গ্রন্থাবল[ীি]|{_GENRE}\s?(?:সংগ্রহ|সংকলন|সঞ্চয়ন)"
    r"|\b(?:selected|best)\b.*\b(?:stories|poems|works|essays|novels|plays|writings)\b")


def is_publishers_choice(title: str | None) -> bool:
    """A selection or collected works: its contents are the publisher's, not the title's."""
    return bool(title and _PUBLISHERS_CHOICE.search(unicodedata.normalize("NFC", title.lower())))


# Credits that are not a person: "Not Applicable", "NA", "N/A", "Unknown", "অজ্ঞাত", "-", "Self"; a
# translator field's note ("Not Translated", "The book does not have a translator", "The original
# book is in English"); a degree or title left alone after a comma ("…, PhD", "…, psc", "Md").
_JUNK_CREDIT = re.compile(
    r"^(?:n\.?\s*/?\s*a\.?|not\s+applicable|none|no|nil|null|self|unknown|anonymous|various(?: authors?)?|others?"
    r"|not\s+translated|no\s+translat\w*|translator\s+not\s+(?:found|available)"
    r"|ph\.?\s*d\.?\)?|psc|ndc|mbbs|md|dr|prof|ed|eds|editor|author|translator|compiler"
    r"|অজ্ঞাত|অজানা|বিভিন্ন(?: লেখক)?|প্রযোজ্য নয়|প্রযোজ্য নয়|নাই|নেই|লেখক|সম্পাদক\)?|অনুবাদক|-+|\?+)$"
    r"|^(?:the\s+)?book\s+(?:does\s+not\s+have\s+a\s+translator|has\s+not\s+been\s+translated)$"
    r"|^(?:the\s+)?original\s+book(?:\s+is)?(?:\s+in\s+\w+)?$|^this\s+is\s+an?\s+original\s+(?:book|work)$", re.I)


# A credit with role labels inside (NANL, Excel Publishing Center and others): "Fatematuz Zohra
# Editor: Vishal Kumar Taunk.", "Author: A Author: B Language Editor: C", "Illustrated by: D Editor: E".
_ROLE_LABEL = re.compile(
    r"(?:\b(?:language|consultant|chief|associate|general)\s+)?\b(editor|edited|author|written|translator|translated|compiler|compiled"
    r"|standardi[sz](?:ed|ation)|reviewed|review|illustrated|illustration|illustrator|designed|executed)(?:\s+by)?\s*:"
    # Bangla labels: exact role words only, since a Bangla colon is also an abbreviation mark
    # ("মো:", "ডা:", "(অব:)"); visarga ঃ is written for the colon too ("সম্পাদনাঃ")
    r"|(?<![\u0980-\u09FF])(?:প্রধান\s+|ভাষা\s+|সহযোগী\s+|মূল\s+)?(সম্পাদনা|সম্পাদক|অনুবাদক|অনুবাদ|ভাষান্তর|রূপান্তর"
    r"|লেখক|রচনা|মূল|সংকলন|সংকলক|গ্রন্থনা|টীকা|অলংকরণ|চিত্রাঙ্কন|প্রচ্ছদ)\s*[:ঃ]", re.I)
_LABEL_ROLE = {"author": "authors", "written": "authors", "translator": "translators", "translated": "translators",
               "illustrated": None, "illustration": None, "illustrator": None, "designed": None, "executed": None,
               "লেখক": "authors", "রচনা": "authors", "মূল": "authors",
               "অনুবাদক": "translators", "অনুবাদ": "translators", "ভাষান্তর": "translators", "রূপান্তর": "translators",
               "অলংকরণ": None, "চিত্রাঙ্কন": None, "প্রচ্ছদ": None}


def labelled_credits(name: str, role: str) -> list[tuple[str | None, str]] | None:
    """[(role, name)] for a credit with role labels inside, else None. role is the field's own
    ('authors' / 'translators' / 'editors'), used for text before the first label; a label maps to
    authors, translators or editors, or None (an illustrator: not credited)."""
    labels = list(_ROLE_LABEL.finditer(name))
    if not labels:
        return None
    out, cur, pos = [], role, 0
    for m in labels:
        out += [(cur, n) for n in split_names(name[pos:m.start()].strip(" .;,"))]
        cur, pos = _LABEL_ROLE.get((m.group(1) or m.group(2)).lower(), "editors"), m.end()
    out += [(cur, n) for n in split_names(name[pos:].strip(" .;,"))]
    return out


def is_junk_credit(name: str | None) -> bool:
    return not name or bool(_JUNK_CREDIT.match(unicodedata.normalize("NFC", name).strip().strip(".").strip()))


# A publishing house credited as author (Rokomari: "এমদাদিয়া লাইব্রেরী" as author of 212 books it
# published, "মাকতাবাতুল ফাতাহ বাংলাদেশ", "সেবা প্রকাশনী", "Oxford University Press"): a house word.
# Bare "প্রকাশ" / "Prokash" is a given name (Jyotiprokash Datta, Prokash Kumar Das), so only the
# house forms count. A publisher's editorial board ("… সম্পাদনা পরিষদ", "Editorial Board") stays.
_HOUSE_CREDIT = _nfc_re(
    rf"লাইব্রেরী|লাইব্রেরি|প্রকাশনী|প্রকাশনা|প্রকাশন{_E}|পাবলিশার্স|পাবলিশার{_E}|পাবলিকেশন|পাবলিশিং|কুতুবখানা"
    r"|মাকতাবা|বুক\s*হাউস|বুক\s*ডিপো"
    r"|\blibrary\b|\bpublications?\b|\bpublishers?\b|\bpublishing\b|\bpress\b"
    r"|\bprokash(?:ani|oni|any|ony|on|ona|ana)\b|\bkutubkhana\b|\bmaktaba\w*|\bbook\s*(?:house|depot)\b")
_EDITORIAL_BOARD = _nfc_re(r"সম্পাদনা|সম্পাদক|পরিষদ|\beditorial\b|\bboard\b")


# An office credited instead of a person (NANL): "Director General Bangladesh Bureau of
# Statistics" as author and "মহাপরিচালক বাংলাদেশ পরিসংখ্যান ব্যুরো" as translator of ~300 BBS
# reports; split by a comma ("Director General", "Bangladesh Bureau of Statistics"); after a
# person ("Dr. Iftekharuzzaman", "Executive Director", "TIB"); "Registrar CCN University …".
_OFFICE_TITLE = _nfc_re(
    r"^\W*(?:the\s+)?(?:(?:additional|deputy|assistant|executive|managing)\s+)?(?:director(?:\s+general)?|chairman|chairperson"
    r"|secretary|registrar|controller|vice[- ]chancellor|commissioner|chief)\b"
    r"|^\W*(?:অতিরিক্ত\s+|উপ-?\s*|সহকারী\s+|নির্বাহী\s+|ব্যবস্থাপনা\s+)?(?:মহাপরিচালক|পরিচালক|চেয়ারম্যান|সচিব|রেজিস্ট্রার|নিয়ন্ত্রক|উপাচার্য|কমিশনার)"
    + _E)
_ORG_WORD = _nfc_re(
    r"\b(?:bureau|office|university|centre|center|institute|foundation|ministry|commission|board|society|council|bank"
    r"|organi[sz]ation|department|directorate|division|academy|authority|corporation|agency|trust|bangladesh)\b"
    r"|ব্যুরো|অফিস|কার্যালয়|বিশ্ববিদ্যালয়|কেন্দ্র|ইনস্টিটিউট|ফাউন্ডেশন|মন্ত্রণালয়|অধিদপ্তর|অধিদফতর|কমিশন|বোর্ড|পরিষদ"
    r"|ব্যাংক|বিভাগ|একাডেমি|কর্তৃপক্ষ|করপোরেশন|সংস্থা|বাংলাদেশ|^[A-Z]{2,6}$")


# A library catalogue heading for a government body (Open Library): "Bangladesh.", "Bangladesh.
# Parisaṃkhyāna Byuro", "India. Ministry of Education", "West Bengal (India). Education Directorate".
_JURISDICTION_HEADING = re.compile(
    r"^(?:Bangladesh|East Pakistan|Pakistan|India|West Bengal(?: \(India\))?|Bengal(?: \(India\))?|Great Britain|United States)\.(?:\s+(.*))?$")


def _bare_office(name: str) -> bool:
    m = _OFFICE_TITLE.search(name)
    return bool(m) and not re.search(r"[\wঀ-৿]", name[m.end():])


def office_credits(names: list[str]) -> tuple[list[str], list[str]]:
    """Split credits into (people kept, organisations named by office credits). An office credit is
    dropped: a title naming an organisation ("Director General Bangladesh Bureau of Statistics",
    "Director Nazrul Research Centre", "Chief Advisers Office"), or a bare title ("Director General",
    "মহাপরিচালক") together with the organisation credited right after it. A person's name never
    starts with a title, and a title followed by a person's name is left alone."""
    kept, orgs, skip = [], [], False
    for i, raw in enumerate(names):
        n = unicodedata.normalize("NFC", raw).strip().strip('"').strip()
        if skip:
            skip = False
            if _ORG_WORD.search(n):
                orgs.append(n)
                continue
        j = _JURISDICTION_HEADING.match(n)
        if j:
            if j.group(1) and clean(j.group(1)):
                orgs.append(clean(j.group(1)).rstrip("."))
            continue
        m = _OFFICE_TITLE.search(n)
        if m and _bare_office(n):
            skip = True
            continue
        if m and _ORG_WORD.search(n[m.end():]):
            orgs.append(clean(n[m.end():]) or n)
            continue
        kept.append(raw)
    return kept, orgs


# A publisher's editorial group credited as author (NANL / Rokomari guides): "GENESIS Expert Panel"
# (Banglamed, ~180 books), "Panjeree Editorial Board", "পাঞ্জেরী সম্পাদনা পর্ষদ", "MN Editorial Team",
# "Board of Editors". Bare "Team X" / "টিম X" stays: টিম is also the name Tim (টিম মার্শাল), and an
# institution called a board ("The College Board") is not an editorial group.
_GROUP_CREDIT = _nfc_re(
    r"\b(?:expert|editor|editorial|experts)\s+panel\b|\bpanel\s+of\s+(?:experts|editors)\b"
    r"|\beditorial\s+(?:board|team|committee|commitee|panel|department|cell|wing)\b|\bboard\s+of\s+editors\b"
    r"|\b(?:pedagogy|edification|content|academic|research)\s+team\b|\bexpert\s+team\b"
    r"|সম্পাদনা\s*(?:পর্ষদ|পরিষদ|বোর্ড|কমিটি|প্যানেল)|সম্পাদকমণ্ডলী|সম্পাদকমন্ডলী|সম্পাদকীয়\s*(?:পর্ষদ|বোর্ড|প্যানেল)"
    r"|বিশেষজ্ঞ\s*(?:প্যানেল|টিম|পর্ষদ|পরিষদ)")


def is_group_credit(name: str | None) -> bool:
    """A publisher's editorial or expert group, not a person: build drops it from the credits."""
    return bool(name and _GROUP_CREDIT.search(unicodedata.normalize("NFC", name)))


def is_house_credit(name: str | None) -> bool:
    """Does this author credit name a publishing house, not a person? Build moves it out of the
    authors (to the publisher, when the record names none)."""
    if not name:
        return False
    n = unicodedata.normalize("NFC", name)
    return bool(_HOUSE_CREDIT.search(n) and not _EDITORIAL_BOARD.search(n))


# A credit that is not a person (docs/catalog/people.md "Linking people": not a person). Organisation words are
# whole words in either script: সংঘমিত্রা চক্রবর্তী and Saṅghamitrā are names, সংঘ / Saṅgha are not;
# a person's disambiguator in brackets ("মামুন রশীদ (ব্যাংকার)") is not read, "(Organization)" is.
# Never সরকার (a surname as often as "government") and never an all-caps name on its own.
_CREDIT_ORG = _nfc_re(
    r"\b(?:committee|association|society|council|institute|institution|university|departments?|ministry|directorate"
    r"|bureau|foundation|commission|academy|akademi|organi[sz]ation|project|government|bank|unicef|unesco|undp|brac"
    r"|press|centre|center|trust|club|forum|network|limited|ltd|board|office|school|college|madrasa|parishad|samiti"
    r"|kamiṭi|kamiti|saṅgha|saṃgha|sangha|biśvabidyālaẏa|bibhāga|maṅtraṇālaẏa|mantraṇālaẏa|ekāḍemī|ākādemi"
    r"|sosāiṭi|esosiẏeśana|ṭrāsṭa|parishada|kamiśana|adhidaptara"
    r"|conference|seminar|workshop|symposium|congress|sammelana|mahāsammelana|semināra|pradarśanī|karmaśibira)\b"
    r"|(?<=\w\s)kendra\b"   # Kendra Elliot: a given name first
    # Bangla: not the first word (প্রকল্প ভট্টাচার্য is a name; … প্রকল্প, বাংলা একাডেমি are not)
    + r"|(?<=[ঀ-৿]\s)(?:কমিটি|সংঘ|সমিতি|পরিষদ|সোসাইটি|ইনস্টিটিউট|বিশ্ববিদ্যালয়|বিভাগ|মন্ত্রণালয়|অধিদপ্তর|অধিদফতর|ব্যুরো"
    r"|ফাউন্ডেশন|কমিশন|একাডেমি|একাডেমী|সংস্থা|প্রকল্প|ব্যাংক|কেন্দ্র|ট্রাস্ট|ক্লাব|ফোরাম|বোর্ড|দপ্তর|বিদ্যালয়"
    r"|মহাবিদ্যালয়|মাদ্রাসা)" + _E)
_CREDIT_ORG_NOTE = _nfc_re(r"\(\s*(?:organi[sz]ation|organisation|project|association|seminar)\s*[):]")
_CREDIT_JUNK = re.compile(r"(?i)^[\W\d০-৯_]*$|^\W*(?:et\.? al|and others|others|ed|eds|comp|trans|tr|অন্যান্য|প্রমুখ|সম্পাদিত"
                          r"|অনূদিত|সংকলিত|সম্পাদক|সম্পাদনা|অনুবাদ|অনুবাদক|লেখক|editor|translator|compiler|author)\W*$")
_NOT_A_NAME = {"বই", "বাংলা", "ঢাকা", "গৃহ", "মান", "book", "books", "bangla", "dhaka"}
_BN_SIGNS = re.compile(r"[ঁ-ঃ়-্ৗ]")


def credit_kind(name: str | None) -> str | None:
    """'junk': a placeholder, no letters, initials only (M.H., A. A., T. I. M. E.), one Latin word
    of 1–2 letters or a one-word non-name (বাংলা, ঢাকা, বই); 'organisation': an organisation word
    (committee, সংঘ, কেন্দ্র, Bibhāga, Mantraṇālaẏa …: corporate credit, docs/catalog/people.md "Corporate
    author"); else None. A single Bangla word of 2+ letters is a nickname or pen name (অপু, ভাস) and
    two short Latin words an East Asian name (Mo Yan), both kept."""
    if not name:
        return "junk"
    n = unicodedata.normalize("NFC", name).strip()
    n = re.sub(r"\s*\((?:members? )?editorial boards?\)", "", n, flags=re.I)   # a role note
    toks = re.findall(r"(?:[^\W\d_]|[ঁ-ঃ়-্ৗ])+", n)   # Bangla signs are marks, not letters
    bn = bool(_BN.search(n))
    if is_junk_credit(n) or _CREDIT_JUNK.match(n) or not toks or n.lower().strip(" .") in _NOT_A_NAME \
            or all(len(t) == 1 for t in toks) or (len(toks) == 1 and len(toks[0]) <= 2 and not bn) \
            or (len(toks) == 1 and bn and len(_BN_SIGNS.sub("", toks[0])) <= 1):
        return "junk"
    bare = re.sub(r"\([^()]*\)", " ", n)
    if _CREDIT_ORG.search(bare) or _CREDIT_ORG_NOTE.search(n):
        return "organisation"
    return None



# A publisher field that names no publisher: library placeholders (s.n. = sine nomine, n.p.,
# "publisher not identified") and "imusti", an Amazon seller that Open Library imports list among
# the publishers. As a publisher name they joined real houses on a shared ISBN ("n:s n" inside
# আনন্দ পাবলিশার্স); build skips them (Open Library: the next publisher listed).
_JUNK_PUBLISHER = re.compile(r"^\W*(?:s\.?\s*n|n\.?\s*p|n\s*/\s*a|na|unknown(?: publisher)?|not available|imusti"
                             r"|publisher not identified)\W*$", re.I)


def is_junk_publisher(name: str | None) -> bool:
    return bool(name and _JUNK_PUBLISHER.match(name.strip()))

# "Surname, Given" as libraries file a name (Ganguli, Taraknath; Rasul, Md. Abdullah.; Dāśa,
# Asitābha.): Latin script (with diacritics), one comma, a one-word surname that is not a given-name
# word (Abdul, Karim Sarkar), no degree or "and others" after the comma. A trailing title (Dr.,
# Prof., Frau) is dropped.
_INV_WORD = re.compile(r"^[^\W\d_][\w'’.-]*$")
_GIVEN_FIRST = {"abdul", "abdur", "abdus", "abu", "md", "mohammad", "muhammad", "mohammed", "mohd", "a", "s"}
_TITLE_TAIL = re.compile(r"\s+(?:dr|ḍa|ḍaḥ|prof|professor|mr|mrs|ms|frau|herr|sri|shri|advocate|engr|journalist)\.?$", re.I)
_NOT_GIVEN = re.compile(r"\b(?:jr|sr|ii|iii|iv|phd|ph\.?\s*d|m\.d|esq|ed|eds|comp|trans|editor|author|and|others|et|al)\b\.?", re.I)


def _latin(s: str) -> bool:
    return all(not ch.isalpha() or unicodedata.name(ch, "").startswith("LATIN") for ch in s)


def uninvert_name(name: str) -> str:
    """"Ganguli, Taraknath" → "Taraknath Ganguli"; anything else unchanged."""
    if not name or name.count(",") != 1 or not _latin(name) or "(" in name:
        return name
    sur, given = (x.strip() for x in name.split(","))
    if not _INV_WORD.match(sur) or not sur[0].isupper() or sur.lower().rstrip(".") in _GIVEN_FIRST:
        return name
    given = given.rstrip()
    while True:
        g2 = _TITLE_TAIL.sub("", given)
        if g2 == given:
            break
        given = g2
    if not given or _NOT_GIVEN.search(given) or not given[0].isupper():
        return name
    words = given.split()
    if len(words) > 5 or not all(_INV_WORD.match(w) and w[0].isupper() for w in words):  # rai bahadur: a title
        return name
    if given.endswith(".") and len(words[-1].rstrip(".")) > 3:
        given = given[:-1]  # the catalogue's closing full stop, not an initial
    return f"{given} {sur.rstrip('.')}"


# titles before a name: left out when two spellings are compared
HONORIFIC = {unicodedata.normalize("NFC", x) for x in (
    "ড ড. ডঃ ডা ডা. ডাঃ মো মো. মোঃ মোহাম্মদ মুহাম্মদ মোহাম্মাদ মুহম্মদ মোহম্মদ প্রফেসর অধ্যাপক বিচারপতি মেজর জেনারেল কর্নেল লে ব্রিগেডিয়ার অব অব. "
    "সৈয়দ বেগম কাজী শেখ আ dr dr. md md. mohammad muhammad mohammed prof prof. professor justice sir major general").split()}
_FOLD = str.maketrans({"ী": "ি", "ূ": "ু", "ণ": "ন", "শ": "স", "ষ": "স", "য": "জ", "ঙ": "ং", "ঁ": None, "\u09cd": None, "\u09bc": None, "\u200c": None, "\u200d": None})


def name_words(n: str) -> list[str]:
    n = unicodedata.normalize("NFC", n).lower()
    return [f for w in re.split(r"[\s,()]+", n) if w and w not in HONORIFIC
            and (f := unicodedata.normalize("NFD", w).translate(_FOLD).strip(".:-'"))]


def same_name(a: str, b: str) -> bool:
    """One person's name in two spellings: titles left out, nearly the same letters, or one name's words within the other's."""
    x, y = name_words(a), name_words(b)
    if not x or not y:
        return False
    if SequenceMatcher(None, "".join(x), "".join(y)).ratio() >= 0.85:
        return True
    return min(len(x), len(y)) >= 2 and (set(x) <= set(y) or set(y) <= set(x))
