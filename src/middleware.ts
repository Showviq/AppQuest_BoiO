// Proper HTTP status for the one-page-per-entity URLs (/book|/author|/publisher|/series/<key>).
// Pages stream inside the (app) loading boundary, so a redirect or notFound() thrown by the page
// arrives after a 200 has been sent. Here, before rendering: a non-canonical key (UUID, old slug of
// a merged entity, upper case, old demo id) gets a 308 to /<base>/<slug>, an unknown key a 404.
// If the catalog can't answer (rebuild lock, DB down) the request passes through and the page
// shows its "being updated" state.
import { type NextRequest, NextResponse } from "next/server";
import { Pool } from "pg";
import { MOCK_PEOPLE, MOCK_PUBLISHERS, MOCK_WORKS } from "@/lib/mock/catalog-map";
import { staffRole } from "@/server/auth/roles";
import { SESSION_COOKIE, sessionFromCookie } from "@/server/auth/session";

export const config = {
  runtime: "nodejs",
  // /admin/catalog: staff only (src/server/auth/roles.ts), anyone else gets a real 404. Not all of
  // /admin: /admin/verify is the partner demo, open to everyone.
  matcher: ["/book/:key", "/author/:key", "/publisher/:key", "/series/:key", "/catalog", "/catalog/:path*", "/admin/catalog/:path*"],
};

const g = globalThis as unknown as { catalogKeyPool?: Pool };
const pool = (g.catalogKeyPool ??= new Pool({
  connectionString: process.env.CATALOG_DATABASE_URL ?? "postgresql://boio:boio_local_only@127.0.0.1:5433/boio_catalog",
  max: 2,
  lock_timeout: 2000,
  statement_timeout: 4000,
}));

const TYPES = {
  book: ["work", MOCK_WORKS],
  author: ["person", MOCK_PEOPLE],
  publisher: ["publisher", MOCK_PUBLISHERS],
  // Series (catalog/sql/004_series.sql): no demo ids.
  series: ["series", {}],
} as const;
// A hidden work (catalog/RULES.md "Visibility": e.g. a Korean-only title) has no page: 404 like an unknown key.
const HIDDEN = " AND e.visibility <> 'hidden'";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const notFound = (req: NextRequest) => NextResponse.rewrite(new URL("/_unknown-entity", req.url), { status: 404 });

/** Catalog staff? The page checks again (getStaff); this only gives everyone else a 404 status. */
function isStaff(req: NextRequest) {
  try {
    const s = sessionFromCookie(req.cookies.get(SESSION_COOKIE)?.value);
    return !!s && !!staffRole(s.user);
  } catch {
    return false; // no SESSION_SECRET: nobody is signed in
  }
}

export async function middleware(req: NextRequest) {
  if (req.nextUrl.pathname.startsWith("/admin/")) return isStaff(req) ? NextResponse.next() : notFound(req);
  let [, base, raw] = req.nextUrl.pathname.split("/");
  // Old catalog URLs: /catalog → /browse, /catalog/<id> → /book, /catalog/author|publisher/<id>.
  const legacyUrl = base === "catalog";
  if (legacyUrl) {
    const rest = req.nextUrl.pathname.split("/").slice(2).filter(Boolean);
    if (rest.length === 0) {
      const url = req.nextUrl.clone();
      url.pathname = "/browse";
      return NextResponse.redirect(url, 308);
    }
    [base, raw] = rest.length === 1 ? ["book", rest[0]] : rest[0] === "author" || rest[0] === "publisher" ? [rest[0], rest[1]] : ["", ""];
  }
  const def = TYPES[base as keyof typeof TYPES];
  if (!def || !raw) return NextResponse.next();
  const [type, legacy] = def;
  let key = raw;
  try {
    key = decodeURIComponent(raw);
  } catch {}

  const to = (slug: string) => {
    const url = req.nextUrl.clone();
    url.pathname = `/${base}/${encodeURIComponent(slug)}`;
    return NextResponse.redirect(url, 308);
  };
  let found: { id: string; slug: string | null } | undefined;
  try {
    // Same resolution as resolveKey() in server/catalog/db.ts: slug or UUID, merges followed.
    const { rows } = await pool.query<{ id: string; slug: string | null }>(
      `WITH k AS (
         SELECT coalesce(r.new_id, s.entity_id) AS id FROM catalog.slug s
         LEFT JOIN catalog.redirect r ON r.old_id = s.entity_id
         WHERE s.entity_type = $1 AND s.slug = lower($2)
         UNION ALL
         SELECT coalesce((SELECT new_id FROM catalog.redirect WHERE old_id = $3::uuid), $3::uuid) WHERE $3::uuid IS NOT NULL)
       SELECT k.id, (SELECT slug FROM catalog.slug p WHERE p.entity_type = $1 AND p.entity_id = k.id AND p.is_primary) AS slug
       FROM k WHERE EXISTS (SELECT 1 FROM catalog.${type} e WHERE e.id = k.id${type === "work" ? HIDDEN : ""}) LIMIT 1`,
      [type, key, UUID.test(key) ? key : null],
    );
    found = rows[0];
  } catch {
    // Catalog busy or no slug table: let the page decide.
    return legacyUrl ? to(key) : NextResponse.next();
  }

  if (found) return (found.slug && found.slug !== key) || legacyUrl ? to(found.slug ?? key) : NextResponse.next();
  const old = Object.hasOwn(legacy, key) ? (legacy as Record<string, { slug: string }>)[key] : undefined;
  if (old) return to(old.slug);
  // Unknown key. (A work built after the last `slugs` run is found by its UUID, with no slug.)
  return notFound(req);
}
