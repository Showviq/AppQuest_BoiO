"""Train and test the name scorer (name_score.py), and route every near pair. Reads files of .data/catalog/name-score/ only.

Labels: past decisions that were near in name, and random near pairs both blind readers called the same way.
Tested on people the model has not seen: labels are cut into folds by person and by the sound of the name, so neither a
writer nor a namesake of theirs is on both sides. The four namesake families are never trained on at all.
"""
from __future__ import annotations

import json
import math
import random
from collections import Counter, defaultdict

import numpy as np

from .name_score import FEATURES, AUTO_HOLDERS, blockers, features, fit, groups, outside_evidence, reasons, route, sigmoid
from .name_score_run import OUT, deal, load, reader, save, stratum
from .text import name_keys

FAMILIES = {"Rafiqul Islam": "রফিকুল ইসলাম", "Aminul Islam": "আমিনুল ইসলাম", "Shawkat Osman": "শওকত ওসমান",
            "Ashutosh Mukhopadhyay": "আশুতোষ মুখোপাধ্যায়"}
FAMILY_KEYS = {k: n for n, bn in FAMILIES.items() for k in name_keys(bn)}
JOIN_AT, READ_AT = 0.95, 0.30
PAST_WEIGHT = 0.10       # one past decision against one random pair: they are many, and picked from hard cases
FOLDS = 5


def family(*key_sets) -> str | None:
    return next((FAMILY_KEYS[k] for ks in key_sets for k in ks if k in FAMILY_KEYS), None)


def answers(folder: str) -> dict[tuple[str, str], tuple[str, str]]:
    """pair → (reader A, reader B); a pair one of them left out is not answered."""
    pairs = [tuple(p) for p in json.loads((OUT / folder / "key.json").read_text(encoding="utf-8"))]
    got = []
    for who in ("reader-a", "reader-b"):
        v = {}
        for f in sorted((OUT / folder / who).glob("answers-*.jsonl")):
            for line in f.read_text(encoding="utf-8-sig").splitlines():
                if line.strip():
                    d = json.loads(line)
                    v[int(d["n"])] = (d["verdict"], d.get("why", ""))
        got.append(v)
    return {p: (got[0][i], got[1][i]) for i, p in enumerate(pairs) if i in got[0] and i in got[1]}


def verdict(two) -> str:
    a, b = two[0][0], two[1][0]
    return a if a == b else "unclear" if "unclear" in (a, b) else "split"


def folds(rows: list[dict], n: int = FOLDS) -> list[int]:
    """A fold per label: labels that share a person or a sound key stay together."""
    up: dict = {}

    def find(i):
        while up.setdefault(i, i) != i:
            up[i] = up[up[i]]
            i = up[i]
        return i

    for r in rows:
        nodes = [("p", i) for i in r["ids"]] + [("k", k) for k in r["keys"]]
        for x in nodes[1:]:
            up[find(x)] = find(nodes[0])
    size = Counter(find(("p", r["ids"][0])) for r in rows)
    order = sorted(size, key=lambda g: (-size[g], random.Random(str(g)).random()))
    load_, where = [0] * n, {}
    for g in order:
        k = min(range(n), key=lambda i: load_[i])
        where[g] = k
        load_[k] += size[g]
    return [where[find(("p", r["ids"][0]))] for r in rows]


def labels() -> list[dict]:
    people, names, pubs, _ = load("people.pkl")
    out = []
    for r in load("past.pkl"):
        if not r["near"]:
            continue
        p, q = r["p"], r["q"]
        x, f = features(p, q, names, pubs, from_decision=True, held=r["held"])
        ks = [set(k for n in s.names[:8] for k in name_keys(n)[:1]) for s in (p, q)]
        out.append({"from": "past", "y": int(r["kind"] == "same_person"), "x": x, "f": f, "blocked": blockers(p, q), "ids": (p.id, q.id),
                    "keys": sorted(ks[0] | ks[1]), "family": family(*ks), "names": (p.names[0], q.names[0]), "w": PAST_WEIGHT, "id": r["id"]})
    scored = {(r[0], r[1]): r for r in load("pairs.pkl")}
    size = json.loads((OUT / "read" / "groups.json").read_text(encoding="utf-8"))
    for pair, two in answers("read").items():
        r = scored[pair]
        v, s = verdict(two), stratum(r[3])
        ks = [names.known[i] for i in pair]
        out.append({"from": "read", "y": {"same": 1, "different": 0}.get(v), "verdict": v, "two": two, "x": r[2], "f": r[3], "blocked": r[4],
                    "ids": pair, "keys": sorted(ks[0] | ks[1]), "family": family(*ks), "names": (people[pair[0]].names[0], people[pair[1]].names[0]),
                    "w": 1.0, "stands_for": size[s]["all"] / size[s]["read"], "stratum": s})
    return out


def train(rows: list[dict]) -> np.ndarray:
    use = [r for r in rows if r["y"] is not None and not r["family"]]
    return fit(np.array([r["x"] for r in use]), np.array([r["y"] for r in use], dtype=float), np.array([r["w"] for r in use]))


def unseen(rows: list[dict]) -> None:
    """r["p"]: the chance of one person by a model that has seen neither of the two nor their names."""
    where = folds(rows)
    for k in range(FOLDS):
        b = train([r for r, w in zip(rows, where) if w != k])
        for r, w in zip(rows, where):
            if w == k:
                x = r["x"].copy()
                x[1] = 0          # asked as a pair of today, not as one a curator was shown
                r["p"] = float(sigmoid(x @ b))


def at_most(wrong: int, n: int, level: float = 0.95) -> float:
    """The highest error rate that still fits `wrong` of `n` (exact binomial, one-sided)."""
    if n == 0 or wrong >= n:
        return 1.0
    lo, hi = wrong / n, 1.0
    for _ in range(60):
        mid = (lo + hi) / 2
        tail = sum(math.comb(n, i) * mid ** i * (1 - mid) ** (n - i) for i in range(wrong + 1))
        lo, hi = (mid, hi) if tail > 1 - level else (lo, mid)
    return hi


def route_all(b: np.ndarray) -> tuple[list[dict], list]:
    """Every near pair of today with its score and what would happen to it, whole groups checked."""
    people, names, pubs, _ = load("people.pkl")
    rows = load("pairs.pkl")
    ps = sigmoid(np.array([r[2] for r in rows]) @ b)
    out = {}
    for r, p in zip(rows, ps):
        to, why = route(float(p), r[3], r[4], r[5], JOIN_AT, READ_AT)
        out[r[0], r[1]] = {"pair": (r[0], r[1]), "p": float(p), "to": to, "why": why, "f": r[3], "x": r[2], "blocked": r[4], "apart": r[5],
                           "family": family(names.known[r[0]], names.known[r[1]])}

    def against(i, j):
        r = out.get((min(i, j), max(i, j)))
        if r is None:
            x, _ = features(people[i], people[j], names, pubs)
            return bool(blockers(people[i], people[j])) or sigmoid(x @ b) < READ_AT
        return r["to"] == "blocked" or r["p"] < READ_AT

    likely = [k for k, r in out.items() if r["to"] == "join" or (r["to"] == "read" and r["p"] >= 0.5)]
    _clean, broken = groups(likely, against)
    member = {i: n for n, (g, _bad) in enumerate(broken) for i in g}
    for (i, j), r in out.items():
        if r["to"] == "join" and i in member:
            r["to"], r["why"] = "read", "its group does not fit together"
    return list(out.values()), broken


def main_train() -> None:
    rows = labels()
    unseen(rows)
    b = train(rows)
    routed, broken = route_all(b)
    save("model.pkl", {"b": b, "labels": rows, "routed": routed, "broken": broken})
    (OUT / "model.json").write_text(json.dumps({"join_at": JOIN_AT, "read_at": READ_AT, "weights": {n: round(float(w), 3) for n, w in zip(FEATURES, b)}},
                                               ensure_ascii=False, indent=1), encoding="utf-8")
    read = [r for r in rows if r["from"] == "read"]
    print("readers:", Counter(r["verdict"] for r in read), "| by group:", {s: dict(Counter(r["verdict"] for r in read if r["stratum"] == s)) for s in
                                                                          dict.fromkeys(r["stratum"] for r in read)})
    print("labels used:", Counter((r["from"], r["y"]) for r in rows if r["y"] is not None and not r["family"]))
    for n, w in zip(FEATURES, b):
        print(f"  {w:+6.2f}  {n}")
    print("routes:", Counter(r["to"] for r in routed), "| groups that do not fit:", len(broken))
    for src in ("past", "read"):
        t = [r for r in rows if r["from"] == src and r["y"] is not None and not r["family"]]
        for name, lo, hi in (("join", JOIN_AT, 2), ("read", READ_AT, JOIN_AT), ("ignore", -1, READ_AT)):
            z = [r for r in t if lo <= r["p"] < hi]
            print(f"  unseen, {src}, score says {name}: {len(z)} labels, {sum(r['y'] == 0 for r in z)} are two people")
        done = [r for r in t if route(r["p"], r["f"], r["blocked"], False, JOIN_AT, READ_AT)[0] == "join"]
        print(f"  unseen, {src}, joined after all guards: {len(done)}, wrong {sum(r['y'] == 0 for r in done)}")
        print(f"  unseen, {src}: contradiction found on {sum(bool(r['blocked']) for r in t if r['y'] == 1)} of {sum(r['y'] == 1 for r in t)} that are one person")


def cmd_check(parts: int = 2, seed: int = 489) -> None:
    """For the two readers: every pair the scorer would join, those that miss it only by score, and of the four namesake
    families the pairs it finds likeliest, as if the rule about three holders did not exist."""
    m = load("model.pkl")
    people, *_ = load("people.pkl")
    guarded = [r for r in m["routed"] if r["to"] != "blocked" and outside_evidence(r["f"]) and r["f"]["holders"] <= AUTO_HOLDERS and r["p"] >= 0.5]
    fam = sorted((r for r in m["routed"] if r["family"] and r["to"] != "blocked"), key=lambda r: -r["p"])
    per = defaultdict(list)
    for r in fam:
        if len(per[r["family"]]) < 20:
            per[r["family"]].append(r)
    pairs = list(dict.fromkeys([r["pair"] for r in guarded] + [r["pair"] for v in per.values() for r in v]))
    deal("check", pairs, people, reader(), parts, seed)
    print(f"{len(guarded)} guarded pairs, namesakes {({k: len(v) for k, v in per.items()})}, {len(pairs)} pairs to read")


def main_report() -> None:
    m = load("model.pkl")
    b, rows, routed, broken = m["b"], m["labels"], m["routed"], m["broken"]
    people, names, *_ = load("people.pkl")
    checked = {k: v for k, v in answers("check").items()} if (OUT / "check" / "key.json").exists() else {}
    read = answers("read")
    known = {**{k: verdict(v) for k, v in read.items()}, **{k: verdict(v) for k, v in checked.items()}}
    rep: dict = {"near pairs": len(routed), "people": len(people), "would": dict(Counter(r["to"] for r in routed)),
                 "blocked because": dict(Counter("a past decision" if r["apart"] else r["blocked"][0].split(" ")[0] for r in routed if r["to"] == "blocked"))}
    joins = [r for r in routed if r["to"] == "join"]
    v = Counter(known.get(r["pair"], "not read") for r in joins)
    n = sum(v[k] for k in ("same", "different", "split", "unclear"))
    rep["joins read by both"] = {"verdicts": dict(v), "wrong at most (95%), unclear left out": round(at_most(v["different"], v["same"] + v["different"]), 4),
                                 "wrong at most (95%), unclear counted wrong": round(at_most(n - v["same"], n), 4)}
    for src in ("past", "read"):
        t = [r for r in rows if r["from"] == src and r["y"] is not None and not r["family"]]
        done = [r for r in t if route(r["p"], r["f"], r["blocked"], False, JOIN_AT, READ_AT)[0] == "join"]
        wrong = sum(r["y"] == 0 for r in done)
        raw = [r for r in t if r["p"] >= JOIN_AT]
        rep[f"unseen people, {src}"] = {
            "labels": len(t), "two people": sum(r["y"] == 0 for r in t), "joined": len(done), "joined wrongly": wrong,
            "wrong at most (95%)": round(at_most(wrong, len(done)), 4), "score alone, no guards: joined": len(raw),
            "score alone, no guards: wrong": sum(r["y"] == 0 for r in raw), "contradiction on one person": sum(bool(r["blocked"]) for r in t if r["y"] == 1)}
    # what the random reading says about each outcome, for all pairs; intervals by drawing the sample again within its groups
    rd = [r for r in rows if r["from"] == "read"]
    where = lambda r: route(r["p"], r["f"], r["blocked"], False, JOIN_AT, READ_AT)[0]  # noqa: E731
    groups_ = defaultdict(list)
    for r in rd:
        groups_[r["stratum"]].append((where(r), r["verdict"], r["stands_for"]))

    def tally(sample):
        c = Counter()
        for to, ver, w in sample:
            c[to, ver] += w
        ign, sam = sum(x for (t, _), x in c.items() if t == "ignore"), sum(x for (_, q), x in c.items() if q == "same")
        rea = sum(x for (t, _), x in c.items() if t == "read")
        return {"one person, all near pairs": sam, "one person among ignored": c["ignore", "same"] / ign if ign else 0, "missed": c["ignore", "same"] / sam if sam else 0,
                "one person among those to read": c["read", "same"] / rea if rea else 0}

    rnd = random.Random(1)
    base, boots = tally([x for g in groups_.values() for x in g]), []
    for _ in range(1000):
        boots.append(tally([x for g in groups_.values() for x in rnd.choices(g, k=len(g))]))
    rep["random pairs"] = {k: [round(val, 4), *(round(sorted(q[k] for q in boots)[i], 4) for i in (25, 974))] for k, val in base.items()}
    fam = {}
    for name in FAMILIES:
        z = [r for r in routed if r["family"] == name]
        open_ = [r for r in z if r["to"] != "blocked"]
        bare = [r for r in open_ if r["p"] >= JOIN_AT and outside_evidence(r["f"])]
        fam[name] = {"people": len({i for r in z for i in r["pair"]}), "pairs": len(z), "decided or proven apart": len(z) - len(open_),
                     "joined": sum(r["to"] == "join" for r in z), "joined wrongly": sum(r["to"] == "join" and known.get(r["pair"]) != "same" for r in z),
                     "without the rule of three holders: joined": len(bare), "of these, readers say": dict(Counter(known.get(r["pair"], "not read") for r in bare)),
                     "highest score on a pair that is two people": round(max((r["p"] for r in z if known.get(r["pair"]) == "different" or r["apart"]), default=0), 3)}
    rep["namesakes"] = fam
    rep["reading from the top"] = []      # what each slice of the queue gives, best first
    for lo, hi in ((0.9, 1.01), (0.7, 0.9), (0.5, 0.7), (READ_AT, 0.5)):
        z = [r for r in rd if lo <= r["p"] < hi and where(r) == "read"]
        rep["reading from the top"].append({"score from": lo, "pairs": sum(r["to"] == "read" and lo <= r["p"] < hi for r in routed), "read": len(z),
                                            "one person": round(sum(r["stands_for"] for r in z if r["verdict"] == "same") / max(sum(r["stands_for"] for r in z), 1e-9), 3),
                                            "share of all one-person pairs": round(sum(r["stands_for"] for r in z if r["verdict"] == "same") / base["one person, all near pairs"], 3)})
    rep["groups that do not fit"] = len(broken)
    (OUT / "report.json").write_text(json.dumps(rep, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps(rep, ensure_ascii=False, indent=1))
    examples(b, routed, broken, people, known, {**read, **checked})


def examples(b, routed, broken, people, known, said) -> None:
    """50 pairs with their reasons, for a person to read: first every join the readers did not confirm, then a random
    draw of joins, pairs for readers, ignored and blocked ones."""
    rnd = random.Random(50)
    pick = lambda xs, n: rnd.sample(xs, min(n, len(xs)))  # noqa: E731
    odd = {(min(i, j), max(i, j)) for g, _ in broken for i in g for j in g if i < j}
    joins = [r for r in routed if r["to"] == "join"]
    doubt = [r for r in joins if known.get(r["pair"], "same") != "same"]
    sets = [("Would join, but the readers do not confirm it", doubt),
            ("Would join", pick([r for r in joins if known.get(r["pair"], "same") == "same"], 15 - len(doubt))),
            ("To readers: high score, but three or more hold the name", pick([r for r in routed if r["to"] == "read" and "hold this name" in r["why"]], 6)),
            ("To readers: only the name, a publisher or a colleague", pick([r for r in routed if r["to"] == "read" and r["why"].startswith("nothing but")], 6)),
            ("To readers: middle score", pick([r for r in routed if r["to"] == "read" and r["why"] == "middle score"], 8)),
            ("To readers: a group where A = B and B = C, but not A = C", pick([r for r in routed if r["pair"] in odd and r["to"] == "read" and r["f"]["holders"] < 8], 4)),
            ("Ignored", pick([r for r in routed if r["to"] == "ignore" and r["f"]["whole"] >= 0.85], 6)),
            ("Blocked by a contradiction or a past decision", pick([r for r in routed if r["to"] == "blocked" and r["p"] >= 0.5], 5))]
    out, n = ["# 50 example pairs", ""], 0
    for title, rs in sets:
        out += [f"## {title}", ""]
        for r in rs:
            n += 1
            p, q = (people[i] for i in r["pair"])
            who = lambda s: " / ".join(s.names[:2]) + (f" ({s.born or '?'}-{s.died or ''})" if s.born or s.died else "") + ": " + "; ".join(  # noqa: E731
                f"{t}{f', {y}' if y else ''}" for t, y, _ in s.shown[:3])
            out += [f"**{n}.** score {r['p']:.2f} · {r['why']}" + (f" · readers: {known[r['pair']]}" if r["pair"] in known else ""), f"- A: {who(p)}", f"- B: {who(q)}",
                    f"- Why: {', '.join(reasons(r['x'], b))}"]
            if r["pair"] in {d["pair"] for d in doubt}:
                out += [f"- Reader {n_}: {v} ({why})" for n_, (v, why) in zip("AB", said[r["pair"]])]
            out.append("")
    (OUT / "examples.md").write_text("\n".join(out), encoding="utf-8")
    print(n, "examples")
