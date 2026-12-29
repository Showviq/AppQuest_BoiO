import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CatalogBusy } from "@/components/catalog/catalog-busy";
import { SacredTextsView } from "@/components/catalog/study-view";
import { isCatalogUnavailable, sacredTexts } from "@/server/catalog/db";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sacred texts · ধর্মগ্রন্থ | Boi-O" };

/** Every sacred text we hold, by faith, in the order of its name (catalog/RULES.md "Scripture"). Reached from Religion. */
export default async function SacredTextsPage() {
  let groups;
  try {
    groups = await sacredTexts();
  } catch (e) {
    if (isCatalogUnavailable(e)) return <CatalogBusy />;
    throw e;
  }
  if (!groups.length) notFound();
  return <SacredTextsView groups={groups} />;
}
