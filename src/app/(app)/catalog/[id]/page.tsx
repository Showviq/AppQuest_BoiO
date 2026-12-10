import { legacyRedirect } from "@/server/catalog/legacy-redirect";

export const dynamic = "force-dynamic";

/** Old work URL → /book/<slug>. */
export default async function OldWork({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ edition?: string }> }) {
  const [{ id }, { edition }] = await Promise.all([params, searchParams]);
  return legacyRedirect("work", "/book", id, edition ? `?edition=${encodeURIComponent(edition)}` : "");
}
