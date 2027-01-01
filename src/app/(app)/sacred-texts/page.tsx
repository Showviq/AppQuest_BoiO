import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CatalogBusy } from "@/components/catalog/catalog-busy";
import { SacredTextsView } from "@/components/catalog/study-view";
import { isCatalogUnavailable, sacredTexts } from "@/server/catalog/db";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sacred texts · ধর্মগ্রন্থ | Boi-O" };

/** The sacred texts of our list, by faith and group (docs/catalog/types.md "Scripture"). Reached from Religion. */
export default async function SacredTextsPage() {
  let faiths;
  try {
    faiths = await sacredTexts();
  } catch (e) {
    if (isCatalogUnavailable(e)) return <CatalogBusy />;
    throw e;
  }
  if (!faiths.length) notFound();
  return <SacredTextsView faiths={faiths} />;
}
