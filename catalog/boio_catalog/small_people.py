"""Task B (dry run): classify people with 1–2 editions; Task C: what ALA-LC → Bangla would join.

Types for a small person (first that applies):
  junk          a placeholder, number, role word or a fragment of a name
  not_person    an organisation, house, office or editorial group
  variant_merge alike a bigger person's name (≥ 3 editions) AND a second signal, exactly one candidate
  variant_review alike by name, no second signal, or several candidates
  genuine       none of the above
Name evidence: same name key, compatible spellings (initials, a surname more or less, word order),
a missing middle name, or the ALA-LC spelling converted to Bangla equal to a Bangla spelling.
Second signal: a shared work (never on one edition: co-authors), the same title_key, a shared
publisher, a shared co-author.
"""
from __future__ import annotations

import json
import random
import re
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

from .alalc import is_alalc, to_bangla, to_bangla_name

from .small import _norm_bn, _q, title_keys
from .text import (_loose_words, title_rom_close, is_generic_title, is_group_credit, is_house_credit, is_junk_credit, name_keys,
                   names_compatible, office_credits, uninvert_name)

_BN = re.compile(r"[ঀ-৿]")


def _nfc(s):
    return unicodedata.normalize("NFC", s) if s else s


_JUNK = re.compile(r"(?i)^[\W\d০-৯_]*$|^\W*(?:et\.? al|and others|others|ed|eds|comp|trans|tr|অন্যান্য|প্রমুখ|সম্পাদিত|অনূদিত"
                   r"|সংকলিত|সম্পাদক|সম্পাদনা|অনুবাদ|অনুবাদক|লেখক|editor|translator|compiler|author)\W*$")
_ORG = re.compile(r"(?i)(?:kamiṭi|committee|কমিটি|saṅgha|সংঘ|samiti|সমিতি|পরিষদ|parishad|association|society|সোসাইটি"
                  r"|council|institute|ইনস্টিটিউট|university|বিশ্ববিদ্যালয়|biśvabidyālaẏa|department|বিভাগ|bibhāga|ministry"
                  r"|মন্ত্রণালয়|maṅtraṇālaẏa|mantraṇālaẏa|directorate|অধিদপ্তর|bureau|ব্যুরো|foundation|ফাউন্ডেশন|commission"
                  r"|কমিশন|academy|একাডেমি|একাডেমী|ekāḍemī|ākādemi|organi[sz]ation|সংস্থা|project|প্রকল্প|government"
                  r"|\bbank\b|ব্যাংক|unicef|unesco|undp|\bbrac\b|ব্র্যাক|\bpress\b|\bcentre\b|\bcenter\b|কেন্দ্র|trust|ট্রাস্ট"
                  r"|club|ক্লাব|forum|ফোরাম|network|limited|ltd|board|বোর্ড|office|দপ্তর|daptara|school|college|বিদ্যালয়|মহাবিদ্যালয়"
                  r"|madrasa|মাদ্রাসা)")


_NOT_NAME = {"বই", "বাংলা", "ঢাকা", "গৃহ", "মান", "book", "books", "bangla", "dhaka"}


def kind_of_name(name: str) -> str | None:
    """junk: a placeholder, no letters, initials only (M.H., A. A., P H) or a one-word non-name; a
    single Bangla word of 3+ letters is a nickname or pen name (অপু, ভাস) and stays."""
    n = re.sub(r"\s*\((?:members? )?editorial boards?\)", "", _nfc(name).strip(), flags=re.I)   # a role note
    toks = re.findall(r"(?:[^\W\d_]|[\u0981-\u0983\u09bc-\u09cd\u09d7])+", n)   # Bangla signs are marks, not letters
    if is_junk_credit(n) or _JUNK.match(n) or not toks or n.lower() in _NOT_NAME \
            or all(len(t) == 1 for t in toks) or (len(toks) == 1 and len(toks[0]) <= 2 and not _BN.search(n)) \
            or (len(toks) == 1 and _BN.search(n) and len(re.sub(r"[\u09be-\u09cd\u0981-\u0983\u09bc]", "", toks[0])) <= 1):
        return "junk"
    if is_house_credit(n) or is_group_credit(n) or office_credits([n])[1] or _ORG.search(n):
        return "not_person"
    return None


def _words(name: str) -> list[str]:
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


def _blocks(name: str) -> set[str]:
    """Index entries: every name key, and surname + first letter of the given name."""
    out = {f"k:{k}" for k in name_keys(name)}
    w = _words(name)
    if len(w) >= 2 and len(w[-1]) >= 3:
        out.add(f"s:{w[-1]}:{w[0][:1]}")
        out.add(f"s:{w[0]}:{w[-1][:1]}")   # an inverted "Surname Given" that kept its order
    return out


def _load(conn):
    persons = {}
    for pid, bn, rom, qid in _q(conn, "SELECT id::text, name_bn, name_rom, wikidata_qid FROM catalog.person"):
        persons[pid] = dict(id=pid, bn=bn, rom=rom, qid=qid, names={x for x in (bn, rom) if x})
    for pid, t in _q(conn, "SELECT entity_id::text, text FROM catalog.alias WHERE entity_type = 'person'"):
        if pid in persons:
            persons[pid]["names"].add(_nfc(t))
    ids = {pid: i for i, pid in enumerate(persons)}
    rows = _q(conn, """SELECT c.person_id::text, c.edition_id::text, e.work_id::text, e.publisher_id::text, c.role
                       FROM catalog.contribution c JOIN catalog.edition e ON e.id = c.edition_id""")
    ed_i, wk_i, pb_i = {}, {}, {}
    P = defaultdict(lambda: dict(eds=set(), works=set(), pubs=set()))
    ed_people = defaultdict(set)
    for pid, eid, wid, pub, role in rows:
        e = ed_i.setdefault(eid, len(ed_i))
        w = wk_i.setdefault(wid, len(wk_i))
        d = P[pid]
        d["eds"].add(e)
        d["works"].add(w)
        if pub:
            d["pubs"].add(pb_i.setdefault(pub, len(pb_i)))
        ed_people[e].add(pid)
    del rows
    tkey = {}
    for wid, k, vis in _q(conn, "SELECT work_id::text, title_key, visibility FROM serving.book_search"):
        if wid in wk_i:
            tkey[wk_i[wid]] = (k, vis)
    listed = {wk_i[w] for (w,) in _q(conn, """SELECT DISTINCT wa.work_id::text FROM serving.work_author wa
                                             JOIN catalog.work w ON w.id = wa.work_id WHERE w.visibility = 'listed'""") if w in wk_i}
    wtitle = {}
    for wid, t in _q(conn, "SELECT id::text, title FROM catalog.work WHERE id = ANY(%s::uuid[])", (list(wk_i),)):
        wtitle[wk_i[wid]] = t
    co = defaultdict(set)
    for e, ps in ed_people.items():
        if 1 < len(ps) <= 8:
            for p in ps:
                co[p] |= ps - {p}
    return persons, P, ed_people, tkey, listed, wtitle, co


def run(conn, out: Path) -> None:
    persons, P, ed_people, tkey, listed, wtitle, co = _load(conn)
    small = [pid for pid, d in P.items() if len(d["eds"]) <= 2]
    big = [pid for pid, d in P.items() if len(d["eds"]) >= 3]
    print(f"people with credits {len(P)}; small (1–2 editions) {len(small)}; bigger (3+) {len(big)}")
    open_review = {k for (k,) in _q(conn, "SELECT dedupe_key FROM catalog.review_queue WHERE kind IN ('person_dup', 'person_link')")}
    nk = defaultdict(list)
    for pid, k in _q(conn, "SELECT id::text, natural_key FROM catalog.key_map WHERE entity_type = 'person'"):
        nk[pid].append(k)

    def names(pid):
        return sorted({uninvert_name(n) for n in persons[pid]["names"]})

    index = defaultdict(set)
    for pid in big:
        for n in names(pid):
            for b in _blocks(n):
                index[b].add(pid)
    bn_index = defaultdict(set)   # Bangla spelling (normalized) → bigger people, for converted ALA-LC names
    for pid in big:
        for n in names(pid):
            if _BN.search(n):
                bn_index[_norm_bn(n)].add(pid)
    key_count = Counter()        # name key → Bangla-named people (common names)
    for pid in P:
        if persons[pid]["bn"]:
            for k in name_keys(persons[pid]["bn"])[:1]:
                key_count[k] += 1

    tk_of = lambda p: {tkey[w][0] for w in P[p]["works"] if w in tkey and tkey[w][0] and len(tkey[w][0]) >= 5   # noqa: E731
                       and not is_generic_title(wtitle.get(w))}
    res = {}
    for pid in small:
        ns = names(pid)
        d = P[pid]
        rec = dict(id=pid, names=ns[:4], eds=len(d["eds"]), listed=bool(d["works"] & listed),
                   titles=[wtitle.get(w) for w in list(d["works"])[:2]], alalc_only=all(is_alalc(n) for n in ns) and not any(_BN.search(n) for n in ns))
        k = next((x for x in (kind_of_name(n) for n in ns) if x), None)
        if k:
            rec["type"] = k
            res[pid] = rec
            continue
        cands = {}
        for n in ns:
            pool = set().union(*(index.get(b, ()) for b in _blocks(n)))
            conv = to_bangla_name(n) if is_alalc(n) else None
            if conv:
                pool |= bn_index.get(_norm_bn(conv), set())
            for q in pool:
                if q == pid or q in cands:
                    continue
                how = None
                for m in names(q):
                    if conv and _BN.search(m) and _norm_bn(conv) == _norm_bn(m):
                        how = "alalc_exact"
                    elif set(name_keys(n)) & set(name_keys(m)):
                        # vowels kept too (Anurādhā ≠ অনিরুদ্ধ share the key anrd); an ALA-LC name compares as Bangla
                        how = how or ("key" if title_rom_close(conv or n, m) else "key_loose")
                    elif names_compatible(n, m):
                        how = how or "compatible"
                    elif middle_missing(n, m):
                        how = how or "middle"
                if how:
                    cands[q] = how
        if not cands:
            rec["type"] = "genuine"
            res[pid] = rec
            continue
        my_tk = tk_of(pid)
        my_eds = d["eds"]
        cl = []
        for q, how in cands.items():
            dq = P[q]
            sig = []
            if my_eds & dq["eds"]:
                sig.append("same_edition")              # co-credited on one edition: two people
            if (d["works"] & dq["works"]):
                sig.append("same_work")
            if my_tk & tk_of(q):
                sig.append("same_title")
            if d["pubs"] & dq["pubs"]:
                sig.append("shared_publisher")
            if co[pid] & co[q]:
                sig.append("shared_coauthor")
            cl.append(dict(id=q, name=(persons[q]["bn"] or persons[q]["rom"]), eds=len(dq["eds"]), how=how, sig=sig))
        good = [c for c in cl if "same_edition" not in c["sig"] and set(c["sig"]) - {"same_edition"}]
        rec["cands"] = sorted(cl, key=lambda c: -len(c["sig"]))[:4]
        if len(good) == 1:
            rec["type"] = "variant_merge"
            rec["target"] = good[0]
            bn_both = any(_BN.search(n) for n in ns) and bool(persons[good[0]["id"]]["bn"])
            rec["both_bangla"] = bn_both
            ks = name_keys(persons[good[0]["id"]]["bn"] or "")
            rec["common"] = bool(ks and key_count[ks[0]] >= 3)
        else:
            rec["type"] = "variant_review"
            rec["why"] = "several candidates with a second signal" if good else "name only"
        rec["in_review"] = any(f"{kind}:{a}|{b}" in open_review or f"{kind}:{b}|{a}" in open_review
                               for kind in ("person_dup", "person_link") for a in nk.get(pid, [])
                               for c in cl for b in nk.get(c["id"], []))
        res[pid] = rec

    cnt = Counter(r["type"] for r in res.values())
    print("types:", dict(cnt))
    print("on listed works:", dict(Counter(r["type"] for r in res.values() if r["listed"])))
    vm = [r for r in res.values() if r["type"] == "variant_merge"]
    print("variant_merge how:", dict(Counter(r["target"]["how"] for r in vm)),
          "| signals:", dict(Counter("+".join(sorted(r["target"]["sig"])) for r in vm).most_common(8)),
          "| both Bangla:", sum(r["both_bangla"] for r in vm), "| common name:", sum(r["common"] for r in vm),
          "| already in review:", sum(r["in_review"] for r in vm))
    vr = [r for r in res.values() if r["type"] == "variant_review"]
    print("variant_review:", dict(Counter(r["why"] for r in vr)), "| already in review:", sum(r["in_review"] for r in vr))
    with open(out / "small_people.jsonl", "w", encoding="utf-8") as f:
        for r in res.values():
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
    print(f"written {out / 'small_people.jsonl'}")


def alalc_join(conn, out: Path) -> None:
    """Task C: ALA-LC-only people that the Bangla conversion would join to a Bangla-named person
    (same name keys of the converted name or the same spelling, plus a shared work / title /
    publisher / co-author); ALA-LC titles that would gain a Bangla title."""
    persons, P, ed_people, tkey, listed, wtitle, co = _load(conn)
    ala_only = [pid for pid in P if persons[pid]["names"] and not any(_BN.search(n) for n in persons[pid]["names"])
                and any(is_alalc(n) for n in persons[pid]["names"])]
    bn_people = [pid for pid in P if persons[pid]["bn"]]
    by_key, by_spell = defaultdict(set), defaultdict(set)
    for pid in bn_people:
        for n in persons[pid]["names"]:
            if _BN.search(n):
                for k in name_keys(n)[:1]:
                    by_key[k].add(pid)
                by_spell[_norm_bn(n)].add(pid)
    tk_of = lambda p: {tkey[w][0] for w in P[p]["works"] if w in tkey and tkey[w][0] and len(tkey[w][0]) >= 5}  # noqa: E731
    stats = Counter()
    rows = []
    for pid in ala_only:
        conv = [c for c in (to_bangla_name(n) for n in persons[pid]["names"] if is_alalc(n)) if c]
        if not conv:
            stats["not converted"] += 1
            continue
        stats["converted"] += 1
        exact = set().union(*(by_spell.get(_norm_bn(c), set()) for c in conv))
        keyed = set().union(*(by_key.get(k, set()) for c in conv for k in name_keys(c)[:1]))
        best = []
        for q in (exact | keyed) - {pid}:
            d, dq = P[pid], P[q]
            if d["eds"] & dq["eds"]:
                continue
            sig = [s for s, ok in (("same_work", d["works"] & dq["works"]), ("same_title", tk_of(pid) & tk_of(q)),
                                   ("shared_publisher", d["pubs"] & dq["pubs"]), ("shared_coauthor", co[pid] & co[q])) if ok]
            if sig:
                best.append((q, "exact" if q in exact else "key", sig))
        if exact - {pid}:
            stats["same spelling exists"] += 1
        if keyed - {pid}:
            stats["same name key exists"] += 1
        if len(best) == 1:
            q, how, sig = best[0]
            stats[f"join ({how})"] += 1
            stats[f"join ({how}, already linked by sound rule if same_work)"] += "same_work" in sig
            rows.append(dict(rom=sorted(persons[pid]["names"])[0], conv=conv[0], to=persons[q]["bn"], how=how, sig=sig,
                             eds=len(P[pid]["eds"]), to_eds=len(P[q]["eds"])))
        elif len(best) > 1:
            stats["several candidates → review"] += 1
    print(f"ALA-LC-only people with credits: {len(ala_only)}")
    print("  ", dict(stats))
    random.seed(5)
    with open(out / "alalc_people_joins.jsonl", "w", encoding="utf-8") as f:
        for r in rows:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")

    # titles: works whose every title is ALA-LC (no Bangla title anywhere)
    wt = _q(conn, """SELECT w.id::text, w.title, w.visibility,
                            bool_or(e.title ~ '[ঀ-৿]') has_bn
                     FROM catalog.work w JOIN catalog.edition e ON e.work_id = w.id
                     WHERE w.title ~ '[āīūṛśṣṇṅñṭḍṃḥẏ]' GROUP BY w.id""")
    tc = Counter()
    conv_rows = []
    for wid, t, vis, has_bn in wt:
        tc["ALA-LC display title"] += 1
        if has_bn:
            tc["  has a Bangla edition title already"] += 1
            continue
        b = to_bangla(t)
        if b:
            tc["  would gain a Bangla title"] += 1
            tc[f"  would gain, {vis}"] += 1
            conv_rows.append((wid, t, b, vis))
        else:
            tc["  not converted"] += 1
    print("titles:", dict(tc))
    # would the converted title meet an existing Bangla work of the same author (title_key)?
    keys = title_keys(conn, [b for _, _, b, _ in conv_rows])
    wauth = defaultdict(set)
    for wid, pid in _q(conn, "SELECT work_id::text, person_id::text FROM serving.work_author WHERE main"):
        wauth[wid].add(pid)
    by_tk = defaultdict(set)
    for wid, k, vis in _q(conn, "SELECT work_id::text, title_key, visibility FROM serving.book_search WHERE title ~ '[ঀ-৿]'"):
        by_tk[k].add(wid)
    meet = []
    for wid, t, b, vis in conv_rows:
        k = keys.get(b)
        if not k or len(k) < 4:
            continue
        others = by_tk.get(k, set()) - {wid}
        if others:
            same_auth = [o for o in others if wauth[o] & wauth[wid]]
            meet.append((wid, t, b, len(others), len(same_auth)))
    print(f"converted titles equal (title_key) to a Bangla work: {len(meet)}; with a shared main author: "
          f"{sum(1 for m in meet if m[4])} (sound rules already merge many such; these are left apart today)")
    with open(out / "alalc_titles.tsv", "w", encoding="utf-8") as f:
        for wid, t, b, vis in conv_rows:
            f.write(f"{wid}\t{t}\t{b}\t{vis}\n")
    with open(out / "alalc_title_meets.tsv", "w", encoding="utf-8") as f:
        for m in meet:
            f.write("\t".join(map(str, m)) + "\n")
