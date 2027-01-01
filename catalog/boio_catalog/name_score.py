"""Are two people with near-equal names one person? Evidence, contradictions, model and group check (no database here).

One score per pair, a logistic regression over a few readable signals, so every score can be taken apart into reasons.
A name only makes a pair a candidate. Before the score counts at all, `blockers` looks for clear contradictions, and
`route` holds the promises of docs/catalog/people.md: past "not the same" decisions win, a name alone never joins, a name held by
three or more people never joins by itself. `groups` looks at whole chains: A=B and B=C, but A≠C, goes to a reader.

name_score_run.py reads the catalog, trains, tests and writes the report. Nothing here or there changes the catalog.
"""
from __future__ import annotations

import math
import re
import unicodedata
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from functools import lru_cache

import numpy as np

from .text import _BN_INITIALS, _HYPHEN_AL, _NAME_STOP, _SURNAME, name_keys, name_words, romanize_bn

_BN = re.compile(r"[ঀ-৿]")
_BRACKET = re.compile(r"\([^)]*\)|\[[^\]]*\]")
AUTO_HOLDERS = 2       # a name held by more people than this never joins without a reader


# ───────────── one person, as the scorer sees them ─────────────

@dataclass(slots=True)
class Person:
    id: str
    names: list[str]                                   # shown names first, then other spellings
    born: int | None = None
    died: int | None = None
    qid: str | None = None
    records: set = field(default_factory=set)          # (source, source id, script) that credit them
    editions: dict = field(default_factory=dict)       # edition id → roles
    works: dict = field(default_factory=dict)          # work id → roles
    titles: dict = field(default_factory=dict)         # title key → roles (generic and common titles left out)
    originals: dict = field(default_factory=dict)      # original title key → roles
    publishers: set = field(default_factory=set)
    others: set = field(default_factory=set)           # people credited beside them (co-author, translator, author)
    years: list = field(default_factory=list)          # first years of their books
    genres: Counter = field(default_factory=Counter)
    shown: list = field(default_factory=list)          # a few titles, for people to read


# ───────────── names ─────────────

def _ascii(s: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFKD", s.lower()) if not unicodedata.combining(c))


_SOFT = [(r"x", "ks"), (r"q|ck", "k"), (r"z", "j"), (r"ph|f", "p"), (r"v", "b"), (r"w", "o"), (r"y", "i"), (r"ee|ii", "i"),
         (r"oo|ou|uu", "u"), (r"aa", "a"), (r"sh", "s"), (r"chh", "ch"), (r"c(?!h)", "k"), (r"(?<=[bdgjkprtl])h", ""), (r"o", "a")]


@lru_cache(300_000)
def soft(word: str) -> str:
    """A romanized word with the usual spelling freedoms taken out but its vowels kept: Rahman = Rohman, Choudhury =
    Chowdhuri, while Anuradha stays apart from Aniruddha (their consonants alone are the same)."""
    for a, b in _SOFT:
        word = re.sub(a, b, word)
    word = re.sub(r"(.)\1+", r"\1", word)
    return word[:-1] if len(word) > 3 and word.endswith(("a", "h")) else word


# the English letter a Bangla-spelt initial stands for: এ. কে. এম. = A. K. M. (এস, এম, এন … end in theirs)
_LETTER = {"e": "a", "i": "e", "ke": "k", "je": "j", "bi": "b", "di": "d", "ti": "t", "ji": "g", "pi": "p", "si": "c", "ai": "i",
           "kiu": "q", "eich": "h", "eph": "f", "bhi": "v", "ar": "r"}


@lru_cache(300_000)
def parts(name: str) -> tuple[tuple[str, ...], tuple[str, ...]]:
    """(soft words, initials) of a name in either script, titles left out."""
    name = _BRACKET.sub(" ", name)
    bn = bool(_BN.search(name))
    if not bn and name.count(",") == 1:
        last, first = name.split(",")
        name = f"{first} {last}"
    s = _HYPHEN_AL.sub("", _ascii(romanize_bn(name) if bn else name))
    words, initials = [], []
    for w in re.findall(r"[a-z]+", s):
        if bn and (len(w) == 1 or w in _BN_INITIALS):
            initials.append(_LETTER.get(w, w[-1] if w[0] == "e" else w[0]))
        elif len(w) == 1:
            initials.append(w)
        elif w not in _NAME_STOP:
            words.append(soft(_SURNAME.get(w, w)))
    return tuple(words), tuple(initials)


@lru_cache(300_000)
def edits(a: str, b: str) -> int:
    if a == b:
        return 0
    prev = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        cur = [i]
        for j, y in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[-1] + 1, prev[j - 1] + (x != y)))
        prev = cur
    return prev[-1]


def _alike(a: str, b: str) -> float:
    return 1 - edits(a, b) / max(len(a), len(b), 1)


@dataclass(slots=True)
class NameMatch:
    a: str
    b: str
    whole: float          # likeness of the whole name, 0..1
    worst: float          # likeness of the least alike pair of words: Samaresh / Amalesh Majumdar
    extra: int            # words only one of them has
    initials: str         # same | clash | open
    given: bool           # the given names begin with the same sound


def compare(a: str, b: str) -> NameMatch | None:
    (wa, ia), (wb, ib) = parts(a), parts(b)
    if not wa or not wb:
        return None
    ja, jb = "".join(wa), "".join(wb)
    whole = _alike(ja, jb)
    if len(wa) > len(wb):
        wa, wb = wb, wa
    left, worst = list(wb), 1.0
    for w in sorted(wa, key=len, reverse=True):
        best = max(left, key=lambda x: _alike(w, x))
        worst = min(worst, _alike(w, best))
        left.remove(best)
    extra = len(left)
    if ja == jb or (extra and whole >= 0.9):    # Bibhuti Bhushan = Bibhutibhushan
        worst, extra = max(worst, whole), 0
    if ia and ib:
        ini = "same" if set(ia) <= set(ib) or set(ib) <= set(ia) else "clash"
    else:
        ini = "open"
    fa, fb = parts(a)[0][0], parts(b)[0][0]
    return NameMatch(a, b, whole, worst, extra, ini, fa[0] == fb[0])


def best_match(pa: Person, pb: Person, cap: int = 8) -> NameMatch | None:
    out = None
    for a in pa.names[:cap]:
        for b in pb.names[:cap]:
            m = compare(a, b)
            if m and (out is None or (m.whole + m.worst - 0.2 * m.extra, m.initials != "clash") >
                      (out.whole + out.worst - 0.2 * out.extra, out.initials != "clash")):
                out = m
    return out


def bangla_name(p: Person) -> str | None:
    return next((n for n in p.names if _BN.search(n)), None)


@lru_cache(300_000)
def _bn_letters(name: str) -> str:
    """The folded letters of a Bangla name without its titles (মাওলানা, মুফতী, মোঃ in any spelling)."""
    words = [w for w in re.split(r"[\s,.]+", _BRACKET.sub(" ", name)) if w and _ascii(romanize_bn(w)).strip("h:") not in _NAME_STOP]
    return "".join(name_words(" ".join(words)) or name_words(name))


def bangla_edits(pa: Person, pb: Person) -> int | None:
    """Letters between their Bangla names after ই/ঈ, শ/ষ/স … are folded; None when one of them has none."""
    a = [_bn_letters(n) for n in pa.names if _BN.search(n)][:5]
    b = [_bn_letters(n) for n in pb.names if _BN.search(n)][:5]
    got = [edits(x, y) for x in a for y in b if x and y]
    return min(got) if got else None


class Names:
    """How common a name is: people per sound key, and people per word of a name."""

    def __init__(self, people):
        self.holders: dict[str, int] = Counter()
        self.word: dict[str, int] = Counter()
        self.n = 0
        self.known: dict[str, set] = {}
        for p in people:
            ks = {k for n in p.names[:8] for k in name_keys(n)[:1]}
            self.known[p.id] = ks
            self.holders.update(ks)
            self.word.update({w for n in p.names[:8] for w in parts(n)[0]})
            self.n += 1

    def held_by(self, *people: Person) -> int:
        """The most people that share a sound key with one of these (themselves included)."""
        return max((self.holders[k] for p in people for k in
                    (self.known.get(p.id) or {k for n in p.names[:8] for k in name_keys(n)[:1]})), default=1)

    def bits(self, name: str) -> float:
        """Rarity: 0 for a name everybody has, 20+ for a name nobody shares. A misspelt word counts as its neighbour does (see features)."""
        return sum(math.log2(self.n / max(self.word.get(w, 1), 1)) for w in parts(name)[0])


# ───────────── contradictions ─────────────

def blockers(a: Person, b: Person) -> list[str]:
    """Clear contradictions: one is enough, whatever the score."""
    out = []
    if a.qid and b.qid and a.qid != b.qid:
        out.append("two different Wikidata people")
    if a.born and b.born and abs(a.born - b.born) > 1:
        out.append(f"born {a.born} / {b.born}")
    if a.died and b.died and abs(a.died - b.died) > 1:
        out.append(f"died {a.died} / {b.died}")
    for x, y in ((a, b), (b, a)):
        if x.born and y.years and max(y.years) < x.born + 8:
            out.append(f"born {x.born}, the other's books all by {max(y.years)}")
        if x.born and y.died and y.died < x.born + 8:
            out.append(f"one born {x.born}, the other died {y.died}")
    if a.records & b.records:      # in one script: the registry writes one author twice, রতন পাল and Ratan Pal
        out.append("two entries in one source record")
    return out


# ───────────── signals ─────────────

BOOK = ("isbn", "book", "title", "original")


def shared_book(a: Person, b: Person) -> tuple[str | None, int, bool]:
    """(strongest kind of shared book, how many, do they stand in different roles on all of them)"""
    for kind, x, y in (("isbn", a.editions, b.editions), ("book", a.works, b.works), ("title", a.titles, b.titles),
                       ("original", a.originals | a.titles, b.originals | b.titles)):
        both = x.keys() & y.keys()
        if both:
            return kind, len(both), not any(set(x[k]) & set(y[k]) for k in both)
    return None, 0, False


FEATURES = ["bias", "from a past decision", "whole name alike", "least alike word", "extra words", "initials clash", "initials agree",
            "given names begin differently", "Bangla names equal", "Bangla names 2+ letters apart", "rare name", "people with this name",
            "shared ISBN", "shared book", "shared title", "shared original title", "a shared book, but in another role", "shared co-worker",
            "shared publisher", "same Wikidata person", "life years agree", "active 30+ years apart", "active 60+ years apart", "same field",
            "different fields", "both have many books"]


def features(a: Person, b: Person, names: Names, pub_people: dict, from_decision: bool = False,
             held: int | None = None) -> tuple[np.ndarray, dict]:
    """The signals as numbers, and the facts behind them in words. held: how many held the name when a past pair was decided."""
    m = best_match(a, b) or NameMatch(a.names[0], b.names[0], 0, 0, 0, "open", False)
    be = bangla_edits(a, b)
    held = held or names.held_by(a, b)
    bits = min(names.bits(m.a), names.bits(m.b))   # the commoner spelling: a slip always looks rare
    kind, n_books, roles = shared_book(a, b)
    co = a.others & b.others
    pubs = a.publishers & b.publishers
    pub_w = max((1 / math.log2(2 + pub_people.get(p, 1)) for p in pubs), default=0.0)   # a house of three writers says more than one of 900
    life = bool((a.born and b.born and abs(a.born - b.born) <= 1) or (a.died and b.died and abs(a.died - b.died) <= 1))
    gap = max(0, min(b.years) - max(a.years), min(a.years) - max(b.years)) if a.years and b.years else None
    na, nb = sum(a.genres.values()), sum(b.genres.values())
    cos = None
    if na and nb:
        cos = sum(a.genres[g] * b.genres[g] for g in a.genres) / math.sqrt(sum(v * v for v in a.genres.values()) * sum(v * v for v in b.genres.values()))
    same_q = bool(a.qid and a.qid == b.qid)
    x = np.array([
        1.0, float(from_decision), m.whole, m.worst, min(m.extra, 3), m.initials == "clash", m.initials == "same", not m.given,
        be == 0, be is not None and be >= 2, min(bits, 30) / 10, math.log2(max(held, 1)) / 3,
        *(kind == k and not roles for k in BOOK), roles, min(len(co), 3) / 1.0, pub_w,
        same_q, life, gap is not None and gap >= 30, gap is not None and gap >= 60, cos is not None and cos >= 0.5,
        cos is not None and cos < 0.15, math.log2(1 + min(len(a.works), len(b.works))) / 3,
    ], dtype=float)
    facts = {"match": [m.a, m.b], "whole": round(m.whole, 2), "worst": round(m.worst, 2), "bn_edits": be, "holders": held, "bits": round(bits, 1),
             "shared": kind, "n_shared": n_books, "other_role": roles, "co": len(co), "pubs": len(pubs), "same_qid": same_q, "life": life, "gap": gap,
             "field": None if cos is None else round(cos, 2)}
    return x, facts


def outside_evidence(f: dict) -> bool:
    """Something besides the name says one person: the plan's list, a shared publisher is not on it."""
    return bool((f["shared"] and not f["other_role"]) or f["same_qid"] or f["life"])


# ───────────── model ─────────────

def sigmoid(z):
    return 1 / (1 + np.exp(-np.clip(z, -35, 35)))


def fit(x: np.ndarray, y: np.ndarray, w: np.ndarray, l2: float = 1.0, rounds: int = 60) -> np.ndarray:
    """Weighted logistic regression, Newton steps, L2 on everything but the bias."""
    b = np.zeros(x.shape[1])
    pen = np.full(x.shape[1], l2)
    pen[0] = 1e-6
    for _ in range(rounds):
        p = sigmoid(x @ b)
        g = x.T @ (w * (y - p)) - pen * b
        h = (x * (w * p * (1 - p))[:, None]).T @ x + np.diag(pen)
        step = np.linalg.solve(h, g)
        b += step
        if np.abs(step).max() < 1e-7:
            break
    return b


def reasons(x: np.ndarray, b: np.ndarray, top: int = 5) -> list[str]:
    """The signals that moved this score most, as +/- points (log-odds)."""
    c = x * b
    order = sorted((i for i in range(2, len(c)) if abs(c[i]) >= 0.15), key=lambda i: -abs(c[i]))[:top]
    return [f"{FEATURES[i]} {c[i]:+.1f}" for i in order]


# ───────────── what happens to a pair ─────────────

def route(p: float, f: dict, blocked: list[str], decided_apart: bool, join_at: float, read_at: float) -> tuple[str, str]:
    """(join | read | ignore | blocked, why)."""
    if decided_apart:
        return "blocked", "a past decision says two people"
    if blocked:
        return "blocked", blocked[0]
    if p < read_at:
        return "ignore", "low score"
    if p < join_at:
        return "read", "middle score"
    if not outside_evidence(f):
        return "read", "nothing but the name and a publisher or a colleague"
    if f["holders"] > AUTO_HOLDERS:
        return "read", f"{f['holders']} people hold this name"
    return "join", "high score with evidence outside the name"


def groups(joins: list[tuple[str, str]], against) -> tuple[list[list[str]], list[tuple[list[str], tuple[str, str]]]]:
    """(clean groups, [(group, the pair that does not fit)]). against(a, b) → True when a and b cannot be one person."""
    up: dict[str, str] = {}

    def find(i):
        while up.setdefault(i, i) != i:
            up[i] = up[up[i]]
            i = up[i]
        return i

    for a, b in joins:
        up[find(a)] = find(b)
    by = defaultdict(list)
    for i in list(up):
        by[find(i)].append(i)
    clean, broken = [], []
    for g in by.values():
        g.sort()
        bad = next(((a, b) for i, a in enumerate(g) for b in g[i + 1:] if against(a, b)), None)
        broken.append((g, bad)) if bad else clean.append(g)
    return clean, broken
