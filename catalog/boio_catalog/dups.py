"""Near-duplicate and over-merged people and publishers (RULES.md "Linking people": low-count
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

from .text import is_bangla, is_generic_title, is_junk_credit, keys_close, name_keys, names_compatible

SMALL_TITLES = 2          # a "low-count" person / publisher: at most this many titles
TITLE_MAX_AUTHORS = 4     # a title credited to more author clusters proves nothing about who is who
TITLE_MIN = 5             # title_key letters at least
COMMON_KEY = 3            # a name key carried by this many Bangla-named clusters is a common name
KEY_GROUP_MAX = 8         # review candidates without a shared title: name-key groups up to this size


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
    for tks, pks, aus in eds:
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
