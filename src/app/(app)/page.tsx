import { HomeView } from "@/components/home/home-view";
import { books } from "@/lib/mock-data";
import { coversOf, newBooks, popularBooks } from "@/server/catalog/db";

export const dynamic = "force-dynamic";

/** Home: the client view, plus the catalog's New and Popular books and the sample books' covers (cached; empty while the catalog is offline). */
export default async function Home() {
  const [fresh, popular, covers] = await Promise.all([
    newBooks().catch(() => []),
    popularBooks().catch(() => []),
    coversOf(books.map((b) => b.id)).catch(() => ({})),
  ]);
  return <HomeView newBooks={fresh} popularBooks={popular} covers={covers} />;
}
