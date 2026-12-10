import { notFound } from "next/navigation";
import { CatalogBusy } from "@/components/catalog/catalog-busy";
import { NotesView } from "@/components/catalog/curation-admin";
import { getStaff } from "@/server/auth/roles";
import { type NoteStatus, staffNotes } from "@/server/catalog/curation";
import { isCatalogUnavailable } from "@/server/catalog/db";

export const dynamic = "force-dynamic";

const STATUSES: NoteStatus[] = ["open", "resolved", "all"];

/** Staff notes for the curator, with how each was resolved (catalog.suggestion is_staff). */
export default async function NotesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  if (!(await getStaff())) notFound();
  const sp = await searchParams;
  const status = STATUSES.includes(sp.status as NoteStatus) ? (sp.status as NoteStatus) : "open";
  try {
    return <NotesView status={status} notes={await staffNotes(status, 100)} />;
  } catch (e) {
    if (isCatalogUnavailable(e)) return <CatalogBusy />;
    throw e;
  }
}
