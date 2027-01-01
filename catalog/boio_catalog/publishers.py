"""Publishers: duplicate merges, clean names, kind / country, self-published status, listing.

docs/catalog/publishers.md "Publishers" is the rule book.
Pure functions (no database): build.py calls them at step 4 (merges), in the edition loop (each
edition's publisher status) and when it writes the publisher rows (profile fields).

  * Merges are provable or not made: the registry's registrant block plus the same name, or the
    same name across scripts plus a shared book (or two shared authors). Anything weaker goes to
    review (`publisher_dup`). Two clusters that both have a Bangla name never join by name alone.
  * A source string is kept as it came (catalog.alias, edition.extra.publisher_source); the
    display name drops a distributor ("… : paribeśaka De Buka Sṭora") and a country or city tag
    ("(ভারত)", "(India)", "(চট্টগ্রাম)") into their own fields.
  * Self-published is a per-edition status with evidence, never a silent rewrite: a publisher
    named like the book's author may be a source error (the ISBN sits in another house's
    registrant block, or the registry names a house for it).
"""
from __future__ import annotations

import re
import unicodedata
from collections import Counter
from dataclasses import dataclass, field
from difflib import SequenceMatcher

from .text import (_PUB_BUSINESS_BN, _PUB_BUSINESS_LATIN, _ascii_lower, is_bangla, name_keys, names_compatible,
                   publisher_core, title_rom)

_BN = re.compile(r"[ঀ-৿]")
_ALA = re.compile(r"[āīūṛṝḷśṣṇṅñṭḍṃḥẏ]")   # library (ALA-LC) romanization, as in Open Library

# ───────────────────────── names ─────────────────────────

# A distributor inside a publisher field (Open Library's library records of Kolkata books):
# "Gaṅgotrī Prakāśanī : paribeśaka De Buka Sṭora", "Aperā; paribeśaka Naba Grantha Kuṭira",
# "Paribeśaka Nātha Brādārsa" (distributor only), "[Distributors], Rubi Enterprise". A company
# called "… Publishers and Distributors" is a name, not a split: the word must start the field or
# follow a separator. "Paribeśa Adhidaptara" (Department of Environment) is no distributor.
_DIST_WORD = (r"(?:ekam[aā]tra\s+)?(?:paribe[sś](?:aka|an[aā]ẏa|an[aā]y?a|an[aā]kendra|an[aā]|ana)"
              r"|পরিবেশক|পরিবেশনা(?:য়)?|sole\s+distributors?|distributors?|distributed\s+by)")
_DIST_SPLIT = re.compile(r"(?i)(?:^|\s*[;:,\]\[]+\s*)\[?\s*" + _DIST_WORD + r"\s*\]?\s*[:,]?\s*")
_DIST_SUFFIX = re.compile(r"(?i)^(.+?)\s+(?:paribe[sś]aka|পরিবেশক)\s*$")   # "Amr̥tabāṇī Paribeśaka"
_TRIM = " \t[](){};:,.-–—"

# Trailing tags in a store's publisher name: a country (Rokomari marks imports "(ভারত)", "(India)"),
# a city, or something else (an acronym "(ইউ পি এল)", a disambiguator "(ইসলামিক)", "(ফকিরাপুল)"),
# which stays in the name.
_IN_TAG = re.compile(r"(?i)^(?:india|indian|ndia|ভারত|ইন্ডিয়া|ইন্ডিয়া|ইন্ডিয়া|ইণ্ডিয়া|kolkata|calcutta|কলকাতা|কোলকাতা)$")
_OTHER_TAG = re.compile(r"(?i)^(?:saudi arabia|সৌদি আরব|uk|u\.k\.|united kingdom|usa|u\.s\.a\.?|pakistan|পাকিস্তান"
                        r"|lebanon|malaysia|egypt|uae|singapore|london|new york)$")
# Cities (not neighbourhoods: "(মুগদা)", "(ফকিরাপুল)" tell two houses of one name apart and stay).
CITIES = {  # spelling (lower, NFC) → (city, country)
    **{k: ("Dhaka", "BD") for k in ("ঢাকা", "dhaka", "dacca", "ḍhākā", "dhākā", "dhaka, bangladesh", "ḍhākā, bāṃlādeśa")},
    **{k: ("Chattogram", "BD") for k in ("চট্টগ্রাম", "চট্রগ্রাম", "chittagong", "chattogram", "caṭṭagrāma", "caṭṭagrām")},
    **{k: ("Sylhet", "BD") for k in ("সিলেট", "sylhet", "sileṭa", "sileṭ")},
    **{k: ("Rajshahi", "BD") for k in ("রাজশাহী", "rajshahi", "rājaśāhī")},
    **{k: ("Khulna", "BD") for k in ("খুলনা", "khulna", "khulanā")},
    **{k: ("Barishal", "BD") for k in ("বরিশাল", "barishal", "barisal", "bariśāla")},
    **{k: ("Rangpur", "BD") for k in ("রংপুর", "rangpur", "raṃpura")},
    **{k: ("Bogura", "BD") for k in ("বগুড়া", "বগুড়া", "bogura", "bogra", "baguṛā")},
    **{k: ("Mymensingh", "BD") for k in ("ময়মনসিংহ", "ময়মনসিংহ", "mymensingh", "maẏamanasiṃha")},
    **{k: ("Cumilla", "BD") for k in ("কুমিল্লা", "comilla", "cumilla", "kumillā")},
    **{k: ("Kolkata", "IN") for k in ("কলকাতা", "কোলকাতা", "kolkata", "calcutta", "kalakātā", "kalikātā", "kolakātā",
                                      "kolkata, india", "kalikata", "kalakata")},
    **{k: ("Howrah", "IN") for k in ("hāoṛā", "howrah", "হাওড়া", "হাওড়া")},
    **{k: ("Agartala", "IN") for k in ("āgaratalā", "agartala", "আগরতলা")},
    **{k: ("New Delhi", "IN") for k in ("new delhi", "delhi", "nayī dillī", "dillī")},
    **{k: ("Guwahati", "IN") for k in ("guwahati", "gauhati", "guẏāhāṭi")},
    **{k: ("Imphal", "IN") for k in ("imphala", "imphal")},
    **{k: ("Mumbai", "IN") for k in ("mumbai", "bombay")},
    **{k: ("Chennai", "IN") for k in ("chennai", "madras")},
    **{k: ("Silchar", "IN") for k in ("silchar", "śilacara")},
    **{k: ("Shantiniketan", "IN") for k in ("śāntiniketana", "santiniketan", "shantiniketan")},
}
_COUNTRY_WORDS = {  # Rokomari "Country", a place's country part
    "bangladesh": "BD", "বাংলাদেশ": "BD", "made in bangladesh": "BD", "bāṃlādeśa": "BD",
    "india": "IN", "ভারত": "IN", "bhārata": "IN",
    "abroad": None, "বিদেশী": None,   # Rokomari's "imported": India or elsewhere
}


def _nfc(s: str) -> str:
    return unicodedata.normalize("NFC", s)


def _strip(s: str | None) -> str | None:
    if not s:
        return None
    s = re.sub(r"\s+", " ", s.replace("[", " ").replace("]", " ")).strip(_TRIM)
    return s or None


def place(s: str | None) -> tuple[str | None, str | None]:
    """A place name (Open Library publish_places, a tag) → (city, country), (None, country) or (None, None)."""
    if not s:
        return None, None
    k = _nfc(s).lower().strip(" []().,")
    if k in CITIES:
        return CITIES[k]
    if k in _COUNTRY_WORDS:
        return None, _COUNTRY_WORDS[k]
    head = k.split(",")[0].strip()
    if head in CITIES:
        return CITIES[head]
    tail = k.rsplit(",", 1)[-1].strip()
    if tail in _COUNTRY_WORDS:
        return None, _COUNTRY_WORDS[tail]
    return None, None


def country_word(s: str | None) -> str | None:
    """Rokomari's "Country" field → BD / IN / other (None when empty)."""
    if not s or not s.strip():
        return None
    k = _nfc(s).strip().lower()
    return _COUNTRY_WORDS[k] if k in _COUNTRY_WORDS else "other"


@dataclass
class Parsed:
    name: str | None          # the publisher, without distributor or country/city tag
    distributor: str | None = None
    city: str | None = None
    country: str | None = None   # from a tag only: BD / IN / other
    tag: str | None = None       # the stripped tag as written


def parse_name(raw: str | None) -> Parsed:
    """Split a source's publisher field: "Gaṅgotrī Prakāśanī : paribeśaka De Buka Sṭora" →
    Gaṅgotrī Prakāśanī + distributor De Buka Sṭora; "দে’জ পাবলিশিং (ভারত)" → দে’জ পাবলিশিং, IN;
    "শব্দশিল্প প্রকাশন (চট্টগ্রাম)" → শব্দশিল্প প্রকাশন, Chattogram; "Paribeśaka Nātha Brādārsa"
    → no publisher, distributor Nātha Brādārsa. Other tags stay in the name."""
    if not raw:
        return Parsed(None)
    s = _nfc(raw).strip()
    out = Parsed(s)
    m = _DIST_SPLIT.search(s)
    if m:
        pub, dist = s[:m.start()], s[m.end():]
        out.name, out.distributor = _strip(pub), _strip(dist)
    else:
        m = _DIST_SUFFIX.match(s)
        if m:
            out.name, out.distributor = None, _strip(m.group(1))
    if out.name:
        t = re.search(r"\s*[(\[]\s*([^()\[\]]+?)\s*[)\]]?\s*$", out.name)
        if t and t.start() > 0:
            tag = t.group(1).strip(" .")
            rest = out.name[:t.start()].strip()
            low = tag.lower()
            if _IN_TAG.match(low):
                out.country, out.tag = "IN", tag
                if low in ("kolkata", "calcutta", "কলকাতা", "কোলকাতা"):
                    out.city = "Kolkata"
            elif _OTHER_TAG.match(low):
                out.country, out.tag = "other", tag
            elif low in CITIES:
                out.city, out.country = CITIES[low]
                out.tag = tag
            if out.tag and rest:
                out.name = rest
    return out


def display_name(raw: str | None) -> str | None:
    p = parse_name(raw)
    return p.name


# Business-word families: two names whose business words are both present must share a family
# (প্রকাশনী ~ Publications, but "Book House" ≠ প্রকাশনী, "Press" ≠ "Books": Bantam Press ≠ Bantam Books,
# সালমান প্রকাশনী ≠ Solemania Book House).
_FAMILIES = (
    ("P", re.compile(r"(?:pr[ao]k[a-z]*s|prakas|prakaś|প্রকাশ|publi|pub$|pa?ba?li[sc]|pābali|pābli|পাবলি|পাব্লি)")),
    ("L", re.compile(r"(?:library|laibreri|lāibrerī|লাইব্রের)")),
    ("H", re.compile(r"(?:^house$|হাউস|হাউজ)")),
    ("B", re.compile(r"(?:^books?$|^buk|বুক)")),
    ("R", re.compile(r"(?:^press$|^presa$|প্রেস)")),
    ("S", re.compile(r"(?:sangstha|songstha|samstha|sanstha|সংস্থা)")),
)


def families(name: str | None) -> set[str]:
    if not name:
        return set()
    s = re.sub(r"\([^)]*\)", " ", _nfc(name)).lower()
    out = set()
    for w in re.findall(r"[\wঀ-৿]+", s):
        biz = _PUB_BUSINESS_BN.fullmatch(w) if _BN.search(w) else _PUB_BUSINESS_LATIN.fullmatch(_ascii_lower(w))
        if not biz:
            continue
        a = _ascii_lower(w) if not _BN.search(w) else w
        for f, rx in _FAMILIES:
            if rx.search(a):
                out.add(f)
    return out


def _core(name: str) -> str:
    return publisher_core(re.sub(r"\([^)]*\)", " ", parse_name(name).name or name))


def name_key(name: str | None) -> str | None:
    """Main sound key of a publisher's name without business words (no ch = k variant: চ)."""
    if not name:
        return None
    k = name_keys(_core(name))
    return k[0] if k else None


def _compact(name: str) -> str:
    return title_rom(re.sub(r"\([^)]*\)", " ", parse_name(name).name or name))


def names_alike(a: str | None, b: str | None) -> bool:
    """Strict: could these two spellings be one house's name? Used only together with other
    evidence (a registrant block, a shared book or two shared authors), never alone.
      - the whole name spelled alike in either script (Bidyaprakash = Bidya Prakash, title_rom), or
      - the name without business words has the same sound key AND ≥ 85% the same letters (vowels
        kept: শব্দকোষ ≠ Shabdochash, অনঘ ≠ Agamee), or, for names too short for a sound key, the
        same letters (অনন্যা = Ananya);
      - business words, when both names have them, of one family (প্রকাশনী ~ Publications; "Book
        House" ≠ প্রকাশনী; Press ≠ Books);
      - country tags, when both have one, equal (দীপ প্রকাশন (ভারত) ≠ দীপ প্রকাশন only if both tagged)."""
    if not a or not b:
        return False
    pa, pb = parse_name(a), parse_name(b)
    if pa.country and pb.country and pa.country != pb.country:
        return False
    if not pa.name or not pb.name:
        return False
    fa, fb = families(pa.name), families(pb.name)
    if fa and fb and not (fa & fb):
        return False
    xa, xb = _compact(a), _compact(b)
    if len(xa) >= 6 and xa == xb:
        return True
    ca, cb = _core(a), _core(b)
    ra, rb = title_rom(ca), title_rom(cb)
    if len(ra) < 4 or len(rb) < 4:
        return False
    if len(ca.split()) != len(cb.split()):   # Penguin U.K. ≠ Penguin, W B Saunders ≠ Saunders
        return False
    ka, kb = name_key(a), name_key(b)
    if ka and kb:
        return ka == kb and SequenceMatcher(None, ra, rb).ratio() >= 0.85
    return not ka and not kb and ra == rb


# ───────────────────────── merges (build step 4) ─────────────────────────


@dataclass
class Cluster:
    """One publisher cluster after the ISBN links (DSU root), as the merge rules see it."""
    names: Counter = field(default_factory=Counter)   # source spelling → records
    books: set = field(default_factory=set)            # (title_key, first author cluster)
    authors: set = field(default_factory=set)          # first author clusters
    isbns: set = field(default_factory=set)            # its records' own ISBNs
    country: str | None = None                         # BD / IN / other from its records (country_of)
    editions: int = 0                                  # editions (edition groups) it publishes
    people: set = field(default_factory=set)           # credited people: authors, translators, editors

    @property
    def bangla(self) -> bool:
        return any(_BN.search(n) for n in self.names)

    @property
    def printer(self) -> bool:
        return bool(self.names) and is_printer_name(self.top(1)[0]) and not any(_PUBLISHING_WORD.search(n) for n in self.top())

    def top(self, k: int = 4) -> list[str]:
        return [n for n, _ in self.names.most_common(k)]


def _alike(a: Cluster, b: Cluster) -> bool:
    return any(names_alike(x, y) for x in a.top() for y in b.top())


def _converted(name: str) -> str | None:
    """A library-romanized (ALA-LC) publisher name in Bangla script (Ānanda Pābaliśārsa →
    আনন্দ পাবলিশার্স), for matching only; None when it is not confidently ALA-LC."""
    from .alalc import to_bangla
    n = parse_name(name).name
    return to_bangla(n) if n and not _BN.search(n) and _ALA.search(n.lower()) else None


def _alalc_alike(a: Cluster, b: Cluster) -> bool:
    """A's ALA-LC spelling, converted, equals one of B's Bangla spellings without business words
    (business-word families, when both have them, still of one family)."""
    for x in a.top():
        c = _converted(x)
        if not c or not _core(c):
            continue
        for y in b.top():
            if _BN.search(y) and _core(c) == _core(y):
                fa, fb = families(c), families(y)
                if not (fa and fb and not fa & fb):
                    return True
    return False


SMALL_EDITIONS = 2   # the small rule: a publisher with 1–2 editions …
BIG_EDITIONS = 3     # … and one with 3+


def plan_merges(clusters: dict, block_root) -> tuple[list, list, Counter]:
    """clusters: root → Cluster; block_root(isbn) → root of the cluster owning the ISBN's
    registrant block (or None). Returns (unions [(a, b, rule)], reviews [(a, b, payload)], stats).

    Rules (docs/catalog/publishers.md "Publishers"), each needing two kinds of evidence:
      block        every ISBN of A that lies in an owned registrant block lies in B's, and the
                   names are alike (Darikoma Prokashoni = দাঁড়িকমা প্রকাশনী, ইসলামিক ফাউন্ডেশন = Islamic Foundation)
      cross-script A has only Latin spellings, B a Bangla one; names alike; a shared book (same
                   title by the same author) or 2+ shared authors; B the only such Bangla-named cluster
      latin        A and B have only Latin spellings (library romanization typos: Isalāmika Phāuṇḍeśana
                   Bāṃlādeśa / Bāṃldeśa); names alike; a shared book (shared authors only: review)
      small        A has 1–2 editions, B 3+; names alike, or A's ALA-LC spelling converted to Bangla
                   is B's Bangla name without business words; a shared credited person (author,
                   translator, editor) or a shared book; B the only such candidate (several →
                   review); never two Bangla-named clusters (→ review), never a personal name on A
    Never: countries known and different (a Kolkata house and a Dhaka one of one name); two
    Bangla-named clusters by name (they go to review, as সময় প্রকাশন / সময় প্রকাশনী can be two firms);
    a printer (is_printer_name), except by the block rule."""
    unions, reviews, st = [], [], Counter()
    # candidate pairs share a name key (sound key of the core, letters of the core, whole name)
    idx: dict = {}
    for r, c in clusters.items():
        keys = set()
        for n in c.top():
            k = name_key(n)
            if k:
                keys.add("k:" + k)
            rr = title_rom(_core(n))
            if len(rr) >= 4:
                keys.add("r:" + rr)
            x = _compact(n)
            if len(x) >= 6:
                keys.add("c:" + x)
            b = n if _BN.search(n) else _converted(n)   # the small rule's ALA-LC → Bangla match
            if b and len(_core(b)) >= 2:
                keys.add("b:" + _core(b))
        for k in keys:
            idx.setdefault(k, set()).add(r)
    pairs = set()
    for k, rs in idx.items():
        if 1 < len(rs) <= 25:
            rs = sorted(rs)
            pairs.update((rs[i], rs[j]) for i in range(len(rs)) for j in range(i + 1, len(rs)))
    # registrant-block evidence: A's ISBNs in owned blocks, all owned by B
    block_home: dict = {}
    for r, c in clusters.items():
        owners = Counter(o for o in (block_root(x) for x in c.isbns) if o is not None)
        if owners and len(owners) == 1:
            block_home[r] = next(iter(owners))
    small_to, small_reviews = _plan_small(clusters, pairs, block_home, st)
    by_a: dict = {}
    for a, b in pairs:
        A, B = clusters[a], clusters[b]
        if a in small_to or b in small_to:   # the small rule decided (a merge)
            continue
        if not _alike(A, B):
            continue
        if A.country and B.country and A.country != B.country:
            st["refused: countries differ"] += 1
            continue
        shared_books = A.books & B.books
        shared_authors = A.authors & B.authors
        if block_home.get(a) == b or block_home.get(b) == a:
            small, big = (a, b) if block_home.get(a) == b else (b, a)
            unions.append((small, big, "block"))
            st["block"] += 1
            continue
        if A.printer or B.printer:
            st["refused: a printer"] += 1
            continue
        strong = bool(shared_books) or len(shared_authors) >= 2
        if not strong:
            if shared_authors:
                st["review: one shared author"] += 1
                reviews.append((a, b, _payload(A, B, shared_books, shared_authors, "alike names, one shared author")))
            continue
        if A.bangla and B.bangla:
            st["review: two Bangla names"] += 1
            reviews.append((a, b, _payload(A, B, shared_books, shared_authors, "alike Bangla names, shared books")))
            continue
        if A.bangla:   # a: the Latin-only one
            a, b, A, B = b, a, B, A
        by_a.setdefault(a, []).append((b, shared_books, shared_authors))
    for a, cands in by_a.items():
        bn = [x for x in cands if clusters[x[0]].bangla]
        lat = [x for x in cands if not clusters[x[0]].bangla]
        if len(bn) > 1:
            st["review: several Bangla candidates"] += 1
            for b, sb, sa in bn:
                reviews.append((a, b, _payload(clusters[a], clusters[b], sb, sa, "alike names, several candidates")))
            continue
        if bn:
            unions.append((a, bn[0][0], "cross-script"))
            st["cross-script"] += 1
        for b, sb, sa in lat:
            if not sb:   # two Latin spellings: shared authors alone are not enough (Hachette India ≠ Hachette Book)
                st["review: Latin names, shared authors only"] += 1
                reviews.append((a, b, _payload(clusters[a], clusters[b], sb, sa, "alike names, shared authors only")))
                continue
            unions.append((a, b, "latin"))
            st["latin"] += 1
    for a, b in small_to.items():
        unions.append((a, b, "small"))
    seen = {frozenset((a, b)) for a, b, _ in reviews}
    reviews += [r for r in small_reviews if frozenset(r[:2]) not in seen]
    return unions, reviews, st


def _plan_small(clusters: dict, pairs: set, block_home: dict, st: Counter) -> tuple[dict, list]:
    """The small rule (plan_merges): {small root: big root} to merge, and reviews. Measured
    2026-12-11 on the built catalog: 360 merges, 30 of 30 sampled right."""
    cands: dict = {}
    for a, b in pairs:
        if block_home.get(a) == b or block_home.get(b) == a:
            continue   # the block rule's
        for s, g in ((a, b), (b, a)):
            S, G = clusters[s], clusters[g]
            if not (1 <= S.editions <= SMALL_EDITIONS and G.editions >= BIG_EDITIONS):
                continue
            if s in block_home or S.printer or G.printer or (S.country and G.country and S.country != G.country):
                continue
            if any(looks_personal(parse_name(n).name or n) for n in S.top()):
                continue   # an author's own name as publisher: self-published, not a duplicate
            if not (_alike(S, G) or _alalc_alike(S, G)):
                continue
            if S.people & G.people or S.books & G.books:
                cands.setdefault(s, []).append(g)
    merge, reviews = {}, []
    for s, gs in cands.items():
        S = clusters[s]
        if len(gs) > 1:
            st["review: small, several candidates"] += 1
            reviews += [(s, g, _payload(S, clusters[g], S.books & clusters[g].books, S.people & clusters[g].people,
                                        "small publisher, alike names, several candidates")) for g in gs]
        elif S.bangla and clusters[gs[0]].bangla:
            st["review: small, two Bangla names"] += 1
            G = clusters[gs[0]]
            reviews.append((s, gs[0], _payload(S, G, S.books & G.books, S.people & G.people,
                                                "small publisher, alike Bangla names, shared person or book")))
        else:
            merge[s] = gs[0]
            st["small"] += 1
    return merge, reviews


def _payload(A: Cluster, B: Cluster, books: set, authors: set, rule: str) -> dict:
    return {"a": A.top(1)[0] if A.names else None, "b": B.top(1)[0] if B.names else None,
            "evidence": len(books) or len(authors), "a_books": len(A.books), "b_books": len(B.books),
            "rule": rule}


# ───────────────────────── per edition: self-published, filled from the ISBN block ─────────────────────────

STATUS_SHOWN_SELF = ("confirmed_self", "likely_self")
KINDS = {"trade", "academic", "institution", "self_published", "foreign", "printer", "unknown"}
COUNTRIES = {"BD", "IN", "other"}
# edition.extra.publisher_status values; "manual" = a person set the publisher, "not_self" = a person
# said the author-named publisher is not self-publishing (both from overrides, build.apply_overrides)
STATUSES = {"confirmed_self", "likely_self", "unknown_self", "suspect_source_error", "inferred_from_isbn_block",
            "distributor_only", "manual", "not_self"}


def looks_personal(name: str) -> bool:
    """Could this publisher field be a person's name? Two or more words, no business word
    (publisher_core keeps every word), no institution word (Bangladesh Bureau of Statistics, ঢাকা
    আহ্‌ছানিয়া মিশন, জাতীয় ক্রীড়া পরিষদ: an organisation publishing its own report is no self-publisher)."""
    words = re.findall(r"[\wঀ-৿]+", re.sub(r"\([^)]*\)", " ", name))
    if len(words) < 2 or _INSTITUTION.search(name) or _ORG_EXTRA.search(name) or is_printer_name(name):
        return False
    return len(publisher_core(name).split()) == len(words)


def is_person_name(pub: str | None, people: list[str]) -> str | None:
    """The credited person a publisher field names (the field is that person's name, with no
    business word), else None. "হুমায়ূন আহমেদ" as publisher of হুমায়ূন আহমেদ's book."""
    if not pub or not people:
        return None
    p = parse_name(pub).name
    if not p or not looks_personal(p):
        return None
    for n in people:
        if not n:
            continue
        if _nfc(n).strip().lower() == p.lower():
            return n
        if names_compatible(p, n):
            ka, kb = name_keys(p), name_keys(n)
            if ka and kb and ka[0] == kb[0]:
                return n
    return None


def edition_publisher(cs: list, picked: str | None, people: list[str], block_owner, norm) -> tuple[str | None, dict]:
    """One edition's publisher and its status (docs/catalog/publishers.md "Publishers": self-published).
    cs: the edition's records (Cand: source, publisher, isbns); picked: the publisher build chose;
    people: the edition's credited names; block_owner(isbn) → the registry's name of the house
    owning the ISBN's registrant block. Returns (publisher to use, extra) where extra holds
    publisher_status / publisher_source / publisher_evidence, or {} for an ordinary house.

      confirmed_self        the registry (NANL) record names the author as publisher, or the ISBN
                            is in the author's own registrant block
      suspect_source_error  the author named as publisher, but the registry names a house for this
                            ISBN, or the ISBN is in another house's registrant block → that house
                            is used; the author-as-publisher value is kept as publisher_source
      likely_self           the author named as publisher, nothing against it: two sources agree,
                            or a Bangladeshi ISBN outside any house's block
      unknown_self          the author named as publisher by one source, nothing to check it by
      inferred_from_isbn_block  no source names a publisher; the ISBN's registrant block does
    """
    isbns = [x for c in cs for x in c.isbns]
    owner = next((o for o in (block_owner(x) for x in isbns) if o), None)
    if not picked:
        if owner:
            return owner, {"publisher_status": "inferred_from_isbn_block",
                           "publisher_evidence": "isbn block " + next(x for x in isbns if block_owner(x))[:11]}
        return None, {}
    person = is_person_name(picked, people)
    if not person:
        return picked, {}
    nanl = [c.publisher for c in cs if c.source == "nanl" and c.publisher]
    houses = [p for p in (c.publisher for c in cs if c.publisher) if not is_person_name(p, people)]
    if any(is_person_name(p, people) for p in nanl):
        return picked, {"publisher_status": "confirmed_self", "publisher_evidence": "registry names the author"}
    if owner and (is_person_name(owner, people) or names_alike(owner, picked)):
        return picked, {"publisher_status": "confirmed_self", "publisher_evidence": "author's own registrant block"}
    reg_house = next((p for p in nanl if not is_person_name(p, people)), None)
    if reg_house:
        return reg_house, {"publisher_status": "suspect_source_error", "publisher_source": picked,
                           "publisher_evidence": "registry names a house for this ISBN"}
    if owner:
        return owner, {"publisher_status": "suspect_source_error", "publisher_source": picked,
                       "publisher_evidence": "ISBN in another house's registrant block"}
    if houses:
        # another store or library record names a house for the same edition
        return houses[0], {"publisher_status": "suspect_source_error", "publisher_source": picked,
                           "publisher_evidence": "another source names a house"}
    agree = len({c.source for c in cs if c.publisher and is_person_name(c.publisher, people)}) >= 2
    bd = any(x.startswith("978984") for x in isbns)
    if agree or bd:
        return picked, {"publisher_status": "likely_self",
                        "publisher_evidence": "two sources agree" if agree else "Bangladeshi ISBN outside any house's block"}
    return picked, {"publisher_status": "unknown_self"}


# ───────────────────────── profile: name, kind, country ─────────────────────────

_INSTITUTION = re.compile(
    r"(?i)(?:ministry|directorate|department|dept\.?|bureau|board|commission|council|institute|institution"
    r"|university|biśvabidyālaẏa|bisvabidyalaya|foundation|phāuṇḍeśana"
    r"|society|association|parishad|parishat|parisad|project|division|government|govt|sarakāra|secretariat|unicef|unesco"
    r"|world bank|who\b|undp|fao\b|ngo\b|trust|museum|archive|council|centre for|center for|research|statistics"
    r"|মন্ত্রণালয়|অধিদপ্তর|অধিদফতর|পরিদপ্তর|দপ্তর|বিভাগ|বোর্ড|বিশ্ববিদ্যালয়|ইনস্টিটিউট|ইন্সটিটিউট"
    # an academy only with a public body's word: বাংলা একাডেমি, শিল্পকলা একাডেমি, Sahitya Akademi (চন্দ্রাবতী
    # একাডেমি and বৃত্তকলা একাডেমি are trade houses)
    r"|(?:বাংলা|শিল্পকলা|শিশু|সাহিত্য|রিসার্চ|গবেষণা|ইসলামিক|পল্লী|লোক|bangla|bengali|shishu|shilpakala|sahitya|research"
    r"|national|rural|islamic|bāṃlā|bāṅalā|bāṅlā|sāhitya|śiśu)\W+(?:একাডেমি|একাডেমী|আকাদেমি|academy|akademi|ākādemi|ekāḍemī|ekademi)"
    r"|ফাউন্ডেশন|পরিষদ|পরিষৎ|সমিতি|কমিশন|ব্যুরো|জাদুঘর|গবেষণা|সরকার|প্রকল্প|ট্রাস্ট|সোসাইটি|কেন্দ্র)")
# the same words in library romanization, matched on the accent-free spelling (Nyāśanāla Inashṭiṭiuṭa
# aba Lokāla Gabharṇamenṭa, Paścimabaṅga Sarakāra, Bāṅalā Ekāḍemī)
_INSTITUTION_ROM = re.compile(r"(?:inas?h?titiut|institut|(?:bamla|banala|banla|sahitya|sisu)\W+(?:ekadem|akadem)|bisvabidyala|parishad|parisad|sarakar|bibhag"
                              r"|mantranala|adhidaptar|phaundesan|samiti|gabesan|kamisan|byuro|\bborda?\b|gabharnament)")
_ORG_EXTRA = re.compile(r"(?i)(?:mission|মিশন|সংসদ|samsada|sangsad|office|centre|center|সেন্টার|limited|ltd|inc\b|corporation"
                        r"|company|international|club|ক্লাব|group|গ্রুপ|forum|phorāma|ফোরাম|network|council|iucn|brac|ব্র্যাক|bank|ব্যাংক|ইনকর্পোরেশন"
                        r"|bangladesh|বাংলাদেশ|bāṃlādeśa|kamiśana|commission|save our|kitab|kitāba|কিতাব|mahal|mahala|মহল|ghar\b|ঘর$"
                        r"|bhaban|bhabana|ভবন|kutir|kuṭira|কুটির|mandir|mandira|মন্দির|niketan|নিকেতন|granthalay|গ্রন্থালয়|bitan|বিতান"
                        r"|bipaṇi|বিপণি|stall|depot|store|agency|ejensī|enterprise|এন্টারপ্রাইজ|madrasa|মাদ্রাসা|মাদারিস|befaq|বেফাক"
                        r"|ফাউণ্ডেশন|radio|রেডিও|\bghor\b|darul|দারুল|দারুস|online|অনলাইন|সাপ্তাহিক|মাসিক|পাক্ষিক|weekly|monthly"
                        r"|ekaḍemī|ekademi|akademi|academy|quran|কুরআন|কোরআন|authority|কর্তৃপক্ষ|regulatory|(?-i:\b[A-Z]{2,}-[A-Z0-9]{2,})"
                        # whole words (Saṅghamitrā and সংঘমিত্রা are names): committees, associations, centres,
                        # societies, trusts, radio (library romanization too: Kamiṭi, Saṅgha, Esosiẏeśana, Ṭrāsṭa)
                        r"|\b(?:kami[ṭt]i|committee|sa[ṅṃ]gha|sangha|kendra|samiti|parishada?|esosi[ẏy]e[śs]ana|association"
                        r"|sos[āa]i[ṭt]i|society|[ṭt]r[āa]s[ṭt]a|trust|redio|radio|bet[āa]ra)\b"
                        r"|(?<![ঀ-৿])(?:কমিটি|সংঘ|কেন্দ্র|সমিতি|পরিষদ|সোসাইটি|ট্রাস্ট|বেতার)(?![ঀ-৿]))")
_PRESS_HOUSE = re.compile(r"(?i)(?:\bpress\b|প্রেস|publications? ltd)")
# A printer named as publisher (library records name the press: "Adarsha Printers", "Bryāka
# Prinṭārsa", "… মুদ্রণালয়"): a printing word and no publishing word. A printer that also
# publishes ("Hīrā Prinṭārsa eṇḍa Pābaliśārsa", "… প্রিন্টিং এন্ড পাবলিকেশন") and a government press
# (Bāṃlādeśa Sarakārī Mudraṇālaẏa) are publishers; so are bookshops (দে বুক স্টোর publishes).
_PRINTER = re.compile(
    r"(?i)(?:মুদ্রণ|মুদ্রণালয়|মুদ্রাযন্ত্র|মুদ্রায়ণ|প্রিন্টার্স|প্রিন্টিং|প্রিন্টার|\bprinters?\b|\bprinting\b"
    r"|\bmudr[aā]ṇ|\bmudran|\bmudrāyan|\bprinṭ|\bpriṇṭ)")
# "ছাপাখানার ভূত" is a publisher's name: ছাপাখানা is not a printer word
_PUBLISHING_WORD = re.compile(r"(?i)(?:publi|\bpub\b|pābali|pābli|প্রকাশ|পাবলি|prakāś|prakas|prokash|sarakārī|sarakari|সরকারী|সরকারি"
                              r"|government|govt|library|l[āa]ibrer|লাইব্রের)")   # a library/bookshop that prints publishes


def is_printer_name(name: str | None) -> bool:
    """A printer, not a publisher: kind 'printer', never listed, never a merge target, never
    self-published (docs/catalog/publishers.md "Publishers")."""
    n = _nfc(name or "")
    return bool(_PRINTER.search(n) and not _PUBLISHING_WORD.search(n))
_EN_LANGS = {"en"}


def country_of(votes: Counter, tags: Counter, registry: int, isbn_bd: int, isbn_in: int, isbn_other: int) -> tuple[str | None, str]:
    """BD / IN / other / None (unknown) with the evidence. votes: Rokomari "Country" and Open
    Library places (country → records); tags: country tags in its names; registry: records in
    the registry (NANL), which only registers Bangladeshi ISBNs; isbn_*: its ISBN prefixes."""
    if tags:
        t, n = tags.most_common(1)[0]
        if n >= 0.8 * sum(tags.values()) and t != "BD":
            return t, "name tag"
    if registry:
        return "BD", "registry"
    tot = sum(votes.values())
    if tot:
        c, n = votes.most_common(1)[0]
        if n >= 0.8 * tot and tot >= 1:
            return c, "store country / place"
    isb = isbn_bd + isbn_in + isbn_other
    if isb >= 2:
        for c, n in (("BD", isbn_bd), ("IN", isbn_in), ("other", isbn_other)):
            if n >= 0.8 * isb:
                return c, "isbn prefixes"
    return None, ""


def is_institution_name(name: str | None) -> bool:
    """An institution's name (ministry, directorate, bureau, university, foundation, academy with a
    public body's word …), not a "… Press". Used by kind_of and by build's report test (docs/catalog/types.md
    "Book types"), which runs before publisher kinds are computed."""
    n = name or ""
    return bool((_INSTITUTION.search(n) or _INSTITUTION_ROM.search(_ascii_lower(n))) and not _PRESS_HOUSE.search(n))


def kind_of(name: str | None, country: str | None, editions: int, academic_share: float, self_share: float,
            en_share: float, registry: int, has_business_word: bool) -> tuple[str, str]:
    """trade / academic / institution / self_published / foreign / printer / unknown, with the
    reason. Rules in order: a printer's name (is_printer_name) → printer; most editions confirmed or likely self-published → self_published; an
    institution's name (ministry, directorate, academy, university, foundation, society …;
    not "University Press") → institution; half its works exam guides / textbooks (3+) →
    academic; outside Bangladesh and India, or English-language editions mostly, with no registry
    record and not Bangladeshi → foreign; a Bangladeshi or Indian house (business word, registry, or 3+ editions) →
    trade; else unknown."""
    n = name or ""
    if is_printer_name(n):
        return "printer", "printer's name"
    if editions and self_share >= 0.5:
        return "self_published", "author named as publisher"
    if is_institution_name(n):
        return "institution", "name"
    if editions >= 3 and academic_share >= 0.5:
        return "academic", "textbooks / exam guides"
    if not registry and (country == "other" or (country == "IN" and editions >= 3 and en_share >= 0.8)):
        return "foreign", "foreign or English-language imprint"
    if country in ("BD", "IN") and (has_business_word or registry or editions >= 3):
        return "trade", "house"
    return "unknown", ""


def pick_names(spellings: Counter, sources: Counter) -> tuple[str | None, str | None]:
    """(name_bn, name_en) for a cluster from its spellings (with record counts) and their sources
    (spelling → best source: nanl / rokomari / ol_edition). Bangla: the most used Bangla spelling.
    Latin: the publisher's own (registry) spelling, then a store's, then plain Open Library ones;
    library romanization (Ānanda Pābaliśārsa) only when nothing else exists. Tags and
    distributors are dropped (parse_name)."""
    bn, en, ala = Counter(), Counter(), Counter()
    for raw, n in spellings.items():
        d = parse_name(raw).name
        if not d:
            continue
        if is_bangla(d):
            bn[d] += n
        elif _ALA.search(d.lower()):
            ala[d] += n
        else:
            en[d] += n * {"nanl": 3.0, "rokomari": 2.0}.get(sources.get(raw), 1.0)
    en = en or ala
    def best(c: Counter):
        return max(c, key=lambda k: (c[k], k)) if c else None
    return best(bn), best(en)


# ───────────────────────── outreach export ─────────────────────────

OUTREACH_SQL = """
WITH top AS (
  SELECT b.work_id, b.title, b.popularity, row_number() OVER (ORDER BY b.popularity DESC NULLS LAST, b.edition_count DESC, b.work_id) AS r
  FROM serving.book_search b WHERE b.visibility = 'listed'
  ORDER BY 3 DESC NULLS LAST, b.edition_count DESC, b.work_id LIMIT %(popular)s
), carried AS (
  SELECT DISTINCT e.publisher_id, t.work_id, t.title, t.r
  FROM top t JOIN catalog.edition e ON e.work_id = t.work_id WHERE e.publisher_id IS NOT NULL
)
SELECT p.id, p.name_bn, p.name_en, p.kind, p.country, p.listed_works, count(*) AS popular,
       p.isbn_prefixes, (array_agg(c.title ORDER BY c.r))[1:4] AS titles,
       (SELECT s.slug FROM catalog.slug s WHERE s.entity_type = 'publisher' AND s.entity_id = p.id AND s.is_primary) AS slug
FROM carried c JOIN catalog.publisher p ON p.id = c.publisher_id
WHERE p.country = 'BD'
GROUP BY p.id ORDER BY popular DESC, p.listed_works DESC NULLS LAST LIMIT %(top)s
"""


def export_outreach(conn, top: int = 150, popular: int = 5000, path=None) -> str:
    """The publishers to approach first (docs: outreach): Bangladeshi publishers ranked by how
    many of the `popular` most popular listed works they have an edition of. Written to
    .data/catalog/publisher_outreach.csv (git-ignored: internal, never published)."""
    import csv
    from .db import DATA_DIR
    path = path or DATA_DIR / "publisher_outreach.csv"
    path.parent.mkdir(parents=True, exist_ok=True)
    rows = conn.execute(OUTREACH_SQL, {"top": top, "popular": popular}).fetchall()
    with open(path, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f)
        w.writerow(["rank", "name_bn", "name_en", "kind", "country", "listed_works", f"popular_works_of_top_{popular}",
                    f"share_of_top_{popular}", "isbn_prefixes", "sample_popular_titles", "page"])
        for i, (pid, bn, en, kind, country, listed, n, prefixes, titles, slug) in enumerate(rows, 1):
            w.writerow([i, bn or "", en or "", kind or "", country or "", listed or 0, n, f"{n / popular:.2%}",
                        " ".join(prefixes or []), " · ".join(titles or []), f"/publisher/{slug or pid}"])
    return f"{len(rows)} publishers → {path}"
