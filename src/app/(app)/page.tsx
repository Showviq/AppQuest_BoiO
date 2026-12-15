import { HomeView } from "@/components/home/home-view";
import { newBooks } from "@/server/catalog/db";

export const dynamic = "force-dynamic";

/** Home: the client view, plus the catalog's New books (cached; empty while the catalog is offline). */
export default async function Home() {
  const fresh = await newBooks().catch(() => []);
  return <HomeView newBooks={fresh} />;
}
