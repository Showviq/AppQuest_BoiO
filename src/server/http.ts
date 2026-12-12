import "server-only";
import { NextResponse } from "next/server";

/**
 * The one way an API route accepts a write (scripts/guards/run.mjs enforces it):
 * - sameOrigin(): the request comes from a Boi-O page, not another site riding the reader's cookie (CSRF).
 * - readJson(): the body is JSON and at most `maxBytes`, read without trusting Content-Length.
 * Provider callbacks (Applink) are server-to-server: they pass { crossSite: true } and check credentials themselves.
 */

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Default body limit: profile edits, reports, logs. Larger uploads set their own. */
export const JSON_LIMIT = 16 * 1024;

export function sameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  if (origin) {
    let host: string;
    try {
      host = new URL(origin).host;
    } catch {
      throw new HttpError(403, "Bad origin");
    }
    if (host !== req.headers.get("host")) throw new HttpError(403, "Cross-site request");
    return;
  }
  // No Origin (some older browsers on same-origin requests, scripts): fall back on Fetch Metadata.
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") throw new HttpError(403, "Cross-site request");
}

/** Read at most `max` bytes of the body, as text. */
export async function readText(req: Request, max = JSON_LIMIT): Promise<string> {
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > max) throw new HttpError(413, "Request too large");
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      throw new HttpError(413, "Request too large");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** Read the raw body bytes (uploads), at most `max`. */
export async function readBytes(req: Request, max: number): Promise<Buffer> {
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > max) throw new HttpError(413, "Request too large");
  if (!req.body) return Buffer.alloc(0);
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      throw new HttpError(413, "Request too large");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/**
 * A JSON object body from a Boi-O page. Throws HttpError (403, 413, 400).
 * An empty body is {} so routes keep their own "missing field" messages.
 */
export async function readJson<T = Record<string, unknown>>(
  req: Request,
  opts: { max?: number; crossSite?: boolean } = {}
): Promise<T> {
  if (!opts.crossSite) sameOrigin(req);
  const text = await readText(req, opts.max ?? JSON_LIMIT);
  if (!text.trim()) return {} as T;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new HttpError(400, "Invalid JSON");
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new HttpError(400, "Expected a JSON object");
  return value as T;
}

/** Turn an HttpError into its response; anything else is rethrown for the route's own handling. */
export function httpErrorResponse(e: unknown) {
  if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
  return null;
}

/**
 * readJson for route handlers: `const parsed = await jsonBody(req); if (!parsed.ok) return parsed.response;`
 * The body is untyped on purpose, like req.json(): each route checks the fields it uses.
 */
export async function jsonBody(
  req: Request,
  opts: { max?: number; crossSite?: boolean } = {}
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): Promise<{ ok: true; body: any } | { ok: false; response: NextResponse }> {
  try {
    return { ok: true, body: await readJson(req, opts) };
  } catch (e) {
    const response = httpErrorResponse(e);
    if (response) return { ok: false, response };
    throw e;
  }
}

/** For writes without a body (logout, cancel, delete): the same-origin check alone. */
export function crossSiteResponse(req: Request) {
  try {
    sameOrigin(req);
    return null;
  } catch (e) {
    return httpErrorResponse(e);
  }
}
