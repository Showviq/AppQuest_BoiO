import type { Metadata } from "next";
import { CatalogBusy } from "@/components/catalog/catalog-busy";
import { StudyView } from "@/components/catalog/study-view";
import { parseFilters, parsePage } from "@/lib/catalog-params";
import { isCatalogUnavailable, listWorksPage, studyCounts } from "@/server/catalog/db";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Study · পড়াশোনা | Boi-O" };

/** Textbooks, professional manuals, job and language tests (docs/catalog/types.md "Book types"), by field (?field=). */
export default async function StudyPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const { field } = parseFilters(sp);
  try {
    const [list, counts] = await Promise.all([listWorksPage({ type: "study", field }, parsePage(sp)), studyCounts()]);
    return <StudyView list={list} counts={counts} field={field} />;
  } catch (e) {
    if (isCatalogUnavailable(e)) return <CatalogBusy />;
    throw e;
  }
}
