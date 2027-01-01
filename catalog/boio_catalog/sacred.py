"""Sacred texts: one page for each, from our own list. docs/catalog/types.md "Scripture".

    python -m boio_catalog.sacred make                    # a page for every text of the list that has none
    python -m boio_catalog.sacred unfiled [--all]         # listed books whose title may be a sacred text and that nobody has read for it

The list is src/lib/sacred-texts.json, shared with the app. A shop's record of a text is filed under it with the desk action `sacred`
(undone like any other); its translator, publisher, year and ISBN stay in the core, no page shows them.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import uuid
from pathlib import Path

LIST = Path(__file__).resolve().parents[2] / "src" / "lib" / "sacred-texts.json"
TEXTS = json.loads(LIST.read_text(encoding="utf-8"))["texts"] if LIST.exists() else []
BY_SLUG = {t["slug"]: t for t in TEXTS}
BY_ID = {t["id"]: t for t in TEXTS}
NOT_ONE = "not a sacred text"           # desk.reading.verdict

# Only to find what somebody should read; a title never decides. \m: a word starts there (বেদনা, পথের and নিবেদন are no Veda and no Theragatha).
MAYBE = r"""কুরআন|কোরআন|কুরান|কোরান|হাদিস|হাদীস|বুখার[িী]|বোখার[িী]|সহ[িী]হ মুসলিম|মুসলিম শরীফ|তিরমি[যজ]|আবু দাউদ|নাসা[য়ঈ]|ইবনে মাজা|মিশকাত|রিয়া[দয]ুস|বুলুগুল
|মুয়াত্তা|মুসনাদ|বাইবেল|ইঞ্জিল|তৌরাত|সুসমাচার|গীতসংহিতা|(নতুন|পুরাতন) নিয়ম|মোকাদ্দস|(ঋগ্‌?|সাম|যজুর্|অথর্ব)বেদ|উপনিষ|\mগীতা\M|ভগবদ ?গীতা|ভগবদ্ ?গীতা|পুরাণ\M|রামায়ণ|মহাভারত|ভাগবত|চণ্ডী\M
|ত্রিপিটক|পিটক|নিকায়|ধম্মপদ|ধর্মপদ|সুত্ত|\mজাতক|গ্রন্থ ?সাহ|তালমুদ|আবেস্তা|তত্ত্বার্থ|\m(quran|koran|hadith|bukhari|bible|testament|gospels?|vedas?|upanishads?|bhagavad|puranas?|ramayana|mahabharata|dhammapada|tripitaka|torah|talmud|avesta)\M"""
MAYBE = MAYBE.replace("\n", "")


def edition_of(t: dict) -> str:
    """The edition that stands for the text itself: search and shelves need a book to have one, also where we hold no printing."""
    return str(uuid.uuid5(uuid.UUID(t["id"]), "the text itself"))


def ensure(conn, t: dict) -> bool:
    """The text's place in the core, inside a change set already begun. → it is new"""
    if conn.execute("SELECT 1 FROM core.thing WHERE id = %s", (t["id"],)).fetchone():
        return False
    e = edition_of(t)
    conn.execute("INSERT INTO core.thing (id, kind) VALUES (%s, 'work'), (%s, 'edition')", (t["id"], e))
    conn.execute("INSERT INTO core.edition (id, work_id) VALUES (%s, %s)", (e, t["id"]))
    return True


def file(conn, t: dict, work: str) -> None:
    """A book that is this text goes into its page, and leaves the series, contents and outside numbers it had as a book of its own."""
    ensure(conn, t)
    for sql in ("DELETE FROM core.series_book WHERE work_id = %s", "DELETE FROM core.contents WHERE work_id = %s",
                "DELETE FROM core.external_id WHERE thing_id = %s AND scheme = 'wikidata'", "DELETE FROM core.fixed_value WHERE thing_id = %s"):
        conn.execute(sql, (work,))
    conn.execute("DELETE FROM core.work_link WHERE a = %s OR b = %s", (work, work))
    conn.execute("SELECT desk.merge(%s, %s)", (work, t["id"]))


def addresses(conn) -> int:
    """/book/<slug of the list>; where that address belongs to a book that stays another one (a retelling), <slug>-text."""
    n = 0
    for t in TEXTS:
        if not conn.execute("SELECT 1 FROM catalog.work WHERE id = %s", (t["id"],)).fetchone():
            continue
        for slug in (t["slug"], t["slug"] + "-text"):
            held = conn.execute("""SELECT coalesce(r.new_id, s.entity_id)::text, s.entity_id::text, s.is_primary FROM catalog.slug s
                LEFT JOIN catalog.redirect r ON r.old_id = s.entity_id WHERE s.entity_type = 'work' AND s.slug = %s""", (slug,)).fetchone()
            if not held or held[0] == t["id"]:
                break
        else:
            raise SystemExit(f"{t['slug']}: both addresses belong to other books")
        if held and held[1:] == (t["id"], True):
            continue
        conn.execute("UPDATE catalog.slug SET is_primary = false WHERE entity_type = 'work' AND entity_id = %s AND is_primary", (t["id"],))
        conn.execute("""INSERT INTO catalog.slug (entity_type, slug, entity_id, is_primary) VALUES ('work', %s, %s, true)
                        ON CONFLICT (entity_type, slug) DO UPDATE SET entity_id = excluded.entity_id, is_primary = true""", (slug, t["id"]))
        n += 1
    return n


def unfiled(conn) -> list[tuple]:
    return conn.execute("""SELECT w.id::text, w.title, b.authors FROM catalog.work w LEFT JOIN serving.book_search b ON b.work_id = w.id
        WHERE w.visibility = 'listed' AND w.kind_hint IS DISTINCT FROM 'scripture' AND w.title ~* %s
          AND NOT EXISTS (SELECT 1 FROM desk.reading r WHERE r.thing_id = w.id AND r.verdict = %s) ORDER BY w.title, w.id""", (MAYBE, NOT_ONE)).fetchall()


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("step", choices=("make", "unfiled"))
    p.add_argument("--all", action="store_true")
    a = p.parse_args()
    from . import desk
    from .db import connect
    with connect() as c:
        if a.step == "unfiled":
            rows = unfiled(c)
            for r in rows if a.all else rows[:40]:
                print(*(x or "" for x in r), sep="\t")
            return print(f"{len(rows)} to read: file it with the desk action `sacred`, or say `not_sacred`")
        there = {i for (i,) in c.execute("SELECT id::text FROM core.thing WHERE id = ANY(%s::uuid[])", (list(BY_ID),))}
        sets, no = desk.apply(c, [{"action": "sacred", "text": t["slug"]} for t in TEXTS if t["id"] not in there], "staff")
        for i, why in no:
            print(f"{i}: {why}")
        # also the pages that are there: a name or credit of the list may have changed
        from . import pages
        done = desk.finish(c, sets)
        done += pages.remake(c, works=set(there)) if there else {}
        print(f"{len(sets)} new of {len(TEXTS)};", "addresses:", addresses(c), "pages:", dict(done))
        c.commit()


if __name__ == "__main__":
    main()
