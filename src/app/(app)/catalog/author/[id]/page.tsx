import { legacyRedirect } from "@/server/catalog/legacy-redirect";

export const dynamic = "force-dynamic";

/** Old author URL → /author/<slug>. */
export default async function OldAuthor({ params }: { params: Promise<{ id: string }> }) {
  return legacyRedirect("person", "/author", (await params).id);
}
