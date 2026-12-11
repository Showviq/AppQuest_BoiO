"""Task A (dry run): classify publishers with 1–2 editions.

Types, first that applies:
  not_publisher  placeholder, printer, bare place, number, credit word, bookshop/distributor
  person         the name is one of the book's credited people (self-published)
  dup_merge      alike a bigger publisher's name (≥ 3 editions) AND a second signal
  dup_review     alike a bigger publisher's name, no second signal
  genuine        none of the above
Writes small_publishers.jsonl (one line per small publisher) and prints counts.
"""
from __future__ import annotations

import json
import re
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

from .alalc import to_bangla
from .publishers import (CITIES, _COUNTRY_WORDS, _compact, _core, families, is_person_name, looks_personal,
                         name_key, names_alike, parse_name)
from .small import _q, title_keys
from .text import is_junk_publisher, title_rom

_BN = re.compile(r"[ঀ-৿]")


def _nfc(s):
    return unicodedata.normalize("NFC", s) if s else s


# ───────────── not a publisher ─────────────
_PLACEHOLDER = re.compile(
    r"(?i)^\W*(?:self|own|author|লেখক|লেখক নিজে|নিজস্ব(?: প্রকাশনা)?|স্বপ্রকাশিত|প্রকাশক|লেখকের নিজস্ব|nai|নাই|নেই|none|nil|null"
    r"|not (?:mentioned|given|found)|no publisher|anonymous|unknown|অজ্ঞাত|অজানা|various|others?|misc\w*|\?+|x+|-+|\.+)\W*$")
_PRINTER = re.compile(
    r"(?i)(?:মুদ্রণ|মুদ্রণালয়|মুদ্রাযন্ত্র|মুদ্রায়ণ|ছাপাখানা|প্রিন্টার্স|প্রিন্টিং|প্রিন্টার|\bprinters?\b|\bprinting\b"
    r"|\bmudr[aā]ṇ|\bmudran|\bmudrāyan|\bprinṭ|\boffset\b|অফসেট)")
# a printer that also publishes ("X Printers and Publishers", মুক্তিযুদ্ধ প্রিন্টিং এন্ড পাবলিকেশন) is a publisher;
# so is a government press (Bāṃlādeśa Sarakārī Mudraṇālaẏa)
_PUBLISHER_WORD = re.compile(r"(?i)(?:publi|pābali|pābli|প্রকাশ|পাবলি|prakāś|prakas|prokash|sarakārī|সরকারী|সরকারি|government|govt)")
# organisations a personal-looking name check misses (library romanization and Bangla): committee, association, centre
_ORG_WORD = re.compile(r"(?i)(?:kamiṭi|kamiti|committee|কমিটি|saṅgha|sangha|saṃgha|সংঘ|kendra|kendoa|কেন্দ্র|samiti|সমিতি"
                       r"|saṃsthā|samsad|parishad|parishada|পরিষদ|ṭrāsṭa|trust|sosāiṭi|esosiẏeśana|phorāma|klāba|maṇḍalī|মণ্ডলী|redio|rediyo|beta[a-z]*r\b|বেতার)")
_CREDIT_WORD = re.compile(
    r"(?i)^\W*(?:সম্পাদনা|সম্পাদক|সম্পাদিত|সংকলন|সংকলক|সংকলিত|অনুবাদ|অনুবাদক|লেখক|রচনা|প্রণেতা|প্রকাশনায়|প্রকাশনা|প্রকাশন|প্রকাশনী"
    r"|edited(?: by)?|editor|compiled(?: by)?|translated(?: by)?|published by|publisher|publication|publications|publishers)\W*$")
_NUMBER = re.compile(r"^[\d০-৯\s\-/.,()]+$")
_SHOP = re.compile(r"(?i)(?:\bbook\s*shop\b|\bbookshop\b|\bbook\s*stall\b|বুকশপ|বুক শপ|বুক স্টল|\bstore\b|স্টোর|rokomari|রকমারি"
                   r"|amazon\.com|\bflipkart\b)")


def not_publisher(name: str) -> str | None:
    n = _nfc(name).strip()
    if is_junk_publisher(n) or _PLACEHOLDER.match(n):
        return "placeholder"
    if _NUMBER.match(n):
        return "number"
    if _CREDIT_WORD.match(n):
        return "credit_word"
    k = n.lower().strip(" []().,")
    if k in CITIES or k in _COUNTRY_WORDS or (k.split(",")[0].strip() in CITIES and len(k.split(",")) <= 2
                                                and all(x.strip() in CITIES or x.strip() in _COUNTRY_WORDS for x in k.split(","))):
        return "place"
    if _PRINTER.search(n) and not _PUBLISHER_WORD.search(n):
        return "printer"
    if False and _SHOP.search(n):   # bookshops publish (দে বুক স্টোর, Vij Books): not a test
        return "shop"
    return None


def _names(p) -> list[str]:
    return [x for x in {p["name_bn"], p["name_en"], *p["aliases"]} if x]


def run(conn, out: Path) -> None:
    pubs = {}
    for pid, bn, en, src, city, country, kind, pre, eds, vis in _q(conn, """
            SELECT id::text, name_bn, name_en, name_source, city, country, kind, isbn_prefixes, editions, visibility
            FROM catalog.publisher"""):
        pubs[pid] = dict(id=pid, name_bn=bn, name_en=en, src=src, city=city, country=country, kind=kind,
                         pre=pre or [], eds=eds or 0, vis=vis, aliases=set())
    for pid, t in _q(conn, "SELECT entity_id::text, text FROM catalog.alias WHERE entity_type = 'publisher'"):
        if pid in pubs:
            pubs[pid]["aliases"].add(_nfc(t))
    nkeys = defaultdict(list)
    for pid, k in _q(conn, "SELECT id::text, natural_key FROM catalog.key_map WHERE entity_type = 'publisher'"):
        nkeys[pid].append(k)
    small = {pid: p for pid, p in pubs.items() if 1 <= p["eds"] <= 2}
    big = {pid: p for pid, p in pubs.items() if p["eds"] >= 3}
    print(f"publishers {len(pubs)}; small (1–2 editions) {len(small)}; bigger (3+) {len(big)}")

    # small publishers' editions and credited people
    eds = defaultdict(list)
    for eid, pid, isbn, title, wid, status, psrc in _q(conn, """
            SELECT e.id::text, e.publisher_id::text, e.isbn13, e.title, e.work_id::text,
                   e.extra->>'publisher_status', e.extra->>'publisher_source'
            FROM catalog.edition e JOIN catalog.publisher p ON p.id = e.publisher_id
            WHERE p.editions BETWEEN 1 AND 2"""):
        eds[pid].append(dict(id=eid, isbn=isbn, title=title, work=wid, status=status, psrc=psrc, people=[]))
    by_ed = {e["id"]: e for es in eds.values() for e in es}
    persons = {}
    for eid, person, role, nbn, nrom in _q(conn, """
            SELECT c.edition_id::text, c.person_id::text, c.role, pe.name_bn, pe.name_rom
            FROM catalog.contribution c JOIN catalog.person pe ON pe.id = c.person_id
            WHERE c.edition_id = ANY(%s::uuid[])""", (list(by_ed),)):
        by_ed[eid]["people"].append(person)
        persons[person] = [x for x in (nbn, nrom) if x]
    palias = defaultdict(set)
    for person, t in _q(conn, "SELECT entity_id::text, text FROM catalog.alias WHERE entity_type = 'person' AND entity_id = ANY(%s::uuid[])",
                        (list(persons),)):
        palias[person].add(_nfc(t))
    tk = title_keys(conn, [e["title"] for e in by_ed.values()])

    # name index of the bigger publishers
    by_key, by_compact, by_bn = defaultdict(set), defaultdict(set), defaultdict(set)
    for pid, p in big.items():
        for n in _names(p):
            k = name_key(n)
            if k:
                by_key[k].add(pid)
            c = _compact(n)
            if len(c) >= 4:
                by_compact[c].add(pid)
            if _BN.search(n):
                by_bn[_core(n)].add(pid)

    def candidates(p) -> dict:
        """bigger publishers alike by name → how ({pid: 'alike' | 'alalc' | 'close'})."""
        out = {}
        for n in _names(p):
            pool = set(by_key.get(name_key(n) or "", ())) | set(by_compact.get(_compact(n), ()))
            for q in pool:
                if any(names_alike(n, m) for m in _names(big[q])):
                    out.setdefault(q, "alike")
                elif _compact(n) in {_compact(m) for m in _names(big[q])}:
                    out.setdefault(q, "close")
            b = to_bangla(parse_name(n).name or "")   # library romanization → Bangla
            if b:
                for q in by_bn.get(_core(b), ()):
                    fa, fb = families(b), set().union(*(families(m) for m in _names(big[q]) if _BN.search(m)))
                    if not (fa and fb and not fa & fb):
                        out.setdefault(q, "alalc")
        return out

    cls = {}
    cand_pairs = []
    for pid, p in small.items():
        names = _names(p)
        disp = p["name_bn"] or p["name_en"] or p["src"] or ""
        es = eds.get(pid, [])
        rec = dict(id=pid, name=disp, names=sorted(names)[:4], eds=p["eds"], kind=p["kind"], country=p["country"],
                   titles=[e["title"] for e in es][:2], status=[e["status"] for e in es if e["status"]])
        why = next((w for w in (not_publisher(n) for n in names) if w), None)
        if why:
            rec.update(type="not_publisher", why=why)
            cls[pid] = rec
            continue
        people = [x for e in es for person in e["people"] for x in persons.get(person, []) + sorted(palias[person])]
        if not any(_ORG_WORD.search(n) for n in names) and (
                any(looks_personal(parse_name(n).name or n) and is_person_name(n, people) for n in names) or
                any(e["status"] in ("confirmed_self", "likely_self", "unknown_self") for e in es)):
            rec.update(type="person", why="credited person's name")
            cls[pid] = rec
            continue
        cands = candidates(p)
        rec["cands"] = cands
        cls[pid] = rec
        for q, how in cands.items():
            cand_pairs.append((pid, q, how))

    # second signals for candidate pairs
    small_people = {pid: {person for e in eds.get(pid, []) for person in e["people"]} for pid in small}
    small_works = {pid: {e["work"] for e in eds.get(pid, [])} for pid in small}
    small_isbn = {pid: {e["isbn"] for e in eds.get(pid, []) if e["isbn"]} for pid in small}
    big_ids = sorted({q for _, q, _ in cand_pairs})
    big_people, big_works = defaultdict(set), defaultdict(set)
    if big_ids:
        for q, person in _q(conn, """SELECT DISTINCT e.publisher_id::text, c.person_id::text FROM catalog.edition e
                                     JOIN catalog.contribution c ON c.edition_id = e.id WHERE e.publisher_id = ANY(%s::uuid[])""", (big_ids,)):
            big_people[q].add(person)
        for q, w in _q(conn, "SELECT DISTINCT publisher_id::text, work_id::text FROM catalog.edition WHERE publisher_id = ANY(%s::uuid[])", (big_ids,)):
            big_works[q].add(w)
    open_review = {k for (k,) in _q(conn, "SELECT dedupe_key FROM catalog.review_queue WHERE kind = 'publisher_dup'")}

    by_small = defaultdict(list)
    for pid, q, how in cand_pairs:
        sig = []
        if small_works[pid] & big_works[q]:
            sig.append("same_work")
        if small_people[pid] & big_people[q]:
            sig.append("shared_person")
        if any(i.startswith(pre) for i in small_isbn[pid] for pre in big[q]["pre"]):
            sig.append("isbn_block")
        if small[pid]["city"] and small[pid]["city"] == big[q]["city"]:
            sig.append("same_city")
        if small[pid]["country"] and big[q]["country"] and small[pid]["country"] != big[q]["country"]:
            sig.append("country_differs")
        if "country_differs" in sig:
            continue
        by_small[pid].append(dict(id=q, name=big[q]["name_bn"] or big[q]["name_en"], eds=big[q]["eds"], how=how, sig=sig))

    for pid, rec in cls.items():
        if rec.get("type"):
            continue
        cs = by_small.get(pid, [])
        rec.pop("cands", None)
        if not cs:
            nm = [parse_name(n).name or n for n in rec["names"]]
            rec["type"] = "genuine"
            if any(looks_personal(n) for n in nm) and not any(_ORG_WORD.search(n) for n in nm):
                rec["why"] = "individual (a personal name, not a credited person)"
            continue
        strong = [c for c in cs if {"same_work", "shared_person", "isbn_block"} & set(c["sig"]) and "country_differs" not in c["sig"]]
        both_bn = lambda c: _BN.search(rec["name"] or "") and _BN.search(c["name"] or "")  # noqa: E731
        rec["cands"] = cs[:4]
        if len(strong) == 1:
            rec["type"] = "dup_merge"
            rec["target"] = strong[0]
            rec["both_bangla"] = bool(both_bn(strong[0]))
        else:
            rec["type"] = "dup_review"
            rec["why"] = "several candidates with a second signal" if len(strong) > 1 else "name only"
        keys = nkeys.get(pid, [])
        rec["in_review"] = any(f"publisher_dup:{a}|{b}" in open_review or f"publisher_dup:{b}|{a}" in open_review
                               for a in keys for c in cs for b in nkeys.get(c["id"], []))

    cnt = Counter(r["type"] for r in cls.values())
    sub = Counter((r["type"], r.get("why")) for r in cls.values() if r["type"] in ("not_publisher", "dup_review", "genuine"))
    print("types:", dict(cnt))
    print("  detail:", {f"{a}/{b}": n for (a, b), n in sorted(sub.items(), key=str)})
    dm = [r for r in cls.values() if r["type"] == "dup_merge"]
    print("dup_merge by how:", Counter(r["target"]["how"] for r in dm), "| both Bangla:", sum(r["both_bangla"] for r in dm),
          "| signals:", Counter("+".join(sorted(set(r["target"]["sig"]) - {"same_city"})) for r in dm),
          "| already in review:", sum(r.get("in_review", False) for r in dm))
    with open(out / "small_publishers.jsonl", "w", encoding="utf-8") as f:
        for r in cls.values():
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
    print(f"written {out / 'small_publishers.jsonl'}")
