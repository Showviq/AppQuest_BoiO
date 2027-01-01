"""From two readers' answers to decisions (docs/catalog/authors.md, last steps).

    python -m boio_catalog.verify_apply decide DIR     DIR/result/decisions.jsonl (for `desk apply`) and parked.jsonl
    python -m boio_catalog.verify_apply show DIR       every decision on one line, to be read before it is applied
    python -m boio_catalog.verify_apply ready DIR      DIR/result/apply.jsonl: what goes to `desk apply`
    python -m boio_catalog.verify_apply gaps DIR       DIR/result/missing.jsonl: proven missing books, for `purok add … --tag purok:NAME`
    python -m boio_catalog.verify_apply store DIR      keep what was read: ref.author_round, ref.work_round

Only what both readers say, in the same words, becomes a decision; everything else is parked for a third look.
`decide` only reads the database.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

from .text import is_bangla, is_publishers_choice
from .verify import fold, rows

LISTS = {"author": "authors", "translator": "translators", "editor": "editors"}
_SET_WORDS = re.compile(r"খণ্ড|খন্ড|বক্স|সেট|ভলিউম|\b(?:vol|set|box)", re.I)


def said(x: dict) -> dict:
    """prop → should_be of one answer."""
    return {i.get("prop"): i.get("should_be") for i in x.get("issues") or [] if i.get("prop")}


def year(v) -> int | None:
    """A year only when nothing else is said: '1979 or earlier' is not one."""
    return int(v) if re.fullmatch(r"1[5-9]\d\d|20[0-3]\d", str(v or "").strip()) else None


_MEMORY = re.compile(r"from memory|general(?:ly)? know|\bknown\b|well.known|i know|recall|my knowledge", re.I)


def remembered(x: dict) -> bool:
    """No page stands behind this answer: two readers' memories are one source, not two."""
    return not x.get("proof") and bool(_MEMORY.search(x.get("why") or ""))


def role(v) -> str | None:
    """'editor, with Anil Acharya' → editor; 'editor: X' names somebody else."""
    m = re.fullmatch(r"(editor|translator|author)s?(?:\s*(?:,|\(|and\b|with\b).*)?", str(v or "").strip(), re.I)
    return m.group(1).lower() if m else None


def agreed(a: dict, b: dict) -> dict:
    """The corrections both readers give alike."""
    a, b, out = said(a), said(b), {}
    for p in a.keys() & b.keys():
        if p == "first_year":
            if year(a[p]) and year(a[p]) == year(b[p]):
                out[p] = year(a[p])
        elif p == "role":
            if role(a[p]) and role(a[p]) == role(b[p]):
                out[p] = role(a[p])
        elif p in ("title", "orig_title", "orig_lang", "author") and a[p] and b[p] and fold(str(a[p])) == fold(str(b[p])):
            out[p] = str(a[p]).strip()
    return out


def names(v: str) -> list[str]:
    """The people in a reader's `should_be`; an instruction ("no editor: remove Bose") is not a name."""
    parts = re.split(r"[,;]\s+|\s+(?:and|ও|এবং)\s+", v)
    return [p.strip() for p in parts if p.strip() and not re.search(r":|\b(?:no|not|remove|editor|translator|author|unknown|contributor)\b|সম্পাদ|অনুবাদ|লেখক", p, re.I)]


def title_ok(old: str, new: str, proven: bool) -> str | None:
    """Why this new title needs a third look, or None."""
    if is_bangla(new) and not is_bangla(old) and not proven:
        return "Bangla title for a Latin one without a page that prints it"
    if _SET_WORDS.search(old) and not _SET_WORDS.search(new):
        return "drops the volume or set from the title"
    if re.search(r"[()?]|likely|perhaps|check", new) and not re.search(r"[()]", old):
        return "the new title carries a remark"
    return None


def groups(answers: list[dict]) -> dict[str, set]:
    """One reader's same_as as id → the ids it is one work with."""
    of: dict[str, set] = {}
    for x in answers:
        s = {x["id"], *(x.get("same_as") or ())}
        for i in list(s):
            s |= of.get(i, set())
        for i in s:
            of[i] = s
    return of


def label(name: str, used: dict, other: str = "") -> str:
    """A short tag for one namesake, its own within the page. other: the second reader's words for them,
    since two people whom only one reader tells apart must not end up under one tag."""
    s = "-".join(re.findall(r"[a-z0-9]+", name.lower())[-3:])[:20].strip("-") or "namesake"
    if used.setdefault(s, (name, other)) != (name, other):
        s = f"{s[:17]}-{len(used)}"
        used[s] = (name, other)
    return s


def current(conn, ids) -> dict[str, str]:
    """Ids as they are now: a book may have been joined since it was dealt."""
    now, red = {i: i for i in ids}, dict(conn.execute("SELECT old_id::text, new_id::text FROM catalog.redirect").fetchall())
    for i in now:
        for _ in range(10):
            if now[i] not in red:
                break
            now[i] = red[now[i]]
    return now


def no_year(x: dict) -> bool:
    """This reader says the first year is wrong and names no better one."""
    return any(i["prop"] == "first_year" and not re.search(r"\d", str(i.get("should_be") or "")) for i in x.get("issues") or [])


def decide(out: Path) -> None:
    from .db import connect
    from .series_titles import parse_title
    conn = connect()
    conn.execute("SET default_transaction_read_only = on")
    conn.execute("SET max_parallel_workers_per_gather = 0")
    res, key = rows(out / "result" / "books.jsonl"), json.loads((out / "key" / "key.json").read_text(encoding="utf-8"))
    now = current(conn, {r["work"] for r in res} | {v["work"] for v in key.values() if v.get("work")})
    for r in (*res, *key.values()):
        if r.get("work"):
            r["work"] = now[r["work"]]
    dec, parked, n = [], [], Counter()

    def do(why: str, **o) -> None:
        dec.append({**o, "reason": f"{out.name}: {why}"[:400], "confidence": "high", "pattern": "verify-by-author"})
        n[o["action"] + (":" + o["field"] if "field" in o else "")] += 1

    def park(r: dict, why: str) -> None:
        parked.append({"why": why, **r})
        n["parked: " + why] += 1

    pids = {}
    for w in {r["author"] for r in res}:
        pids[w] = conn.execute("SELECT id::text FROM catalog.person WHERE id::text LIKE %s", (re.sub(r"-\d+$", "", w) + "%",)).fetchall()
    pids = {w: p[0][0] for w, p in pids.items() if len(p) == 1}
    recs = defaultdict(set)
    for wid, pid, ro, src, sid, name in conn.execute("""SELECT DISTINCT e.work_id::text, s.person_id::text, s.role, s.source, s.source_id, s.name
            FROM catalog.credit_source s JOIN catalog.edition e ON e.id = s.edition_id WHERE e.work_id = ANY(%s::uuid[])""", ([r["work"] for r in res],)):
        recs[wid].add((pid, ro, src, sid, name))
    refs = sorted({(x[2], x[3]) for v in recs.values() for x in v})
    data = {(s, i): d for s, i, d in conn.execute("""SELECT r.source, r.source_id, r.data FROM clean.record r
            JOIN unnest(%s::text[], %s::text[]) q(s, i) ON r.source = q.s AND r.source_id = q.i""", ([x[0] for x in refs], [x[1] for x in refs]))}
    info = {w: (t, y, pop or 0, k) for w, t, y, pop, k in conn.execute("""SELECT w.id::text, w.title, min(e.pub_year), max(b.popularity), count(*)
            FROM catalog.work w JOIN catalog.edition e ON e.work_id = w.id LEFT JOIN ref.book b ON b.work_id = w.id
            WHERE w.id = ANY(%s::uuid[]) GROUP BY 1, 2""", ([r["work"] for r in res],))}
    per = defaultdict(list)
    for r in res:
        per[r["author"]].append(r)
    for who, books in per.items():
        pid = pids.get(who)
        if not pid:
            for r in books:
                park(r, "the author's page is no longer one person")
            continue
        id_work = {k.split(":", 1)[1]: v["work"] for k, v in key.items() if k.startswith(who + ":") and v.get("work")}
        gone, used, split = set(), {}, defaultdict(set)
        for r in books:
            a, b, wid = r["a"], r["b"], r["work"]
            if wid not in info:
                park(r, "the work is gone")
                continue
            ok = agreed(a, b)
            mine = [x for x in recs[wid] if x[0] == pid]
            proven = bool(a.get("proof") and b.get("proof"))
            why = f"both readers: {a['why']} / {b['why']}"
            # rounds dealt before 2026-12-27 04:00 showed four names of a list: a person further down was hidden from the readers
            if r["outcome"] == "not_this_author" and a["verdict"] != "ok" and any(
                    name in (d.get(LISTS[ro]) or [])[4:] for _, ro, src, sid, name in mine if (d := data[(src, sid)])):
                park(r, "the name stood further down than the card showed")
                continue
            if r["outcome"] == "not_this_author":
                gone.add(wid)
                bad_name = "author" in said(a) and "author" in said(b)
                if a["verdict"] == b["verdict"] == "ok":
                    split[(str(a["person"]), str(b["person"]))].add(wid)
                elif bad_name and "author" in ok and mine and not re.search(r"[(;]", ok["author"]):
                    for _, ro, src, sid, name in mine:
                        do(why, action="patch", source=src, source_id=sid, op="drop", field=LISTS[ro], value=name)
                        d = data[(src, sid)]
                        new = [x for x in names(ok["author"]) if fold(x) not in {fold(y) for y in d.get("authors") or []}]
                        rest = [x for x in d.get(LISTS[ro]) or [] if x != name]
                        if new and not (len(rest) == len(new) and rest and all(map(is_bangla, new)) and not any(map(is_bangla, rest))):
                            # who really did it stands where the wrong name stood; a library record that names them
                            # already, in Latin letters, must not get them twice
                            do(why, action="patch", source=src, source_id=sid, op="set", field=LISTS[ro], value=[*rest, *new])
                elif bad_name:
                    for ro in {x[1] for x in mine}:
                        do(why, action="drop_credit", work=wid, person=pid, role=ro)
                    park(r, "credit dropped, right author still to be found")
                else:
                    park(r, "not theirs, but the readers differ on what is wrong")
                continue
            if r["outcome"] not in ("fix", "look_closer"):
                continue
            # a reprint's year, and neither reader found the right one: no year is better than a wrong one
            if r["outcome"] == "fix" and no_year(a) and no_year(b):
                do(why, action="set", entity_type="work", id=wid, field="first_year", value=None)
                if not ok:
                    continue
            if r["outcome"] == "look_closer" or not ok:
                if {"mixed"} == set(said(a)) & set(said(b)) and is_publishers_choice(r["title"]):
                    n["selections: left to the importer's rule"] += 1
                else:
                    park(r, "readers differ" if r["outcome"] == "look_closer" else "same fault, other words")
                continue
            if "title" in ok and (no := title_ok(info[wid][0], ok["title"], proven)):
                park(r, no)
                ok.pop("title")
            if "title" in ok:
                at = {(x[2], x[3]) for x in recs[wid] if fold(data[(x[2], x[3])].get("title")) == fold(info[wid][0])}
                for src, sid in sorted(at):
                    do(why, action="patch", source=src, source_id=sid, op="set", field="title", value=ok["title"])
                if not at:
                    do(why, action="set", entity_type="work", id=wid, field="title", value=ok["title"])
            if "first_year" in ok and remembered(a) and remembered(b):
                park(r, "first year from memory only")
                ok.pop("first_year")
            if "first_year" in ok:
                if info[wid][1] and ok["first_year"] > info[wid][1]:
                    park(r, "first year after an edition we hold")
                else:
                    do(why, action="set", entity_type="work", id=wid, field="first_year", value=ok["first_year"])
            for p in ("orig_lang", "orig_title"):
                if p in ok:
                    do(why, action="set", entity_type="work", id=wid, field=p, value=ok[p])
            if "role" in ok:
                to = LISTS[ok["role"]]
                for _, ro, src, sid, name in mine:
                    if LISTS[ro] != to:
                        do(why, action="patch", source=src, source_id=sid, op="drop", field=LISTS[ro], value=name)
                        have = data[(src, sid)].get(to) or []
                        if name not in have:
                            do(why, action="patch", source=src, source_id=sid, op="set", field=to, value=[*have, name])
            if (set(said(a)) | set(said(b))) - set(ok) - {"mixed"}:
                park(r, "part of it agreed, the rest open")
        for (la, lb), works in split.items():
            left = {r["work"] for r in books} - gone
            if left:
                do(f"both readers: not the person of this page but {la} / {lb}", action="split_person", person=pid,
                   works=sorted(works), label=label(lb, used, la))
        # one work under two entries: both readers must name the pair
        ga, gb = groups([r["a"] for r in books]), groups([r["b"] for r in books])
        done = set()
        for i in ga:
            same = {j for j in ga[i] & gb.get(i, set()) if j in id_work and id_work[j] in info}
            if len(same) < 2 or same & done:
                continue
            done |= same
            ws = sorted({id_work[j] for j in same}, key=lambda w: (not is_bangla(info[w][0]), -info[w][2], -info[w][3], w))
            for w in ws[1:]:
                t, u = info[ws[0]][0], info[w][0]
                pair = {"author": who, "work": w, "into": ws[0], "title": u, "into_title": t}
                if (w in gone) != (ws[0] in gone):
                    park(pair, "doubles, one of them not theirs")
                elif parse_title(t).vol_key != parse_title(u).vol_key:
                    park(pair, "doubles with different volumes")
                elif is_publishers_choice(t) or is_publishers_choice(u):
                    park(pair, "doubles that are selections")
                else:
                    do(f"both readers: one work, “{u}” and “{t}”", action="merge_work", **{"from": w, "into": ws[0]})
        # the author's years, when both readers have them from pages
        f = [json.loads(next(out.glob(f"{s}[0-9]*/{who}.author.json")).read_text(encoding="utf-8")) for s in "ab"]
        now = conn.execute("SELECT born, died FROM catalog.person WHERE id = %s", (pid,)).fetchone()
        for k, v in zip(("born", "died"), now):
            x = [year(g.get(k)) for g in f]
            if x[0] and x[0] == x[1] and x[0] != v and all(g.get("sources") for g in f):
                do(f"both readers, from {f[0]['sources'][0].get('url')}; we had {v}", action="set", entity_type="person", id=pid, field=k, value=x[0])
    seen, lines = set(), []
    for d in dec:       # an author dealt in parts gives its years several times
        k = json.dumps({x: y for x, y in d.items() if x != "reason"}, sort_keys=True)
        if k not in seen:
            seen.add(k)
            lines.append(d)
    for name, items in (("decisions", lines), ("parked", parked)):
        (out / "result" / f"{name}.jsonl").write_text("".join(json.dumps(x, ensure_ascii=False) + "\n" for x in items), encoding="utf-8")
    print(len(lines), "decisions,", len(parked), "parked")
    for k, v in sorted(n.items(), key=lambda x: -x[1]):
        print(f"{v:5} {k}")


def gaps(out: Path) -> None:
    """Books reader A found missing and reader B confirmed on a page, as records of our own (docs/catalog/authors.md)."""
    from .db import connect
    from .text import is_bangla
    conn, res, n = connect(), [], Counter()
    aside = (out / "aside.txt").read_text(encoding="utf-8") if (out / "aside.txt").exists() else ""
    for fb in sorted(out.glob("b[0-9]*/*.gapcheck.jsonl")):
        who = fb.name.split(".")[0]
        if who in aside:       # a page of several people: which of them the new book would land on is not settled
            n["held back: the author is set aside"] += len(rows(fb))
            continue
        pid, bn, rom = conn.execute("SELECT id::text, name_bn, name_rom FROM catalog.person WHERE id::text LIKE %s",
                                    (re.sub(r"-\d+$", "", who) + "%",)).fetchone()
        held = {fold(t) for (t,) in conn.execute("""SELECT DISTINCT w.title FROM catalog.contribution c JOIN catalog.edition e ON e.id = c.edition_id
                                                  JOIN catalog.work w ON w.id = e.work_id WHERE c.person_id = %s""", (pid,))}
        asked = {fold(g["title"]): g for g in rows(out / ("a" + fb.parent.name[1:]) / f"{who}.gaps.jsonl")}
        for c in rows(fb):
            g = asked.get(fold(c.get("title")), {})
            fix = c.get("correction") if isinstance(c.get("correction"), dict) else {}
            title, url, ro = fix.get("title") or c["title"], c.get("source_url") or g.get("source_url"), role(c.get("role") or g.get("role")) or "author"
            remark = f"{c.get('why')} {g.get('note')}".lower()
            if c["verdict"] != "add":
                n[c["verdict"]] += 1
            elif fold(re.sub(r"\s*\([^)]*\)", "", title)) in held or fold(title) in held:       # a play named after the novel would be joined to it by its title
                n["held back: they have a work of this title"] += 1
            elif re.search(r"transliterat|a guess|from latin letters|confirm the spelling", remark):
                n["held back: the printed Bangla title is not seen"] += 1
            elif re.search(r"translation of (?:a |our |the )?(?:held|work|\S+ which we hold)|english (?:version|translation) of", remark):
                n["held back: a translation of a work we hold belongs on its page"] += 1
            elif ro == "author" and re.search(r"he is the (?:editor|translator)|is the (?:editor|translator), the author", remark):
                n["held back: role unclear"] += 1
            elif not year(fix.get("year") or g.get("year")) and not (fix.get("publisher") or g.get("publisher")):
                n["held back: neither year nor publisher"] += 1
            elif not re.match(r"https?://", url or "") or "rokomari.com" in url:
                n["held back: no page but a shop's"] += 1
            else:
                kind = "wl" if re.search(r"wiki(?:pedia|source|data)\.org", url) else "ol" if re.search(r"openlibrary|archive\.org|opac|\bnii\b|library", url) else "va"
                name = bn if is_bangla(title) and bn else rom or bn
                d = {"id": f"{kind}:va-{hashlib.sha1((pid + fold(title)).encode()).hexdigest()[:12]}", "kind": "work", "basis": "source", "url": url,
                     "quote": str(c.get("source_says") or g.get("source_says"))[:300], "title": title, LISTS[ro]: [name],
                     "publisher": None if re.search(r"গ্রন্থকার|লেখক|\bauthor\b", str(fix.get("publisher") or g.get("publisher")), re.I) else fix.get("publisher") or g.get("publisher"), "year": year(fix.get("year")) or year(g.get("year")), "lang": "bn" if is_bangla(title) else "en",
                     "person_id": pid, "person_basis": f"{out.name}: found by one reader, confirmed on a page by the other"}
                if ro != "author":
                    d["person_role"] = LISTS[ro]
                    if g.get("author"):
                        d["authors"] = [g["author"]]
                res.append({k: v for k, v in d.items() if v})
                n["add"] += 1
    res = list({d["id"]: d for d in res}.values())
    (out / "result" / "missing.jsonl").write_text("".join(json.dumps(x, ensure_ascii=False) + "\n" for x in res), encoding="utf-8")
    print(len(res), "to add;", dict(n))


def mixed(out: Path) -> set[str]:
    """Entries a reader found to be two books. A merge into one joins a third: "১৩ কি টু সাকসেস" with The Law of Success."""
    return {x["id"] for g in ("[ab][0-9]*/*.answers.jsonl", "c[0-9]*/*.settled.jsonl") for f in out.glob(g) for x in rows(f)
            if any(i.get("prop") == "mixed" for i in x.get("issues") or ())}


def ready(out: Path) -> None:
    """decisions.jsonl → apply.jsonl. Left out, and printed to be read: lines matching a pattern in DIR/hold.txt, and a
    decision on a work the gate's lists say were separated since the cards were made (the year of Ananda's volume
    would land on another publisher's), and a merge that touches a mixed entry, unless DIR/allow.txt has its pattern."""
    from .db import connect
    conn, hold, res, n = connect(), out / "hold.txt", [], Counter()
    hold = [re.compile(x) for x in hold.read_text(encoding="utf-8").splitlines() if x.strip()] if hold.exists() else []
    allow = [x for x in (out / "allow.txt").read_text(encoding="utf-8").split() if x] if (out / "allow.txt").exists() else []
    two = mixed(out)
    apart = {x["id"] for f in Path("../.data/catalog/gate").glob("moves-*.json")
             for x in json.loads(f.read_text(encoding="utf-8")).get("work", []) if x["what"] == "split"}
    for d in rows(out / "result" / "decisions.jsonl"):
        line = json.dumps(d, ensure_ascii=False)
        if d["action"] == "split_person":
            theirs = {w for (w,) in conn.execute("""SELECT DISTINCT e.work_id::text FROM catalog.contribution c
                                                 JOIN catalog.edition e ON e.id = c.edition_id WHERE c.person_id = %s""", (d["person"],))}
            gone = [w for w in d["works"] if w not in theirs]
            if gone:
                print("no longer on the page:", d["label"], gone)
                d["works"] = [w for w in d["works"] if w in theirs]
        why = ("held by hand" if any(h.search(line) for h in hold) else
               "separated since" if d["action"] not in ("patch", "split_person") and apart & {d.get(k) for k in ("id", "from", "into", "work")} else
               "touches a mixed entry" if d["action"] == "merge_work" and {d["from"][:13], d["into"][:13]} & two and not any(x in line for x in allow) else
               "nothing left to split" if d["action"] == "split_person" and not d["works"] else None)
        if why:
            n[why] += 1
            print(f"{why}: {line[:300]}")
        else:
            res.append(d)
    (out / "result" / "apply.jsonl").write_text("".join(json.dumps(x, ensure_ascii=False) + "\n" for x in res), encoding="utf-8")
    print(len(res), "to apply;", dict(n))


def store(out: Path) -> None:
    from .db import connect
    conn = connect()
    res = rows(out / "result" / "books.jsonl")
    have = {r[0] for r in conn.execute("SELECT id::text FROM catalog.person WHERE left(id::text, 8) = ANY(%s)", ([r["author"][:8] for r in res],))}
    pid = {w: next((h for h in have if h.startswith(re.sub(r"-\d+$", "", w))), None) for w in {r["author"] for r in res}}
    for w, p in pid.items():
        if not p:
            continue
        f = [json.loads(next(out.glob(f"{s}[0-9]*/{w}.author.json")).read_text(encoding="utf-8")) for s in "ab"]
        conn.execute("""INSERT INTO ref.author_round (person_id, round, name, a, b)
            SELECT id, %s, coalesce(name_bn, name_rom), %s, %s FROM catalog.person WHERE id = %s
            ON CONFLICT (person_id, round) DO UPDATE SET a = excluded.a, b = excluded.b""",
                     (out.name, json.dumps(f[0], ensure_ascii=False), json.dumps(f[1], ensure_ascii=False), p))
    k = 0
    for r in res:
        if pid[r["author"]]:
            k += conn.execute("""INSERT INTO ref.work_round (work_id, person_id, round, title, outcome, records, a, b)
                SELECT %s, %s, %s, %s, %s, coalesce(array_agg(DISTINCT s.source || ':' || s.source_id), '{}'), %s, %s
                FROM catalog.credit_source s JOIN catalog.edition e ON e.id = s.edition_id WHERE e.work_id = %s
                ON CONFLICT (work_id, person_id, round) DO UPDATE SET outcome = excluded.outcome, a = excluded.a, b = excluded.b""",
                (r["work"], pid[r["author"]], out.name, r["title"], r["outcome"], json.dumps(r["a"], ensure_ascii=False),
                 json.dumps(r["b"], ensure_ascii=False), r["work"])).rowcount
    conn.commit()
    print(sum(1 for p in pid.values() if p), "author pages and", k, "books kept")


def show(out: Path) -> None:
    """M merge, S split, = a fact, P a source's record; the reason cut short."""
    from .db import connect
    conn = connect()

    def one(sql: str, *a) -> str:
        r = conn.execute(sql, a).fetchone()
        return (r and r[0] or "?")[:60]

    def name(w: str) -> str:
        return one("SELECT title FROM catalog.work WHERE id = %s", w)
    order = {"merge_work": 0, "split_person": 1, "drop_credit": 2, "patch": 3}
    for d in sorted(rows(out / "result" / "decisions.jsonl"), key=lambda d: order.get(d["action"], 4)):
        a, why = d["action"], d["reason"].split(": ", 2)[-1][:90]
        if a == "merge_work":
            print("M", name(d["from"]), "→", name(d["into"]))
        elif a == "split_person":
            print("S", d["label"], len(d["works"]), [name(w)[:24] for w in d["works"][:5]], "|", d["reason"][50:200])
        elif a == "patch":
            print("P", d["source"][:4], one("SELECT data->>'title' FROM clean.record WHERE source = %s AND source_id = %s", d["source"], d["source_id"]),
                  "|", d["op"], d["field"], d["value"], "|", why)
        elif a == "set":
            print("=", name(d["id"]) if d["entity_type"] == "work" else d["id"][:8], "|", d["field"], d["value"], "|", why)
        else:
            print(a, name(d["work"]) if d.get("work") else "", d.get("role") or "", "|", why)


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("cmd", choices=("decide", "show", "ready", "gaps", "store"))
    ap.add_argument("dir", type=Path)
    a = ap.parse_args()
    {"decide": decide, "show": show, "ready": ready, "gaps": gaps, "store": store}[a.cmd](a.dir)


if __name__ == "__main__":
    main()
