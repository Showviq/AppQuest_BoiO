import { legacyRedirect } from "@/server/catalog/legacy-redirect";

export const dynamic = "force-dynamic";

/** Old publisher URL → /publisher/<slug>. */
export default async function OldPublisher({ params }: { params: Promise<{ id: string }> }) {
  return legacyRedirect("publisher", "/publisher", (await params).id);
}
