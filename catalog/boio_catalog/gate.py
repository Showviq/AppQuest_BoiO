"""The build's gate (D-113): what we hold may be regrouped only by a decision, a patch or a changed record.

Before the swap the staged build is compared with the catalog, record by record: did the records of one person or one work
come apart, or did two become one? Moves nobody asked for are written to .data/catalog/gate/moves-<hash>.json and the build stops
with the catalog untouched; moves-<hash>.txt says the same in names and titles. The finished build is kept: after reading the file,
`build --resume --accept-moves <hash>` puts it live. `build --rehearse` stops here always. The hash names that list, and any move not on it stops the build again;
moves mended since may be missing.

Not seen here: works left out for lack of a second source (the catalog holds no record of them).
"""
from __future__ import annotations

import hashlib
import json
from collections import defaultdict

from .db import DATA_DIR

STATE = "build_gate"      # raw.crawl_state: when the build behind the present catalog read its decisions
KINDS = {
    "person": ("SELECT DISTINCT source, source_id, name AS part, person_id::text AS id FROM {s}.credit_source"),
    "work": ("SELECT DISTINCT c.source, c.source_id, '' AS part, e.work_id::text AS id FROM {s}.credit_source c "
             "JOIN {s}.edition e ON e.id = c.edition_id"),
}


class Moved(RuntimeError):
    """Something moved that nobody asked for."""


def moves(pairs, touched=frozenset(), decided=frozenset()) -> list[dict]:
    """pairs: (old id, new id, records they share). touched: the (old, new) pairs with a record patched or changed since;
    decided: old or new ids a decision names. → the splits and joins that nothing explains, largest first."""
    old, new = defaultdict(dict), defaultdict(dict)
    for o, n, c in pairs:
        old[o][n] = new[n][o] = c
    out = []
    for what, side in (("split", old), ("join", new)):
        for i, parts in side.items():
            if len(parts) < 2 or i in decided:
                continue
            asked = lambda p: p in decided or ((i, p) if what == "split" else (p, i)) in touched  # noqa: B023,E731
            # of two equal halves the one somebody changed is what moved: by the new id, which is random, the same build passed or stopped
            rank = sorted(parts, key=lambda p: (-parts[p], asked(p), p != i, p))
            loose = [p for p in rank[1:] if not asked(p)]
            if loose:
                out.append({"what": what, "id": i, "keeps": rank[0], "records": parts[rank[0]], "moved": {p: parts[p] for p in loose}})
    return sorted(out, key=lambda m: (-sum(m["moved"].values()), m["id"]))


def keys(found: dict) -> list[str]:
    """New ids are made afresh by every build, so old ids and counts speak for a move."""
    return sorted(f"{k}|{m['what']}|" + (m["id"] if m["what"] == "split" else ",".join(sorted([m["keeps"], *m["moved"]])))
                  + "|" + ",".join(str(c) for c in sorted(m["moved"].values())) for k, ms in found.items() for m in ms)


def list_hash(found: dict) -> str:
    return hashlib.sha1("\n".join(keys(found)).encode()).hexdigest()[:10]


def find(conn, stage: str, since) -> dict[str, list[dict]]:
    conn.execute("SET LOCAL max_parallel_workers_per_gather = 0")     # the container's /dev/shm is small
    found = {}
    for kind, q in KINDS.items():
        rows = conn.execute(f"""
            WITH o AS MATERIALIZED ({q.format(s='catalog')}), n AS MATERIALIZED ({q.format(s=stage)}),
            t AS MATERIALIZED (SELECT source, source_id FROM clean.patch WHERE created_at >= %(t)s OR revoked_at >= %(t)s
                               UNION SELECT source, source_id FROM raw.record WHERE fetched_at >= %(t)s)
            SELECT o.id, n.id, count(*), count(t.source) FROM o JOIN n USING (source, source_id, part)
            LEFT JOIN t USING (source, source_id) GROUP BY 1, 2""", {"t": since}).fetchall()
        decided = {r[0] for r in conn.execute("""
            SELECT unnest(ARRAY[d.subject_id::text, d.object_id::text, a.new_id::text, b.new_id::text]) FROM catalog.decision d
            LEFT JOIN catalog.redirect a ON a.old_id = d.subject_id LEFT JOIN catalog.redirect b ON b.old_id = d.object_id
            WHERE d.created_at >= %(t)s OR d.revoked_at >= %(t)s""", {"t": since})} - {None}
        found[kind] = moves([r[:3] for r in rows], {(r[0], r[1]) for r in rows if r[3]}, decided)
    return found


def check(conn, stage: str, accept: str | None = None) -> dict:
    """Raises when something moved that nobody asked for; the caller has written nothing to catalog.* yet."""
    row = conn.execute("SELECT state->>'read_at' FROM raw.crawl_state WHERE source = %s", (STATE,)).fetchone()
    if row is None:
        print("gate: no earlier build on record, nothing to compare with")
        return {}
    found = find(conn, stage, row[0])
    n = {f"{k} {w}": sum(m["what"] == w for m in ms) for k, ms in found.items() for w in ("split", "join")}
    if not any(n.values()):
        print("gate: nothing moved without a decision")
        return n
    read = DATA_DIR / "gate" / f"moves-{accept}.json"
    if accept and read.exists() and set(keys(found)) <= set(keys(json.loads(read.read_text(encoding="utf-8")))):
        print(f"gate: {n} accepted ({accept})")
        return n
    h = list_hash(found)
    path = DATA_DIR / "gate" / f"moves-{h}.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(found, ensure_ascii=False, indent=1), encoding="utf-8")
    path.with_suffix(".txt").write_text(describe(conn, stage, found), encoding="utf-8")
    raise Moved(f"moved without a decision: {n}. Nothing written. Read {path.with_suffix('.txt')}. "
                f"All right: build --resume --accept-moves {h}. One wrong: a decision, then build --accept-moves {h}")


def describe(conn, stage: str, found: dict) -> str:
    """The moves for a reader: every page or book concerned, before and after, with its names and titles."""
    def about(kind: str, s: str, i: str) -> str:
        if kind == "person":
            row = conn.execute(f"""SELECT string_agg(DISTINCT c.name, '; '), string_agg(DISTINCT left(w.title, 40), '; ') FROM {s}.credit_source c
                JOIN {s}.edition e ON e.id = c.edition_id JOIN {s}.work w ON w.id = e.work_id WHERE c.person_id = %s""", (i,)).fetchone()
        else:
            row = conn.execute(f"""SELECT w.title, string_agg(DISTINCT c.role || ' ' || c.name, '; ') FROM {s}.work w LEFT JOIN {s}.edition e ON e.work_id = w.id
                LEFT JOIN {s}.credit_source c ON c.edition_id = e.id WHERE w.id = %s GROUP BY 1""", (i,)).fetchone()
        return f"{(row[0] or '-')[:200]} | {(row[1] or '-')[:300]}" if row and (row[0] or row[1]) else "-"
    out = []
    for kind, ms in found.items():
        for m in ms:
            a, b = ("catalog", stage) if m["what"] == "split" else (stage, "catalog")
            words = ("was one", "comes apart into") if m["what"] == "split" else ("becomes one", "out of")
            out.append(f"{kind} {m['what']} {m['id']}\n  {words[0]}: {about(kind, a, m['id'])}\n  {words[1]}:")
            out += [f"    {n:>4}  {about(kind, b, i)}" for i, n in [(m["keeps"], m["records"]), *m["moved"].items()]]
    return "\n".join(out) + "\n"


def record(conn, read_at: str) -> None:
    """In the swap's transaction: the next build compares from the moment this one read its decisions."""
    conn.execute("""INSERT INTO raw.crawl_state (source, state) VALUES (%s, %s)
                    ON CONFLICT (source) DO UPDATE SET state = EXCLUDED.state, updated_at = now()""",
                 (STATE, json.dumps({"read_at": read_at})))
