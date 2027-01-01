import { GENRES, genreHref } from "@/lib/genres";
import { FEATURED_TOPICS, topicHref } from "@/lib/topics";

/**
 * Keeps the lists every visitor shares (Discover rails, genres, author and publisher rankings) ready:
 * the server asks itself for those pages when it starts and now and then, so a restart or a new catalog
 * snapshot is computed for by nobody's visit. One page at a time: the server is small.
 */
const PAGES = ["/", "/discover", "/browse", "/browse?sort=newest", "/genre", "/authors", "/publishers", "/topic", ...GENRES.map((g) => genreHref(g.slug)), ...[...FEATURED_TOPICS, "bangabandhu", "folk-culture"].map(topicHref)];
const EVERY = 10 * 60_000;

export function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "production" || process.env.NEXT_PHASE === "phase-production-build") return;
  const warm = async () => {
    for (const p of PAGES)
      await fetch(`http://127.0.0.1:${process.env.PORT ?? 3000}${p}`, { cache: "no-store", signal: AbortSignal.timeout(60_000) })
        .then((r) => r.arrayBuffer())
        .catch(() => {});
  };
  setTimeout(warm, 2_000).unref();
  setInterval(warm, EVERY).unref();
}
