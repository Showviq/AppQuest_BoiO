import type { Metadata } from "next";
import { ShelfExplore } from "@/components/shelf/shelf-explore";
import { getGenre } from "@/lib/genres";

export const metadata: Metadata = { title: "Explore shelves · শেলফ খুঁজুন" };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : (v ?? "")).trim();

/** Readers' public shelves to find (D-124): ?q=, ?genre=, ?sort=new. */
export default async function ExploreShelves({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  return <ShelfExplore q={one(sp.q).slice(0, 60)} genre={getGenre(one(sp.genre))?.slug} sort={one(sp.sort) === "new" ? "new" : "popular"} />;
}
