import { GenreIndex } from "@/components/catalog/genre-view";
import { genreCounts, studyCounts } from "@/server/catalog/db";

export const dynamic = "force-dynamic";

/** Every Boi-O genre (D-028), with sub-genres and book counts. */
export default async function GenresPage() {
  const [counts, study] = await Promise.all([
    genreCounts().catch((): Record<string, number> => ({})),
    studyCounts().then((s) => s.total).catch(() => 0),
  ]);
  return <GenreIndex counts={counts} study={study} />;
}
