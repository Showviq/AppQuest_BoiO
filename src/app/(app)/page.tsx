import { HomeView } from "@/components/home/home-view";
import { books } from "@/lib/mock-data";
import { getSessionUserId } from "@/server/auth/session";
import { popularCharacters } from "@/server/characters";
import { openPoll } from "@/server/reader/polls";
import { coversOf, newBooks, popularBooks } from "@/server/catalog/db";

export const dynamic = "force-dynamic";

/** Home: the client view, plus the catalog's New and Popular books and the sample books' covers (cached; empty while the catalog is offline). */
export default async function Home() {
  const [fresh, popular, covers, characters, poll] = await Promise.all([
    newBooks().catch(() => []),
    popularBooks().catch(() => []),
    coversOf(books.map((b) => b.id)).catch(() => ({})),
    popularCharacters().catch(() => []),
    getSessionUserId().then(openPoll).catch(() => null),
  ]);
  return <HomeView newBooks={fresh} popularBooks={popular} covers={covers} characters={characters} poll={poll} />;
}
