"""New records find their place in the core. docs/catalog/overview.md "New records".

    python -m boio_catalog.core_import --db boio_core_trial trial      # hide records readers confirmed, place them again, count
    python -m boio_catalog.core_import place [--source purok] [--answers FILE] [--dry-run]
    python -m boio_catalog.core_import doubles [--part 1/4]            # pages that may be one book → questions (desk tasks)

A record is put on a book only on evidence that names it (a shared ISBN or outside number the title or a name agrees with, or the same title
with the same person); two possible books, or evidence that disagrees with itself, become a question (desk.task) and the record waits.
Everything else is a new book; one that a single shop alone knows gets no page until something else vouches for it. Placing never moves what is placed already.
"""
from __future__ import annotations

import argparse
import json
import random
import sys
import time
from collections import Counter, defaultdict

from . import pages
from .alalc import is_alalc, to_bangla
from .formulas import record_order
from .db import copy_of, opened, writing
from .text import Normalizer, adaptation, bundle_marker, is_bangla, is_generic_title, is_publishers_choice, isbn13, names_compatible, strip_title_tags, title_phon_keys
from .volumes import plain, volume_of

ROLES = (("authors", "author"), ("translators", "translator"), ("editors", "editor"), ("narrators", "narrator"))


class Held:
    """Every record that has a place, by what a new one could share with it."""

    def __init__(self, conn, more: list = ()):
        q = conn.execute
        self.edition, self.house, self.work = {}, {}, {}
        for s, i, e, p, w in q("SELECT l.source, l.source_id, l.edition_id::text, l.publisher_id::text, e.work_id::text FROM core.record_link l JOIN core.edition e ON e.id = l.edition_id"):
            k = (s, i)
            self.edition[k], self.house[k], self.work[k] = e, p, w
        self.recs = {(c.source, c.source_id): c for c in pages.records(conn, None)}
        self.key, self.norm = Normalizer(conn, "catalog.title_key"), Normalizer(conn)
        self.key.prime([t for c in (*self.recs.values(), *more) for t in self.titles(c)])
        self.norm.prime([c.publisher for c in (*self.recs.values(), *more) if c.publisher])
        self.by_isbn, self.by_ol, self.by_title, self.by_sound, self.on = (defaultdict(list) for _ in range(5))
        self.people = defaultdict(list)          # record → [(person, name, role)]
        for s, i, p, n, r in q("SELECT source, source_id, person_id::text, name, role FROM core.credit WHERE source IS NOT NULL AND role <> 'none'"):
            self.people[(s, i)].append((p, n, r))
        self.norm.prime(list({n for xs in self.people.values() for _, n, _ in xs}))
        # what our own lines say about their writer: the person a reader compared the books of (`person_id`), or "not the one you hold" (`person_tag`)
        self.told, self.tag, self.tagged = {}, {}, {}
        for i, p, f, t in q("""SELECT r.source_id, coalesce(t.merged_into, t.id)::text, coalesce(r.data->>'person_role', 'authors'), r.data->'person_tag' FROM raw.record r
                LEFT JOIN core.thing t ON t.id::text = r.data->>'person_id' AND t.kind = 'person'
                WHERE r.source = 'purok' AND (r.data ? 'person_id' OR r.data ? 'person_tag') AND NOT r.data ? 'retired'"""):
            k = ("purok", i)
            if t:
                self.tag[k] = (self.norm(t["name"]), t["tag"])
                for q_, n, _ in self.people.get(k, ()):
                    if self.norm(n) == self.tag[k][0]:
                        self.tagged[t["tag"]] = q_
            elif p:
                self.told[k] = (f, p)
        self.spelt = defaultdict(Counter)        # a printed name → who it was, and how often
        for xs in self.people.values():
            for p, n, _ in xs:
                self.spelt[self.norm(n)][p] += 1
        self.houses = defaultdict(Counter)       # a printed publisher → which house it was, and how often
        said = q("SELECT publisher_said, publisher_id::text, count(*) FROM core.record_link WHERE publisher_id IS NOT NULL AND publisher_said IS NOT NULL GROUP BY 1, 2").fetchall()
        self.norm.prime(list({n for n, *_ in said}))
        for n, p, k in said:
            self.houses[self.norm(n)][p] += k
        self.one = {w for (w,) in q("SELECT thing_id::text FROM core.fixed_value WHERE field = 'one_book'")}      # books whose volumes share a page (D-122)
        self.volume = dict(q("SELECT thing_id::text, value #>> '{}' FROM core.fixed_value WHERE field = 'volume'").fetchall())
        self.by_book = defaultdict(set)          # a one-book work by its title without the volume
        for k, c in self.recs.items():
            if k in self.work:
                self.add(k, c)

    @staticmethod
    def titles(c) -> list[str]:
        t = c.title or ""
        return [t] + ([x] if not is_bangla(t) and is_alalc(t) and (x := to_bangla(strip_title_tags(t) or t)) else [])

    def add(self, k, c) -> None:
        for x in {isbn13(x) for x in c.isbns} - {None}:
            self.by_isbn[x].append(k)
        if c.ol_work:
            self.by_ol[c.ol_work].append(k)
        for t in {self.key(t) for t in self.titles(c)} - {None, ""}:
            self.by_title[t].append(k)
        for t in title_phon_keys(c.title):
            self.by_sound[t].append(k)
        self.on[self.work[k]].append(k)
        if self.work[k] in self.one and c.title:
            self.by_book[self.key(plain(c.title) if volume_of(c.title) else c.title)].add(self.work[k])

    def volume_at(self, k) -> str | None:
        e = self.edition[k]
        return self.volume[e] if e in self.volume else volume_of(self.recs[k].title)

    def names(self, c) -> list[str]:
        return [n for f, _ in ROLES for n in getattr(c, f, None) or ()]

    def known(self, name: str, but=None) -> Counter:
        """The people printed with this very spelling, in any book (`but`: not counting this record)."""
        n = Counter(self.spelt.get(self.norm(name), ()))
        for p, m, _ in self.people.get(but, ()):
            if self.norm(m) == self.norm(name):
                n[p] -= 1
        return +n


def same_person(a: list[str], b: list[str]) -> bool:
    return any(names_compatible(x, y) for x in a for y in b)


def place(h: Held, c, hide=None) -> tuple[str, str | None, str | None, str]:
    """(verdict, work, edition, why): verdict 'here', 'new' or 'ask'. hide: this record as if we had never seen it."""
    me = (c.source, c.source_id)
    seen = lambda ks: [k for k in ks if k != me and k != hide]
    # a namesake told apart is nobody we can look for by the name
    mine = [n for n in h.names(c) if me not in h.tag or h.norm(n) != h.tag[me][0]]
    tk = {h.key(t) for t in h.titles(c)} - {None, ""}
    sound = set(title_phon_keys(c.title))

    who_me = {p for n in mine for p in h.known(n, hide)} | ({h.told[me][1]} if me in h.told else set())

    def names_of(w):
        return [n for k in seen(h.on[w]) for _, n, _ in h.people[k]]

    def on_it(w) -> bool:
        return any(p in who_me for k in seen(h.on[w]) for p, _, _ in h.people[k])

    def look_alike(w) -> bool:
        """We know who wrote this record, and the book has somebody else with a name like theirs in the same letters
        (Carolyn Keene and Caroline B. Cooney each wrote a Last Dance), or the same person misspelt (Harlod Bloom)."""
        return me in h.told and not on_it(w) and not any(is_bangla(a) != is_bangla(b) and names_compatible(a, b) for a in mine for b in names_of(w))

    def theirs(w) -> bool:
        """Does a person of this book stand on the record? By the spelling, or by a spelling we know of them (Farhad Mazhar = ফরহাদ মজহার)."""
        return on_it(w) or same_person(mine, names_of(w))

    writers = [n for n in c.authors or ()]
    wrote = {p for n in writers for p in h.known(n, hide)}

    def another_writer(w) -> bool:
        """Only the translator or editor is shared: শ্রেষ্ঠ গল্প by Gorky and by Chekhov, both translated by Mashiul Alam."""
        on = [(p, n) for k in seen(h.on[w]) for p, n, _ in h.people[k]]
        return bool(writers and on and not any(p in wrote for p, _ in on) and not same_person(writers, [n for _, n in on]))

    form = lambda t: (adaptation(t) or (None,))[0]

    def same_form(w) -> bool:
        """A graphic novel or an abridged retelling is a book of its own, whatever Open Library says; two printings of it are one."""
        return any(form(h.recs[k].title) == form(c.title) for k in seen(h.on[w]))

    def title_agrees(k) -> bool:
        o = h.recs[k]
        return bool(tk & ({h.key(t) for t in h.titles(o)} - {None, ""}) or sound & set(title_phon_keys(o.title)))

    # an ebook or audiobook line says which book it is of (D-115): nothing to look for
    if c.edition_of:
        w = h.work.get((c.source, c.edition_of))
        if not w:
            return "ask", None, None, "the book it is an edition of is not here"
        return "here", w, next((h.edition[k] for x in {isbn13(x) for x in c.isbns} - {None} for k in seen(h.by_isbn[x]) if h.work[k] == w), None), "an edition of that book"

    # a number names the book, when the title or a person agrees with it: ISBNs are used twice, and mistyped
    found: dict[str, str] = {}
    odd = []
    for x in {isbn13(x) for x in c.isbns} - {None}:
        for k in seen(h.by_isbn[x]):
            if title_agrees(k) or (same_person(mine, [n for _, n, _ in h.people[k]]) and not (tk and len(tk) and is_bangla(c.title or "") == is_bangla(h.recs[k].title or ""))):
                found.setdefault(h.work[k], h.edition[k])
            else:
                odd.append(k)
    if len(found) == 1:
        w, e = next(iter(found.items()))
        return "here", w, e, "same isbn"
    if len(found) > 1:
        return "ask", None, None, "its ISBN is on two books"
    ol = {w for w in {h.work[k] for k in seen(h.by_ol[c.ol_work])} if same_form(w)} if c.ol_work else set()
    if len(ol) == 1:
        w = next(iter(ol))
        if not mine or not names_of(w) or theirs(w) or any(title_agrees(k) for k in seen(h.on[w])):
            return "here", w, edition(h, c, w, seen), "same Open Library work"
    elif ol:
        return "ask", None, None, "its Open Library work is on two books"

    # a volume of a book that has one page for all its volumes: there, whether we hold that volume or not
    if mine and volume_of(c.title) and (t := h.key(plain(c.title))):
        ws = {w for w in h.by_book.get(t, ()) if seen(h.on[w]) and theirs(w)}
        if len(ws) == 1 and not another_writer(w := next(iter(ws))):
            return "here", w, edition(h, c, w, seen), "a volume of one book"

    # the same title by the same person
    if mine:
        for how, keys, index in (("same title and person", tk, h.by_title), ("same sound and person", {s for s in sound if len(s) >= 5}, h.by_sound)):
            if bundle_marker(c.title, bool(c.isbns)):
                break
            ws = {h.work[k] for t in keys for k in seen(index[t])}
            ws = {w for w in ws if theirs(w) and same_form(w)}
            own = {w for w in ws if c.publisher and any(h.recs[k].publisher and h.norm(h.recs[k].publisher) == h.norm(c.publisher) for k in seen(h.on[w]))}
            if ws and is_publishers_choice(c.title):      # শ্রেষ্ঠ গল্প: every publisher chooses its own
                if not own:
                    return ("ask", None, None, "a selection, and no publisher named") if not c.publisher else ("new", None, None, "another publisher's selection")
                ws = own
            elif len(ws) > 1:
                ws = own or ws
            if len(ws) == 1:
                w = next(iter(ws))
                if another_writer(w):
                    return "ask", w, None, "the same title and translator or editor, another author"
                if look_alike(w):
                    return "ask", w, None, "the same title, and a writer with a name like it"
                if how == "same sound and person" and any(is_bangla(h.recs[k].title or "") == is_bangla(c.title or "") for k in seen(h.on[w])):
                    return "ask", w, None, "sounds like it, spelt otherwise in the same script"
                return "here", w, edition(h, c, w, seen), how
            if ws:
                return "ask", None, None, f"{len(ws)} books of that title and person"
    elif tk and not is_generic_title(c.title):
        alike = [k for t in tk for k in seen(h.by_title[t]) if c.publisher and h.recs[k].publisher and h.norm(c.publisher) == h.norm(h.recs[k].publisher) and same_form(h.work[k])]
        ws = {h.work[k] for k in alike}
        if ws and not (same := {h.work[k] for k in alike if c.year and h.recs[k].year == c.year}):
            return "ask", next(iter(ws)) if len(ws) == 1 else None, None, "the same title and publisher, no name printed, and not the same year"
        if ws and len(ws := same) == 1:
            return "here", next(iter(ws)), edition(h, c, next(iter(ws)), seen), "same title and publisher, no name printed"
        if ws:
            return "ask", None, None, f"{len(ws)} books of that title and publisher"
    if odd:
        return "ask", None, None, "its ISBN is on another book"
    return "new", None, None, "nothing like it here"


def edition(h: Held, c, w: str, seen) -> str | None:
    """The edition of the book it is: same publisher and year, no other ISBN. None: an edition we do not have."""
    mine, out = {isbn13(x) for x in c.isbns} - {None}, []
    for k in seen(h.on[w]):
        o = h.recs[k]
        if o.source == c.source or not (o.publisher and c.publisher and h.norm(o.publisher) == h.norm(c.publisher)):
            continue
        theirs = {isbn13(x) for x in o.isbns} - {None}
        if w in h.one and h.volume_at(k) != volume_of(c.title):
            continue
        if (mine and theirs and not mine & theirs) or (o.format or "") != (c.format or "") and "ebook" in (o.format, c.format):
            continue
        if not o.year or not c.year or o.year == c.year:
            out.append((not (o.year and c.year), record_order(o), h.edition[k]))
    if out and min(out)[0] and len({e for *_, e in out}) > 1:      # no year to tell two printings apart
        return None
    return min(out)[2] if out else None


def who(h: Held, c, w: str | None) -> list[tuple]:
    """[(role, position, name, person or None, sure)]: someone of the book itself first, else the only person printed so, else the one with most books.
    What our own line says about its writer goes before all of it."""
    out = []
    on = [x for k in h.on[w] for x in h.people[k]] if w else []
    me = (c.source, c.source_id)
    told, tag = h.told.get(me), h.tag.get(me)
    for f, role in ROLES:
        for i, n in enumerate(getattr(c, f, None) or ()):
            if tag and h.norm(n) == tag[0]:                 # a namesake told apart: one person for the tag, new the first time
                out.append((role, i, n, h.tagged.get(tag[1]), True))
                continue
            if told and told[0] == f and i == 0:
                out.append((role, i, n, told[1], True))
                continue
            known = h.known(n)
            here = Counter(p for p, m, _ in on if p in known) or Counter(p for p, m, _ in on if names_compatible(n, m))
            if here:
                out.append((role, i, n, here.most_common(1)[0][0], len(here) == 1))
                continue
            out.append((role, i, n, min(known, key=lambda p: (-known[p], p)) if known else None, len(known) < 2))
    return out


def put(conn, h: Held, c, by: str, told: str | None = None) -> tuple[int, str]:
    """One record into the core, one change set. A question keeps it out (record_link says why) until it is answered: told = the book, or "new"."""
    k = (c.source, c.source_id)
    one = lambda sql, *a: conn.execute(sql, a).fetchone()[0]
    if told:
        v, w, why = "new" if told == "new" else "here", None if told == "new" else told, "a reader answered"
        e = edition(h, c, w, lambda ks: [x for x in ks if x != k]) if w else None
    else:
        v, w, e, why = place(h, c)
    opened(conn)
    with conn.transaction():
        s = one("SELECT desk.begin('import', %s, %s)", by, why)
        if told:
            conn.execute("DELETE FROM core.record_link WHERE source = %s AND source_id = %s AND edition_id IS NULL", k)
        if v == "ask":
            conn.execute("INSERT INTO core.record_link (source, source_id, not_a_book_reason, publisher_said, basis) VALUES (%s, %s, %s, %s, %s)", (*k, "waits: " + why, c.publisher, by))
            conn.execute("INSERT INTO desk.task (kind, thing_id, proposal, key) VALUES ('place a record', %s, %s, %s) ON CONFLICT (key) DO NOTHING",
                         (w, json.dumps({"record": k, "title": c.title, "why": why}, ensure_ascii=False), f"place {k[0]} {k[1]}"))
            return s, v
        if not w:
            w = str(one("INSERT INTO core.thing (kind) VALUES ('work') RETURNING id"))
        if not e:
            e = str(one("INSERT INTO core.thing (kind) VALUES ('edition') RETURNING id"))
            conn.execute("INSERT INTO core.edition (id, work_id) VALUES (%s, %s)", (e, w))
        house = None
        if c.publisher:
            seen = h.houses[h.norm(c.publisher)]
            house = min(seen, key=lambda p: (-seen[p], p)) if seen else str(one("INSERT INTO core.thing (kind) VALUES ('publisher') RETURNING id"))
            seen[house] += 1
        conn.execute("INSERT INTO core.record_link (source, source_id, edition_id, publisher_id, publisher_said, basis) VALUES (%s, %s, %s, %s, %s, %s)", (*k, e, house, c.publisher, by))
        for role, i, n, p, sure in who(h, c, w if v == "here" else None):
            p = p or str(one("INSERT INTO core.thing (kind) VALUES ('person') RETURNING id"))
            conn.execute("""INSERT INTO core.credit (source, source_id, role_said, name, role, position, person_id, basis) VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                            ON CONFLICT (source, source_id, role_said, name) DO NOTHING""", (*k, role, n, role, i, p, by))
            if k in h.tag and h.norm(n) == h.tag[k][0]:
                h.tagged[h.tag[k][1]] = p
            h.people[k].append((p, n, role))
            h.spelt[h.norm(n)][p] += 1
            if not sure:
                conn.execute("INSERT INTO desk.task (kind, thing_id, proposal, key) VALUES ('which namesake', %s, %s, %s) ON CONFLICT (key) DO NOTHING",
                             (p, json.dumps({"name": n, "record": k, "work": w}, ensure_ascii=False), f"namesake {k[0]} {k[1]} {n}"))
        for x in {isbn13(x) for x in c.isbns} - {None}:
            taken = conn.execute("SELECT edition_id::text FROM core.isbn WHERE isbn = %s AND kind = 'own'", (x,)).fetchone()
            has = conn.execute("SELECT 1 FROM core.isbn WHERE edition_id = %s AND kind = 'own'", (e,)).fetchone()
            conn.execute("INSERT INTO core.isbn (isbn, edition_id, kind) VALUES (%s, %s, %s) ON CONFLICT DO NOTHING", (x, e, "claimed" if taken and taken[0] != e else "alt" if has else "own"))
        if c.ol_work:
            conn.execute("INSERT INTO core.external_id (thing_id, scheme, value) VALUES (%s, 'ol_work', %s) ON CONFLICT DO NOTHING", (w, c.ol_work))
        conn.execute("SET CONSTRAINTS ALL IMMEDIATE")
        conn.execute("SET CONSTRAINTS ALL DEFERRED")
    h.edition[k], h.house[k], h.work[k], h.recs[k] = e, house, w, c
    h.add(k, c)
    return s, v


ONE_SHOP = "one shop only, nothing else vouches for it"       # desk give_page looks for these words
NO_PAGE = "only on books without a page"


def one_shop(conn, sets: list[int]) -> list[str]:
    """New books of these change sets that one shop alone knows (docs/catalog/taking-in.md "Backed"). What backs a book is serving.work_backed,
    read from the pages, so they are made first. A book with a record of another kind (registry, library, our own line) is never one."""
    made = [w for (w,) in conn.execute("""SELECT t.id::text FROM core.thing t WHERE t.kind = 'work' AND t.status = 'live' AND t.id IN
            (SELECT (after->>'id')::uuid FROM desk.change WHERE set_id = ANY(%s) AND tbl = 'thing' AND before IS NULL AND after->>'kind' = 'work')
        AND (SELECT bool_and(l.source = 'rokomari') FROM core.edition e JOIN core.record_link l ON l.edition_id = e.id WHERE e.work_id = t.id)""", (sets,))]
    return sorted(set(made) - backed(conn)) if made else []


def backed(conn) -> set[str]:
    """The books something vouches for, read from the pages as they are now."""
    conn.execute("ANALYZE catalog.work")        # many new rows: the planner would go through them one by one
    for k, v in (("enable_nestloop", "off"), ("work_mem", "64MB"), ("jit", "off"), ("max_parallel_workers_per_gather", "0")):
        conn.execute(f"SET LOCAL {k} = '{v}'")
    out = {w for (w,) in conn.execute("SELECT work_id::text FROM serving.work_backed")}
    for k in ("enable_nestloop", "work_mem"):
        conn.execute(f"SET LOCAL {k} TO DEFAULT")
    return out


def hold_back(conn, works: list[str], by: str) -> list[int]:
    """These books wait without a page, each in a change set of its own. `give_page` brings one back. Its people and publisher wait with it
    when no other book of theirs has a page."""
    sets = []
    for w in works:
        sets.append(conn.execute("SELECT desk.begin('import', %s, %s)", (by, ONE_SHOP)).fetchone()[0])
        conn.execute("UPDATE core.thing SET status = 'withheld', reason = %s WHERE status = 'live' AND (id = %s OR id IN (SELECT id FROM core.edition WHERE work_id = %s))", (ONE_SHOP, w, w))
        conn.execute("""UPDATE core.thing p SET status = 'withheld', reason = %s WHERE p.status = 'live' AND p.kind IN ('person', 'publisher')
            AND p.id IN (SELECT c.person_id FROM core.edition e JOIN core.record_link l ON l.edition_id = e.id JOIN core.credit c USING (source, source_id) WHERE e.work_id = %s
                         UNION SELECT l.publisher_id FROM core.edition e JOIN core.record_link l ON l.edition_id = e.id WHERE e.work_id = %s)
            AND NOT EXISTS (SELECT 1 FROM core.credit c LEFT JOIN core.record_link l USING (source, source_id) JOIN core.edition e ON e.id = coalesce(l.edition_id, c.on_id)
                            JOIN core.thing t ON t.id = e.work_id AND t.status = 'live' WHERE c.person_id = p.id)
            AND NOT EXISTS (SELECT 1 FROM core.credit c JOIN core.thing t ON t.id = c.on_id AND t.kind = 'work' AND t.status = 'live' WHERE c.person_id = p.id)
            AND NOT EXISTS (SELECT 1 FROM core.record_link l JOIN core.edition e ON e.id = l.edition_id JOIN core.thing t ON t.id = e.work_id AND t.status = 'live' WHERE l.publisher_id = p.id)
            AND NOT EXISTS (SELECT 1 FROM catalog.owner o WHERE o.entity_id = p.id)""", (NO_PAGE, w, w))
    return sets


def come_back(conn, sets: list[int], by: str) -> list[int]:
    """Books held back as one shop's word, on which these change sets put another record: with one of another kind they get their page, and
    with another of the shop's when that is enough for serving.work_backed (a second edition, a translator we know). → change sets, one a book."""
    on = conn.execute("""SELECT e.work_id::text, bool_and(l.source = 'rokomari') FROM core.thing t JOIN core.edition e ON e.work_id = t.id JOIN core.record_link l ON l.edition_id = e.id
        WHERE t.status = 'withheld' AND t.reason LIKE 'one shop only%%' AND t.id IN (SELECT e.work_id FROM desk.change c JOIN core.record_link l ON l.source = c.after->>'source' AND l.source_id = c.after->>'source_id'
            JOIN core.edition e ON e.id = l.edition_id WHERE c.set_id = ANY(%s) AND c.tbl = 'record_link') GROUP BY 1 ORDER BY 1""", (sets,)).fetchall()
    why = {w: "a record of another kind vouches for it" for w, shop in on if not shop}
    if shop_only := [w for w, shop in on if shop]:
        from . import desk
        with conn.transaction(force_rollback=True):     # what vouches is read from pages: made for the question, then gone
            made, _ = desk.apply(conn, [{"action": "give_page", "id": w, "reason": "a question"} for w in shop_only], by)
            pages.remake(conn, **pages.touched(conn, made))
            enough = backed(conn)
        why |= {w: "the shop has more of it now, and that is enough" for w in shop_only if w in enough}
    if not why:
        return []
    from . import desk
    done, bad = desk.apply(conn, [{"action": "give_page", "id": w, "reason": r} for w, r in sorted(why.items())], by)
    for x in bad:
        print("no page:", *x)
    return done


def trial(conn, show: int, sample: int) -> None:
    """Records of the books readers confirmed: each hidden in turn. Right: its own book again; new, when no other record is on that book."""
    t0 = time.monotonic()
    h = Held(conn)
    print(f"{len(h.work)} placed records read, {time.monotonic() - t0:.0f} s", flush=True)
    now = dict(conn.execute("SELECT id::text, coalesce(merged_into, id)::text FROM core.thing WHERE kind = 'work'").fetchall())
    keys = set()
    for w, rs in conn.execute("SELECT work_id::text, records FROM ref.work_round WHERE outcome = 'verified'"):
        for r in rs:
            k = tuple(r.split(":", 1))
            if h.work.get(k) == now.get(w) and k in h.recs:
                keys.add(k)
    keys = sorted(keys)
    if sample and len(keys) > sample:
        keys = random.Random(1).sample(keys, sample)
    n, by, ex, eds, people = Counter(), defaultdict(Counter), defaultdict(list), Counter(), Counter()
    for k in keys:
        c, w = h.recs[k], h.work[k]
        alone = len(h.on[w]) == 1
        v, got, e, why = place(h, c, k)
        r = ("right" if v == "new" else "WRONG BOOK" if v == "here" else "asks") if alone else ("right" if got == w and v == "here" else "WRONG BOOK" if v == "here" else "a second page" if v == "new" else "asks")
        n[r] += 1
        by[why][r] += 1
        if r != "right" and len(ex[(r, why)]) < show:
            o = h.recs[h.on[got][0]] if got and got != w else h.recs[next(x for x in h.on[w] if x != k)] if not alone else None
            ex[(r, why)].append(f"{k[0]}:{k[1]} «{c.title}» {', '.join(h.names(c))[:50]} | {(o.title + ' / ' + ', '.join(h.names(o))[:50]) if o else ''}")
        if r == "right" and v == "here":
            mates = any(h.edition[x] == h.edition[k] for x in h.on[w] if x != k)
            eds["right" if e == h.edition[k] or (e is None and not mates) else "a second edition" if e is None else "WRONG EDITION"] += 1
            on = [x for y in h.on[w] if y != k for x in h.people[y]]
            for p, name, _ in h.people[k]:
                known = h.known(name, k)
                m = Counter(q for q, y, _ in on if q in known) or Counter(q for q, y, _ in on if names_compatible(name, y))
                people["not on the book yet" if not m else "right" if m.most_common(1)[0][0] == p else "WRONG PERSON"] += 1
    total = sum(n.values())
    print(f"{total} records hidden and placed again, {time.monotonic() - t0:.0f} s")
    print("book:", {k: f"{v} ({v / total:.2%})" for k, v in n.most_common()})
    print("edition, of those on the right book:", dict(eds), "| people:", dict(people))
    for why, r in sorted(by.items(), key=lambda x: -sum(x[1].values())):
        print(f"  {why}: {dict(r)}")
    for (r, why), xs in ex.items():
        print(f"{r} · {why}")
        for x in xs:
            print("     ", x)


def answers(conn, h: Held, path: str) -> tuple[list[int], Counter]:
    """Lines {"task": 12, "into": a book's id, or null for a new book} → the waiting records find their place."""
    sets, n = [], Counter()
    with open(path, encoding="utf-8") as f:
        for x in (json.loads(x) for x in f if x.strip()):
            r = conn.execute("SELECT proposal FROM desk.task WHERE id = %s AND kind = 'place a record' AND status = 'open'", (x["task"],)).fetchone()
            k = tuple(r[0]["record"]) if r else None
            to = x["into"] and conn.execute("SELECT coalesce(merged_into, id)::text FROM core.thing WHERE id = %s AND kind = 'work'", (x["into"],)).fetchone()
            if not r or k in h.work or k not in h.recs or (x["into"] and not to):
                n["not done"] += 1
                print(f"question {x['task']}: not open, placed already, or no such book")
                continue
            s, v = put(conn, h, h.recs[k], "reader", to[0] if to else "new")
            conn.execute("UPDATE desk.task SET status = 'done' WHERE id = %s", (x["task"],))
            sets.append(s)
            n[v] += 1
    return sets, n


def ask_pairs(conn, pairs) -> int:
    """Pairs that may be one book become questions; one asked before is not asked again."""
    n = 0
    for x in pairs:
        n += conn.execute("INSERT INTO desk.task (kind, thing_id, proposal, key) VALUES ('one book?', %s, %s, %s) ON CONFLICT (key) DO NOTHING",
                          (x["a"], json.dumps(x, ensure_ascii=False), f"one book {x['a']} {x['b']}")).rowcount
    return n


def doubles(conn, part: int, parts: int) -> None:
    """Pages that may be one book: every placed record asked where it would go today; another book than its own is a question for a reader (desk.task)."""
    h, found = Held(conn), defaultdict(Counter)
    shown = {w for (w,) in conn.execute("SELECT id::text FROM catalog.work")}
    apart = {frozenset(r) for r in conn.execute("SELECT a::text, b::text FROM desk.pair WHERE verdict = 'different'")}
    for k in sorted(h.work)[part::parts]:
        if (w := h.work[k]) in shown and k in h.recs:
            v, got, _, why = place(h, h.recs[k], k)
            if v == "here" and got != w and got in shown and frozenset((w, got)) not in apart:
                found[tuple(sorted((w, got)))][f"{why}: {k[0]}:{k[1]}"] += 1
    pairs = []
    for (a, b), why in sorted(found.items()):
        say = lambda w: [f"{h.recs[k].title} / {', '.join(h.names(h.recs[k]))[:60]} / {h.recs[k].publisher or ''} / {h.recs[k].year or ''}" for k in h.on[w][:3]]
        pairs.append({"a": a, "b": b, "why": list(why)[:4], "a_is": say(a), "b_is": say(b)})
    print(f"{len(pairs)} pairs that may be one book, {ask_pairs(conn, pairs)} of them asked for the first time")
    conn.commit()


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--db")
    p.add_argument("step", choices=("trial", "place", "doubles"))
    p.add_argument("--answers", help="place: a file of answers to 'place a record' questions")
    p.add_argument("--part", default="1/1", help="doubles: 1/4, 2/4 …")
    p.add_argument("--source")
    p.add_argument("--show", type=int, default=6)
    p.add_argument("--sample", type=int, default=0)
    p.add_argument("--dry-run", action="store_true")
    a = p.parse_args()
    from . import desk, sacred
    from .db import connect
    with (copy_of(a.db) if a.db else connect()) as c:
        if a.step == "trial":
            return trial(c, a.show, a.sample)
        writing(c, f"core_import {a.step}")
        if a.step == "doubles":
            i, n = map(int, a.part.split("/"))
            return doubles(c, i - 1, n)
        ids = {tuple(r) for r in c.execute("""SELECT r.source, r.source_id FROM clean.record r WHERE (%s::text IS NULL OR r.source = %s)
            AND NOT EXISTS (SELECT 1 FROM core.record_link l WHERE l.source = r.source AND l.source_id = r.source_id)""", (a.source, a.source))}
        if not ids and not a.answers:
            return print("no record waits for a place")
        h = Held(c)
        sets, n = answers(c, h, a.answers) if a.answers else ([], Counter())
        for k in [] if a.answers else sorted(ids):
            s, v = put(c, h, h.recs[k], "importer")
            sets.append(s)
            n[v] += 1
        print(dict(n))
        if back := come_back(c, sets, "importer"):
            print(f"{len(back)} books held back as one shop's word have a page now: something else vouches for them")
            sets += back
        print("pages:", dict(desk.finish(c, sets)))
        if alone := one_shop(c, sets):
            print(f"{len(alone)} of the new books are known from one shop alone: held back (docs/catalog/taking-in.md \"Backed\")")
            print("pages:", dict(desk.finish(c, hold_back(c, alone, "importer"))))
        if a.dry_run:
            return c.rollback()
        if k := len(sacred.unfiled(c)):
            print(f"{k} listed books may be sacred texts: python -m boio_catalog.sacred unfiled")
        c.commit()


if __name__ == "__main__":
    main()
