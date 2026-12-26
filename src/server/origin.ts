import "server-only";
import { headers } from "next/headers";

/** Where this request reached us, for the full addresses link previews need. */
export async function requestOrigin() {
  const h = await headers();
  const host = h.get("host") ?? "localhost";
  return `${h.get("x-forwarded-proto") ?? (/^(localhost|127\.)/.test(host) ? "http" : "https")}://${host}`;
}
