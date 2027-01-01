"""The reading queue of the name scorer at full scale (docs/catalog/people.md). Read-only: it writes files, never decisions.

A queue item is a group of records that chain together (A~B, B~C), read as one card, so nobody joins A and C by reading only
pairs. Two readers answer without seeing each other. Hidden among the groups are pairs we already know are two people: how
often a reader calls those one person is the error rate that counts.
"""
from __future__ import annotations

import json
import random
import re
from collections import Counter, defaultdict
from itertools import combinations
from pathlib import Path

from .name_score import blockers, features, groups, outside_evidence
from .name_score_run import OUT, Cards, cards, load, reader
from .small_people import kind_of_name

DIR = OUT / "queue"
WHO = ("reader-a", "reader-b")
PART = 200               # records to a part: what one reader reads well in one sitting
WAVES = (0.9, 0.0)       # groups whose best pair scores this much come first


# not one writer: a body, or a yearly event whose every run is another one
NOT_ONE = re.compile(r"conference|seminar|semin[aā]ra|congress|workshop|exhibition|symposium|institut|organi[sz]ation|pradar[sś]an|samm[ei]l|সম্মেলন|সেমিনার|প্রদর্শনী|ইনস্টিটিউট"
                     r"|বিশ্ববিদ্যালয়|ফাউন্ডেশন", re.I)
SAID_NOT_ONE = re.compile(r"\bnot (a )?persons?\b|\binstitution\b|\borgani[sz]ation\b|\bexhibition series\b", re.I)


def tier(f: dict) -> str:
    """What stands behind a pair besides the name. Only the first kind may join (a name alone never does)."""
    return "evidence" if outside_evidence(f) else "house or colleague" if f["pubs"] or f["co"] or f["shared"] else "name only"


def answered(folders) -> set[str]:
    """Records of every group both readers have answered."""
    out = set()
    for d in folders:
        if (d / "key.json").exists():
            (a, _), (b, _) = (read_answers(w, d) for w in WHO)
            out |= {i for x in json.loads((d / "key.json").read_text(encoding="utf-8")) if x["n"] in a and x["n"] in b for i in x["ids"]}
    return out


def cmd_queue(at: float, folder: str = "queue", backed: bool = False, seed: int = 99) -> None:
    """backed: only links with something besides the name, and those with real evidence whatever their score; groups read before are left out."""
    DIR = OUT / folder  # noqa: N806
    m = load("model.pkl")
    people, *_ = load("people.pkl")
    links = [r for r in m["routed"] if r["to"] in ("read", "join") and r["p"] >= at]
    if backed:
        done = answered(OUT.glob("queue*"))
        links = [r for r in m["routed"] if r["to"] in ("read", "join") and not done >= set(r["pair"])
                 and (tier(r["f"]) == "evidence" or r["p"] >= at and tier(r["f"]) != "name only")]
    best = defaultdict(float)
    for r in links:
        for i in r["pair"]:
            best[i] = max(best[i], r["p"])
    items = [{"ids": g, "p": max(best[i] for i in g), "control": False} for g in groups([r["pair"] for r in links], lambda a, b: False)[0]]
    used = {i for x in items for i in x["ids"]} | (done if backed else set())
    # controls: past "not the same" decisions the score finds alike, on people outside the queue
    apart = sorted((r for r in m["routed"] if r["apart"] and not used & set(r["pair"])), key=lambda r: -r["p"])
    items += [{"ids": list(r["pair"]), "p": 1.0 if n % 2 else 0.0, "control": True} for n, r in enumerate(apart[:80])]
    rnd = random.Random(seed)
    rnd.shuffle(items)
    waves = defaultdict(list)
    for x in items:                 # one wave when backed: a file of nothing but controls would give them away
        waves[1 if backed else next(n for n, lo in enumerate(WAVES, 1) if x["p"] >= lo)].append(x)
    items = [dict(x, n=0, wave=w) for w in sorted(waves) for x in waves[w]]
    for n, x in enumerate(items):
        x["n"] = n
    DIR.mkdir(parents=True, exist_ok=True)
    if list(DIR.glob("*/answers-*.jsonl")):
        raise SystemExit("this queue already has answers; move queue/ away before dealing a new one")
    (DIR / "key.json").write_text(json.dumps(items), encoding="utf-8")
    c = Cards([i for x in items for i in x["ids"]], people, reader())
    text = {}
    for x in items:
        g = x["ids"]
        both = {f"{a + 1}+{b + 1}": v for a, b in combinations(range(len(g)), 2) if (v := c.both(g[a], g[b]))}
        text[x["n"]] = json.dumps({"n": x["n"], "records": {str(k + 1): c.side(i, [o for o in g if o != i], 6) for k, i in enumerate(g)}, "both have": both}, ensure_ascii=False)
    parts = {}
    for k, who in enumerate(WHO):
        (DIR / who).mkdir(exist_ok=True)
        for w in sorted(waves):
            order = [x for x in items if x["wave"] == w]
            random.Random(seed + 1 + k).shuffle(order)
            cut, size = [[]], 0
            for x in order:
                if size >= PART:
                    cut.append([])
                    size = 0
                cut[-1].append(x["n"])
                size += len(x["ids"])
            for n, ns in enumerate(cut, 1):
                (DIR / who / f"part-{w}-{n:02}.jsonl").write_text("".join(text[i] + "\n" for i in ns), encoding="utf-8", newline="\n")
            parts[who, w] = len(cut)
    print({f"wave {w}": {"groups": len(v), "records": sum(len(x["ids"]) for x in v), "controls": sum(x["control"] for x in v)} for w, v in sorted(waves.items())}, parts)


# ───────────── answers ─────────────

def verdicts(size: int, a: dict) -> dict[tuple[int, int], str]:
    """A reader's answer {"same": [[1, 2]], "unsure": [[1, 3]]} → every pair of the group. What is not named is two people."""
    out = {p: "different" for p in combinations(range(1, size + 1), 2)}
    for kind, word in (("unsure", "unclear"), ("same", "same")):
        for block in a.get(kind) or []:
            for p in combinations(sorted({int(i) for i in block}), 2):
                if p not in out:
                    raise ValueError(f"n {a['n']}: no record {p}")
                out[p] = word
    return out


def read_answers(who: str, folder: Path = DIR) -> tuple[dict[int, dict], list[str]]:
    """(n → answer, parts that are missing or do not hold exactly their groups)"""
    got, bad = {}, []
    for part in sorted((folder / who).glob("part-*.jsonl")):
        want = [json.loads(x)["n"] for x in part.read_text(encoding="utf-8").splitlines()]
        f = part.with_name(part.name.replace("part-", "answers-"))
        try:
            rows = [json.loads(x) for x in f.read_text(encoding="utf-8-sig").splitlines() if x.strip()]
            if sorted(r["n"] for r in rows) != sorted(want):
                raise ValueError("other groups than the part")
            got.update((r["n"], r) for r in rows)
        except (OSError, ValueError, KeyError) as e:
            bad.append(f"{who}/{part.name}: {type(e).__name__} {str(e)[:80]}")
    return got, bad


def web_checks() -> dict[tuple[str, str], dict]:
    """pair → {"verdict", "url", "why"} from webcheck/answers-*.jsonl. A verdict without a page behind it does not count."""
    out = {}
    for f in sorted((OUT / "webcheck").glob("answers-*.jsonl")):
        for x in f.read_text(encoding="utf-8-sig").splitlines():
            if x.strip():
                d = json.loads(x)
                out[tuple(sorted(d["pair"]))] = d      # a later file corrects an earlier one
    return {k: d for k, d in out.items() if d["verdict"] in ("same", "different") and d.get("url")}


def cmd_collect() -> None:
    people, names, pubs, _ = load("people.pkl")
    apart = {r["pair"] for r in load("model.pkl")["routed"] if r["apart"]}
    web, tally, control, bad = web_checks(), Counter(), Counter(), []
    rows = {"ready": [], "likely": [], "bodies": [], "unclear": [], "different": []}
    seen = set()
    held = {tuple(sorted(d["pair"])): d["why"] for d in map(json.loads, (OUT / "held.jsonl").read_text(encoding="utf-8").splitlines())} if (OUT / "held.jsonl").exists() else {}
    for folder in sorted(OUT.glob("queue*")):
        (a, bad_a), (b, bad_b) = (read_answers(w, folder) for w in WHO)
        bad += [f"{folder.name}/{x}" for x in bad_a + bad_b]
        for x in json.loads((folder / "key.json").read_text(encoding="utf-8")):
            n, g = x["n"], x["ids"]
            if n not in a or n not in b:
                tally["groups not read by both"] += 1
                continue
            va, vb = verdicts(len(g), a[n]), verdicts(len(g), b[n])
            if x["control"]:
                control.update(f"{who}: {v[1, 2]}" for who, v in zip(WHO, (va, vb)))
                control["both: same"] += va[1, 2] == vb[1, 2] == "same"
                continue
            tally["groups read"] += 1
            mixed = {int(i) for r in (a[n], b[n]) for i in r.get("mixed") or []}
            why = [a[n].get("why", ""), b[n].get("why", "")]
            if re.search(r"\bmix(es|ed)\b|\bstray\b", " ".join(why)):     # said in words, not in the list: hold the whole group
                mixed |= set(range(1, len(g) + 1))
            final, facts = {}, {}
            for p in va:
                ids = tuple(sorted((g[p[0] - 1], g[p[1] - 1])))
                v = va[p] if va[p] == vb[p] else "unclear"
                final[p] = web[ids]["verdict"] if v == "unclear" and ids in web else v
                facts[p] = features(people[ids[0]], people[ids[1]], names, pubs)[1]
            same = [p for p, v in final.items() if v == "same"]
            torn = {i for block, _ in groups(same, lambda i, j: final[min(i, j), max(i, j)] != "same")[1] for i in block}
            # A = B by a shared book and B = C by another: A = C stands on both
            proven = {p: k for k, block in enumerate(groups([p for p in same if tier(facts[p]) == "evidence"], lambda i, j: False)[0]) for p in block}
            body = SAID_NOT_ONE.search(" ".join(why)) or any(kind_of_name(s) or NOT_ONE.search(s) for i in g for s in people[i].names[:2])
            for p, v in final.items():
                ids = tuple(sorted((g[p[0] - 1], g[p[1] - 1])))
                if ids in seen:
                    continue
                seen.add(ids)
                row = {"group": f"{folder.name}:{n}", "pair": ids, "names": [people[i].names[0] for i in ids], "readers": [va[p], vb[p]], "why": why, "web": web.get(ids),
                       "behind it": tier(facts[p]), "holders": facts[p]["holders"]}
                if v != "same":
                    to = v
                elif stop := ("the group does not fit together" if p[0] in torn else "a record mixes several people" if mixed & set(p) else
                              "a past decision says two people" if ids in apart else next(iter(blockers(people[ids[0]], people[ids[1]])), None)):
                    row["stop"], to = stop, "unclear"
                    tally["held back: " + stop.split(",")[0]] += 1
                elif ids in held:
                    row["stop"], to = held[ids], "unclear"
                    tally["held back: by hand"] += 1
                elif body:
                    to = "bodies"
                elif p[0] in proven and proven[p[0]] == proven.get(p[1]):
                    to = "ready"
                else:
                    to = "likely"
                    tally["likely, " + row["behind it"]] += 1
                rows[to].append(row)
    for k, v in rows.items():
        (OUT / f"{k}.jsonl").write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in v), encoding="utf-8", newline="\n")
    print(json.dumps({"pairs": {k: len(v) for k, v in rows.items()}, "of these": dict(tally), "known two people, hidden among them": dict(control),
                      "web answers held": len(web)}, indent=1))
    print("not usable:", len(bad), bad[:3])


# ───────────── third reading and the join list ─────────────

# what a third, sceptical reader must find besides the name, and how many people may hold the name for it to count. Measured 2026-12-25 on
# 179 decoys (B's books swapped for a stranger's): "subject" and "book" signed 2 each, "colleague" 0, "known" 14, "house" 29, "none" 43.
LINK_HOLDERS = {"book": 5, "colleague": 5, "life": 5, "subject": 5, "known": 3, "house": 2}
SMALL_HOUSE = 100      # writers; two strangers of one rare name in a house this small: about 1 in 700
DOUBT = re.compile(r"\bmix|\bstray|namesake|misattrib|miscredit|wrong|belongs? to|another (author|writer|person)|not a (person|writer)|exhibition|conference|festival|unproven", re.I)


def may_join(link: str, holders: int, house: int | None, why: str) -> bool:
    if DOUBT.search(why) or holders > LINK_HOLDERS.get(link, 0):
        return False
    return link != "house" or (house or 10**9) <= SMALL_HOUSE


def cmd_third(decoys: int = 90, known: int = 110, part: int = 100, seed: int = 311) -> None:
    """ready + likely for the third reader, with known pairs of two people and decoys (B's name over a stranger's books) hidden among them."""
    people, *_ = load("people.pkl")
    rd = random.Random(seed)
    size, by_house = Counter(h for p in people.values() for h in p.publishers), defaultdict(list)
    for p in people.values():
        for h in p.publishers:
            by_house[h].append(p.id)
    rows = {n: [json.loads(x) for x in (OUT / f"{n}.jsonl").read_text(encoding="utf-8").splitlines()] for n in ("ready", "likely")}
    items = [{"pair": r["pair"], "from": n, "tier": r["behind it"], "holders": r["holders"]} for n in rows for r in rows[n]]
    two = [r for r in load("model.pkl")["routed"] if r["apart"] and r["p"] >= 0.4]
    items += [{"pair": list(r["pair"]), "from": "control", "tier": "control", "holders": r["f"]["holders"]} for r in rd.sample(two, min(known, len(two)))]
    everyone = [p.id for p in people.values() if p.works]
    for t in ("name only", "house or colleague"):
        pool = [r for r in rows["likely"] if r["behind it"] == t and (t == "name only" or people[r["pair"][0]].publishers & people[r["pair"][1]].publishers)]
        for r in rd.sample(pool, min(decoys, len(pool))):
            a, b = (people[i] for i in r["pair"])
            shared = a.publishers & b.publishers
            near = by_house[min(shared, key=lambda h: size[h])] if shared else everyone
            near = [i for i in rd.sample(near, min(4000, len(near))) if i not in (a.id, b.id) and (len(people[i].works) > 3) == (len(b.works) > 3)
                    and set(people[i].works).isdisjoint(a.works)]
            field = [i for i in near if set(people[i].genres) & set(a.genres)]
            if near:                                  # half of them write in the same field: the hard ones
                items.append({"pair": [a.id, rd.choice(field if field and rd.random() < 0.5 else near)], "as": b.id, "from": "decoy", "tier": t, "holders": r["holders"]})
    rd.shuffle(items)
    made = cards([tuple(x["pair"]) for x in items], people, reader())
    d = OUT / "third-all"
    if any(d.glob("answers-*.jsonl")):
        raise SystemExit(f"{d} holds answers: move them away first")
    d.mkdir(exist_ok=True)
    for x, c in zip(items, made):
        if "as" in x:
            c["b"]["names"] = people[x["as"]].names[:6]
            c["b"].pop("life", None)
        c["people in the catalog with this name or nearly"] = x["holders"]
        if shared := people[x["pair"][0]].publishers & people[x["pair"][1]].publishers:
            c["writers the smallest shared house has"] = min(size[h] for h in shared)
    (d / "key.json").write_text(json.dumps(items), encoding="utf-8")
    parts = -(-len(items) // part)
    for n in range(parts):
        (d / f"part-{n + 1:02}.jsonl").write_text("".join(json.dumps({"n": i, **made[i]}, ensure_ascii=False) + "\n" for i in range(len(items))[n::parts]), encoding="utf-8")
    print(len(items), "pairs in", parts, "parts", dict(Counter(x["from"] for x in items)))


def cmd_joins() -> None:
    """third-all/ (key, answers) + third/ → joins.jsonl for `desk apply`, wanting.jsonl for a web check. Writes no database."""
    people, *_ = load("people.pkl")
    apart = {r["pair"] for r in load("model.pkl")["routed"] if r["apart"]}
    size = Counter(h for p in people.values() for h in p.publishers)
    rows = {n: {tuple(r["pair"]): r for r in map(json.loads, (OUT / f"{n}.jsonl").read_text(encoding="utf-8").splitlines())} for n in ("ready", "likely", "different")}
    signed, tally, wanting = {}, Counter(), []
    first = json.loads((OUT / "third" / "key.json").read_text(encoding="utf-8")) if (OUT / "third" / "key.json").exists() else []
    for n, d in _lines(OUT / "third").items():
        pair = tuple(sorted(first[n]["pair"]))
        if pair in rows["ready"] and d["verdict"] == "same":
            signed[pair] = ("book", d["why"])
    key = json.loads((OUT / "third-all" / "key.json").read_text(encoding="utf-8"))
    flagged = {int(x) for f in (OUT / "third-all").glob("flagged.json") for x in json.loads(f.read_text())}
    refused = set()
    unproven = {tuple(sorted(json.loads(x)["pair"])) for x in (OUT / "held.jsonl").read_text(encoding="utf-8").splitlines()} if (OUT / "held.jsonl").exists() else set()
    for n, d in _lines(OUT / "third-all").items():
        x = key[n]
        pair = tuple(sorted(x["pair"]))
        if x["from"] not in ("ready", "likely") or pair not in rows["ready"] | rows["likely"]:
            continue
        a, b = (people[i] for i in pair)
        house = min((size[h] for h in a.publishers & b.publishers), default=None)
        if d["verdict"] == "different":
            refused.add(pair)
        elif d["verdict"] == "same" and pair in rows["ready"]:
            signed[pair] = (d["link"], d["why"])
        elif d["verdict"] == "same" and n not in flagged and may_join(d["link"], x["holders"], house, d["why"]):
            signed[pair] = (d["link"], d["why"])
        else:
            tally[f"not joined, {d['verdict']} {d['link'] if d['verdict'] == 'same' else ''}".strip()] += 1
            wanting.append({"pair": pair, "link": d["link"], "verdict": d["verdict"], "holders": x["holders"], "why": d["why"], "flagged": n in flagged})
    signed = {p: v for p, v in signed.items() if p not in unproven}
    # whole writers: whatever hangs together must hold no pair someone called two people
    no = set(rows["different"]) | refused | apart
    blocks, torn = groups(list(signed), lambda i, j: tuple(sorted((i, j))) in no or bool(blockers(people[i], people[j])))
    bad = {i for block, _ in torn for i in block}
    out = [(p, *v) for p, v in signed.items() if p[0] not in bad]
    tally["held: the group does not fit together"] = len(signed) - len(out)
    for p, link, _ in out:
        tally[f"join, {link}"] += 1
    with open(OUT / "joins.jsonl", "w", encoding="utf-8", newline="\n") as f:
        for p, link, why in sorted(out):
            f.write(json.dumps({"action": "same_person", "a": p[0], "b": p[1], "confidence": "high", "pattern": "near-name",
                                "reason": f"near-name, three readers; {link}: {' '.join(why.split())}"[:390]}, ensure_ascii=False) + "\n")
    (OUT / "wanting.jsonl").write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in wanting), encoding="utf-8", newline="\n")
    print(json.dumps({"joins": len(out), "groups held": len(torn), "wanting": len(wanting), **dict(tally.most_common())}, indent=1))


def _lines(d) -> dict[int, dict]:
    return {r["n"]: r for f in sorted(d.glob("answers-*.jsonl")) for r in map(json.loads, filter(str.strip, f.read_text(encoding="utf-8-sig").splitlines()))}
