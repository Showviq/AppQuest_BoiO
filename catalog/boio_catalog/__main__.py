"""python -m boio_catalog <command>   (run from catalog/, see catalog/README.md)"""
from __future__ import annotations

import argparse
import contextlib
import sys
import time

from .db import connect, has_core, migrate, migrate_core, no_core, writing


class Clock:
    """Starts every printed line with the minutes since the command began: which step takes the time."""

    def __init__(self, out):
        self.out, self.t0, self.fresh = out, time.monotonic(), True

    def write(self, text: str) -> int:
        for line in text.splitlines(keepends=True):
            if self.fresh:
                m, sec = divmod(int(time.monotonic() - self.t0), 60)
                self.out.write(f"{m:02d}:{sec:02d} ")
            self.out.write(line)
            self.fresh = line.endswith("\n")
        self.out.flush()
        return len(text)

    def flush(self) -> None:
        self.out.flush()


def main(argv=None) -> None:
    sys.stdout.reconfigure(encoding="utf-8", line_buffering=True)
    p = argparse.ArgumentParser(prog="boio_catalog")
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("migrate", help="create/upgrade schema (search only where there is none: `serving rebuild`)")
    s = sub.add_parser("core", help="changes to the core's own tables and functions (sql/core/0*.sql), safe to run again")
    s.add_argument("what", choices=["migrate"])
    s.add_argument("--dry-run", action="store_true")
    sub.add_parser("session", add_help=False, help="close | status | books: what is worked out from all pages at once (session --help)")
    sub.add_parser("serving", add_help=False, help="rebuild: search made anew after a change to sql/002_serving.sql")
    s = sub.add_parser("nanl-list", help="crawl NANL list pages (resumable)")
    s.add_argument("--pages", type=int, help="stop after N pages")
    s.add_argument("--restart", action="store_true")
    s.add_argument("--rate", type=float, default=3.0, help="max requests/second (adaptive)")
    s = sub.add_parser("nanl-details", help="fetch NANL detail pages for discovered ISBNs (resumable)")
    s.add_argument("--limit", type=int)
    s.add_argument("--rate", type=float, default=3.0, help="max requests/second (adaptive)")
    s = sub.add_parser("nanl-crawl", help="full NANL run: all list pages, then all details")
    s.add_argument("--rate", type=float, default=3.0, help="max requests/second (adaptive)")
    sub.add_parser("rokomari-load", help="load downloaded Rokomari parquet into raw")
    sub.add_parser("rokomari-meta", help="store the Rokomari dataset's lastModified (offer seen_at)")
    sub.add_parser("ol-fetch", help="stream-filter Open Library dumps (large download)")
    sub.add_parser("ol-load", help="load filtered Open Library files into raw")
    s = sub.add_parser("wiki-fetch", help="Wikipedia intros for the most popular works via Wikidata (resumable)")
    s.add_argument("--top", type=int, default=3000, help="top N works by popularity (+ all with 5+ editions)")
    s.add_argument("--limit", type=int, help="stop after N works this run")
    s.add_argument("--quiet", action="store_true", help="progress lines only")
    s = sub.add_parser("wikidata-fetch", help="Wikidata work items + authors for popular / translated works (resumable)")
    s.add_argument("--top", type=int, default=3000, help="top N works by popularity")
    s.add_argument("--cap", type=int, default=5000, help="total works incl. translated / foreign ones")
    s.add_argument("--limit", type=int, help="stop after N works this run")
    s.add_argument("--no-details", action="store_true", help="skip the batch re-fetch of matched items")
    s.add_argument("--decided", action="store_true", help="only the items chosen by decisions (work_wikidata) and not held yet")
    s.add_argument("--quiet", action="store_true", help="progress lines only")
    s = sub.add_parser("wd-authors", help="author spellings in clean.record ↔ Wikidata persons, with evidence (D-046; resumable)")
    s.add_argument("step", choices=["lookup", "fuzzy", "entities", "works", "wiki", "match", "all"])
    s.add_argument("--limit", type=int, help="lookup / wiki: stop after N this run")
    s.add_argument("--apply", action="store_true", help="match: write clean.author_match (default: dry run)")
    s.add_argument("--out", help="match: folder for 30-row sample files")
    sub.add_parser("wiki-lists", help="Bangla Wikipedia list pages of the big series (a few requests)")
    s = sub.add_parser("build", help="rebuild catalog + serving from raw")
    s.add_argument("--accept-moves", metavar="HASH", help="let the moves the gate listed under this hash through (gate.py)")
    g = s.add_mutually_exclusive_group()
    g.add_argument("--rehearse", action="store_true", help="everything up to the gate, nothing live; then --resume")
    g.add_argument("--people", action="store_true", help="only as far as the people: which of them the gate would name; nothing is staged")
    g.add_argument("--resume", action="store_true", help="put the build that waits at the gate live, without building again")
    s = sub.add_parser("series", help="the old series step; refused where a core exists (docs/catalog/series.md)")
    s.add_argument("--dry", action="store_true", help="print counts only, write nothing")
    sub.add_parser("slugs", help="assign URL slugs to works/people/publishers that lack one (close_session.sh runs it)")
    s = sub.add_parser("publishers-export", help="outreach list: top Bangladeshi publishers by share of popular works (CSV, git-ignored)")
    s.add_argument("--top", type=int, default=150)
    s.add_argument("--popular", type=int, default=5000, help="how many of the most popular listed works count")
    s = sub.add_parser("search", help="try a search")
    s.add_argument("q")
    s.add_argument("--limit", type=int, default=10)
    sub.add_parser("stats", help="row counts per layer")
    s = sub.add_parser("review", help="list open review items")
    s.add_argument("--limit", type=int, default=20)
    s = sub.add_parser("curate", add_help=False, help="AI curation tools, JSON in/out (curate --help)")
    s.add_argument("rest", nargs=argparse.REMAINDER)
    s = sub.add_parser("enrich", add_help=False, help="author profiles + Boi-O summaries (enrich --help)")
    s.add_argument("rest", nargs=argparse.REMAINDER)
    s = sub.add_parser("pieces", add_help=False, help="notable poems / stories / essays with their own page (pieces --help)")
    s.add_argument("rest", nargs=argparse.REMAINDER)
    s = sub.add_parser("clean", add_help=False, help="clean sources and patches (clean --help, docs/catalog/overview.md)")
    s.add_argument("rest", nargs=argparse.REMAINDER)
    s = sub.add_parser("piece-lists", add_help=False, help="pieces from book contents lists, Wikipedia / Wikisource (piece-lists --help)")
    s.add_argument("rest", nargs=argparse.REMAINDER)
    sub.add_parser("purok", add_help=False, help="our own records for entries no source has (purok --help)")
    s = sub.add_parser("trivia", add_help=False, help="'Did you know?' facts for famous works (trivia --help)")
    s.add_argument("rest", nargs=argparse.REMAINDER)
    s = sub.add_parser("topics", add_help=False, help="topics: a period, an event, a place (topics --help)")
    s = sub.add_parser("genres", add_help=False, help="genres by class number, title, author; wrong categories off a book (genres --help)")
    s.add_argument("rest", nargs=argparse.REMAINDER)
    s = sub.add_parser("links", add_help=False, help="external links: check reported, sweep stored (links --help)")
    s.add_argument("rest", nargs=argparse.REMAINDER)
    s = sub.add_parser("name-score", add_help=False, help="near-misspelt names of people: a read-only report (name-score --help)")
    s.add_argument("rest", nargs=argparse.REMAINDER)
    s = sub.add_parser("shop-abouts", add_help=False, help="Abouts from the shop's descriptions (shop-abouts --help)")
    s.add_argument("rest", nargs=argparse.REMAINDER)
    s = sub.add_parser("snapshot", add_help=False, help="production snapshots: export / load / rollback / pull (snapshot --help)")
    s.add_argument("rest", nargs=argparse.REMAINDER)
    argv = sys.argv[1:] if argv is None else argv
    if argv[:1] == ["curate"]:   # its own argument parser (curate.py)
        from .curate import main as curate_main
        curate_main(argv[1:])
        return
    if argv[:1] == ["bn-titles"]:   # Bangla titles for Latin-only Bangla books (bn_titles.py, docs/catalog/names.md)
        from .bn_titles import main as bn_titles_main
        bn_titles_main(argv[1:])
        return
    if argv[:1] == ["bn-names"]:   # Bangla names for Latin-only people (bn_names.py, docs/catalog/names.md)
        from .bn_names import main as bn_names_main
        bn_names_main(argv[1:])
        return
    if argv[:1] == ["en-names"]:   # English spellings for Bangla-only people (en_names.py, docs/catalog/names.md)
        from .en_names import main as en_names_main
        en_names_main(argv[1:])
        return
    if argv[:1] == ["en-titles"]:   # English-letter titles for Bangla books (en_titles.py, docs/catalog/names.md)
        from .en_titles import main as en_titles_main
        en_titles_main(argv[1:])
        return
    if argv[:1] == ["spelling-review"]:   # unsure spellings → review queue (spelling_review.py, docs/catalog/names.md)
        from .spelling_review import main as spelling_review_main
        spelling_review_main(argv[1:])
        return
    if argv[:1] == ["ref"]:   # Boi-O reference registry: sources, claims, verify (ref.py, docs/catalog/reference.md)
        from .ref import main as ref_main
        ref_main(argv[1:])
        return
    if argv[:1] == ["notes"]:   # internal knowledge notes for works with no source (notes.py, docs/catalog/abouts.md)
        from .notes import main as notes_main
        notes_main(argv[1:])
        return
    if argv[:1] == ["enrich"]:   # author profiles and Boi-O summaries (enrich.py, docs/catalog/abouts.md)
        from .enrich import main as enrich_main
        enrich_main(argv[1:])
        return
    if argv[:1] == ["pieces"]:   # notable pieces (pieces.py, docs/catalog/pieces.md "Pieces")
        from .pieces import main as pieces_main
        pieces_main(argv[1:])
        return
    if argv[:1] == ["clean"]:   # clean sources and patches (clean.py, docs/catalog/overview.md)
        from .clean import main as clean_main
        clean_main(argv[1:])
        return
    if argv[:1] == ["piece-lists"]:   # pieces from book contents (piece_lists.py, docs/catalog/pieces.md "Pieces")
        from .piece_lists import main as piece_lists_main
        piece_lists_main(argv[1:])
        return
    if argv[:1] == ["purok"]:   # our own raw source for missing entries (purok.py, docs/catalog/taking-in.md "purok")
        from .purok import main as purok_main
        purok_main(argv[1:])
        return
    if argv[:1] == ["shop-abouts"]:   # Abouts from the shop's descriptions (shop_abouts.py, docs/catalog/abouts.md)
        from .shop_abouts import main as shop_abouts_main
        shop_abouts_main(argv[1:])
        return
    if argv[:1] == ["name-score"]:   # near-misspelt names of people, a read-only report (name_score_run.py, docs/catalog/people.md)
        from .name_score_run import main as name_score_main
        name_score_main(argv[1:])
        return
    if argv[:1] == ["topics"]:   # finer than a genre (topics.py, docs/catalog/types.md "Topics")
        from .topics import main as topics_main
        topics_main(argv[1:])
        return
    if argv[:1] == ["genres"]:   # genres beyond the categories (genres.py, docs/catalog/types.md "Genres")
        from .genres import main as genres_main
        genres_main(argv[1:])
        return
    if argv[:1] == ["trivia"]:   # "Did you know?" facts (trivia.py, docs/catalog/pieces.md "Trivia")
        from .trivia import main as trivia_main
        trivia_main(argv[1:])
        return
    if argv[:1] == ["small"]:   # dry-run measurement of small publishers / people / ALA-LC (small.py)
        from .small import main as small_main
        small_main(argv[1:])
        return
    if argv[:1] == ["links"]:   # external link checks (links.py, docs/catalog/pieces.md "External links")
        from .links import main as links_main
        links_main(argv[1:])
        return
    if argv[:1] == ["publishers-site"]:   # publishers' own sites: photos and covers (sources/publisher_sites.py)
        from .sources.publisher_sites import main as ps_main
        ps_main(argv[1:])
        return
    if argv[:1] == ["site-books"]:   # publishers' own shops: book facts and covers (sources/site_books.py)
        from .sources.site_books import main as sb_main
        sb_main(argv[1:])
        return
    if argv[:1] == ["covers"]:   # covers in our own storage (covers.py, D-061)
        from .covers import main as covers_main
        covers_main(argv[1:])
        return
    if argv[:1] in (["session"], ["serving"]):   # the end of a session; search made anew (session.py)
        from . import session
        (session.main if argv[0] == "session" else session.serving_main)(argv[1:])
        return
    if argv[:1] == ["snapshot"]:   # its own argument parser (snapshot.py, docs/operations/release-catalog.md)
        from .snapshot import main as snapshot_main
        snapshot_main(argv[1:])
        return
    a = p.parse_args(argv)

    if a.cmd == "ol-fetch":
        from .sources import openlibrary as ol
        ol.fetch_editions(); ol.fetch_works(); ol.fetch_authors()
        return

    conn = connect()
    if a.cmd == "migrate":
        writing(conn, "migrate")
        migrate(conn)
        print("schema ok")
    elif a.cmd == "core":
        writing(conn, "core migrate")
        if not has_core(conn):
            raise SystemExit("no core in this database")
        print("ran", ", ".join(migrate_core(conn)))
        conn.rollback() if a.dry_run else conn.commit()
    elif a.cmd == "nanl-list":
        from .sources import nanl
        nanl.crawl_list(conn, a.pages, a.restart, a.rate)
    elif a.cmd == "nanl-details":
        from .sources import nanl
        nanl.crawl_details(conn, a.limit, a.rate)
    elif a.cmd == "nanl-crawl":
        from .sources import nanl
        nanl.crawl_list(conn, rate=a.rate)
        nanl.crawl_details(conn, rate=a.rate)
    elif a.cmd == "rokomari-load":
        from .sources import rokomari
        rokomari.load(conn)
    elif a.cmd == "rokomari-meta":
        from .sources import rokomari
        rokomari.fetch_meta(conn)
    elif a.cmd == "ol-load":
        from .sources import openlibrary as ol
        ol.load(conn)
    elif a.cmd == "wiki-fetch":
        from .sources import wikipedia
        wikipedia.fetch(conn, a.top, a.limit, not a.quiet)
    elif a.cmd == "wikidata-fetch":
        from .sources import wikidata
        if a.decided:
            print(wikidata.fetch_decided(conn))
        else:
            wikidata.fetch(conn, a.top, a.cap, a.limit, not a.quiet, not a.no_details)
    elif a.cmd == "wd-authors":
        from pathlib import Path
        from .sources import wd_authors as w
        from .sources.wikipedia import Client
        steps = ["lookup", "fuzzy", "entities", "works", "wiki", "match"] if a.step == "all" else [a.step]
        client = None if steps == ["match"] else Client()
        for st in steps:
            if st == "match":
                r = w.match(conn, apply=a.apply, out=Path(a.out) if a.out else None)
            elif st in ("lookup", "fuzzy", "wiki"):
                r = getattr(w, st)(conn, client, limit=a.limit)
            else:
                r = getattr(w, st)(conn, client)
            print(st, {k: v for k, v in r.items() if k != "wiki_needed"}, flush=True)
    elif a.cmd == "wiki-lists":
        from .sources import wikilists
        wikilists.fetch(conn)
    elif a.cmd == "series":
        no_core(conn, "series are kept in it: desk apply with series_new, series_add, series_drop")
        from .series import run
        run(conn, dry=a.dry)
    elif a.cmd == "build":
        from .build import build, resume
        with contextlib.redirect_stdout(Clock(sys.stdout)):
            resume(conn, accept_moves=a.accept_moves) if a.resume else build(conn, accept_moves=a.accept_moves, rehearse=a.rehearse, people_only=a.people)
    elif a.cmd == "publishers-export":
        from .publishers import export_outreach
        print(export_outreach(conn, top=a.top, popular=a.popular))
    elif a.cmd == "slugs":
        from .slugs import assign
        writing(conn, "slugs")
        assign(conn)
    elif a.cmd == "search":
        from .search import search
        t = time.perf_counter()
        rows = search(conn, a.q, a.limit)
        ms = (time.perf_counter() - t) * 1000
        for r in rows:
            print(f"{r['score']} {'✓' if r['verified'] else ' '} {r['title']}  |  {r['title_rom'] or ''}  —  {r['authors'] or '?'}"
                  f"  ({r['year'] or '?'}, {r['publisher_bn'] or r['publisher_en'] or '?'}, {r['edition_count']} ed.)")
        print(f"{len(rows)} results in {ms:.0f} ms")
    elif a.cmd == "stats":
        for row in conn.execute(
            """SELECT 'raw.' || source, count(*) FROM raw.record GROUP BY source
               UNION ALL SELECT 'catalog.work', count(*) FROM catalog.work
               UNION ALL SELECT 'catalog.edition', count(*) FROM catalog.edition
               UNION ALL SELECT 'catalog.edition (with ISBN)', count(isbn13) FROM catalog.edition
               UNION ALL SELECT 'catalog.person', count(*) FROM catalog.person
               UNION ALL SELECT 'catalog.publisher', count(*) FROM catalog.publisher
               UNION ALL SELECT 'catalog.cover', count(*) FROM catalog.cover
               UNION ALL SELECT 'catalog.offer', count(*) FROM catalog.offer
               UNION ALL SELECT 'catalog.description (' || source || ')', count(*) FROM catalog.description GROUP BY source
               UNION ALL SELECT 'catalog.work (description: ' || description_source || ')', count(*)
                 FROM catalog.work WHERE description IS NOT NULL GROUP BY description_source
               UNION ALL SELECT 'serving.book_search (verified)', count(*) FROM serving.book_search WHERE verified
               UNION ALL SELECT 'review_queue (open)', count(*) FROM catalog.review_queue WHERE status = 'open'
               UNION ALL SELECT 'serving.book_search', count(*) FROM serving.book_search
               ORDER BY 1"""
        ):
            print(f"{row[0]:32} {row[1]:>9,}")
        size = conn.execute("SELECT pg_size_pretty(pg_database_size(current_database()))").fetchone()[0]
        print(f"{'database size':32} {size:>9}")
    elif a.cmd == "review":
        for r in conn.execute(
            "SELECT id, kind, payload FROM catalog.review_queue WHERE status = 'open' ORDER BY id LIMIT %s", (a.limit,)
        ):
            print(r[0], r[1], r[2])


if __name__ == "__main__":
    main()
