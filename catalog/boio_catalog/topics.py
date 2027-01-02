"""Topics a reader looks for that are finer than a genre: a period, an event, a place (docs/catalog/types.md "Topics", D-125).

    python -m boio_catalog topics plan --out DIR         the books the rules find, one file a topic, to be read
    python -m boio_catalog topics apply FILE --read DIR --tag T
                                                         FILE: what the reading said, JSONL {"topic": slug, "drop": [work, …], "add": [work, …], "why": "…"};
                                                         DIR: the lists that were read. Every other book on them is taken; one imported
                                                         since was read by nobody and waits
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

from .db import connect, writing
from .genres import nukta
from .topic_rules import RULES

MARK = "Boi-O topic: "

NOT_BANGLA = r"(?![\u0980-\u09ff])"


def pattern(words: str, inside: bool = False) -> re.Pattern | None:
    r"""The rule's words, one spelling for the nukta letters. \b after a Bangla letter means "no Bangla letter follows": a vowel sign
    is no word character to `re`, so a plain \b would find হাতি in হাতিয়ার. A Bangla word is found at its start only (চীন is in শচীন), unless `inside`."""
    if not words:
        return None
    words = re.sub(r"(?<=[\u0980-\u09ff)])\\b", lambda _: NOT_BANGLA, nukta(words))
    words = words.replace(r"|\b)", f"|{NOT_BANGLA})")
    return re.compile(words if inside else f"(?<![\u0980-\u09ff])(?:{words})")


PATTERNS = {slug: tuple(pattern(x, inside=i > 1) for i, x in enumerate(rule)) for slug, rule in RULES.items()}


def found(titles: list[str | None], subjects: list[str], slug: str, authors: str | None = None) -> str | None:
    """How a rule finds a book: 'title', 'subject', or not at all."""
    title, subject, other, by = PATTERNS[slug]
    said = [nukta(t).lower() for t in dict.fromkeys(titles) if t]
    hit = "title" if any(title.search(t) for t in said) else \
        "subject" if subject and any(subject.search(nukta(s).lower()) for s in subjects if not s.startswith("Boi-O")) else None
    if hit and ((other and any(other.search(t) for t in said)) or (by and authors and by.search(nukta(authors).lower()))):
        return None
    return hit


def candidates(conn) -> dict[str, list[tuple]]:
    out: dict[str, list[tuple]] = {slug: [] for slug in RULES}
    with conn.cursor(name="topics") as cur:
        cur.execute("""SELECT work_id::text, title, title_rom, built_title, authors, subjects, kind_hint FROM serving.book_search
                       WHERE visibility = 'listed' AND kind_hint IS DISTINCT FROM 'scripture' ORDER BY popularity DESC NULLS LAST, work_id""")
        for work, title, rom, built, authors, subjects, kind in cur:
            for slug in RULES:
                how = found([title, rom, built], subjects or [], slug, authors)
                if how:
                    out[slug].append((work, how, title, rom, authors, kind))
    return out


def plan(conn, out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    for slug, rows in candidates(conn).items():
        with open(out / f"{slug}.tsv", "w", encoding="utf-8") as f:
            f.writelines("\t".join(str(x or "") for x in r) + "\n" for r in rows)
        print(f"{slug:20} {len(rows):5}  title {sum(r[1] == 'title' for r in rows)}  subject only {sum(r[1] == 'subject' for r in rows)}")


def lists(folder: Path) -> dict[str, list[tuple]]:
    """The lists `plan` wrote."""
    return {f.stem: [tuple(line.rstrip("\n").split("\t")) for line in open(f, encoding="utf-8")] for f in folder.glob("*.tsv")}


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


def apply(conn, path: str, folder: Path, tag: str) -> None:
    """The run replaces an earlier one of the same tag."""
    if tag.startswith("rule:"):
        raise SystemExit("rule: tags belong to `genres apply`, which revokes them")
    read = [json.loads(line) for line in open(path, encoding="utf-8") if line.strip()]
    rows = rows_of(lists(folder), read, tag)
    alive = {r[0] for r in conn.execute("SELECT id::text FROM catalog.work WHERE id = ANY(%s::uuid[])", (list({r[0] for r in rows}),))}
    rows = [r for r in rows if r[0] in alive]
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
    s = sub.add_parser("apply"); s.add_argument("file"); s.add_argument("--read", required=True); s.add_argument("--tag", required=True)
    s = sub.add_parser("revoke"); s.add_argument("--tag", required=True); s.add_argument("--topic", help="only this one: a topic that is given up")
    sub.add_parser("stats")
    a = ap.parse_args(argv)
    with connect() as conn:
        if a.cmd == "plan":
            plan(conn, Path(a.out))
        elif a.cmd == "apply":
            writing(conn, "topics")
            apply(conn, a.file, Path(a.read), a.tag)
        elif a.cmd == "revoke":
            writing(conn, "topics")
            print("revoked", conn.execute("UPDATE catalog.work_genre SET revoked_at = now() WHERE tag = %s AND subject LIKE %s AND revoked_at IS NULL", (a.tag, MARK + (a.topic or "%"))).rowcount)
            conn.commit()
        else:
            for r in conn.execute("""SELECT subject, tag, basis, count(*) FROM catalog.work_genre WHERE revoked_at IS NULL AND subject LIKE %s
                                     GROUP BY 1, 2, 3 ORDER BY 1, 2, 3""", (MARK + "%",)):
                print(*r)
    if a.cmd in ("apply", "revoke"):
        print("shown after `session close`")
