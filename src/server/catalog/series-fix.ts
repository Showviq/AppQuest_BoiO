import "server-only";
import type { PoolClient } from "pg";
import { SERIES_KINDS } from "@/lib/catalog-series";

/**
 * Approved series suggestions. Each is a catalog.decision (series.py series_fixes re-applies it at every
 * build) and shows at once on the live tables. `was` in the decision's data is what the fix replaced,
 * for Undo. Merging two series (same_series) waits for the next build, as merging two books does.
 */
export type SeriesFix = { kind: string; work?: string | null; into?: string | null; data: Record<string, unknown> };

export class SeriesFixError extends Error {}

const BN = "০১২৩৪৫৬৭৮৯";

/** "৫", "5", "2.5" → the number in a series; null when empty; throws when not one. */
export function seriesPos(raw: unknown): number | null {
  const s = String(raw ?? "").trim().replace(/[০-৯]/g, (d) => String(BN.indexOf(d)));
  if (!s) return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n <= 0 || n > 5000) throw new SeriesFixError("bad series number");
  return n;
}

export async function seriesKeys(c: PoolClient, id: string): Promise<string[]> {
  const { rows } = await c.query<{ k: string }>(`SELECT natural_key AS k FROM catalog.key_map WHERE entity_type = 'series' AND id = $1 ORDER BY 1`, [id]);
  return rows.map((r) => r.k);
}

export async function applySeriesFix(c: PoolClient, series: string, f: SeriesFix): Promise<Record<string, unknown>> {
  if (f.kind === "same_series") return f.data;
  if (f.kind === "series_name" || f.kind === "series_kind") {
    const col = f.kind === "series_name" ? "title" : "kind";
    const value = String(f.data[col] ?? "").trim().slice(0, 200);
    if (!value || (col === "kind" && !SERIES_KINDS.includes(value as never))) throw new SeriesFixError(`bad ${col}`);
    const { rows } = await c.query(`SELECT ${col} AS v FROM catalog.series WHERE id = $1`, [series]);
    if (!rows[0]) throw new SeriesFixError("not found");
    await c.query(`UPDATE catalog.series SET ${col} = $2 WHERE id = $1`, [series, value]);
    return { ...f.data, [col]: value, was: { [col]: rows[0].v } };
  }
  const { rows } = await c.query(`SELECT to_jsonb(e) AS v FROM catalog.series_entry e WHERE series_id = $1 AND work_id = $2`, [series, f.work]);
  const was = rows[0]?.v ?? null;
  if (f.kind === "series_drop") {
    if (!was) throw new SeriesFixError("that book is not in this series");
    await c.query(`DELETE FROM catalog.series_entry WHERE series_id = $1 AND work_id = $2`, [series, f.work]);
  } else {
    const pos = seriesPos(f.data.pos);
    const label = pos == null ? null : String(pos).replace(/\d/g, (d) => BN[Number(d)]);
    // no number given: a book already in the series keeps its own
    await c.query(
      `INSERT INTO catalog.series_entry (series_id, work_id, position, sort_key, is_collection, source)
       SELECT $1, w.id, $3, $4::numeric, w.kind = 'collection', 'manual' FROM catalog.work w WHERE w.id = $2
       ON CONFLICT (series_id, work_id) DO UPDATE SET position = coalesce(EXCLUDED.position, catalog.series_entry.position),
         sort_key = coalesce(EXCLUDED.sort_key, catalog.series_entry.sort_key), source = 'manual'`,
      [series, f.work, label, pos],
    );
  }
  return { ...f.data, was };
}

/** Put back what the live series fixes of one queue item replaced, newest first (`was`: only the app's own apply live). */
export async function undoSeriesFixes(c: PoolClient, source: string) {
  const { rows } = await c.query(
    `SELECT kind, subject_id, object_id, data->'was' AS was FROM catalog.decision
     WHERE source = $1 AND revoked_at IS NULL AND kind LIKE 'series\\_%' AND data ? 'was' ORDER BY id DESC`,
    [source],
  );
  for (const d of rows) {
    if (d.kind === "series_name" || d.kind === "series_kind") {
      const col = d.kind === "series_name" ? "title" : "kind";
      await c.query(`UPDATE catalog.series SET ${col} = $2 WHERE id = $1`, [d.subject_id, d.was?.[col] ?? null]);
      continue;
    }
    await c.query(`DELETE FROM catalog.series_entry WHERE series_id = $1 AND work_id = $2`, [d.subject_id, d.object_id]);
    if (d.was && Object.keys(d.was).length)
      await c.query(`INSERT INTO catalog.series_entry SELECT * FROM jsonb_populate_record(NULL::catalog.series_entry, $1::jsonb)`, [JSON.stringify(d.was)]);
  }
}
