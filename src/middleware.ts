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
  // /staff: staff only (src/server/auth/roles.ts), anyone else gets a real 404.
  // Entity pages: not for a prefetch, which only fetches the loading shell; the visit itself gets the redirect or 404.
  // (Next removes the header before middleware() runs, so it can only be tested here.)
  matcher: [
    { source: "/:base(book|author|publisher|series|piece)/:key", missing: [{ type: "header", key: "next-router-prefetch" }] },
    "/catalog", "/catalog/:path*", "/staff", "/staff/:path*",
  ],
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
// A hidden work (docs/catalog/types.md "Visibility": e.g. a Korean-only title) has no page: 404 like an unknown key.
const HIDDEN = " AND e.visibility <> 'hidden'";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Always over plain http: behind the proxy req.url reads https://localhost:3000 while the server listens on
 * 127.0.0.1, so Next takes the rewrite for another site and calls it. With https that call fails (a 500).
 */
function notFound(req: NextRequest) {
  const url = new URL("/_unknown-entity", req.url);
  url.protocol = "http:";
  return NextResponse.rewrite(url, { status: 404 });
}

/** Catalog staff? The page checks again (getStaff); this only gives everyone else a 404 status. */
async function isStaff(req: NextRequest) {
  try {
    const s = await sessionFromCookie(req.cookies.get(SESSION_COOKIE)?.value);
    return !!s && !!staffRole(s.user);
  } catch {
    return false; // no SESSION_SECRET: nobody is signed in
  }
}

/**
 * A permanent redirect to a path on this site. Behind the proxy (Caddy → 127.0.0.1:3000)
 * req.nextUrl's host is the internal one, which sent visitors to https://localhost:3000, and Next
 * refuses a relative Location here: the host comes from the proxy's X-Forwarded-Host / Host.
 */
function redirectTo(req: NextRequest, pathname: string, edition?: string | null) {
  const url = req.nextUrl.clone();
  url.pathname = pathname;
  if (edition && !url.searchParams.has("edition")) url.searchParams.set("edition", edition);
  const host = (req.headers.get("x-forwarded-host") ?? req.headers.get("host"))?.split(",")[0].trim();
  if (host && /^[a-z0-9.-]+(:\d+)?$/i.test(host)) {
    const [name, port] = host.split(":");
    url.hostname = name;
    url.port = port ?? "";
    url.protocol = req.headers.get("x-forwarded-proto")?.split(",")[0].trim() === "http" ? "http:" : url.protocol;
  }
  return NextResponse.redirect(url, 308);
}

/** The edition a volume's old page stands for, when it is now part of its book's page (catalog.redirect.reason "volume 2"). */
async function volumeEdition(key: string): Promise<string | null> {
  try {
    const { rows } = await pool.query<{ id: string }>(
      `SELECT e.id FROM catalog.redirect r JOIN catalog.edition e ON e.work_id = r.new_id AND r.reason = 'volume ' || (e.extra->>'volume')
       WHERE r.entity_type = 'work' AND r.reason LIKE 'volume %'
         AND (r.old_id = $2::uuid OR r.old_id = (SELECT entity_id FROM catalog.slug WHERE entity_type = 'work' AND slug = lower($1)))
       ORDER BY e.isbn13 IS NULL, e.pub_year DESC NULLS LAST, e.id LIMIT 1`,
      [key, UUID.test(key) ? key : null],
    );
    return rows[0]?.id ?? null;
  } catch {
    return null; // the catalog is busy: the book itself will do
  }
}

/** A series that was only the volumes of one book (docs/catalog/series.md "One book in volumes") leads to the book. */
async function bookOfSeries(key: string): Promise<string | null> {
  try {
    const { rows } = await pool.query<{ key: string }>(
    `SELECT coalesce((SELECT slug FROM catalog.slug p WHERE p.entity_type = 'work' AND p.entity_id = w.id AND p.is_primary), w.id::text) AS key
     FROM catalog.redirect r JOIN catalog.work w ON w.id = r.new_id AND w.visibility <> 'hidden'
     WHERE r.entity_type = 'series_work' AND (r.old_id = $2::uuid OR r.old_id = (SELECT entity_id FROM catalog.slug WHERE entity_type = 'series' AND slug = lower($1)))`,
    [key, UUID.test(key) ? key : null],
  );
    return rows[0]?.key ?? null;
  } catch {
    return null; // the catalog is busy
  }
}

/**
 * Volumes sold together ("রবীন্দ্র-রচনাবলি (১-৩০খণ্ড)", catalog.set_bundle) are not a book: the set's old
 * page goes to its series, which lists the volumes one by one. Null when the key is no such set.
 */
async function seriesOfSet(key: string): Promise<string | null> {
  try {
    const { rows } = await pool.query<{ key: string }>(
      `SELECT coalesce((SELECT slug FROM catalog.slug p WHERE p.entity_type = 'series' AND p.entity_id = s.id AND p.is_primary), s.id::text) AS key
       FROM catalog.set_bundle b JOIN catalog.series s ON s.id = b.series_id
       WHERE b.work_id = $2::uuid OR b.work_id = (SELECT entity_id FROM catalog.slug WHERE entity_type = 'work' AND slug = lower($1))`,
      [key, UUID.test(key) ? key : null],
    );
    return rows[0]?.key ?? null;
  } catch {
    return null; // a build without catalog.set_bundle
  }
}

export async function middleware(req: NextRequest) {
  if (req.nextUrl.pathname.split("/")[1] === "staff") return (await isStaff(req)) ? NextResponse.next() : notFound(req);
  let [, base, raw] = req.nextUrl.pathname.split("/");
  // Old catalog URLs: /catalog → /browse, /catalog/<id> → /book, /catalog/author|publisher/<id>.
  const legacyUrl = base === "catalog";
  if (legacyUrl) {
    const rest = req.nextUrl.pathname.split("/").slice(2).filter(Boolean);
    if (rest.length === 0) return redirectTo(req, "/browse");
    [base, raw] = rest.length === 1 ? ["book", rest[0]] : rest[0] === "author" || rest[0] === "publisher" ? [rest[0], rest[1]] : ["", ""];
  }
  if (base === "piece" && raw) return piece(req, raw);
  const def = TYPES[base as keyof typeof TYPES];
  if (!def || !raw) return NextResponse.next();
  const [type, legacy] = def;
  let key = raw;
  try {
    key = decodeURIComponent(raw);
  } catch {}

  const to = (slug: string) => redirectTo(req, `/${base}/${encodeURIComponent(slug)}`);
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

  // A volume that had a page of its own (D-122): the book, opened at that volume.
  if (found?.slug && found.slug !== key && type === "work") return redirectTo(req, `/${base}/${encodeURIComponent(found.slug)}`, await volumeEdition(key));
  if (found) return (found.slug && found.slug !== key) || legacyUrl ? to(found.slug ?? key) : NextResponse.next();
  const old = Object.hasOwn(legacy, key) ? (legacy as Record<string, { slug: string }>)[key] : undefined;
  if (old) return to(old.slug);
  const series = type === "work" ? await seriesOfSet(key) : null;
  if (series) return redirectTo(req, `/series/${encodeURIComponent(series)}`);
  const book = type === "series" ? await bookOfSeries(key) : null;
  if (book) return redirectTo(req, `/book/${encodeURIComponent(book)}`);
  // Unknown key. (A work built after the last `slugs` run is found by its UUID, with no slug.)
  return notFound(req);
}

/**
 * /piece/<key> (catalog.piece, docs/catalog/pieces.md "Pieces"): a slug or id. A piece that became a
 * catalog book of its own redirects to the book for good; an id or upper-case key to the slug.
 */
async function piece(req: NextRequest, raw: string) {
  let key = raw;
  try {
    key = decodeURIComponent(raw);
  } catch {}
  const go = (path: string) => redirectTo(req, path);
  try {
    const { rows } = await pool.query<{ slug: string | null; book: string | null; book_slug: string | null }>(
      `SELECT p.slug, w.id AS book,
              (SELECT s.slug FROM catalog.slug s WHERE s.entity_type = 'work' AND s.entity_id = w.id AND s.is_primary) AS book_slug
       FROM catalog.piece_live p LEFT JOIN catalog.work w ON w.id = p.work_id AND w.visibility <> 'hidden'
       WHERE p.slug = lower($1) OR p.id = $2::uuid LIMIT 1`,
      [key, UUID.test(key) ? key : null],
    );
    const r = rows[0];
    if (!r) return notFound(req);
    if (r.book) return go(`/book/${encodeURIComponent(r.book_slug ?? r.book)}`);
    if (r.slug && r.slug !== key) return go(`/piece/${encodeURIComponent(r.slug)}`);
    return NextResponse.next();
  } catch {
    return NextResponse.next(); // catalog busy, or a build without pieces: the page decides
  }
}
