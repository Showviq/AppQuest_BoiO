"""Near-duplicate and over-merged people and publishers (docs/catalog/people.md "Linking people": low-count
duplicates, over-merged people). Pure functions; build.py calls them.

  * person_dups      a person with 1–2 titles whose name is a near-duplicate (spelling, script,
                     initials, honorifics, Md./মোঃ, one letter off) of another person credited on
                     the same title (different editions): linked when the evidence is strong,
                     otherwise review 'person_dup' with the evidence.
  * publisher_dups   a publisher with 1–2 titles whose folded name is a near-duplicate of a bigger
                     publisher's that has a book by the same author: review 'publisher_dup' (never
                     linked automatically: "সময় প্রকাশন" and "সময় প্রকাশনী" can be two firms).
  * person_split     one person record that holds several people (Thanvi + Taqi Usmani, an
                     author merged with a translator, a "Not Applicable" credit): review
                     'person_split', never split automatically.
"""
from __future__ import annotations

import re
import unicodedata
from collections import Counter, defaultdict
from itertools import combinations

from . import text
from .text import is_bangla, is_junk_credit, keys_close, name_keys, names_compatible

SMALL_TITLES = 2          # a "low-count" person / publisher: at most this many titles
TITLE_MAX_AUTHORS = 4     # a title credited to more author clusters proves nothing about who is who
TITLE_MIN = 5             # title_key letters at least
COMMON_KEY = 3            # a name key carried by this many Bangla-named clusters is a common name
KEY_GROUP_MAX = 8         # review candidates without a shared title: name-key groups up to this size


_plain = lambda w: unicodedata.normalize("NFC", w).replace("\u09bc", "")  # noqa: E731
_GENERIC_WORDS = frozenset(_plain(w) for w in text._GENERIC_TITLE_WORDS)
_WORD = re.compile(r"[a-z]+|[ঀ-৿]+")


def is_generic_title(title: str | None) -> bool:
    """text.is_generic_title, which makes its word list anew for every title: 23 s of a build. TODO(next change of text.py):
    move this there; a change of text.py alone would have every source cleaned again (clean.cleaner_hash)."""
    return all(w in _GENERIC_WORDS or w.isdigit() for w in _WORD.findall(_plain((title or "").lower())))


def _sim(a: list[str], ka: set, b: list[str], kb: set) -> str | None:
    """'key': name keys equal or one edit apart (text.keys_close); 'compat': the spellings are
    compatible (text.names_compatible: initials, word order, a surname more or less); None."""
    if any(keys_close(x, y) for x in ka for y in kb):
        return "key"
    if any(names_compatible(x, y) for x in a[:4] for y in b[:4]):
        return "compat"
    return None


def person_dups(eds, names: dict, is_bn: dict):
    """eds: [(title keys, publisher keys, author clusters)] per edition; names: cluster → spellings
    (most credited first, honorifics stripped); is_bn: cluster → has a Bangla-script spelling.
    A small cluster S (≤ SMALL_TITLES titles) and another cluster B are the same person when:
      * both are credited as author of the same title (title_key, ≥ TITLE_MIN letters, not a
        genre title, ≤ TITLE_MAX_AUTHORS author clusters) on different editions (never two
        co-authors of one edition), and
      * their names are near-duplicates (_sim), and
      * a common Bangla name (key shared by COMMON_KEY+ Bangla clusters) shares 2+ titles, and
      * S fits exactly one such B.
    Two Bangla-named people therefore join only with shared-work evidence, never by sound alone.
    Pairs with the same name key and no shared title but a shared publisher or co-author go to
    review. Returns (links [(S, B, evidence)], reviews [(S, B, evidence)])."""
    titles: dict = defaultdict(set)
    pubs: dict = defaultdict(set)
    coauth: dict = defaultdict(set)
    title_cl: dict = defaultdict(set)
    co_on: set = set()
    for tks, pks, aus, *_ in eds:
        aus = tuple(dict.fromkeys(aus))
        for a in aus:
            titles[a] |= tks
            pubs[a] |= pks
            for t in tks:
                title_cl[t].add(a)
        if len(aus) > 1:
            for a, b in combinations(sorted(aus), 2):
                co_on.add((a, b))
                coauth[a].add(b)
                coauth[b].add(a)
    keys = {c: {k for s in names.get(c, ())[:4] for k in name_keys(s)} for c in titles}
    bn_key_count = Counter(k for c, ks in keys.items() if is_bn.get(c) for k in ks)
    shared: dict = defaultdict(list)   # (S, B) → shared titles
    simc: dict = {}
    for t, cls in title_cl.items():
        if not (2 <= len(cls) <= TITLE_MAX_AUTHORS) or len(t) < TITLE_MIN:
            continue
        for a, b in combinations(sorted(cls), 2):
            if (a, b) in co_on:
                continue
            s, big = (a, b) if (len(titles[a]), a) <= (len(titles[b]), b) else (b, a)
            if len(titles[s]) > SMALL_TITLES:
                continue
            if (s, big) not in simc:
                simc[(s, big)] = _sim(names.get(s, []), keys[s], names.get(big, []), keys[big])
            if simc[(s, big)]:
                shared[(s, big)].append(t)
    links, reviews = [], []
    by_small: dict = defaultdict(list)
    for (s, big), ts in shared.items():
        by_small[s].append((big, ts))
    for s, opts in by_small.items():
        for big, ts in opts:
            ev = {"a": names.get(s, ["?"])[0], "b": names.get(big, ["?"])[0], "evidence": len(ts), "titles": len(ts),
                  "shared_titles": sorted(ts)[:3], "names": simc[(s, big)],
                  "a_titles": len(titles[s]), "b_titles": len(titles[big])}
            common = any(bn_key_count[k] >= COMMON_KEY for k in keys[s] | keys[big])
            nw = [len(x.split()) for x in names.get(s, ["?"])[:1] + names.get(big, ["?"])[:1]]
            if len(opts) > 1:
                reviews.append((s, big, {**ev, "rule": "near-duplicate name, same title, several candidates"}))
            elif common and len(ts) < 2:
                reviews.append((s, big, {**ev, "rule": "common name: one shared title is not enough"}))
            elif simc[(s, big)] == "compat" and max(nw) - min(nw) >= 2 and len(ts) < 2:
                reviews.append((s, big, {**ev, "rule": "names differ by two or more words, one shared title"}))
            elif any(is_generic_title(t) for t in ts) and len(ts) < 2:
                reviews.append((s, big, {**ev, "rule": "near-duplicate name, generic shared title"}))
            else:
                links.append((s, big, ev))
    # same name key, no shared title: shared publisher or co-author → review
    paired = {s for s in by_small} | {b for opts in by_small.values() for b, _ in opts}
    by_key: dict = defaultdict(set)
    for c, ks in keys.items():
        for k in ks:
            by_key[k].add(c)
    seen = set()
    for k, cls in by_key.items():
        if not (2 <= len(cls) <= KEY_GROUP_MAX):
            continue
        for a, b in combinations(sorted(cls), 2):
            s, big = (a, b) if (len(titles[a]), a) <= (len(titles[b]), b) else (b, a)
            if len(titles[s]) > SMALL_TITLES or s in paired or (s, big) in seen or (a, b) in co_on:
                continue
            seen.add((s, big))
            sp, sc = pubs[s] & pubs[big], coauth[s] & coauth[big]
            if sp or sc:
                reviews.append((s, big, {"a": names.get(s, ["?"])[0], "b": names.get(big, ["?"])[0],
                                         "evidence": 0, "names": "key", "shared_publishers": len(sp), "shared_coauthors": len(sc),
                                         "a_titles": len(titles[s]), "b_titles": len(titles[big]),
                                         "rule": "same name key, shared publisher or co-author, no shared title"}))
    return links, reviews


_PUB_WORDS = re.compile(r"(?:প্রকাশন[ী]?|প্রকাশনা|প্রকাশনী|পাবলিকেশন্স?|পাবলিকেশনস|পাবলিশার্স|পাবলিশিং|"
                        r"লিমিটেড|লাইব্রেরি|লাইব্রেরী|প্রকাশ|publications?|publishers?|publishing|"
                        r"prokashoni?|prokashon[ai]?|ltd|limited|house|library|press|books?)", re.I)


def publisher_fold(name: str | None) -> str | None:
    """A publisher name without its business words, folded: 'অন্যপ্রকাশ' → 'অন্য',
    'Anupam Prakashani' → 'anupam'. Equal folds are only a review hint (সময় প্রকাশন / সময় প্রকাশনী)."""
    if not name:
        return None
    t = unicodedata.normalize("NFC", name).lower().replace("়", "")
    t = _PUB_WORDS.sub(" ", t)
    t = re.sub(r"[^0-9a-zঀ-৿]+", "", t)
    return t or None


def publisher_dups(pubs: dict, books: dict) -> list[tuple]:
    """pubs: publisher cluster → spellings; books: cluster → {(title key, author cluster)}.
    A small publisher (≤ SMALL_TITLES books) whose folded name equals, or is one letter off, a
    bigger publisher's that has a book of the same title by the same author → review."""
    folded = {p: {f for f in (publisher_fold(n) for n in ns[:4]) if f and len(f) >= 3} for p, ns in pubs.items()}
    by_book: dict = defaultdict(set)
    for p, bs in books.items():
        for b in bs:
            by_book[b].add(p)
    out, seen = [], set()
    for p, bs in books.items():
        if len(bs) > SMALL_TITLES:
            continue
        for b in bs:
            for q in by_book[b] - {p}:
                if len(books[q]) <= len(bs) or (p, q) in seen:
                    continue
                if any(x == y or (min(len(x), len(y)) >= 5 and _one_edit(x, y)) for x in folded[p] for y in folded[q]):
                    seen.add((p, q))
                    out.append((p, q, {"a": pubs[p][0], "b": pubs[q][0], "evidence": 1, "a_books": len(bs), "b_books": len(books[q]),
                                       "rule": "near-duplicate publisher name, same book by the same author"}))
    return out


def _one_edit(a: str, b: str) -> bool:
    if abs(len(a) - len(b)) > 1:
        return False
    if len(a) == len(b):
        return sum(x != y for x, y in zip(a, b)) <= 1
    if len(a) > len(b):
        a, b = b, a
    i = 0
    while i < len(a) and a[i] == b[i]:
        i += 1
    return a[i:] == b[i + 1:]


SPLIT_MIN_WORKS = 10        # spelling groups: only for a person with this many works
SPLIT_GROUP_SHARE = 0.05    # a spelling group counts with ≥ 5% of the credits (and ≥ 3)


def _same_surname(a: list, b: list) -> bool:
    """'A. P. Chekhov' / 'Aleksandr Pavlovich Chekhov', 'Herge' / 'Herge George Remi': the same
    last word, or a one-word name inside the other."""
    if not a or not b:
        return False
    return a[-1] == b[-1] or (len(a) == 1 and a[0] in b) or (len(b) == 1 and b[0] in a)


def person_split(spellings: Counter, works: int, publishers: int, has_wikidata: bool) -> dict | None:
    """Evidence that one person record holds several people, or None:
      * 'not a person': a junk credit ("Not Applicable", "NA") on 2+ works;
      * 'spellings of different people': the spellings fall into 2+ groups that do not sound
        alike (text.names_compatible, name keys within one letter), each with ≥ 5% of the credits
        (≥ 3), and written in the same script (a Bangla and a romanized spelling cannot be
        compared): Thanvi + Taqi Usmani, Harlan Coben + Joe Dispenza (an author + a translator).
    Homonyms under one common name (Mizanur Rahman: a doctor, a novelist, a cleric) are not
    detected: works per publisher does not tell them from a prolific author (সুকুমার রায়)."""
    sp = [(s, n) for s, n in spellings.most_common() if s]
    if any(is_junk_credit(s) for s, _ in sp) and works >= 2:
        return {"reason": "not a person", "works": works, "spellings": [s for s, _ in sp[:5]]}
    if works >= SPLIT_MIN_WORKS and len(sp) > 1:
        top = sp[:40]
        kk = [name_keys(x) for x, _ in top]
        ww = [[w for w in re.sub(r"[^\w\s]", " ", x.lower()).split() if len(w) >= 3] for x, _ in top]
        parent = list(range(len(top)))

        def find(i):
            while parent[i] != i:
                parent[i] = parent[parent[i]]
                i = parent[i]
            return i
        for i, j in combinations(range(len(top)), 2):
            if find(i) != find(j) and (names_compatible(top[i][0], top[j][0])
                                       or any(keys_close(x, y) for x in kk[i] for y in kk[j])
                                       or bool(set(kk[i]) & set(kk[j]))
                                       or _same_surname(ww[i], ww[j])):
                parent[find(i)] = find(j)
        groups: dict = defaultdict(list)
        for i, (s, n) in enumerate(top):
            groups[find(i)].append((s, n))
        total = sum(n for _, n in sp)
        major = [g for g in groups.values() if sum(n for _, n in g) >= max(3, SPLIT_GROUP_SHARE * total)]
        # the same name in two scripts cannot be compared (পাওলো কোয়েলহো / Paulo Coelho): only
        # groups written in one script count against each other
        script = lambda g: is_bangla(g[0][0])  # noqa: E731
        if max(Counter(script(g) for g in major).values(), default=0) < 2:
            major = []
        else:
            sc = Counter(script(g) for g in major).most_common(1)[0][0]
            major = [g for g in major if script(g) == sc]
        if len(major) >= 2:
            return {"reason": "spellings of different people", "works": works, "publishers": publishers,
                    "groups": [[f"{s} ({n})" for s, n in g[:3]] for g in sorted(major, key=lambda g: -sum(n for _, n in g))[:4]]}
    return None


# ───────────────────────── small variants and library spellings ─────────────────────────

VARIANT_SMALL = 2      # person_variants: a person with 1–2 editions …
VARIANT_BIG = 3        # … and one with 3+


def norm_bn(s: str) -> str:
    """Compare Bangla spellings: nukta forms, punctuation, brackets and spacing ignored."""
    s = unicodedata.normalize("NFD", unicodedata.normalize("NFC", s)).replace("\u09bc", "")
    s = re.sub(r"\([^)]*\)", " ", s)
    s = re.sub(r"[^\w\s]|_", " ", s.replace("\u09cd\u200c", "\u09cd"))
    return unicodedata.normalize("NFC", " ".join(s.split()))


def _words(name: str) -> list[str]:
    from .text import _loose_words
    lw = _loose_words(name)
    return lw[0] if lw else []


def middle_missing(a: str, b: str) -> bool:
    """'Abul Ahsan Chowdhury' / 'Abul Chowdhury': the shorter name's words (2+) are the longer's
    in order, first and last word the same."""
    wa, wb = _words(a), _words(b)
    s, l = sorted((wa, wb), key=len)
    if len(s) < 2 or len(l) <= len(s) or s[0] != l[0] or s[-1] != l[-1] or min(map(len, s)) < 2:
        return False
    it = iter(l)
    return all(w in it for w in s)


def initials_differ(a: str, b: str) -> bool:
    """The first letters of the first or the last word differ (read in one script: loose word
    skeletons, an ALA-LC name compared as its Bangla conversion)."""
    wa, wb = _words(a), _words(b)
    if not wa or not wb:
        return False
    return wa[0][:1] != wb[0][:1] or wa[-1][:1] != wb[-1][:1]


def _alalc_only(names: list[str]) -> bool:
    from .alalc import is_alalc
    return bool(names) and not any(is_bangla(n) for n in names) and any(is_alalc(n) for n in names)


def person_variants(eds, names: dict, is_bn: dict, generic=is_generic_title):
    """Low-count spelling variants and library (ALA-LC) spellings of one person (docs/catalog/people.md "Linking
    people"). eds: [(title keys, publisher keys, author clusters, other credited clusters)] per
    edition (other: translators, editors); names: cluster → spellings (most credited first,
    honorifics stripped); is_bn: cluster → has a Bangla-script spelling.

      converted  an ALA-LC-only person (Śahīda Kādarī) whose name converted to Bangla
                 (alalc.to_bangla_name) is a Bangla-named person's spelling (punctuation and nukta
                 ignored), with a shared title, publisher or co-author, and exactly one such person.
                 Same name key only (no equal spelling) → review 'person_link', not for common names.
      title      a person with 1–2 editions and one with 3+, names alike (same name key and 85%+ the
                 same letters, vowels kept; compatible spellings; a middle name missing; or the
                 converted ALA-LC spelling), credited on the same title (different editions)
      publisher  same sizes, same name key and 85%+ the same letters (or the converted spelling),
                 a shared publisher
    For title and publisher: exactly one candidate with any shared title, publisher or co-author;
    never a common name (a key carried by COMMON_KEY+ Bangla-named people), two Bangla-named
    people, first or last initials that differ, or two people credited on one edition. A shared
    co-author only → review 'person_dup'.
    Returns (links [(S, B, evidence)], reviews [(kind, S, B, evidence)])."""
    from .alalc import is_alalc, to_bangla_name
    from .text import title_rom_close
    n_eds: Counter = Counter()
    titles: dict = defaultdict(set)
    pubs: dict = defaultdict(set)
    coauth: dict = defaultdict(set)
    co_on: set = set()
    for tks, pks, aus, others in eds:
        cl = tuple(dict.fromkeys((*aus, *others)))
        tks = {t for t in tks if len(t) >= TITLE_MIN and not generic(t)}
        for a in cl:
            n_eds[a] += 1
            titles[a] |= tks
            pubs[a] |= pks
        if 1 < len(cl) <= 30:
            for a, b in combinations(sorted(cl), 2):
                co_on.add((a, b))
                if len(cl) <= KEY_GROUP_MAX:
                    coauth[a].add(b)
                    coauth[b].add(a)
    title_cl: dict = defaultdict(set)
    for c, ts in titles.items():
        for t in ts:
            title_cl[t].add(c)
    nm = {c: list(names.get(c, ()))[:8] for c in n_eds}
    conv = {}   # cluster → converted spellings of its ALA-LC names
    for c, ns in nm.items():
        if is_bn.get(c):
            continue
        cs = [x for x in (to_bangla_name(n) for n in ns if is_alalc(n)) if x]
        if cs:
            conv[c] = list(dict.fromkeys(cs))
    keys = {c: {k for n in ns for k in name_keys(n)} | {k for x in conv.get(c, ()) for k in name_keys(x)} for c, ns in nm.items()}
    main_bn = Counter(k for c, ns in nm.items() if is_bn.get(c)
                      for k in {name_keys(n)[0] for n in ns if is_bangla(n) and name_keys(n)})
    by_key: dict = defaultdict(set)
    by_spell: dict = defaultdict(set)
    for c, ns in nm.items():
        for k in keys[c]:
            by_key[k].add(c)
        if is_bn.get(c):
            for n in ns:
                if is_bangla(n):
                    by_spell[norm_bn(n)].add(c)

    def common(*cs) -> bool:
        return any(main_bn[k] >= COMMON_KEY for c in cs for n in nm[c] for k in name_keys(n)[:1])

    def signals(s, b) -> list[str]:
        return [x for x, ok in (("same_title", titles[s] & titles[b]), ("shared_publisher", pubs[s] & pubs[b]),
                                ("shared_coauthor", coauth[s] & coauth[b])) if ok]

    def pair(a, b):
        return (a, b) if a < b else (b, a)

    def ev(s, b, how, sig, rule):
        return {"a": nm[s][0] if nm[s] else "?", "b": nm[b][0] if nm[b] else "?", "names": how, "signals": sig,
                "a_editions": n_eds[s], "b_editions": n_eds[b], "evidence": len(sig), "rule": rule}

    links, reviews, done = [], [], set()
    # converted: ALA-LC-only people, any size
    for s, cs in conv.items():
        if not _alalc_only(nm[s]):
            continue
        exact = set().union(*(by_spell.get(norm_bn(x), set()) for x in cs)) - {s}
        keyed = set().union(*(by_key.get(k, set()) for x in cs for k in name_keys(x)[:1])) - {s}
        keyed = {b for b in keyed if is_bn.get(b)}
        best = []
        for b in exact | keyed:
            if pair(s, b) in co_on:
                continue
            sig = signals(s, b)
            if sig:
                best.append((b, "converted" if b in exact else "converted_key", sig))
        if len(best) == 1 and best[0][1] == "converted":
            b, how, sig = best[0]
            links.append((s, b, ev(s, b, how, sig, "ALA-LC spelling converted = a Bangla spelling")))
            done.add(s)
        elif best and not common(s, *(b for b, _, _ in best)):
            for b, how, sig in best:
                reviews.append(("person_link", s, b, ev(s, b, how, sig, "ALA-LC spelling converted, same name key"
                                                         + (" (several candidates)" if len(best) > 1 else ""))))
            done.add(s)
    # title / publisher: small spelling variants of a bigger person
    def name_how(s, b, cs):
        """How the names agree, and the two spellings that do: converted / key / compatible / middle."""
        for n in cs:
            for m in nm[b]:
                if is_bangla(m) and norm_bn(n) == norm_bn(m):
                    return "converted", n, m
        for n in nm[s] + cs:
            for m in nm[b]:
                if set(name_keys(n)) & set(name_keys(m)) and title_rom_close(n, m):
                    return "key", n, m
        for n in nm[s] + cs:
            for m in nm[b]:
                if names_compatible(n, m):
                    return "compatible", n, m
                if middle_missing(n, m):
                    return "middle", n, m
        return None

    for s in n_eds:
        if s in done or n_eds[s] > VARIANT_SMALL:
            continue
        cs = conv.get(s, [])
        pool = set().union(*(by_key.get(k, set()) for k in keys[s]))
        for x in cs:
            pool |= by_spell.get(norm_bn(x), set())
        for t in titles[s]:
            if len(title_cl[t]) <= 2 * TITLE_MAX_AUTHORS:
                pool |= title_cl[t]
        found = []
        for b in pool:
            if b == s or n_eds[b] < VARIANT_BIG or pair(s, b) in co_on:
                continue
            sig = signals(s, b)
            if not sig:
                continue
            h = name_how(s, b, cs)
            if h:
                found.append((b, h, sig))
        if len(found) != 1:
            continue
        b, (how, n, m), sig = found[0]
        if (is_bn.get(s) and is_bn.get(b)) or common(s, b) or initials_differ(n, m):
            continue
        if how in ("compatible", "middle") and min(len(_words(n)), len(_words(m))) < 2:
            continue   # a one-word name (Asif) is compatible with too many
        if "same_title" in sig:
            links.append((s, b, ev(s, b, how, sig, "small variant, same title")))
        elif how in ("compatible", "middle"):
            continue   # compatible spellings without a shared title: not enough
        elif "shared_publisher" in sig:
            links.append((s, b, ev(s, b, how, sig, "small variant, shared publisher")))
        else:
            reviews.append(("person_dup", s, b, ev(s, b, how, sig, "small variant, shared co-author only")))
    return links, reviews
