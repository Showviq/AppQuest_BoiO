"""Books from abroad out of the local Open Library index (D-114, docs/catalog/imports.md): choose, deal to readers, put together.

    select   DUMP OUT --min 50 --max 99    works nobody has decided on yet, by the rules; what a rule settles goes to the decision list
    deal     OUT --parts N                 cards for the readers (brief: briefs/ol-reader.md)
    select   DUMP OUT --goodreads FILE     books with many ratings at Goodreads, whatever their readers here (`goodreads`)
    select   DUMP OUT --writers FILE       every book of the writers somebody asked for, out of their own index (`ol_local authors --name`)
    assemble OUT --tag purok:… [--both]    the readers' answers → load.jsonl, unsure.jsonl, held.jsonl
    record   OUT --tag purok:…             after the load: the outcome of every line goes to ref.ol_work
    marks    OUT                           after `core_import place`: what readers marked controversial, as lines for `desk apply`

A work is read once: `select` leaves out everything in ref.ol_work.
"""
from __future__ import annotations

import argparse
import json
import re
import sqlite3
import unicodedata
from collections import Counter, defaultdict
from itertools import groupby
from pathlib import Path

from .db import connect
from .text import name_key

POPULAR, EDITIONS = 100, 3          # D-114: a popular book; another work of its writer needs this many editions
FEW_READERS = 5                     # below this, readers are no sign
MANY_LEFT = 60                      # a writer with more unread works than this: mostly repackaging (Shakespeare, Blyton)
KNOWN_READERS = 50                  # below this a book needs evidence beside Open Library's own page (`evidence`)

SETS = re.compile(r"\b(box(ed)?[- ]?set|(gift|book|paperback|hardcover) set|\d+[- ]books?\b|\d+ (novels|volumes|vols)|omnibus|"
                  r"complete (works|novels|stories|poems|plays|collection)|collected (works|novels|stories|poems|plays|short)|"
                  r"selected (works|poems|stories|writings|letters|essays|short)|bundle|boxset|"
                  r"(books?|volumes?|vols?\.?) \d+ ?(-|–|to|&) ?\d+|collection set|novels? \(.*[/;].*\)|(two|three|four|five|six) (complete )?(novels|plays|books))\b", re.I)
GUIDES = re.compile(r"\b(study guides?|cliff'?s ?notes|sparknotes|monarch notes|york notes|teacher'?s (guide|edition|manual)|workbook|"
                    r"summary of|planner|address book|colou?ring book|sticker|activity book|abridged|simplified|graded reader|screenplay|"
                    r"shooting script|libretto|movie tie|postcards?|calendar|diary \d{4}|instructor|solutions manual|lab manual|test bank|"
                    r"exam(ination)?s?|test prep|sat|gre|gmat|ielts|toefl|bar review)\b", re.I)
TEXTBOOK = re.compile(r"\b(textbooks?|examinations?|problems, exercises|outlines, syllabi|programmed instruction|laboratory manuals|study guides?)\b", re.I)
NOT_TEXTBOOK = re.compile(r"fiction|novel|drama|poe[mt]|biograph|philosoph|literature|success|conduct|self-|bestseller|history", re.I)
VOLUME = re.compile(r"\b(vol(ume)?s?\.?|part|pt\.?|tome|issue|no\.) ?(\d+|[ivx]+|one|two|three|four|five)\b|\s#?0?\d{1,3}$", re.I)
_TAIL = re.compile(r"(\s*[-–:,]\s*((an?|the) novel|exp|collector'?s edition|\d+th anniversary edition|unabridged)|\s+(audio )?cd)$", re.I)
LATIN = re.compile(r"[\x20-\x7e’‘“”–—À-ɏḀ-ỿ…²™]+")
SMALL = set("a an the and or but nor of in on at to by for from with as vs de la le du von van".split())


def key(s: str | None) -> str:
    """A title to compare: no subtitle, article, accent, case or punctuation."""
    s = unicodedata.normalize("NFKD", (s or "").lower().replace("&", " and "))
    s = re.sub(r"[’'`]", "", "".join(c for c in s if not unicodedata.combining(c)))
    s = re.sub(r"\s+", " ", re.sub(r"[^a-z0-9 ]", " ", re.split(r"[:;(\[]| / ", s)[0] or s)).strip()
    return re.sub(r"^(the|a|an) ", "", s).replace(" ", "")


def letters(s: str | None) -> str:
    return re.sub("[^a-z]", "", unicodedata.normalize("NFKD", (s or "").lower()))


def cased(t: str) -> str:
    """Library casing ("The man-eater of Malgudi", "SAINT ODD") to title case; a title in capitals per word stays."""
    w = t.split(" ")
    if t.isupper() and len(t) > 5:
        w = t.lower().split(" ")
    elif not any(re.match(r"[\"'‘“(]?[a-z]", x) for x in [x for x in w if x.lower().strip(",.:;!?") not in SMALL] + w[:1]):
        return t
    up = lambda x: re.sub(r"(^[^A-Za-z0-9]*|-)([a-z])", lambda m: m[1] + m[2].upper(), x)  # noqa: E731
    return " ".join(x if 0 < i < len(w) - 1 and x.strip(",.:;!?") in SMALL and not w[i - 1].endswith((":", "?", "!")) else up(x)
                    for i, x in enumerate(w))


def isbn13(i: str) -> str | None:
    if len(i) == 13 and i.isdigit():
        return i
    if len(i) == 10 and i[:9].isdigit():
        b = "978" + i[:9]
        return b + str(-sum(int(c) * (1 if n % 2 == 0 else 3) for n, c in enumerate(b)) % 10)
    return None


def clean_title(raw: str) -> tuple[str, str | None]:
    """(title, what stood in brackets at its end)"""
    t, note = re.sub(r"\s+", " ", raw).strip(" .,/"), None
    while q := re.match(r"(.*?\S)\s*[\(\[]([^(\[]*?)[\)\]]*\s*$", t):      # "Runaway (Wings of Fire" too: Open Library cuts titles
        t, note = q[1], q[2]
    t = _TAIL.sub("", t)
    t = re.sub(r"^(.+), (The|A|An)$", r"\2 \1", re.sub(r"\s*#\d+$", "", t))
    return cased(t.strip(" .,/:-")), note


def by_rule(title: str, sub: str, subjects: list[str]) -> str | None:
    """Why a work is no book for us, by its title and subjects; None = a reader decides."""
    if not re.search(r"[A-Za-z]{2}|^[0-9]{4}$", title):
        return "no English title"
    if SETS.search(f"{title} : {sub}") or " / " in title or ";" in title:
        return "set, omnibus or selection"
    if GUIDES.search(title) or re.search(r"study guide|workbook|teacher's", sub, re.I):
        return "guide, exam or workbook"
    if VOLUME.search(title):
        return "numbered volume"
    if any(TEXTBOOK.search(s) for s in subjects[:30]) and not NOT_TEXTBOOK.search(" ".join(subjects)):
        return "textbook by subject"
    return None


def evidence(eds: list[dict]) -> list[str]:
    """What vouches for a work beside its page: two houses with an ISBN each; a library's record."""
    out = []
    if len({letters(p)[:8] for e in eds if e["isbn"] for p in e["publishers"][:1] if letters(p)}) >= 2:
        out.append("two publishers with an ISBN")
    if any(e["library"] for e in eds):
        out.append("library record")
    return out


MILL = re.compile(r"createspace|independently|lulu|kessinger|bibliobazaar|nabu|general books|1st world|nuvision|ebookslib|authorhouse|xlibris|"
                  r"iuniverse|blurb|forgotten books|wentworth|palala|legare|franklin classics|dodo press|unknown|not identified", re.I)

NO_WRITER = re.compile(r"^(united states|great britain|anonymous|various|bible|catholic church|church of|walt disney( company)?|mojang|betty crocker|dk|supersummary)\b"
                       r"|not identified|dorling|publish(ing|ers)|\b(staff|editors|magazine|museum|company|inc|ltd|department|university|association|society|institute)\b\.?$", re.I)
FOREIGN = re.compile(r"\b(el|los|las|del|una|y|der|das|und|ein|eine|dem|les|des|et|une|dans|il|gli|della|di|e|o|os|do|da|em|het|een|och|og|ve|w|z|i|na|que|con|para|por|mit|von|im)\b", re.I)


def foreign_title(title: str, eds: list[dict]) -> bool:
    """No edition says it is English, and the title does not look it: letters English lacks, or two foreign little words."""
    if any("eng" in e["langs"] for e in eds):
        return False
    return bool(re.search(r"[^\x00-\x7f’‘“”–—é…]", title)) or len(FOREIGN.findall(title)) >= 2


def vouched(tier: str, readers: int, eds: list[dict]) -> str | None:
    """Why a popular or known writer's (author_score) work is taken to be a real book, however few editions it has; None = nothing
    does. Open Library makes a work of every stray record, so the fewer the readers, the more the records must say."""
    real = {letters(p)[:8] for e in eds if e["isbn"] for p in e["publishers"][:1] if letters(p) and not MILL.search(p)}
    library = any(e["library"] for e in eds)
    if len(real) >= 2 or (real and library):
        return "two signs"
    if readers >= FEW_READERS and (real or library):
        return "readers and one sign"
    if tier == "popular" and real and sum(bool(e["isbn"]) for e in eds) >= 2:
        return "a popular writer, two ISBNs"
    return None


def lasted(eds: list[dict]) -> bool:
    """For a work no reader marked: did it live on? Printed over ten years or more, by three houses, or old. Measured on 450 lines
    (2026-12-31): of these every second or third is worth a page, of the rest one in six."""
    houses = {letters(p)[:8] for e in eds for p in e["publishers"][:1] if letters(p) and not MILL.search(p)}
    ys = [int(m[0]) for e in eds if (m := re.search(r"\b(1[5-9]|20)\d\d\b", e["date"] or ""))]
    return len(houses) >= 3 or bool(ys) and (max(ys) - min(ys) >= 10 or min(ys) < 1950)


AUDIO = re.compile(r"audio|cassette|\bcd\b|mp3|sound recording|playaway", re.I)


def audio_only(eds: list[dict]) -> bool:
    """Every edition is a recording: a printed book may still exist (The Never War) or not (a cassette course), so a reader decides."""
    return bool(eds) and all(AUDIO.search(e.get("format") or "") for e in eds)


HISTORY = re.compile(r"histor|civili[sz]ation|antiquities|dynasty|empire|archaeolog", re.I)
NOT_HISTORY = re.compile(r"fiction|history and criticism|novel|comic|juvenile|motion picture|television|music|sports?\b|baseball|football", re.I)


def is_history(subjects: list[str]) -> bool:
    """A history book by its subjects; one subject of something else ("fiction") and it is not."""
    return any(HISTORY.search(s) for s in subjects) and not any(NOT_HISTORY.search(s) for s in subjects)


def by_goodreads(ratings: int, ours: bool, subjects: list[str]) -> str | None:
    """Why a book with so many ratings at Goodreads is looked at; None = too few. History is read by fewer people."""
    from .goodreads import ANYBODY, HISTORY as FOR_HISTORY, OURS
    return "any writer" if ratings >= ANYBODY else "a writer we hold" if ours and ratings >= OURS else \
        "history" if ratings >= FOR_HISTORY and is_history(subjects) else None


def first_year(eds: list[dict]) -> tuple[int | None, bool]:
    """(earliest year, does a second edition of that year or the next say the same)"""
    ys = sorted(int(m[0]) for e in eds if (m := re.search(r"\b(1[5-9]|20)\d\d\b", e["date"] or "")) and int(m[0]) <= 2027)
    return (ys[0], len(ys) > 1 and ys[1] - ys[0] <= 1) if ys else (None, False)


def _editions(db, work: str) -> list[dict]:
    cols = ("ol", "title", "subtitle", "langs", "isbn", "publishers", "date", "library", "cover", "by_statement", "series", "format")
    out = [dict(zip(cols, r)) for r in db.execute(f"SELECT {','.join(cols)} FROM edition WHERE work = ?", (work,))]
    for e in out:
        for k in ("langs", "isbn", "publishers", "series"):
            e[k] = [x for x in json.loads(e[k] or "[]") if isinstance(x, str)]
    return out


def _all_editions(db):
    """Every edition as `_editions` gives them, with its work, sorted by work, in one pass."""
    cols = ("work", "ol", "title", "subtitle", "langs", "isbn", "publishers", "date", "library", "cover", "by_statement", "series", "format")
    for r in db.execute(f"SELECT {','.join(cols)} FROM edition NOT INDEXED ORDER BY work"):
        e = dict(zip(cols, r))
        for k in ("langs", "isbn", "publishers", "series"):
            e[k] = [x for x in json.loads(e[k] or "[]") if isinstance(x, str)]
        yield e


def decide(conn, rows: list[tuple]) -> None:
    """(ol, status, reason, readers, dump, tag): the first decision stays, but `waiting` gives way."""
    with conn.cursor() as cur:
        cur.executemany("""INSERT INTO ref.ol_work AS o (ol, status, reason, readers, dump, tag) VALUES (%s, %s, %s, %s, %s, %s)
                           ON CONFLICT (ol) DO UPDATE SET status = excluded.status, reason = excluded.reason, tag = excluded.tag,
                             readers = excluded.readers, dump = excluded.dump, decided_at = now() WHERE o.status = 'waiting'""", rows)
    conn.commit()


def select(dump: Path, out: Path, lo: int, hi: int, limit: int | None, write: bool, scored: Path | None = None,
           goodreads: Path | None = None, asked: Path | None = None) -> None:
    """scored: author_score's list; then every work of a popular or known writer that something vouches for (`vouched`).
    goodreads: {work: ratings}; a book that passes `by_goodreads`. asked: a list of writers; every book of theirs, a reader says which are books."""
    db, conn, day = sqlite3.connect(dump / ("ol-authors.sqlite" if scored else "ol-named.sqlite" if asked else "ol.sqlite")), connect(), dump.name.removeprefix("dump-")
    conn.execute("SET max_parallel_workers_per_gather = 0")
    done = {o for (o,) in conn.execute("SELECT ol FROM ref.ol_work WHERE status <> 'waiting'")}
    works = {r[0]: r for r in db.execute("SELECT ol, readers, title, subtitle, authors, subjects, cover FROM work")}
    popular = {a for r in works.values() if r[1] >= POPULAR for a in json.loads(r[4])[:1]}
    names = {o: (n, json.loads(alt or "[]")) for o, n, alt in db.execute("SELECT ol, name, alt FROM author")}
    tier = {r["ol"]: r["tier"] for r in json.loads(scored.read_text(encoding="utf-8")) if r["tier"] != "other"} if scored else {}
    rated = json.loads(goodreads.read_text(encoding="utf-8")) if goodreads else {}
    wanted = {r["ol"] for r in json.loads(asked.read_text(encoding="utf-8"))} if asked else set()
    todo = sorted((r for r in works.values() if (r[0] in rated if goodreads else lo <= r[1] <= hi) and r[0] not in done), key=lambda r: (-r[1], r[0]))

    # what we hold: ISBNs, titles, and the person a writer is here
    isbns = {i: (w, t) for i, w, t in conn.execute("""SELECT e.isbn13, w.id::text, coalesce(w.orig_title, w.title) FROM catalog.edition e
                JOIN catalog.work w ON w.id = e.work_id WHERE e.isbn13 IS NOT NULL""")}
    titles = defaultdict(list)
    for w, t, o, a in conn.execute("""SELECT w.id::text, w.title, w.orig_title, s.authors FROM catalog.work w
                JOIN serving.book_search s ON s.work_id = w.id WHERE w.orig_lang IS DISTINCT FROM 'bn'"""):
        for z in {key(t), key(o)} - {""}:
            titles[z].append((w, t, o, a or ""))
    person = {i: (b, r) for i, b, r in conn.execute("SELECT id::text, name_bn, name_rom FROM catalog.person")}
    byid, bysound, bylatin = defaultdict(set), defaultdict(set), defaultdict(set)
    for i, v in conn.execute("SELECT entity_id::text, value FROM catalog.identifier WHERE entity_type = 'person' AND scheme = 'ol_author'"):
        byid[v.split("/")[-1]].add(i)
    for i, v in conn.execute("""SELECT a.person_id::text, r.data->>'author_ol' FROM raw.record r
                JOIN catalog.identifier x ON x.scheme = 'purok' AND x.value = r.source_id JOIN catalog.edition e ON e.id = x.entity_id
                JOIN serving.work_author a ON a.work_id = e.work_id JOIN catalog.alias n ON n.entity_id = a.person_id AND n.entity_type = 'person'
                 AND n.text = r.data->'authors'->>0
                WHERE r.source = 'purok' AND r.data ? 'author_ol' AND NOT r.data ? 'retired'"""):
        byid[v].add(i)
    for i, t in conn.execute("SELECT entity_id::text, text FROM catalog.alias WHERE entity_type = 'person'"):
        if len(k := name_key(t) or "") >= 4:
            bysound[k].add(i)
        if re.search("[A-Za-z]", t):
            bylatin[letters(t)].add(i)

    def ours(a: str) -> bool:
        return bool(byid.get(a) or bylatin.get(letters(names[a][0])))

    st, cards, settled, writers, seen = Counter(), [], [], {}, {}
    if scored:      # a stray record of a book already decided, taken or not, is no new book
        for r in works.values():
            if r[0] in done and (a := json.loads(r[4])[:1]) and key(r[2]):
                seen.setdefault((a[0], key(r[2])), r[0])
    copies: dict[str, str] = {}
    editions, signs = {}, {}
    if scored:      # one sorted pass over the table (a lookup per work is a disk seek each), keeping only what passes
        want = {r[0]: (tier[a[0]], r[1]) for r in todo if (a := [x for x in json.loads(r[4]) if x in names and names[x][0]]) and a[0] in tier}
        for w, es in groupby(_all_editions(db), key=lambda e: e["work"]):
            if w in want and (sign := vouched(*want[w], es := list(es))):
                editions[w], signs[w] = es, sign
        st["nothing vouches for it (no decision)"] = len(want) - len(signs)
    for ol, rd, wt, wsub, authors, subjects, wcover in todo:
        who = [a for a in json.loads(authors) if a in names and names[a][0]]
        why = by_goodreads(rated[ol], bool(who) and ours(who[0]), json.loads(subjects)) if goodreads else "asked for" if asked and who and who[0] in wanted else None
        if (goodreads or asked) and not why:
            continue
        if scored and (not who or who[0] not in tier) or not why and not scored and rd < POPULAR and (not who or who[0] not in popular):
            continue                                            # not in D-114's scope: no decision, another rule may want it
        eds = editions.pop(ol, []) if scored else _editions(db, ol)
        if re.search(r"adaptation|abridged|retold", wt or "", re.I) and why:
            continue                                            # Goodreads counts the readers of the real book
        if not why and not scored and rd < POPULAR and len(eds) < EDITIONS:
            continue
        if scored and ol not in signs:
            continue
        if limit and len(cards) >= limit:
            break
        def settle(status, why):
            st[f"{status}: {re.split(r' [(]| as OL', why)[0]}"] += 1
            settled.append((ol, status, why[:300], rd, day, None))
        if not who:
            settle("left_out", "rule: no writer at Open Library")
            continue
        if scored and NO_WRITER.search(names[who[0]][0]):
            settle("left_out", "rule: an institution, not a writer")
            continue
        eng = [e for e in eds if "eng" in e["langs"]]
        if not eng and not any(e["langs"] for e in eds):
            eng = eds                                           # nobody recorded a language (From Blood and Ash): the reader says
        if not eng:
            settle("left_out", "rule: no English edition")
            continue
        tt = Counter(k for e in eng if (k := key(e["title"])))
        best = key(wt) if key(wt) in tt else (tt.most_common(1) or [(None, 0)])[0][0]
        raw = [e["title"] for e in eng if key(e["title"]) == best] or [wt or ""]
        title, note = clean_title(wt if key(wt) == best else max(raw, key=raw.count))
        sub = wsub or next((e["subtitle"] for e in eng if e["subtitle"]), None) or ""
        if out_by := by_rule(title, sub, json.loads(subjects)) or (scored and foreign_title(title, eds) and "no English edition") or None:
            settle("left_out", "rule: " + out_by)
            continue
        name = names[who[0]][0]
        if (k := (who[0], key(title))) in seen:
            settle("left_out", f"rule: the same title and writer as {seen[k]}")
            continue
        seen[k] = ol
        if scored:
            mine = {x for e in eds for x in e["isbn"]}
            if twin := next((copies[x] for x in mine if x in copies), None):
                settle("left_out", f"rule: shares an ISBN ({twin})")
                continue
            copies |= dict.fromkeys(mine, ol)
        hit = next((isbns[i] for e in eds for x in e["isbn"] if (i := isbn13(x)) in isbns), None)
        last = letters(name.split()[-1])
        same = titles.get(key(title), [])
        own = [z for z in same if last and last in letters(z[3]) or name_key(name) in {name_key(x) for x in re.split(r"[|,]", z[3]) if x.strip()}]
        if own or (hit and key(hit[1]) == key(title)):
            settle("held", "title and writer held" if own else f"ISBN and title held ({hit[1]})")
            continue
        if who[0] not in writers:
            how = {i: "sound" for i in bysound.get(name_key(name) or "?", ())} | {i: "name" for i in bylatin.get(letters(name), ())} \
                | {i: "id" for i in byid.get(who[0], ())}
            writers[who[0]] = {"name": name, "how": how}
        y, sure = first_year(eds)
        covers = [e["cover"] for e in eng if e["cover"]]
        cards.append({"n": len(cards) + 1, "ol": ol, "ak": who[0], "author": name, "co": [names[a][0] for a in who[1:4]], "title": title,
                      "work_title": wt, "sub": sub, "note": note, "series": next((s for e in eng for s in e["series"]), None),
                      "by": sorted({re.sub(r"\s+", " ", e["by_statement"]) for e in eng if e["by_statement"]}, key=len)[-1:],
                      "year": y, "year_sure": sure, "eds": len(eds), "readers": rd, "subjects": json.loads(subjects)[:4],
                      "langs": sorted({x for e in eds for x in e["langs"]}), "evidence": evidence(eds),
                      "publisher": next((p for e in eng for p in e["publishers"]), None),
                      **({"tier": tier[who[0]], "sign": signs[ol], "lasted": lasted(eds)} if scored else {}),
                      **({"why": why, "sign": "readers at Goodreads", "ratings": rated[ol]} if goodreads else {"why": why} if asked else {}),
                      "cover": wcover if wcover in covers else (covers or [wcover])[0],
                      "isbn_held": hit, "same_title": same[:3], "audio": audio_only(eds)})
        st["to read"] += 1
    ids = {i for w in writers.values() for i in w["how"]}
    held = defaultdict(list)
    for p, t, r, o in conn.execute("""SELECT a.person_id::text, w.title, w.title_rom, w.orig_title FROM serving.work_author a
                JOIN catalog.work w ON w.id = a.work_id WHERE a.main AND a.person_id = ANY(%s::uuid[])""", (list(ids),)):
        held[p].append([t, r, o])
    for w in writers.values():
        w["held"] = [[i, h, *person[i], held[i]] for i, h in w.pop("how").items() if i in person and held[i]]
    if scored:      # held under the writer's Bangla name (এলফ্রিডে ইয়েলিনেক, The Piano Teacher): the same person and title
        have = {ak: {key(t) for h in w["held"] if h[1] in ("id", "name") for x in h[4] for t in x if t} - {""} for ak, w in writers.items()}
        for c in cards:
            if key(c["title"]) in have[c["ak"]]:
                st["to read"] -= 1
                st["held: title held by the same person"] += 1
                settled.append((c["ol"], "held", "title held by the same person", c["readers"], day, None))
        cards = [{**c, "n": i} for i, c in enumerate((c for c in cards if key(c["title"]) not in have[c["ak"]]), 1)]
        left = Counter(c["ak"] for c in cards if not c["readers"])
        keep = [c for c in cards if c["readers"] or (c["lasted"] and left[c["ak"]] <= MANY_LEFT)]
        st["to read"] -= len(cards) - len(keep)
        st["no reader, and nothing says it lasted (no decision)"] = len(cards) - len(keep)
        cards = [{**c, "n": i} for i, c in enumerate(keep, 1)]
    out.mkdir(parents=True, exist_ok=True)
    (out / "cand.json").write_text(json.dumps(cards, ensure_ascii=False), encoding="utf-8")
    (out / "authors.json").write_text(json.dumps(writers, ensure_ascii=False), encoding="utf-8")
    (out / "settled.json").write_text(json.dumps(settled, ensure_ascii=False), encoding="utf-8")
    if write:
        decide(conn, settled)
    for k, v in st.most_common():
        print(f"{v:6} {k}")
    print("writers", len(writers), "with books here", sum(bool(w["held"]) for w in writers.values()),
          "| evidence", Counter(len(c["evidence"]) for c in cards), "| cover", sum(bool(c["cover"]) for c in cards),
          "| title page names", sum(bool(c["by"]) for c in cards))


def deal(out: Path, parts: int) -> None:
    cards, writers = (json.loads((out / f).read_text(encoding="utf-8")) for f in ("cand.json", "authors.json"))
    by = defaultdict(list)
    for c in cards:
        by[c["ak"]].append(c)
    heaps, size, keys = [[] for _ in range(parts)], [0] * parts, {}
    for ak, cs in sorted(by.items(), key=lambda z: -len(z[1])):
        i = size.index(min(size))
        size[i] += len(cs) + 1
        lines = [f"@ {writers[ak]['name']}"]
        for n, (pid, how, bn, rom, ws) in enumerate(writers[ak]["held"], 1):
            keys[f"{ak}|h{n}"] = pid
            lines.append(f"HELD h{n} [{how}] {bn or ''} / {rom or ''}: " + " | ".join(
                (t or "") + (f" [{o or r}]" if (o or r) and (o or r) != t else "") for t, r, o in ws[:120]))
        for c in cs:
            note = [f"with {', '.join(c['co'])}"] if c["co"] else []
            note += [f"title page: {b[:110]}" for b in c["by"]] + ([f"sub: {c['sub'][:90]}"] if c["sub"] else [])
            note += [f"series: {str(c['series'] or c['note'])[:50]}"] if c["series"] or c["note"] else []
            note += [f"work title: {c['work_title'][:70]}"] if key(c["work_title"]) != key(c["title"]) else []
            note += [f"ISBN HELD ON: {c['isbn_held'][1]}"] if c["isbn_held"] else []
            note += ["AUDIO ONLY"] if c.get("audio") else []
            note += [f"SAME TITLE HELD x{i}: {z[1]} / {z[2] or ''} ({z[3][:40]})" for i, z in enumerate(c["same_title"], 1)]
            lines.append("\t".join([str(c["n"]), c["title"], str(c["year"] or "-"), f"{c['readers']}rd {c['eds']}ed", c["publisher"] or "", "; ".join(note)]))
        heaps[i].append("\n".join(lines))
    for i, h in enumerate(heaps, 1):
        (out / f"r{i}").mkdir(exist_ok=True)
        (out / f"r{i}" / "cards.txt").write_text("\n\n".join(h), encoding="utf-8")
    (out / "hkey.json").write_text(json.dumps(keys), encoding="utf-8")
    print("lines a part", size)


def pen_name(shown: str, right: str) -> bool:
    """A corrected name that is another name (Eleanor Burford → Victoria Holt; Peggy Parish → Herman Parish), not another spelling
    (Mbiti, John S. → John S. Mbiti)."""
    parts = lambda n: [w for w in map(letters, re.split(r"[\s,.]+", n)) if w]  # noqa: E731
    long = lambda ws: {w for w in ws if len(w) > 3}  # noqa: E731
    a, b = parts(shown), parts(right)
    if not long(a):
        return False
    if not long(a) & long(b):
        return True
    if len(b) < 2 or (len(long(b)) > 1 and long(a) >= long(b)):
        return False
    first = b[0]                    # the surname alone is shared: is the given name one of theirs, or its initial?
    return not any(w.startswith(first[:2]) or (min(len(w), len(first)) == 1 and w[0] == first[0]) for w in a)


def answers(out: Path, parts: list[Path]) -> tuple[dict, dict]:
    """{number: {code: [value, value 2]}}, {(writer, hN): who else}. An answer for a number that is not on the reader's card stops it."""
    got, other = defaultdict(dict), {}
    for p in parts:
        own = {line.split("\t")[0] for line in (p / "cards.txt").read_text(encoding="utf-8").splitlines()}
        for line in (p / "out.tsv").read_text(encoding="utf-8-sig").splitlines():
            x = (line.split("\t") + ["", "", ""])[:4]
            if x[0] == "@":
                other[x[1].strip(), x[2].strip()] = x[3]
            elif x[0].strip().isdigit():
                if x[0].strip() not in own:
                    raise SystemExit(f"{p.name}: {x[0]} is not on its cards: {line}")
                got[int(x[0])][x[1].strip()] = [x[2].strip(), x[3].strip()]
            elif line.strip():
                raise SystemExit(f"{p.name}: cannot read {line!r}")
    return got, other


def assemble(out: Path, both: bool) -> None:
    """One reading (r1…), or two that must agree the book is known (`--both`: r1… and s1…, for books without evidence)."""
    from . import purok, records
    from .text import entry_kind, is_academic, is_report
    cards, writers, keys = (json.loads((out / f).read_text(encoding="utf-8")) for f in ("cand.json", "authors.json", "hkey.json"))
    fix = json.loads(f.read_text(encoding="utf-8")) if (f := out / "fix.json").exists() else {}      # {number: {code: [..] or null}} by hand
    got, other = answers(out, sorted(out.glob("r*/")))
    second = answers(out, sorted(out.glob("s*/")))[0] if both else {}
    conn = connect()
    conn.execute("SET max_parallel_workers_per_gather = 0")
    tagged = {t for (t,) in conn.execute("SELECT data->'person_tag'->>'tag' FROM raw.record WHERE source = 'purok' AND data ? 'person_tag'")}
    alias = defaultdict(set)
    for i, t in conn.execute("SELECT entity_id::text, text FROM catalog.alias WHERE entity_type = 'person'"):
        if re.search("[A-Za-z]", t):
            alias[letters(t)].add(i)
    titles = defaultdict(list)
    for w, t, o, a in conn.execute("""SELECT w.id::text, w.title, w.orig_title, s.authors FROM catalog.work w
                JOIN serving.book_search s ON s.work_id = w.id WHERE w.orig_lang IS DISTINCT FROM 'bn'"""):
        for z in {key(t), key(o)} - {""}:
            titles[z].append((w, t, a or ""))
    st, load, left, seen = Counter(), [], [], {}

    def person(ak: str) -> tuple[str | None, str | None, bool]:
        """(person, how, is somebody else held under this very name)"""
        w = writers[ak]
        mine = [(("id", "name", "sound").index(h), -len(ws), pid, h) for n, (pid, h, _, _, ws) in enumerate(w["held"], 1)
                if (w["name"], f"h{n}") not in other]
        named = {pid for n, (pid, *_r) in enumerate(w["held"], 1) if (w["name"], f"h{n}") in other} & alias.get(letters(w["name"]), set())
        if mine:
            _, _, pid, h = min(mine)
            return pid, {"id": "Open Library author id", "name": "same name, books compared by a reader",
                         "sound": "name in Bangla letters, books compared by a reader"}[h], False
        return None, None, bool(named)

    for c in cards:
        f = {**got.get(c["n"], {}), **{k: v for k, v in second.get(c["n"], {}).items() if k not in got.get(c["n"], {})}, **fix.get(str(c["n"]), {})}
        f = {k: v for k, v in f.items() if v is not None}
        name, title = (unicodedata.normalize("NFC", x).replace("ʼ", "’") for x in ((f.get("A") or [c["author"]])[0], (f.get("T") or [c["title"]])[0]))
        def drop(status, why):
            st[f"{status}: {why.split(':')[0]}"] += 1
            left.append({"n": c["n"], "ol": c["ol"], "status": status, "why": why, "title": title, "author": name, "readers": c["readers"]})
        if "S" in f:
            drop("held", "reader: " + " ".join(f["S"]))
        elif "X" in f:
            drop("left_out", f"reader: {' '.join(f['X'])}")
        elif "D" in f:
            drop("left_out", f"reader: the same book as line {f['D'][0]}")
        elif "M" in f or "U" in f:
            drop("unsure", "maybe held: " + " ".join(f["M"]) if "M" in f else "reader: " + " ".join(f["U"]))
        elif not LATIN.fullmatch(title + name):
            drop("unsure", "title or name not in Latin letters")
        elif c["readers"] < KNOWN_READERS and not c["evidence"] and not c.get("sign") and not both:   # a sign: `vouched`
            drop("waiting", "no evidence beside Open Library: needs two readers")
        elif any(letters(name.split()[-1]) in letters(z[2]) for z in titles.get(key(title), []) + titles.get(key((f.get("L") or ["", ""])[1]), [])):
            drop("held", "title and writer held, after the reader's correction")
        elif (k := (letters(name), key(title))) in seen:
            drop("left_out", f"the same title and writer as {seen[k]}")
        else:
            seen[k] = c["ol"]
            d = {"id": "ol:" + c["ol"], "kind": "work", "basis": "source", "url": "https://openlibrary.org/works/" + c["ol"], "title": title,
                 "title_en": title, "authors": [name] + [x for z in (f.get("CO") or [""])[0].split(";") if (x := z.strip()) and letters(x) != letters(name)],
                 "lang": "en", "edition_count": c["eds"], "readers": c["readers"], "author_ol": c["ak"], "evidence": c["evidence"]}
            pid, how, namesake = person(c["ak"])
            if "A" in f and pen_name(c["author"], name):      # somebody else's page than the one looked up
                hit = alias.get(letters(name), set())
                pid, how, namesake = (next(iter(hit)), "name after the reader's correction", False) if len(hit) == 1 else (None, None, False)
            if "N" in f and pid:                               # not the held person this page is tied to; a tag of its own, so that
                d["person_tag"] = {"name": name, "tag": f"ol-{c['ak']}-other"}   # the held writer's next books do not follow it
            elif "ol-" + c["ak"] in tagged:                      # a namesake we already told apart by this tag
                d["person_tag"] = {"name": name, "tag": "ol-" + c["ak"]}
            elif pid:
                d |= {"person_id": pid, "person_basis": how}
            elif namesake or "N" in f:
                d["person_tag"] = {"name": name, "tag": "ol-" + c["ak"]}
            lang, orig = f.get("L") or ["en", ""]
            if re.fullmatch("[a-z]{2,3}", lang.lower()):
                d["orig_lang"] = lang.lower()
            if lang.lower() != "en" and orig:
                d["orig_title"] = orig
            if "Y" in f and re.fullmatch(r"\d{4}", f["Y"][0]):
                d["year_note"] = f"{c['year']}: a reader says {f['Y'][0]}"
            elif c["readers"] and c["year"] and c["year_sure"] and lang.lower() == "en" and c["year"] >= 1950 and "Y" not in f:
                d["year"] = c["year"]
            if "C" in f:
                d["controversial"] = " ".join(f["C"]).strip() or "a reader's mark"
            if c["cover"]:
                d["cover_ol"] = c["cover"]
            x = purok.cand(d["id"], d)
            before, bad = list(x.authors), purok.problems(d)
            if not records.clean_record(x, Counter()) or x.authors != before or x.flags:
                bad.append("the cleaner would misread it")
            if is_academic(title, []) or is_report(title, False, []) or entry_kind(has_isbn=False, rokomari_only=True, subjects=[], title=x.title):
                bad.append("the title reads as a report, an issue or a course book")
            if bad:
                drop("unsure", "; ".join(bad))
            else:
                st["load"] += 1
                load.append(d | {"n": c["n"]})
    for f, rows in (("load.jsonl", load), ("left.jsonl", left)):
        (out / f).write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows), encoding="utf-8", newline="\n")
    for k, v in st.most_common():
        print(f"{v:6} {k}")
    print("with a held person", sum("person_id" in d for d in load), "| year", sum("year" in d for d in load),
          "| not English", sum(d.get("orig_lang") != "en" for d in load), "| co-writers", sum(len(d["authors"]) > 1 for d in load))


def record(out: Path, tag: str, day: str) -> None:
    rows = [(d["id"][3:], "loaded", "read, " + "; ".join(d["evidence"] or ["two readers"]), d["readers"], day, tag)
            for d in map(json.loads, (out / "load.jsonl").read_text(encoding="utf-8").splitlines())]
    rows += [(d["ol"], d["status"], d["why"][:300], d["readers"], day, None)
             for d in map(json.loads, (out / "left.jsonl").read_text(encoding="utf-8").splitlines())]
    decide(connect(), rows)
    print(len(rows), "decisions recorded")


def marks(out: Path) -> None:
    """Before `close_session.sh`, so that a marked book is never in search, not even for a day."""
    why = {d["id"]: d["controversial"] for d in map(json.loads, (out / "load.jsonl").read_text(encoding="utf-8").splitlines()) if d.get("controversial")}
    at = dict(connect().execute("""SELECT l.source_id, e.work_id::text FROM core.record_link l JOIN core.edition e ON e.id = l.edition_id
                                   WHERE l.source = %s AND l.source_id = ANY(%s)""", (purok.SOURCE, list(why))).fetchall())
    (out / "marks.jsonl").write_text("".join(json.dumps({"action": "type", "id": w, "type": "controversial", "reason": why[i]}, ensure_ascii=False) + "\n"
                                             for i, w in at.items()), encoding="utf-8", newline="\n")
    print(len(at), "marked | not placed:", sorted(set(why) - set(at)))


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sp = ap.add_subparsers(dest="cmd", required=True)
    s = sp.add_parser("select")
    s.add_argument("dump", type=Path)
    s.add_argument("out", type=Path)
    s.add_argument("--min", type=int, default=0)
    s.add_argument("--max", type=int, default=10**9)
    s.add_argument("--limit", type=int)
    s.add_argument("--scored", type=Path, help="author_score's scored.json: by the writer's tier, whatever the readers and editions")
    s.add_argument("--goodreads", type=Path, help="{work: ratings} by `python -m boio_catalog.goodreads`")
    s.add_argument("--writers", type=Path, help='[{"ol": "OL…A"}]: every book of these writers')
    s.add_argument("--write", action="store_true", help="put what the rules settle into ref.ol_work")
    s = sp.add_parser("deal")
    s.add_argument("out", type=Path)
    s.add_argument("--parts", type=int, required=True)
    s = sp.add_parser("assemble")
    s.add_argument("out", type=Path)
    s.add_argument("--both", action="store_true")
    s = sp.add_parser("record")
    s.add_argument("out", type=Path)
    s.add_argument("--tag", required=True)
    s.add_argument("--dump", required=True, help="date of the dump")
    sp.add_parser("marks").add_argument("out", type=Path)
    a = ap.parse_args()
    if a.cmd == "select":
        select(a.dump, a.out, a.min, a.max, a.limit, a.write, a.scored, a.goodreads, a.writers)
    elif a.cmd == "deal":
        deal(a.out, a.parts)
    elif a.cmd == "assemble":
        assemble(a.out, a.both)
    elif a.cmd == "marks":
        marks(a.out)
    else:
        record(a.out, a.tag, a.dump)


if __name__ == "__main__":
    main()
