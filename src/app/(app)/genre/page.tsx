import { GenreIndex } from "@/components/catalog/genre-view";
import { genreCounts } from "@/server/catalog/db";

export const dynamic = "force-dynamic";

/** Every Boi-O genre (D-028), with sub-genres and book counts. */
export default async function GenresPage() {
  const counts = await genreCounts().catch((): Record<string, number> => ({}));
  return <GenreIndex counts={counts} />;
}
