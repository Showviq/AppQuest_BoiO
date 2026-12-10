import { DiscoverView } from "@/components/catalog/discover-view";
import { DISCOVER_SUBJECTS, subjectTitle } from "@/lib/catalog-subjects";
import { discoverRails } from "@/server/catalog/db";

export const dynamic = "force-dynamic";

/** Front door for books: catalog search + rails. Rails with no data are left out. */
export default async function Discover() {
  const rails = await discoverRails(DISCOVER_SUBJECTS.map((s) => ({ subject: s, title: subjectTitle(s) }))).catch(() => []);
  return <DiscoverView rails={rails} />;
}
