"""The catalog at a glance, and what comes next (docs/catalog/work-plan.md). Counted from the registers, never by hand.

    python -m boio_catalog.progress                          overview: books, authors, publishers, how sure we are, what waits (skill /catalog-state)
    python -m boio_catalog.progress priority|sources|covers  one report more; `all`: every one
    python -m boio_catalog.progress all --write DIR          DIR gets catalog-state.md and history.jsonl
    python -m boio_catalog.progress list wrong [--n 50]      the books of a level, most read first, with what was said (JSON lines)
    python -m boio_catalog.progress next [--n 50]            the writers for the next deep round (docs/catalog/authors.md)
    python -m boio_catalog.progress deal OUT --books 400 --parts 1    cards for a wide reading, most read writers first; claims them
    python -m boio_catalog.progress collect OUT              are the answers complete? what they found, planted books by reader
    python -m boio_catalog.progress record OUT               → ref.book_check, tag wide:<folder>; ends the claims
    python -m boio_catalog.progress drop OUT                 a round given up: its claims end

A wide reading is one reader, a line a book, exceptions only. It changes nothing in the catalog and never makes a book
"verified": it says that somebody looked, and which books need the two blind readers first.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import random
import re
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path

CODES = {"W": "whose", "R": "role", "T": "title", "X": "no_book", "D": "double", "F": "foreign", "U": "unknown"}
PLANT_EVERY = 25
GOAL_LEFT = "unread"

# One word a listed book. The latest reading decides; what was wrong and has been changed since is "corrected", not "wrong" for ever.
ORDER = {"verified": "two readers, two independent sources", "checked": "two readers, one source", "read": "one reader, nothing wrong seen",
         "corrected": "a fault was found, the book was changed since; not read again", "wrong": "a fault was found, nothing done yet",
         "unsure": "readers disagree or could not tell", GOAL_LEFT: "nobody has looked"}
LEVELS = """
CREATE TEMP TABLE said ON COMMIT DROP AS          -- every reading: when, what it said, how deep it was, when the fault was first named
SELECT work_id, checked_at AS at, CASE WHEN outcome IN ('verified', 'checked_one_source') THEN 'ok' WHEN outcome IN ('fix', 'not_this_author') THEN 'wrong' ELSE 'unsure' END AS v,
       CASE outcome WHEN 'verified' THEN 3 ELSE 2 END AS deep, checked_at AS since FROM ref.work_round
UNION ALL SELECT work_id, max(checked_at), CASE WHEN bool_or(verdict = 'wrong') THEN 'wrong' WHEN bool_or(verdict = 'unknown') THEN 'unsure' ELSE 'ok' END,
       CASE WHEN count(DISTINCT reader) > 1 THEN 2 ELSE 1 END, min(checked_at) FROM ref.book_check WHERE revoked_at IS NULL AND tag LIKE 'books:%' GROUP BY work_id, tag
UNION ALL SELECT b.work_id, b.checked_at, CASE b.verdict WHEN 'unknown' THEN 'unsure' ELSE b.verdict END, 1,
       coalesce(w.first, b.checked_at) FROM ref.book_check b LEFT JOIN (SELECT work_id, min(checked_at) AS first FROM ref.book_check WHERE tag LIKE 'wide:%' GROUP BY 1) w USING (work_id)
       WHERE b.revoked_at IS NULL AND b.tag NOT LIKE 'books:%'
UNION ALL SELECT DISTINCT e.work_id, timestamptz '2026-12-01', 'ok', 1, timestamptz '2026-12-01' FROM raw.record r       -- read before it was loaded
       JOIN core.record_link l ON l.source = r.source AND l.source_id = r.source_id JOIN core.edition e ON e.id = l.edition_id
       WHERE r.source = 'purok' AND r.data->>'tag' ~ '^purok:ol-(pop|low|zero)-' AND NOT r.data ? 'retired';
UPDATE said s SET work_id = r.new_id FROM catalog.redirect r WHERE r.old_id = s.work_id;
CREATE TEMP TABLE mended ON COMMIT DROP AS        -- when a book was last corrected
SELECT coalesce(r.new_id, x.id) AS work_id, max(x.at) AS at FROM (
  SELECT entity_id AS id, at FROM catalog.curation_action WHERE revoked_at IS NULL AND entity_type = 'work' AND action NOT IN ('audited_ok', 'work_wikidata', 'set_series', 'set_series_pos')
  UNION ALL SELECT object_id, at FROM catalog.curation_action WHERE revoked_at IS NULL AND action = 'merge_work'
  UNION ALL SELECT e.work_id, p.created_at FROM clean.patch p JOIN core.record_link l USING (source, source_id) JOIN core.edition e ON e.id = l.edition_id
            WHERE p.revoked_at IS NULL AND p.tag <> 'ai:bn-titles'
  UNION ALL SELECT coalesce(e.work_id, (d.r->>'merged_into')::uuid, CASE WHEN c.tbl IN ('fixed_value', 'contents') THEN coalesce(d.r->>'thing_id', d.r->>'work_id')::uuid END), s.at
            FROM desk.change_set s JOIN desk.change c ON c.set_id = s.id CROSS JOIN LATERAL (SELECT coalesce(c.after, c.before) AS r) d
            LEFT JOIN core.record_link l ON c.tbl IN ('credit', 'record_link', 'patch') AND l.source = d.r->>'source' AND l.source_id = d.r->>'source_id' LEFT JOIN core.edition e ON e.id = l.edition_id
            WHERE s.action <> 'import' AND s.undoes IS NULL AND NOT EXISTS (SELECT 1 FROM desk.change_set u WHERE u.undoes = s.id)) x
LEFT JOIN catalog.redirect r ON r.old_id = x.id WHERE x.id IS NOT NULL GROUP BY 1;
CREATE TEMP TABLE lvl ON COMMIT DROP AS
WITH last AS (SELECT DISTINCT ON (work_id) * FROM said ORDER BY work_id, at DESC, deep DESC),
     best AS (SELECT work_id, max(deep) AS deep FROM said WHERE v = 'ok' GROUP BY 1)
SELECT w.id, coalesce(w.orig_lang = 'bn', false) AS bn, coalesce(b.popularity, 0) AS pop,
  CASE WHEN l.v IS NULL THEN 'unread' WHEN l.v = 'unsure' THEN 'unsure' WHEN l.v = 'wrong' THEN CASE WHEN m.at >= l.since THEN 'corrected' ELSE 'wrong' END
       WHEN t.deep = 3 OR v.work_id IS NOT NULL THEN 'verified' WHEN t.deep = 2 THEN 'checked' ELSE 'read' END AS level
FROM catalog.work w LEFT JOIN serving.book_search b ON b.work_id = w.id LEFT JOIN last l ON l.work_id = w.id LEFT JOIN best t ON t.work_id = w.id
LEFT JOIN mended m ON m.work_id = w.id LEFT JOIN ref.book_verified v ON v.work_id = w.id
WHERE w.visibility = 'listed';
CREATE INDEX ON lvl (id); ANALYZE lvl"""


def connect_():
    from .db import connect
    conn = connect()
    conn.execute((Path(__file__).parent.parent / "sql" / "024_ref_progress.sql").read_text(encoding="utf-8"))
    conn.execute("DELETE FROM ref.work_claim WHERE claimed_at < now() - interval '7 days'")
    conn.commit()
    conn.execute("SET jit = off")
    conn.execute("SET max_parallel_workers_per_gather = 0")   # the container's small /dev/shm
    return conn


def pace(history: list[dict], left: int, today: date) -> str:
    """'3,000 read since 2026-12-01', from the oldest row of the last 14 days. No forecast: it depends on the tokens there are."""
    old = [h for h in history if 0 < (today - date.fromisoformat(h["day"])).days <= 14]
    if not old:
        return "no earlier count to compare with"
    first = min(old, key=lambda h: h["day"])
    return f"{first['left'] - left:,} fewer unread than on {first['day']}"


# (what, how many) of the questions nobody has answered
WAITING = {
    "reports by readers and staff": "SELECT count(*) FROM catalog.suggestion WHERE status = 'open'",
    "claims by authors and publishers": "SELECT count(*) FROM catalog.claim WHERE status IN ('open', 'pending')",
    "two pages that may be one book": """SELECT count(*) FROM desk.task t JOIN catalog.work a ON a.id = (t.proposal->>'a')::uuid JOIN catalog.work b ON b.id = (t.proposal->>'b')::uuid
        WHERE t.status = 'open' AND t.kind = 'one book?'""",
    "names that may be one person or publisher, or two in one": "SELECT count(*) FROM catalog.review_queue WHERE status = 'open' AND kind IN ('person_dup', 'person_link', 'person_split', 'person_wikidata', 'publisher_dup', 'publisher_link')",
    "a translator who may stand as author": "SELECT count(*) FROM catalog.review_queue WHERE status = 'open' AND kind = 'translator_author'",
    "spellings of names and titles": "SELECT count(*) FROM catalog.review_queue WHERE status = 'open' AND kind = 'spelling'",
    "new records whose place is not clear": "SELECT count(*) FROM desk.task WHERE status = 'open' AND kind = 'place a record'",
    "which of two namesakes": "SELECT count(*) FROM desk.task WHERE status = 'open' AND kind = 'which namesake'",
    "numbers and ISBNs on two things": """SELECT (SELECT count(*) FROM desk.task WHERE status = 'open' AND kind = 'same number')
        + (SELECT count(*) FROM catalog.review_queue WHERE status = 'open' AND kind = 'isbn_conflict')""",
    "foreign works a reader was unsure to take in": "SELECT count(*) FROM ref.ol_work WHERE status = 'unsure'",
}
AUTHORS = """
WITH a AS (SELECT DISTINCT c.person_id AS p, e.work_id FROM catalog.contribution c JOIN catalog.edition e ON e.id = c.edition_id WHERE c.role = 'author'),
     r AS (SELECT DISTINCT coalesce(d.new_id, x.person_id) AS p FROM ref.author_round x LEFT JOIN catalog.redirect d ON d.old_id = x.person_id)
SELECT CASE WHEN r.p IS NOT NULL THEN 'checked' WHEN bool_or(l.level IN ('wrong', 'unsure')) THEN 'open' WHEN bool_or(l.level = 'unread') THEN 'unread' ELSE 'read' END AS s, a.p, count(*) AS n
FROM a JOIN lvl l ON l.id = a.work_id LEFT JOIN r ON r.p = a.p GROUP BY a.p, r.p"""


def table(head: list[str], rows: list[tuple]) -> list[str]:
    """Reads well as plain text too: a terminal shows it as it stands."""
    cells = [head, *[[f"{c:,}" if isinstance(c, int) else str(c) for c in r] for r in rows]]
    wide = [max(len(r[i]) for r in cells) for i in range(len(head))]
    right = [all(isinstance(r[i], int) or str(r[i]).endswith("%") or r[i] == "-" for r in rows) for i in range(len(head))]
    out = ["| " + " | ".join(c.rjust(w) if k else c.ljust(w) for c, w, k in zip(r, wide, right)) + " |" for r in cells]
    return [out[0], "|" + "|".join("-" * (w + 1) + (":" if k else "-") for w, k in zip(wide, right)) + "|", *out[1:]]


pct = lambda a, b: f"{100 * a / b:.1f}%" if b else "-"


# What the catalog takes in, in this order (D-095). A language nobody has named yet stands apart, it is not guessed.
KINDS = {1: "Bangla original", 2: "foreign book, has a Bangla translation", 3: "English original", 4: "other language, read in English",
         5: "language of the original not known, Bangla edition", 6: "not placed: a language is missing"}
KIND = r"""
CREATE TEMP TABLE kind ON COMMIT DROP AS
SELECT w.id, CASE WHEN w.orig_lang = 'bn' THEN 1 WHEN w.orig_lang IS NOT NULL AND 'bn' = ANY(e.l) THEN 2 WHEN w.orig_lang = 'en' THEN 3
  WHEN w.orig_lang IS NOT NULL AND 'en' = ANY(e.l) THEN 4 WHEN w.orig_lang IS NULL AND 'bn' = ANY(e.l) THEN 5 ELSE 6 END AS k
FROM catalog.work w JOIN (SELECT work_id, array_agg(DISTINCT lang) AS l FROM catalog.edition GROUP BY 1) e ON e.work_id = w.id WHERE w.visibility = 'listed';
CREATE TEMP TABLE pic ON COMMIT DROP AS       -- one row a listed book with a picture; own: a copy of ours
SELECT e.work_id AS id, bool_or(c.file IS NOT NULL) AS own, array_agg(DISTINCT CASE WHEN c.url ~ 'rokomari' THEN 'Rokomari' WHEN c.url ~ 'openlibrary|archive\.org' THEN 'Open Library'
  WHEN c.url ~ 'wikimedia|wikipedia' THEN 'Wikimedia' ELSE 'publishers'' own sites and others' END) AS places
FROM catalog.cover c JOIN catalog.edition e ON e.id = c.edition_id JOIN catalog.work w ON w.id = e.work_id AND w.visibility = 'listed' GROUP BY 1"""

# Whose word a record is. What we added ourselves (purok) stands under the place it was read from.
SOURCES = """
CREATE TEMP TABLE src ON COMMIT DROP AS
SELECT l.edition_id, l.source, CASE l.source WHEN 'rokomari' THEN 'Rokomari' WHEN 'nanl' THEN 'National Library, ISBN registry (nanl)' WHEN 'ol_edition' THEN 'Open Library'
  ELSE CASE WHEN t.tag ~ '^purok:(sites|in-sites|kathaprokash)' THEN 'publishers'' own sites (purok)' WHEN t.tag ~ '^purok:ol-' THEN 'Open Library (purok)' WHEN t.tag ~ '^purok:intl' THEN 'Wikidata, popular foreign books (purok)'
    WHEN t.tag ~ '^purok:wiki' THEN 'Wikipedia, Wikisource (purok)' WHEN t.tag ~ '^purok:dli' THEN 'Digital Library of India (purok)' ELSE 'found while checking, other lists (purok)' END END AS place
FROM core.record_link l LEFT JOIN LATERAL (SELECT r.data->>'tag' AS tag FROM raw.record r WHERE l.source = 'purok' AND r.source = 'purok' AND r.source_id = l.source_id) t ON true"""


def priority(conn) -> list[str]:
    rows = conn.execute("""SELECT k.k, count(*)::int, count(*) FILTER (WHERE l.pop >= 2)::int, count(*) FILTER (WHERE l.level IN ('verified', 'checked'))::int,
            count(*) FILTER (WHERE l.level = 'read')::int, count(*) FILTER (WHERE l.level = 'corrected')::int, count(*) FILTER (WHERE l.level IN ('wrong', 'unsure'))::int, count(p.id)::int
        FROM kind k JOIN lvl l USING (id) LEFT JOIN pic p USING (id) GROUP BY 1 ORDER BY 1""").fetchall()
    total = sum(r[1] for r in rows)
    return ["## The books by priority (D-095)", ""] + table(
        ["", "Kind", "Books", "Share", "Most read", "Verified or checked", "Read", "Corrected", "Wrong or unsure", "With a cover"],
        [(str(k) if k <= 4 else "", KINDS[k], n, pct(n, total), top, pct(v, n), pct(rd, n), pct(co, n), pct(bad, n), pct(c, n)) for k, n, top, v, rd, co, bad, c in rows]) + [
        "", "Shares after the first are of the books of that kind."]


def sources(conn) -> list[str]:
    conn.execute(SOURCES)
    conn.execute("CREATE TEMP TABLE bs ON COMMIT DROP AS SELECT DISTINCT e.work_id AS id, s.place, split_part(s.place, ' (purok)', 1) AS who FROM src s JOIN catalog.edition e ON e.id = s.edition_id JOIN lvl l ON l.id = e.work_id")
    conn.execute("CREATE TEMP TABLE many ON COMMIT DROP AS SELECT id, count(DISTINCT who) AS n FROM bs GROUP BY 1")
    rows = conn.execute("""SELECT p.place, p.n::int, p.held::int, coalesce(b.n, 0)::int, coalesce(b.alone, 0)::int FROM
          (SELECT s.place, count(*) AS n, count(*) FILTER (WHERE t.status = 'withheld' OR s.edition_id IS NULL) AS held FROM src s LEFT JOIN core.thing t ON t.id = s.edition_id GROUP BY 1) p
          LEFT JOIN (SELECT place, count(*) AS n, count(*) FILTER (WHERE m.n = 1) AS alone FROM bs JOIN many m USING (id) GROUP BY 1) b USING (place) ORDER BY 2 DESC""").fetchall()
    n = dict(conn.execute("SELECT least(n, 4), count(*) FROM many GROUP BY 1").fetchall())
    ol = conn.execute("SELECT status, count(*) FROM ref.ol_work GROUP BY 1 ORDER BY 2 DESC").fetchall()
    raw = conn.execute("""SELECT source, count(*), max(fetched_at)::date FROM raw.record
        WHERE source IN ('rokomari', 'nanl', 'ol_edition', 'purok') OR source LIKE 'site_%%_book' GROUP BY 1 ORDER BY 2 DESC""").fetchall()
    shops = [r for r in raw if r[0].startswith("site_")]
    out = ["## Where the books come from", ""] + table(["Source", "Records", "Of them without a page", "Listed books", "Only this source"], rows)
    out += ["", "A book from two sources is counted at both. `purok`: records we added ourselves, under the place they were read from.", ""]
    out += table(["How many sources name the book", "Listed books", "Share"], [("4 or more" if k == 4 else str(k), c, pct(c, sum(n.values()))) for k, c in sorted(n.items())])
    out += ["", "Open Library works looked at one by one: " + ", ".join(f"{k.replace('_', ' ')} {c:,}" for k, c in ol) + ".", ""]
    out += table(["Taken from", "Records", "Last"], [(s, k, str(d)) for s, k, d in raw if not s.startswith("site_")] + [(f"{len(shops)} publishers' sites", sum(r[1] for r in shops), str(max(r[2] for r in shops)))] if shops else [])
    return out + ["", "The publishers' sites, by records: " + ", ".join(f"{s[5:-5]} {k:,}" for s, k, _ in shops) + "."]


def covers(conn) -> list[str]:
    rows = conn.execute("""SELECT k.k, count(*)::int, count(*) FILTER (WHERE p.own)::int, count(*) FILTER (WHERE NOT p.own)::int, count(*) FILTER (WHERE p.id IS NULL)::int,
        count(*) FILTER (WHERE p.id IS NULL AND l.pop >= 2)::int FROM kind k JOIN lvl l USING (id) LEFT JOIN pic p USING (id) GROUP BY 1 ORDER BY 1""").fetchall()
    line = lambda name, r: (name, r[0], r[1], r[2], r[3], pct(r[3], r[0]), r[4])
    out = ["## Covers of the listed books", ""] + table(["Kind", "Books", "Our own copy", "Only the source's picture", "None", "Share without", "Most read, none"],
        [line(KINDS[r[0]], r[1:]) for r in rows] + [line("all", [sum(r[i] for r in rows) for i in range(1, 6)])])
    out += ["", "None: the page shows a cover we draw. Only the source's picture: shown from their address, gone when they take it away.", ""]
    out += table(["Picture from", "Books", "With our own copy"], conn.execute("SELECT x, count(*)::int, count(*) FILTER (WHERE own)::int FROM pic, unnest(places) x GROUP BY 1 ORDER BY 2 DESC").fetchall())
    files = conn.execute("SELECT status, count(*) FROM clean.cover_file GROUP BY 1 ORDER BY 2 DESC").fetchall()
    return out + ["", "Pictures asked for so far: " + ", ".join(f"{s} {k:,}" for s, k in files) + ". Placeholder: the source had only a grey \"no picture\"."]


def state(which: str, write: Path | None) -> None:
    conn, today = connect_(), date.today()
    conn.execute(LEVELS)
    conn.execute(KIND)
    reports = {"overview": lambda c: overview(c, today, write), "priority": priority, "sources": sources, "covers": covers}
    text = "\n".join(sum(([*f(conn), ""] for k, f in reports.items() if which in ("all", k)), []))
    conn.rollback()
    print(text)
    if write:
        (write / "catalog-state.md").write_text("Written by `python -m boio_catalog.progress all --write`. Do not edit: change the registers. Plan: docs/catalog/work-plan.md.\n\n" + text, encoding="utf-8", newline="\n")


def overview(conn, today: date, write: Path | None) -> list[str]:
    all_ = lambda q: conn.execute(q).fetchall()
    one = lambda q: conn.execute(q).fetchone()
    n = {r[0]: r[1:] for r in all_("SELECT level, count(*), count(*) FILTER (WHERE bn), count(*) FILTER (WHERE pop >= 2) FROM lvl GROUP BY 1")}
    total = [sum(r[i] for r in n.values()) for i in range(3)]
    left, get = n.get(GOAL_LEFT, (0, 0, 0))[0], lambda k: n.get(k, (0, 0, 0))
    shown = dict(all_("SELECT visibility, count(*) FROM catalog.work GROUP BY 1"))
    core = {(k, s): c for k, s, c in all_("SELECT kind, status, count(*) FROM core.thing GROUP BY 1, 2")}
    off = one("SELECT count(*) FROM core.thing WHERE kind = 'work' AND status = 'withheld' AND reason LIKE 'left out: %%'")[0]
    foreign, unknown = one("SELECT count(*) FILTER (WHERE orig_lang <> 'bn'), count(*) FILTER (WHERE orig_lang IS NULL) FROM catalog.work WHERE visibility = 'listed'")
    conn.execute(f"CREATE TEMP TABLE au ON COMMIT DROP AS {AUTHORS}")
    au = dict(all_("SELECT s, count(*) FROM au GROUP BY 1"))
    writers = sum(au.values())
    big = dict(all_("SELECT s, count(*) FROM au WHERE n >= 10 GROUP BY 1"))
    roles = dict(all_("SELECT c.role, count(DISTINCT c.person_id) FROM catalog.contribution c JOIN catalog.edition e ON e.id = c.edition_id JOIN lvl l ON l.id = e.work_id GROUP BY 1"))
    bio, born = one("SELECT count(*) FILTER (WHERE bio_bn IS NOT NULL OR bio_en IS NOT NULL), count(*) FILTER (WHERE born IS NOT NULL OR died IS NOT NULL) FROM catalog.person p WHERE EXISTS (SELECT 1 FROM au WHERE au.p = p.id)")
    pub = {r[0]: r[1:] for r in all_("SELECT visibility, count(*), count(*) FILTER (WHERE listed_works >= 10) FROM catalog.publisher GROUP BY 1")}
    joined = one("SELECT count(*) FROM catalog.curation_action WHERE action IN ('same_publisher', 'hide') AND entity_type = 'publisher' AND revoked_at IS NULL")[0]
    waits = {k: c for k, q in WAITING.items() if (c := one(q)[0])}
    lack = one("""SELECT count(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM catalog.cover c JOIN catalog.edition e ON e.id = c.edition_id WHERE e.work_id = w.id)),
        count(*) FILTER (WHERE w.description IS NULL AND w.description_en IS NULL), count(*) FILTER (WHERE w.first_year IS NULL), count(*) FILTER (WHERE w.orig_lang IS NULL)
        FROM catalog.work w WHERE w.visibility = 'listed'""")
    sets, undone, last = one("SELECT count(*) FILTER (WHERE undoes IS NULL AND action <> 'import'), count(undoes), max(at)::date FROM desk.change_set WHERE at > now() - interval '7 days' AND who <> 'core_check'")
    app = one("""SELECT (SELECT count(*) FROM catalog.override o WHERE NOT EXISTS (SELECT 1 FROM desk.intake d WHERE d.src = 'override' AND d.id = o.id))
        + (SELECT count(*) FROM catalog.decision o WHERE revoked_at IS NULL AND NOT EXISTS (SELECT 1 FROM desk.intake d WHERE d.src = 'decision' AND d.id = o.id))""")[0]
    new = one("SELECT count(*) FROM clean.record r WHERE NOT EXISTS (SELECT 1 FROM core.record_link l WHERE l.source = r.source AND l.source_id = r.source_id)")[0]
    claims = all_("SELECT round, count(*), min(claimed_at)::date FROM ref.work_claim GROUP BY 1")

    out = [f"# The catalog at a glance ({today})", "", "## Books", ""]
    out += table(["Where", "Books", "Meaning"], [
        ("listed", shown.get("listed", 0), f"shown everywhere: {total[1]:,} first written in Bangla, {foreign:,} from another language, {unknown:,} language not known"),
        ("unlisted", shown.get("unlisted", 0), "has a page, found by its title or ISBN only: textbooks, magazine issues, box sets"),
        ("hidden", shown.get("hidden", 0), "nobody sees it"),
        ("held back", core.get(("work", "withheld"), 0) - off, "no page: one shop is the only one who says it exists"),
        ("left out", off, "no page: school books, coaching centres' books, registers and calendars"),
        ("joined", core.get(("work", "merged"), 0), "doubles, now part of another book")])
    out += ["", "## How sure we are of the listed books", ""]
    out += table(["Level", "Books", "Share", "Of the most read", "Meaning"], [(k, get(k)[0], pct(get(k)[0], total[0]), pct(get(k)[2], total[2]), m) for k, m in ORDER.items()])
    out += ["", f'"Most read": {total[2]:,} books with a popularity of 2 or more.', "", "## Authors", ""]
    out += table(["Level", "Authors", "With 10+ books", "Meaning"], [(k, au.get(s, 0), big.get(s, 0), m) for k, s, m in (
        ("checked", "checked", "the whole page read by two readers, who the person is and whose each book is"), ("read", "read", "every book read, nothing open"),
        ("something open", "open", "a book of theirs is wrong or unsure"), ("unread", "unread", "a book of theirs nobody has looked at"))])
    out += ["", f"{writers:,} authors of listed books; {bio:,} have a short text about them, {born:,} a year of birth or death. Also {roles.get('translator', 0):,} translators, {roles.get('editor', 0):,} editors, "
            f"{roles.get('narrator', 0):,} narrators (some are authors too).", "", "## Publishers", ""]
    out += table(["Where", "Publishers", "With 10+ books", "Meaning"], [(k, *pub.get(k, (0, 0)), m) for k, m in (
        ("listed", "in the list of publishers"), ("unlisted", "a page, not in the list: few books, or little known abroad"), ("hidden", "printers, and names that are no publisher"))])
    out += ["", f"No level for publishers: nobody has read them one by one. {joined:,} corrections by readers so far (names joined, wrong ones hidden).", "", "## Waiting for an answer", ""]
    out += table(["Question", "Open"], list(waits.items())) if waits else ["Nothing."]
    out += ["", "## Missing on listed books", ""]
    out += table(["What", "Books", "Share"], [(k, c, pct(c, total[0])) for k, c in zip(("a cover", "a text about it", "the year it first came out", "the original language"), lack)])
    out += ["", "## Work", "", f"- Last 7 days: {sets:,} corrections, {undone:,} undone" + (f", the last on {last}." if last else "."),
            "- In hand: " + (", ".join(f"{r} ({k:,} books, since {d})" for r, k, d in claims) or "nothing") + ".",
            f"- Not taken in yet: {app:,} edits from the app (`desk intake`), {new:,} new records (`core_import place`).",
            "- Next, in this order: " + "; ".join(x for x in (
                sum(waits.values()) and f"answer {sum(waits.values()):,} questions", get("wrong")[0] and f"mend {get('wrong')[0]:,} known faults",
                left and f"read {left:,} unread books", get("unsure")[0] and f"settle {get('unsure')[0]:,} unsure ones with a source", "then authors in full, most read first") if x) + "."]
    hist = write / "history.jsonl" if write else None
    past = [json.loads(x) for x in hist.read_text(encoding="utf-8").splitlines()] if hist and hist.exists() else []
    if past:
        out.append(f"- Unread: {pace(past, left, today)}.")
    if hist:
        past = [h for h in past if h["day"] != str(today)] + [{"day": str(today), "left": left, "listed": total[0], **{k: get(k)[0] for k in ORDER}, "faults": get("wrong")[0], "no_cover": lack[0]}]
        hist.write_text("".join(json.dumps(h) + "\n" for h in past), encoding="utf-8", newline="\n")
    return out


def books(level: str, n: int) -> None:
    if level not in ORDER:
        raise SystemExit("levels: " + ", ".join(ORDER))
    conn = connect_()
    conn.execute(LEVELS)
    for i, t, pop, said in conn.execute("""SELECT l.id::text, w.title, l.pop, (SELECT json_agg(x) FROM (
              SELECT b.tag AS round, b.verdict, b.issues AS said FROM ref.book_check b WHERE b.work_id = l.id AND b.revoked_at IS NULL AND b.verdict <> 'ok'
              UNION ALL SELECT r.round, r.outcome, jsonb_build_array(r.a, r.b) FROM ref.work_round r WHERE r.work_id = l.id) x)
            FROM lvl l JOIN catalog.work w ON w.id = l.id WHERE l.level = %s ORDER BY l.pop DESC, l.id LIMIT %s""", (level, n)):
        print(json.dumps({"id": i, "title": t, "read": float(pop), "said": said}, ensure_ascii=False))
    conn.rollback()


WRITERS = """
CREATE TEMP TABLE todo ON COMMIT DROP AS
SELECT l.id, l.pop, l.bn, l.level, a.p FROM lvl l
LEFT JOIN (SELECT DISTINCT ON (e.work_id) e.work_id, c.person_id p FROM catalog.edition e JOIN catalog.contribution c ON c.edition_id = e.id AND c.role = 'author'
           ORDER BY 1, c.position) a ON a.work_id = l.id
WHERE NOT EXISTS (SELECT 1 FROM ref.work_claim k WHERE k.work_id = l.id)"""


def next_deep(n: int) -> None:
    conn = connect_()
    conn.execute(LEVELS)
    conn.execute(WRITERS)
    for r in conn.execute("""SELECT t.p, sum(CASE WHEN bn THEN 2 ELSE 1 END * pop)::int, count(*), count(*) FILTER (WHERE level = 'wrong'), coalesce(p.name_bn, p.name_rom)
            FROM todo t JOIN catalog.person p ON p.id = t.p
            WHERE level IN ('unread', 'read', 'corrected', 'wrong', 'unsure') AND NOT EXISTS (SELECT 1 FROM ref.author_round a WHERE a.person_id = t.p)
            GROUP BY 1, 5 HAVING count(*) >= 20 OR count(*) FILTER (WHERE level = 'wrong') >= 3 ORDER BY 4 DESC, 2 DESC LIMIT %s""", (n,)):
        print("|".join(str(x) for x in r))
    conn.rollback()


def line(c: dict) -> str:
    """number, title [original], people, publishers and years, kind of source."""
    title = c["title"] + (f" [{c['orig']}]" if c["orig"] and c["orig"] != c["title"] else "")
    return "\t".join([str(c["n"]), title, "; ".join(c["people"]) or "-", "; ".join(c["prints"][:3]) or "-", "+".join(c["src"]) or "-"])


def deal(out: Path, books: int, parts: int, most: int = 0, at_random: bool = False) -> None:
    """Most read writers first; `most` leaves out writers with more unread books than that."""
    if (out / "cards.jsonl").exists():
        raise SystemExit(f"{out} is dealt already")
    conn, rnd = connect_(), random.Random(7)
    conn.execute(LEVELS)
    conn.execute(WRITERS)
    ids = [r[0] for r in conn.execute("""
        WITH a AS (SELECT p, sum(CASE WHEN bn THEN 2 ELSE 1 END * pop) weight, count(*) n FROM todo WHERE level = 'unread' AND p IS NOT NULL GROUP BY 1)
        SELECT t.id::text FROM todo t LEFT JOIN a USING (p) WHERE t.level = 'unread' AND (%s = 0 OR coalesce(a.n, 0) <= %s)
        ORDER BY CASE WHEN %s THEN md5(coalesce(t.p, t.id)::text) END, a.weight DESC NULLS LAST, t.p, t.id LIMIT %s""", (most, most, at_random, books))]
    spare = [r[0] for r in conn.execute("SELECT id::text FROM todo WHERE level = 'verified' AND bn AND pop >= 3 AND p IS NOT NULL ORDER BY md5(id::text || %s) LIMIT %s",
                                        (out.name, max(1, books // PLANT_EVERY)))]
    cards = cards_of(conn, ids + spare)
    plants, real = [cards[i] for i in spare if i in cards], [cards[i] for i in ids if i in cards]
    if not real:
        raise SystemExit("nothing left to deal")
    groups = defaultdict(list)
    for k, c in enumerate(real):
        groups[(c["pid"], c["who"], 0 if c["pid"] else k // 100)].append(c)   # books that name no writer are no one page
    big = [g for g in groups if g[0] and len(groups[g]) >= 3]
    for p in plants:   # a well-known writer's book under somebody else's name: did the reader look?
        g = rnd.choice(big or list(groups))
        if g[1] in p["people"]:
            continue
        groups[g].insert(rnd.randrange(len(groups[g]) + 1), {**p, "people": [g[1] or "-"], "plant": p["who"]})
    heaps, size = [[] for _ in range(parts)], [0] * parts
    for g in sorted(groups, key=lambda g: -len(groups[g])):
        i = size.index(min(size))
        heaps[i].append(g)
        size[i] += len(groups[g])
    out.mkdir(parents=True, exist_ok=True)
    n, rows = 0, []
    for i, heap in enumerate(heaps, 1):
        text, last = [], None
        for g in heap:
            head = f"@ {g[1]}" if g[1] and len(groups[g]) > 1 else "@ one book each: the writer stands in the line" if g[1] else "@ no writer named: say W and the name when you know it"
            if head != last:
                text.append(head)
            last = head
            for c in groups[g]:
                n += 1
                c = {**c, "n": n, "part": i}
                rows.append(c)
                text.append(line(c))
        (out / f"r{i}").mkdir(exist_ok=True)
        (out / f"r{i}" / "cards.txt").write_text("\n".join(text) + "\n", encoding="utf-8", newline="\n")
    (out / "cards.jsonl").write_text("".join(json.dumps(c, ensure_ascii=False) + "\n" for c in rows), encoding="utf-8", newline="\n")
    with conn.cursor() as cur:
        cur.executemany("INSERT INTO ref.work_claim (work_id, round) VALUES (%s, %s) ON CONFLICT DO NOTHING", [(c["id"], out.name) for c in rows if "plant" not in c])
    conn.commit()
    print(f"{len(rows)} lines ({sum('plant' in c for c in rows)} planted), {len(groups)} writers, lines a part {size}")


def cards_of(conn, ids: list[str]) -> dict[str, dict]:
    cards = {i: {"id": i, "title": t, "orig": o, "people": [], "prints": [], "src": [], "pid": None, "who": None}
             for i, t, o in conn.execute("SELECT id::text, title, orig_title FROM catalog.work WHERE id = ANY(%s::uuid[])", (ids,))}
    for w, p, name, role in conn.execute("""
            SELECT e.work_id::text, p.id::text, coalesce(p.name_bn, p.name_rom), c.role FROM catalog.edition e JOIN catalog.contribution c ON c.edition_id = e.id
            JOIN catalog.person p ON p.id = c.person_id WHERE e.work_id = ANY(%s::uuid[]) AND c.role <> 'narrator' ORDER BY (c.role <> 'author'), c.position""", (ids,)):
        who = name if role == "author" else f"{name} ({role})"
        if who not in cards[w]["people"]:
            cards[w]["people"].append(who)
        if role == "author" and not cards[w]["pid"]:
            cards[w].update(pid=p, who=name)
    for w, name, year in conn.execute("""SELECT e.work_id::text, coalesce(p.name_bn, p.name_en), min(e.pub_year) FROM catalog.edition e LEFT JOIN catalog.publisher p ON p.id = e.publisher_id
            WHERE e.work_id = ANY(%s::uuid[]) AND coalesce(e.format, '') NOT IN ('ebook', 'audiobook') GROUP BY 1, 2 ORDER BY 3 NULLS LAST""", (ids,)):
        if name or year:
            cards[w]["prints"].append(" ".join(str(x) for x in (name, year) if x))
    kinds = {"rokomari_id": "shop", "nanl": "registry", "ol_edition": "library", "purok": "own"}
    for w, s in conn.execute("""SELECT DISTINCT e.work_id::text, i.scheme FROM catalog.edition e JOIN catalog.identifier i ON i.entity_id = e.id
            WHERE e.work_id = ANY(%s::uuid[]) AND i.scheme = ANY(%s) ORDER BY 1, 2""", (ids, list(kinds))):
        cards[w]["src"].append(kinds[s])
    return cards


def answers(out: Path) -> tuple[list[dict], dict[int, list[tuple]], list[str]]:
    cards = [json.loads(x) for x in (out / "cards.jsonl").read_text(encoding="utf-8").splitlines()]
    part, said, bad = {c["n"]: c["part"] for c in cards}, defaultdict(list), []
    for i in sorted(set(part.values())):
        f = out / f"r{i}" / "out.tsv"
        if not f.exists() or not re.search(r"^END\s*$", f.read_text(encoding="utf-8"), re.M):
            bad.append(f"r{i}: no out.tsv that ends with END")
            continue
        for x in f.read_text(encoding="utf-8").splitlines():
            z = [y.strip() for y in x.split("\t")]
            if x.strip() in ("", "END"):
                continue
            if len(z) < 3 or not z[0].isdigit() or z[1] not in CODES or part.get(int(z[0])) != i:
                bad.append(f"r{i}: {x[:80]}")
            else:
                said[int(z[0])].append((z[1], " ".join(z[2:])))
    return cards, said, bad


def collect(out: Path) -> bool:
    cards, said, bad = answers(out)
    for b in bad[:20]:
        print("PROBLEM", b)
    real = [c for c in cards if "plant" not in c]
    for i in sorted({c["part"] for c in cards}):
        p = [c for c in cards if c["part"] == i and "plant" in c]
        print(f"r{i}: planted books noticed {sum(any(k in 'WU' for k, _ in said[c['n']]) for c in p)} of {len(p)}")
    n = Counter(k for c in real for k in {k for k, _ in said[c["n"]]})
    print(f"{len(real)} books, nothing seen {sum(not said[c['n']] for c in real)}; " + ", ".join(f"{CODES[k]} {v}" for k, v in n.most_common()))
    (out / "found.tsv").write_text("".join(f"{c['id']}\t{c['title']}\t{'; '.join(c['people'])}\t{k}\t{v}\n" for c in real for k, v in said[c["n"]]), encoding="utf-8", newline="\n")
    return not bad


def record(out: Path) -> None:
    if not collect(out):
        raise SystemExit("not recorded: the answers have problems")
    cards, said, _ = answers(out)
    conn, tag, rows = connect_(), f"wide:{out.name}", []
    for c in cards:
        if "plant" in c:
            continue
        a = said[c["n"]]
        verdict = "ok" if not a else "unknown" if all(k == "U" for k, _ in a) else "wrong"
        seen = "w:" + hashlib.md5(json.dumps([c["title"], c["orig"], c["people"], c["prints"]], ensure_ascii=False).encode()).hexdigest()   # never equal to ref.book.seen
        rows.append((c["id"], f"ai:{tag}:r{c['part']}", seen, verdict, json.dumps([{"prop": CODES[k], "problem": v} for k, v in a], ensure_ascii=False), tag))
    with conn.cursor() as cur:
        cur.executemany("INSERT INTO ref.book_check (work_id, reader, seen, verdict, issues, tag) VALUES (%s, %s, %s, %s, %s, %s) ON CONFLICT (work_id, reader, seen) DO NOTHING", rows)
    conn.execute("DELETE FROM ref.work_claim WHERE round = %s", (out.name,))
    conn.commit()
    print(f"recorded {len(rows)}: {dict(Counter(r[3] for r in rows))}")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cmd", nargs="?", default="overview", choices=("overview", "priority", "sources", "covers", "all", "list", "next", "deal", "collect", "record", "drop"))
    ap.add_argument("out", nargs="?", type=Path, help="a folder; list: a level")
    ap.add_argument("--write", type=Path)
    ap.add_argument("--n", type=int, default=50)
    ap.add_argument("--books", type=int, default=400)
    ap.add_argument("--parts", type=int, default=1)
    ap.add_argument("--most", type=int, default=0, help="deal: only writers with at most so many unread books (0: all)")
    ap.add_argument("--random", action="store_true", help="deal: not by priority, for a trial or an estimate")
    a = ap.parse_args()
    if a.write and a.cmd != "all":
        ap.error("--write goes with all: the file holds every report")
    if a.cmd in ("deal", "collect", "record", "drop") and not a.out:
        ap.error(f"{a.cmd} needs a folder")
    if a.cmd == "drop":
        conn = connect_()
        print("claims ended:", conn.execute("DELETE FROM ref.work_claim WHERE round = %s", (a.out.name,)).rowcount)
        conn.commit()
    elif a.cmd == "deal":
        deal(a.out, a.books, a.parts, a.most, a.random)
    else:
        {"list": lambda: books(str(a.out or "wrong"), a.n), "next": lambda: next_deep(a.n), "collect": lambda: collect(a.out), "record": lambda: record(a.out)}.get(a.cmd, lambda: state(a.cmd, a.write))()


if __name__ == "__main__":
    main()
