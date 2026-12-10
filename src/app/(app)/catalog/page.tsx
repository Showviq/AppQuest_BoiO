import { permanentRedirect } from "next/navigation";

/** The catalog list moved to /browse (search and Discover link there). */
export default async function OldCatalog({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(await searchParams)) for (const x of [v ?? []].flat()) sp.append(k, x);
  permanentRedirect(sp.size ? `/browse?${sp}` : "/browse");
}
