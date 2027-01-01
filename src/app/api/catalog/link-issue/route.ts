import { NextResponse, type NextRequest } from "next/server";
import { clientIp, limited } from "@/server/auth/rate-limit";
import { catalogPool as pool } from "@/server/catalog/db";
import { jsonBody } from "@/server/http";

const KINDS = ["cover", "photo", "audio", "text", "link"] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A reader's browser could not load an outside resource (docs/catalog/pieces.md "External links").
 * Records only URLs the catalog itself stores (no open relay), one row per URL; repeats count up.
 * Always answers 204 so a beacon never shows an error.
 */
export async function POST(req: NextRequest) {
  const none = new NextResponse(null, { status: 204 });
  if (await limited(`link:${clientIp(req)}`, { max: 30, windowMs: 10 * 60 * 1000 })) return none;
  const parsed = await jsonBody(req);
  if (!parsed.ok) return parsed.response;
  const b = parsed.body;
  const url = typeof b.url === "string" ? b.url.slice(0, 2000) : "";
  const kind = KINDS.includes(b.kind) ? b.kind : null;
  if (!/^https:\/\//.test(url) || !kind) return none;
  const eid = typeof b.entity_id === "string" && UUID.test(b.entity_id) ? b.entity_id : null;
  const etype = typeof b.entity_type === "string" ? b.entity_type.slice(0, 20) : null;
  try {
    await pool.query(
      `WITH known AS (
         SELECT 1 FROM serving.book_search WHERE cover_url = $1
         UNION ALL SELECT 1 FROM catalog.person WHERE profile -> 'photo' ->> 'url' = $1
         UNION ALL SELECT 1 FROM catalog.piece_audio WHERE url = $1 AND revoked_at IS NULL
         UNION ALL SELECT 1 FROM catalog.piece WHERE wikisource_url = $1
         LIMIT 1)
       INSERT INTO catalog.link_issue (url, kind, entity_type, entity_id)
       SELECT $1, $2, $3, $4 FROM known
       ON CONFLICT (url) DO UPDATE SET reports = catalog.link_issue.reports + 1, last_seen = now(),
         status = CASE WHEN catalog.link_issue.status IN ('ok', 'fixed') THEN 'reported' ELSE catalog.link_issue.status END`,
      [url, kind, etype, eid],
    );
  } catch {
    // catalog busy or a database without 012: nothing to record
  }
  return none;
}
