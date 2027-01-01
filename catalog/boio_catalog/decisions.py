"""Human decisions (catalog.decision, sql/005_review.sql) as build applies them. docs/catalog/overview.md "Decisions".

Ids are followed through catalog.redirect when loaded. Live decisions only (revoked_at NULL).
Entities are found again through catalog.key_map, so a decision still lands when ids move:
  * person / publisher: the DSU name nodes ("n:<norm>"): data.a_key / data.b_key when present,
    else every key_map key of the id; a not_same_* with data.a_key + data.b_keys (curate: one
    spelling wrongly merged into a cluster) is that node against the listed nodes;
  * work: its editions (key_map 'ed:<edition id>' keys), then each edition's index in this build.
Pure functions here; build.py calls them at the matching step."""
from __future__ import annotations

from collections import Counter, defaultdict
from dataclasses import dataclass, field

LINKED = ("person", "publisher")
# description_source values an override may set (anything else is shown as a librarian's text)
DESCRIPTION_SOURCES = {"boio", "author", "publisher", "librarian", "wikipedia", "openlibrary"}


@dataclass
class Decisions:
    same: dict = field(default_factory=lambda: {t: [] for t in LINKED})       # type → [(keys a, keys b, ref)]
    not_same: dict = field(default_factory=lambda: {t: [] for t in LINKED})   # type → [(keys a, keys b, ref)]
    merge_work: list = field(default_factory=list)         # [(from work, into work, ref)]
    not_same_work: list = field(default_factory=list)      # [(work a, work b, ref)]
    split_edition: list = field(default_factory=list)      # [(edition, out of work, group label, into work | None, ref)]
    translator_credit: list = field(default_factory=list)  # [(S work, T work, person ids, ref)]
    isbn_same: set = field(default_factory=set)            # {(isbn, source, source_id)}
    work_relation: list = field(default_factory=list)      # [(work, related work, kind, detail)]
    work_wikidata: dict = field(default_factory=dict)      # work → QID (newest decision wins)
    not_work_wikidata: list = field(default_factory=list)  # [(work, QID)]: a wrong item, never matched again
    person_wikidata: list = field(default_factory=list)    # [(person keys, QID)]
    drop_credit: list = field(default_factory=list)        # [(work, person, role)]
    cover_block: set = field(default_factory=set)          # cover URLs never stored (a confirmed wrong cover)
    not_person: dict = field(default_factory=dict)        # name node "n:<norm>" → label (publisher, organisation, group, junk)
    work_eds: dict = field(default_factory=dict)           # work id → [edition ids] (key_map)
    person_keys: dict = field(default_factory=dict)        # person id → [natural keys] (key_map)
    skipped: Counter = field(default_factory=Counter)      # unusable rows, by kind

    def counts(self) -> dict:
        n = {f"{k}_{t}": len(v[t]) for k, v in (("same", self.same), ("not_same", self.not_same)) for t in LINKED}
        n.update(merge_work=len(self.merge_work), not_same_work=len(self.not_same_work), split_edition=len(self.split_edition),
                 translator_credit=len(self.translator_credit), isbn_same_edition=len(self.isbn_same),
                 work_relation=len(self.work_relation), work_wikidata=len(self.work_wikidata),
                 not_work_wikidata=len(self.not_work_wikidata),
                 not_person=len(self.not_person),
                 person_wikidata=len(self.person_wikidata), drop_credit=len(self.drop_credit),
                 cover_block=len(self.cover_block))
        return {k: v for k, v in n.items() if v}

    def merge_targets(self) -> set:
        """Work ids that must survive a merge_work: the end of each from → into chain."""
        into = {}
        for f, t, _ in self.merge_work:
            if f != t:
                into[f] = t
        out = set()
        for t in into.values():
            seen = set()
            while t in into and t not in seen:
                seen.add(t)
                t = into[t]
            out.add(t)
        return out


def follow(redirect: dict, i):
    """Follow an id through catalog.redirect (chains and loops safe)."""
    seen = set()
    while i in redirect and i not in seen:
        seen.add(i)
        i = redirect[i]
    return i


def parse(rows: list, redirect: dict, keys: dict) -> Decisions:
    """rows: dicts with kind, subject_id, object_id, data, ref, revoked_at (ids as str);
    redirect: old id → new id; keys: (entity type, id) → [key_map natural keys]."""
    d = Decisions()
    fw = lambda i: follow(redirect, str(i)) if i else None  # noqa: E731

    def side(etype, i, k):
        if k:
            return {k}
        return set(keys.get((etype, i), ())) if i else set()

    for r in rows:
        if r.get("revoked_at"):
            continue
        kind, data, ref = r["kind"], r.get("data") or {}, r.get("ref")
        s, o = fw(r.get("subject_id")), fw(r.get("object_id"))
        if kind in ("same_person", "not_same_person", "same_publisher", "not_same_publisher"):
            etype = kind.rsplit("_", 1)[1]
            ak, bk = data.get("a_key"), data.get("b_key")
            exact = bool(ak and bk)
            a, b = side(etype, s, ak if exact else None), side(etype, o, bk if exact else None)
            if ak and data.get("b_keys") and kind.startswith("not_"):
                # one spelling wrongly inside a cluster (curate a_key): that node vs every other
                # node the cluster had when decided
                a, b = {ak}, set(data["b_keys"]) - {ak}
            if not exact and kind.startswith("not_"):
                a, b = a - b, b - a   # both ids already one entity (a past merge): what differs
            if not a or not b:
                d.skipped[kind] += 1
                continue
            (d.not_same if kind.startswith("not_") else d.same)[etype].append((a, b, ref))
        elif kind in ("merge_work", "not_same_work", "translator_credit", "work_relation") and not (s and o):
            d.skipped[kind] += 1
        elif kind == "merge_work":
            d.merge_work.append((s, o, ref))
        elif kind == "not_same_work":
            d.not_same_work.append((s, o, ref))
        elif kind == "translator_credit":
            d.translator_credit.append((s, o, {fw(p) for p in data.get("person_ids") or []}, ref))
        elif kind == "isbn_same_edition":
            if data.get("isbn") and data.get("source") and data.get("source_id"):
                d.isbn_same.add((data["isbn"], data["source"], str(data["source_id"])))
            else:
                d.skipped[kind] += 1
        elif kind == "split_edition":
            if s and o:
                into = fw(data.get("into"))
                d.split_edition.append((s, o, data.get("group") or s, None if into == o else into, ref))
            else:
                d.skipped[kind] += 1
        elif kind == "work_relation":
            d.work_relation.append((s, o, data.get("kind") or "adaptation_of", data.get("detail")))
        elif kind == "work_wikidata":
            if s and data.get("qid"):
                d.work_wikidata[s] = data["qid"]
            else:
                d.skipped[kind] += 1
        elif kind == "not_work_wikidata":
            if s and data.get("qid"):
                d.not_work_wikidata.append((s, data["qid"]))
            else:
                d.skipped[kind] += 1
        elif kind == "person_wikidata":
            ks = side("person", s, None) | ({data["key"]} if data.get("key") else set())
            if ks and data.get("qid"):
                d.person_wikidata.append((ks, data["qid"]))
            else:
                d.skipped[kind] += 1
        elif kind == "not_person":
            # a credited "person" that is a publisher, an organisation, an editorial group or junk
            # text: every name node it had when decided (data.keys), else its key_map keys now
            ks = set(data.get("keys") or ()) or side("person", s, None)
            if ks:
                for k in ks:
                    d.not_person[k] = data.get("label") or "not_person"
            else:
                d.skipped[kind] += 1
        elif kind == "drop_credit":
            if s and o:
                d.drop_credit.append((s, o, data.get("role") or "author"))
            else:
                d.skipped[kind] += 1
        elif kind == "cover_block":
            # a cover shown on a work was wrong (reader report, confirmed): that image URL is never stored
            if data.get("url"):
                d.cover_block.add(data["url"])
            else:
                d.skipped[kind] += 1
        elif kind == "same_series" or kind.startswith("series_"):
            pass   # series.series_fixes applies them when the series are computed
        elif kind == "about_person":
            pass   # the app reads it (db.ts booksAbout)
        else:   # kinds build does not know
            d.skipped[kind] += 1
    works = {w for f, t, _ in d.merge_work for w in (f, t)} | {w for a, b, _ in d.not_same_work for w in (a, b)}
    works |= {w for s, t, _, _ in d.translator_credit for w in (s, t)} | {w for a, b, _, _ in d.work_relation for w in (a, b)}
    works |= {w for _, o, _, t, _ in d.split_edition for w in (o, t) if w}
    works |= set(d.work_wikidata) | {w for w, _ in d.not_work_wikidata} | {w for w, _, _ in d.drop_credit}
    for w in works:
        d.work_eds[w] = sorted(k[3:] for k in keys.get(("work", w), ()) if k.startswith("ed:"))
    people = {p for _, _, ps, _ in d.translator_credit for p in ps} | {p for _, p, _ in d.drop_credit}
    for p in people:
        d.person_keys[p] = sorted(keys.get(("person", p), ()))
    return d


def load(conn) -> Decisions:
    """Live decisions from catalog.decision (empty when the table does not exist yet)."""
    exists = conn.execute("SELECT to_regclass('catalog.decision')").fetchone()[0]
    if not exists:
        return Decisions()
    rows = [{"kind": k, "subject_id": s, "object_id": o, "data": dt, "ref": src, "revoked_at": None}
            for k, s, o, dt, src in conn.execute(
                "SELECT kind, subject_id::text, object_id::text, data, source FROM catalog.decision "
                "WHERE revoked_at IS NULL ORDER BY created_at, id")]
    if not rows:
        return Decisions()
    redirect = dict(conn.execute("SELECT old_id::text, new_id::text FROM catalog.redirect").fetchall())
    ids = {follow(redirect, i) for r in rows for i in (r["subject_id"], r["object_id"]) if i}
    ids |= {follow(redirect, str(p)) for r in rows for p in (r["data"] or {}).get("person_ids") or []}
    ids |= {follow(redirect, str(r["data"]["into"])) for r in rows if r["kind"] == "split_edition" and (r["data"] or {}).get("into")}
    keys: dict = defaultdict(list)
    for et, k, i in conn.execute("SELECT entity_type, natural_key, id::text FROM catalog.key_map WHERE id = ANY(%s::uuid[])",
                                 (sorted(ids),)):
        keys[(et, i)].append(k)
    return parse(rows, redirect, keys)


# ───────────────────────── applying them (called from build.py) ─────────────────────────


@dataclass
class Split:
    work: str    # the work they are taken out of
    idxs: list   # the editions taken out (one book)
    rest: list   # the work's other editions
    into: list   # editions of the work they belong to ([]: a work of their own)


def split_groups(splits: list, idx_of, work_idxs, st: Counter) -> list[Split]:
    """split_edition decisions → groups of edition indexes of this build. Editions with one group label out
    of one work are one book. `rest` leaves out every edition split from that work, so two books taken
    out of it do not stop each other; nothing left on either side: the decision does nothing."""
    groups: dict = {}
    gone: dict = defaultdict(set)
    for ed, work, label, into, _ in splits:
        i = idx_of(ed)
        if i is None:
            st["split_edition not found"] += 1
            continue
        gone[work].add(i)
        g = groups.setdefault((work, label), [[], None])
        g[0].append(i)
        g[1] = into or g[1]
    out = []
    for (work, _), (idxs, into) in groups.items():
        rest = [i for i in work_idxs(work) if i not in gone[work]]
        to = [i for i in work_idxs(into) if i not in idxs] if into else []
        if into and not to:
            st["split_edition target not found"] += 1
        if rest or to:
            st["split_edition editions"] += len(set(idxs))
            out.append(Split(work, sorted(set(idxs)), rest, to))
        else:
            st["split_edition: nothing to split from"] += 1
    return out


def forget_split_ids(key_to_id: dict, splits: list[Split], ed_key) -> None:
    """Before work ids are resolved: a split edition's key still names the work it left; without this its
    new work (or the one it joined) could take that id and redirect readers to the wrong book."""
    for g in splits:
        for i in g.idxs:
            if str(key_to_id.get(ed_key(i))) == g.work:
                del key_to_id[ed_key(i)]


def link_decisions(dsu, not_same: list, same: list) -> dict:
    """Person / publisher DSU, before any rule links: not_same pairs become cannot-link pairs
    (DSU.forbid), then same pairs are unioned (they still respect a veto). Only nodes this build
    has are used (a key of a name no source spells any more is ignored)."""
    st = Counter()
    for i, (a, b, _) in enumerate(not_same):
        a, b = [n for n in a if n in dsu.p], [n for n in b if n in dsu.p]
        if a and b:
            dsu.forbid(("d", i), a, b)
            st["vetoes"] += 1
        else:
            st["vetoes missing a side"] += 1
    for a, b, _ in same:
        nodes = [n for n in sorted(a) if n in dsu.p], [n for n in sorted(b) if n in dsu.p]
        if not (nodes[0] and nodes[1]):
            st["same missing a side"] += 1
            continue
        first, ok = nodes[0][0], True
        for n in nodes[0][1:] + nodes[1]:
            ok = dsu.union(first, n) is not None and ok
        st["same" if ok else "same blocked by a veto"] += 1
    return dict(st)


def keep_on_isbn(c, keep: set) -> bool:
    """isbn_same_edition: this source record stays on its ISBN in the ISBN split. Matched on the
    real ISBN; decisions taken on review items from before the fix (their dedupe_key carried '?'
    instead of the ISBN) match on the record alone."""
    return any((x, c.source, c.source_id) in keep for x in c.isbns) or ("?", c.source, c.source_id) in keep


def split_isbn_group(g: list, cands: list, agree, keep: set) -> list[list[int]]:
    """Split one ISBN group by title agreement (highest priority first). A record named by an
    isbn_same_edition decision joins the first sub-group (the one keeping the ISBN)."""
    subs: list[list[int]] = []
    for i in sorted(g, key=lambda i: cands[i].prio):
        if subs and keep and keep_on_isbn(cands[i], keep):
            subs[0].append(i)
            continue
        for sub in subs:
            if agree(cands[sub[0]], cands[i]):
                sub.append(i)
                break
        else:
            subs.append([i])
    return subs


def drop_credits(ed_meta: list, idxs, pids: set, role: str) -> int:
    """drop_credit before work grouping: remove `pids` (str ids) as author (m[11], m[2]) or
    translator (m[14]) of these editions. Returns editions changed."""
    n = 0
    for i in idxs:
        m = list(ed_meta[i])
        if role == "author":
            keep = [p for p in m[11] if str(p) not in pids]
            if len(keep) == len(m[11]):
                continue
            m[11], m[2] = keep, (keep[0] if keep else None)
        elif role == "translator":
            keep = tuple(p for p in m[14] if str(p) not in pids)
            if len(keep) == len(m[14]):
                continue
            m[14] = keep
        else:
            continue
        ed_meta[i] = tuple(m)
        n += 1
    return n


def recredit_translators(ed_meta: list, idxs, pids: set) -> list[tuple]:
    """translator_credit: the people named in the decision (`pids`, str ids: data.person_ids) are
    translators, not authors, on these editions (S's and T's). Only those credits move; any other
    author credit on the edition stays (S may credit the real author and the translator; T's
    editions credit T's author, who is never named: the app refuses S = T). Returns the
    (edition id, person id) pairs moved."""
    move = {str(p) for p in pids}
    moved = []
    for i in idxs:
        m = list(ed_meta[i])
        mv = [p for p in m[11] if str(p) in move]
        if not mv:
            continue
        m[11] = [p for p in m[11] if str(p) not in move]
        m[2] = m[11][0] if m[11] else None
        m[14] = tuple(sorted({p for p in m[14] if p != "?"} | set(mv), key=str))
        ed_meta[i] = tuple(m)
        moved += [(m[0], p) for p in mv]
    return moved


def wikidata_seeds(dec_q: dict, ed_wd: dict, wd_seed: dict, known) -> int:
    """work_wikidata (dec_q: edition index → QID): those editions are seeds of the item (high
    confidence), whatever their title says; an edition seeded for another item moves. Items
    without a raw record (not fetched) are skipped here: the work still gets the identifier."""
    n = 0
    for i, q in dec_q.items():
        if q not in known:
            continue
        old = ed_wd.get(i)
        if old and old != q:
            wd_seed.get(old, set()).discard(i)
        ed_wd[i] = q
        wd_seed.setdefault(q, set()).add(i)
        n += 1
    return n
