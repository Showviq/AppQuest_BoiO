// Catalog staff admin (/staff): dashboard, staff notes and the curation log
// (catalog/sql/006_curation.sql). Revoking an action lives in review.ts (revokeCurationAction),
// next to the review queue's undo it reuses.
import "server-only";
import type { CurationAction, CurationRun, Ref, StaffNote } from "@/lib/catalog-review";
import { catalogPool as pool } from "@/server/catalog/db";
import { entityRefs, isUuid, queueCounts } from "@/server/catalog/review";
import { displayNames } from "@/server/store/users";

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : null);

/** "staff:<user id>" / a user id → a readable name; other actors (ai-curator) as they are. */
export function actorName(a: string | null, names: Map<string, string>): string {
  if (!a) return "—";
  const id = actorId(a);
  if (a === "ai-curator" || id.startsWith("demo:")) return a;
  return names.get(id) ?? (id.length > 12 ? id.slice(0, 8) : id);
}

const actorId = (a: string) => (a.startsWith("staff:") ? a.slice(6) : a);
/** Names for every actor column in these rows, in one query. */
const namesOf = (rows: Row[], cols: string[]) => displayNames(rows.flatMap((r) => cols.map((c) => (r[c] ? actorId(String(r[c])) : null))));

// ───────────────────────── runs and actions ─────────────────────────

export async function recentRuns(limit = 8): Promise<CurationRun[]> {
  const { rows } = await pool.query(
    `SELECT r.*, (SELECT count(*) FROM catalog.curation_action a WHERE a.run_id = r.id)::int AS actions,
            (SELECT count(*) FROM catalog.curation_action a WHERE a.run_id = r.id AND a.revoked_at IS NOT NULL)::int AS revoked
     FROM catalog.curation_run r ORDER BY r.started_at DESC LIMIT $1`,
    [limit],
  );
  const names = await namesOf(rows, ["actor"]);
  return rows.map((r) => ({
    id: String(r.id),
    started_at: iso(r.started_at)!,
    finished_at: iso(r.finished_at),
    actor: actorName(r.actor, names),
    mode: r.mode,
    summary: r.summary ?? {},
    actions: r.actions,
    revoked: r.revoked,
  }));
}

export type LogFilter = { run?: number; action?: string; pattern?: string; type?: string; entity?: string; revoked?: boolean };

export async function curationLog(f: LogFilter, offset = 0, limit = 30): Promise<{ items: CurationAction[]; hasMore: boolean }> {
  const { rows } = await pool.query(
    `SELECT a.*, d.kind AS d_kind, d.revoked_at AS d_revoked, o.field AS o_field, o.value AS o_value
     FROM catalog.curation_action a
     LEFT JOIN catalog.decision d ON d.id = a.decision_id
     LEFT JOIN catalog.override o ON o.id = a.override_id
     WHERE ($1::bigint IS NULL OR a.run_id = $1) AND ($2::text IS NULL OR a.action = $2) AND ($3::text IS NULL OR a.pattern = $3)
       AND ($4::text IS NULL OR a.entity_type = $4) AND ($5::uuid IS NULL OR a.entity_id = $5 OR a.object_id = $5)
       AND ($6::boolean IS NULL OR (a.revoked_at IS NOT NULL) = $6)
     ORDER BY a.at DESC, a.id DESC LIMIT $7 OFFSET $8`,
    [f.run ?? null, f.action ?? null, f.pattern ?? null, f.type ?? null, isUuid(f.entity) ? f.entity : null, f.revoked ?? null, limit + 1, offset],
  );
  const page = rows.slice(0, limit);
  const refs = await entityRefs(page.flatMap((r) => [{ type: r.entity_type, id: r.entity_id }, { type: r.entity_type, id: r.object_id }]));
  const names = await namesOf(page, ["revoked_by"]);
  return { items: page.map((r) => actionOf(r, refs, names)), hasMore: rows.length > limit };
}

function actionOf(r: Row, refs: Map<string, Ref>, names: Map<string, string>): CurationAction {
  const ref = (id: string | null) => (id ? (refs.get(`${r.entity_type}:${id}`) ?? null) : null);
  return {
    id: String(r.id),
    run_id: r.run_id != null ? String(r.run_id) : null,
    at: iso(r.at)!,
    action: r.action,
    entity: ref(r.entity_id),
    entity_raw: r.entity_id ? `${r.entity_type}:${r.entity_id}` : r.entity_type,
    object: ref(r.object_id),
    confidence: r.confidence,
    reason: r.reason,
    pattern: r.pattern,
    decision: r.decision_id ? { id: String(r.decision_id), kind: r.d_kind ?? "?", revoked_at: iso(r.d_revoked) } : null,
    override: r.override_id ? { id: String(r.override_id), field: r.o_field ?? "?", value: r.o_value == null ? "—" : JSON.stringify(r.o_value) } : null,
    queue_ref: r.queue_id ? `review:${r.queue_id}` : r.suggestion_id ? `suggestion:${r.suggestion_id}` : null,
    revoked_at: iso(r.revoked_at),
    revoked_by: r.revoked_by ? actorName(r.revoked_by, names) : null,
  };
}

/** Values for the log's filter menus. */
export async function logFacets(): Promise<{ actions: string[]; patterns: string[]; types: string[]; runs: string[] }> {
  const { rows } = await pool.query<{ actions: string[] | null; patterns: string[] | null; types: string[] | null }>(
    `SELECT array_agg(DISTINCT action) AS actions, array_agg(DISTINCT pattern) FILTER (WHERE pattern IS NOT NULL) AS patterns,
            array_agg(DISTINCT entity_type) FILTER (WHERE entity_type IS NOT NULL) AS types
     FROM catalog.curation_action`,
  );
  const runs = await pool.query<{ id: string }>(`SELECT id::text FROM catalog.curation_run ORDER BY started_at DESC LIMIT 50`);
  const sort = (a: string[] | null) => (a ?? []).filter(Boolean).sort();
  return { actions: sort(rows[0]?.actions), patterns: sort(rows[0]?.patterns), types: sort(rows[0]?.types), runs: runs.rows.map((r) => r.id) };
}

// ───────────────────────── staff notes ─────────────────────────

export type NoteStatus = "open" | "resolved" | "all";

export async function staffNotes(status: NoteStatus, limit = 50): Promise<StaffNote[]> {
  const st = status === "open" ? ["open", "skipped"] : status === "resolved" ? ["accepted", "rejected"] : null;
  const { rows } = await pool.query(
    `SELECT * FROM catalog.suggestion WHERE is_staff AND ($1::text[] IS NULL OR status = ANY($1))
     ORDER BY (status IN ('open', 'skipped')) DESC, created_at DESC LIMIT $2`,
    [st, limit],
  );
  const refs = await entityRefs(rows.flatMap((r) => [{ type: r.entity_type, id: r.entity_id }, { type: r.entity_type, id: r.target_id }]));
  const names = await namesOf(rows, ["reporter_id", "decided_by"]);
  return rows.map((r) => ({
    id: String(r.id),
    ref: `suggestion:${r.id}`,
    status: r.status,
    created_at: iso(r.created_at)!,
    by: actorName(r.reporter_id, names),
    note: r.note,
    entity: refs.get(`${r.entity_type}:${r.entity_id}`) ?? null,
    target: r.target_id ? (refs.get(`${r.entity_type}:${r.target_id}`) ?? null) : null,
    decided_by: r.decided_by ? actorName(r.decided_by, names) : null,
    decided_at: iso(r.decided_at),
    resolution: r.decision_note,
    pattern: r.pattern,
  }));
}

// ───────────────────────── dashboard ─────────────────────────

export type Dashboard = {
  queue: { kind: string; n: number }[];
  notes: StaffNote[];
  runs: CurationRun[];
  actions: CurationAction[];
  works: { visibility: string; kind: string; n: number }[];
  series: number;
  /** Audited works among the 1,000 most popular listed ones (null: no popularity column yet). */
  coverage: { audited: number; of: number } | null;
  /** Outside links readers' browsers failed to load (catalog.link_issue, docs/catalog/pieces.md "External links"): confirmed + not yet re-tested. */
  links: { confirmed: number; reported: number };
};

export type LinkIssue = { url: string; kind: string; status: string; reports: number; http_status: number | null; last_seen: string;
  entity_type: string | null; entity_id: string | null };

/** Broken outside links, newest first (empty on a database without 012_link_issue.sql). */
export async function linkIssues(status: "open" | "all" = "open", limit = 200): Promise<LinkIssue[]> {
  return pool
    .query<LinkIssue>(
      `SELECT url, kind, status, reports, http_status, last_seen::text, entity_type, entity_id::text
       FROM catalog.link_issue ${status === "open" ? "WHERE status IN ('confirmed', 'reported')" : ""}
       ORDER BY (status = 'confirmed') DESC, last_seen DESC LIMIT $1`,
      [limit],
    )
    .then((r) => r.rows)
    .catch(() => []);
}

export async function dashboard(): Promise<Dashboard> {
  const [queue, notes, runs, log, works, series, coverage, links] = await Promise.all([
    queueCounts("open"),
    staffNotes("open", 6),
    recentRuns(6),
    curationLog({}, 0, 10),
    pool.query<{ visibility: string; kind: string; n: number }>(
      `SELECT visibility, kind, count(*)::int AS n FROM catalog.work GROUP BY 1, 2 ORDER BY 1, 2`,
    ),
    pool.query<{ n: number }>(`SELECT count(*)::int AS n FROM catalog.series`),
    pool
      .query<{ audited: number; of: number }>(
        `WITH top AS (SELECT work_id FROM serving.book_search WHERE visibility = 'listed' ORDER BY popularity DESC NULLS LAST LIMIT 1000)
         SELECT count(a.entity_id)::int AS audited, count(*)::int AS of
         FROM top LEFT JOIN catalog.curation_audit a ON a.entity_type = 'work' AND a.entity_id = top.work_id`,
      )
      .then((r) => r.rows[0] ?? null)
      .catch(() => null),
    pool
      .query<{ confirmed: number; reported: number }>(
        `SELECT count(*) FILTER (WHERE status = 'confirmed')::int AS confirmed, count(*) FILTER (WHERE status = 'reported')::int AS reported
         FROM catalog.link_issue`,
      )
      .then((r) => r.rows[0] ?? { confirmed: 0, reported: 0 })
      .catch(() => ({ confirmed: 0, reported: 0 })),
  ]);
  return { queue, notes, runs, actions: log.items, works: works.rows, series: series.rows[0]?.n ?? 0, coverage, links };
}
