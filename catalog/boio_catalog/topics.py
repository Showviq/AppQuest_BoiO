"""Topics a reader looks for that are finer than a genre: a period, an event, a place (RULES.md "Topics", D-125).

    python -m boio_catalog topics plan --out DIR         the books the rules find, one file a topic, to be read
    python -m boio_catalog topics apply FILE --tag T     what was read, JSONL: {"topic": slug, "drop": [work, …], "add": [work, …], "why": "…"};
                                                         every other book the rules find is taken
    python -m boio_catalog topics revoke --tag T         take a run back
    python -m boio_catalog topics stats

A topic is a row of catalog.work_genre, action 'add', subject "Boi-O topic: <slug>": what holds for genres (merges, undo by tag,
serving.book_search) holds for it. The rules only propose: they look at titles and library subjects, and a word is not
always the thing ("Dhaka" the imprint, "Akbar" the author's name), so every list is read before it is written.
Names and descriptions of the topics are the app's: src/lib/topics.ts, the same slugs.
"""
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

from .db import connect
from .genres import nukta

MARK = "Boi-O topic: "

# A shop's shelf named after two things ("Poems on Political, Liberation war, Language Movement") says nothing about either: whole
# subjects only where a shelf like that exists.
# slug: (words in a title, words in a library subject, words that mean something else in a title)
RULES: dict[str, tuple[str, str, str]] = {
    "partition": (
        r"দেশ ?-?ভাগ|দেশ ?বিভাগ|ভারত ?ভাগ|ভারত বিভাগ|বাংলা ?ভাগ|বঙ্গভঙ্গ|সাতচল্লিশ|partition of (india|bengal)|bengal partition|partitioned",
        r"partition, 1947|partition of (india|bengal)|দেশভাগ|দেশবিভাগ", r""),
    "language-movement": (
        r"ভাষা ?-?আন্দোলন|ভাষা ?সৈনিক|ভাষা ?শহ[ীি]দ|রাষ্ট্রভাষা|একুশে ফেব্রু|একুশের|অমর একুশ|বায়ান্ন|ভাষা ?-?সংগ্রাম|language movement",
        r"^bengali language movement|^history: language movement$", r""),
    "mughal": (
        r"মুঘল|মোগল|মোঘল|সম্রাট আকবর|আওরঙ্গজেব|আওরঙ্গজীব|শাহজাহান|জাহাঙ্গীর ?নামা|বাবু?র ?নামা|হুমায়ূন ?নামা|হুমায়ুন ?নামা|আকবর ?নামা|বাদশাহ নামদার|mughal|moghul|mogul|aurangzeb",
        r"mogul empire|mughal|মুঘল", r""),
    "ancient-bengal": (
        r"প্রাচীন (বাংলা|বঙ্গ|বাঙলা|বাঙ্গালা)|পাল ?-?(যুগ|রাজ|আমল|সাম্রাজ্য|বংশ)|সেন ?-?(যুগ|রাজত্ব|আমল|বংশ)|গঙ্গারিডি|গঙ্গাঋদ্ধি|পুণ্ড্র|পুন্ড্র|মহাস্থান|ময়নামতি|উয়ারী|(বাঙ্গালী|বাঙালী|বাঙালি)র ইতিহাস|শশাঙ্ক|সমতট|পাহাড়পুর|ancient bengal",
        r"ancient bengal|প্রাচীন বাংলা", r""),
    "british-rule": (
        r"নীল ?বিদ্রোহ|নীলকর|নীল ?দর্পণ|সিপাহী|সিপাহি|মহাবিদ্রোহ|তিতুমীর|সন্ন্যাসী ও ফকির|সন্ন্যাসী বিদ্রোহ|ফকির বিদ্রোহ|ফরায়ে[জয]ী|(ব্রিটিশ|বৃটিশ|ইংরেজ) ?-?(ভারত|শাসন|আমল|বাংলা|রাজ)|কোম্পানী? আমল|কোম্পানির আমল|ইস্ট ইন্ডিয়া|পলাশী|পলাশির|অগ্নিযুগ|চট্টগ্রাম (যুব )?বিদ্রোহ|মাস্টারদা|সূর্য ?সেন|ক্ষুদিরাম|স্বদেশী আন্দোলন|ঔপনিবেশিক (বাংলা|আমল|শাসন|ভারত)|british (raj|rule|india|bengal)|east india company|indigo|sepoy|plassey|colonial bengal",
        r"british occupation, 1765|sepoy rebellion|indigo revolt|নীল বিদ্রোহ", r""),
    "famine-1943": (r"দুর্ভিক্ষ|মন্বন্তর|অশনি ?-?স(ং|ঙ্)কেত|bengal famine|famine", r"famine|দুর্ভিক্ষ", r""),
    "naxalite": (r"নকশাল|নকসাল|নক্সাল|চারু মজুমদার|হাজার চুরাশির|naxal", r"naxal|নকশাল", r""),
    "sundarbans": (r"সুন্দরবন|সোঁদরবন|বাদাবন|বনবিবি|দক্ষিণরায়|মরিচ ?ঝাঁ?পি|sundarban|sunderban|hungry tide", r"sundarban|সুন্দরবন", r""),
    "dhaka": (r"ঢাকা|বুড়িগঙ্গা|\bdhaka|\bdacca", r"^(dhaka|dacca) \(|ঢাকার ইতিহাস", r"ঢাকা (বোর্ড|বিশ্ববিদ্যালয় (ভর্তি|প্রশ্ন))|মেঘে ঢাকা|মেঘে-ঢাকা"),
    "world-war-2": (
        r"দ্বিতীয় (বিশ্ব ?যুদ্ধ|মহাযুদ্ধ)|২য় বিশ্ব ?যুদ্ধ|হিটলার|নাৎসি|হলোকস্ট|হিরোশিমা|নাগাসাকি|স্তালিনগ্রাদ|স্টালিনগ্রাদ|আন[াে] ফ্রাঙ্ক|আজাদ হিন্দ|world war (ii\b|2|two)|second world war|hitler|holocaust|auschwitz|hiroshima|anne frank|stalingrad",
        r"world war, 1939|world war ii\b|holocaust|দ্বিতীয় বিশ্বযুদ্ধ", r""),
}


def found(titles: list[str | None], subjects: list[str], rule: tuple[str, str, str]) -> str | None:
    """How a rule finds a book: 'title', 'subject', or not at all."""
    title, subject, other = rule
    said = [nukta(t).lower() for t in titles if t]
    if any(re.search(nukta(title), t) for t in said) and not (other and any(re.search(nukta(other), t) for t in said)):
        return "title"
    if any(re.search(nukta(subject), nukta(s).lower()) for s in subjects if not s.startswith("Boi-O")):
        return "subject"
    return None


def candidates(conn) -> dict[str, list[tuple]]:
    out: dict[str, list[tuple]] = {slug: [] for slug in RULES}
    with conn.cursor(name="topics") as cur:
        cur.execute("""SELECT work_id::text, title, title_rom, built_title, authors, subjects, kind_hint FROM serving.book_search
                       WHERE visibility = 'listed' AND kind_hint IS DISTINCT FROM 'scripture' ORDER BY popularity DESC NULLS LAST, work_id""")
        for work, title, rom, built, authors, subjects, kind in cur:
            for slug, rule in RULES.items():
                how = found([title, rom, built], subjects or [], rule)
                if how:
                    out[slug].append((work, how, title, rom, authors, kind))
    return out


def plan(conn, out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    for slug, rows in candidates(conn).items():
        with open(out / f"{slug}.tsv", "w", encoding="utf-8") as f:
            f.writelines("\t".join(str(x or "") for x in r) + "\n" for r in rows)
        print(f"{slug:20} {len(rows):5}  title {sum(r[1] == 'title' for r in rows)}  subject only {sum(r[1] == 'subject' for r in rows)}")


def rows_of(found_books: dict[str, list[tuple]], read: list[dict], tag: str) -> list[tuple]:
    """Rows to write: what the rules found in the topics that were read, less what the reading took out, plus what it added."""
    rows = []
    for item in read:
        slug = item["topic"]
        if slug not in RULES:
            raise SystemExit(f"unknown topic {slug}")
        have = {r[0]: r[1] for r in found_books[slug]}
        stray = set(item.get("drop", [])) - set(have)
        if stray:
            raise SystemExit(f"{slug}: not found by the rules, so nothing to drop: {sorted(stray)[:5]}")
        rows += [(w, "add", MARK + slug, how, tag, None) for w, how in have.items() if w not in set(item.get("drop", []))]
        rows += [(w, "add", MARK + slug, "checked", tag, item.get("why")) for w in item.get("add", []) if w not in have]
    return rows


def apply(conn, path: str, tag: str) -> None:
    """The run replaces an earlier one of the same tag."""
    if tag.startswith("rule:"):
        raise SystemExit("rule: tags belong to `genres apply`, which revokes them")
    read = [json.loads(line) for line in open(path, encoding="utf-8") if line.strip()]
    rows = rows_of(candidates(conn), read, tag)
    conn.execute("UPDATE catalog.work_genre SET revoked_at = now() WHERE tag = %s AND revoked_at IS NULL", (tag,))
    with conn.cursor() as cur:
        cur.executemany("""INSERT INTO catalog.work_genre (work_id, action, subject, basis, tag, note) VALUES (%s, %s, %s, %s, %s, %s)
                           ON CONFLICT (work_id, action, subject, tag) DO UPDATE SET revoked_at = NULL, basis = EXCLUDED.basis, note = EXCLUDED.note""", rows)
    conn.commit()
    print(f"{len(rows)} rows on {len({r[0] for r in rows})} books, tag {tag}")


def main(argv=None) -> None:
    ap = argparse.ArgumentParser(prog="topics", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("plan"); s.add_argument("--out", required=True)
    s = sub.add_parser("apply"); s.add_argument("file"); s.add_argument("--tag", required=True)
    s = sub.add_parser("revoke"); s.add_argument("--tag", required=True)
    sub.add_parser("stats")
    a = ap.parse_args(argv)
    with connect() as conn:
        if a.cmd == "plan":
            plan(conn, Path(a.out))
        elif a.cmd == "apply":
            apply(conn, a.file, a.tag)
        elif a.cmd == "revoke":
            print("revoked", conn.execute("UPDATE catalog.work_genre SET revoked_at = now() WHERE tag = %s AND subject LIKE %s AND revoked_at IS NULL", (a.tag, MARK + "%")).rowcount)
            conn.commit()
        else:
            for r in conn.execute("""SELECT subject, tag, basis, count(*) FROM catalog.work_genre WHERE revoked_at IS NULL AND subject LIKE %s
                                     GROUP BY 1, 2, 3 ORDER BY 1, 2, 3""", (MARK + "%",)):
                print(*r)
    if a.cmd in ("apply", "revoke"):
        print("shown after a serving refresh (build.refresh_serving)")
