import type { Metadata } from "next";
import { CatalogBusy } from "@/components/catalog/catalog-busy";
import { PeoplePage } from "@/components/characters/people";
import { peoplePage } from "@/server/characters/people";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "All characters" };

const one = (x: string | string[] | undefined) => (Array.isArray(x) ? x[0] : x) ?? "";

export default async function AllCharacters({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const q = one(sp.q).trim().slice(0, 60);
  const found = await peoplePage(q, Math.trunc(Number(one(sp.page))) || 1).catch((e: Error) => console.error("[characters]", e.message));
  if (!found) return <CatalogBusy />;
  return <PeoplePage key={q} q={q} {...found} />;
}
