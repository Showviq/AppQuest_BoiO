import type { Metadata } from "next";
import { EntityDirectory } from "@/components/catalog/entity-directory";
import { parsePage } from "@/lib/catalog-params";
import { getGenre } from "@/lib/genres";
import { authorsByGenre, entityPage, genreAuthorPage } from "@/server/catalog/entities";

export const dynamic = "force-dynamic";

type Params = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : (v ?? "")).trim();

export async function generateMetadata({ searchParams }: { searchParams: Params }): Promise<Metadata> {
  const g = getGenre(one((await searchParams).genre));
  return { title: g ? `${g.en} authors · ${g.bn}: লেখক` : "Authors · লেখক" };
}

/** Authors by what they write (D-124): a row for each genre; ?genre= all of one genre, ?q= by name. Everyone: /authors/all. */
export default async function Authors({ searchParams }: { searchParams: Params }) {
  const sp = await searchParams;
  const q = one(sp.q).slice(0, 80);
  const genre = getGenre(one(sp.genre))?.slug;
  const none = { hits: [], page: 1, pages: 1 };
  try {
    const [list, explore] = genre
      ? [await genreAuthorPage(genre, q, parsePage(sp)), undefined]
      : q
        ? [await entityPage("person", q, parsePage(sp)), undefined]
        : [none, await authorsByGenre()];
    return <EntityDirectory kind="person" q={q} genre={genre} explore={explore} {...list} />;
  } catch {
    return <EntityDirectory kind="person" q={q} genre={genre} {...none} offline />;
  }
}
