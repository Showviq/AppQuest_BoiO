import type { Metadata } from "next";
import { CatalogBusy } from "@/components/catalog/catalog-busy";
import { CharactersPage } from "@/components/characters/characters-page";
import { heartCounts } from "@/server/characters";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Characters" };

export default async function Characters() {
  const hearts = await heartCounts().catch((e: Error) => console.error("[characters]", e.message));
  if (!hearts) return <CatalogBusy />;
  return <CharactersPage hearts={hearts} />;
}
