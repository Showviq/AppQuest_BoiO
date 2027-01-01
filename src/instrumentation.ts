import { GENRES, genreHref } from "@/lib/genres";
import { FEATURED_TOPICS, topicHref } from "@/lib/topics";

/**
 * Keeps the lists every visitor shares (Discover rails, genres, author and publisher rankings) ready:
 * the server asks itself for those pages when it starts and now and then, so a restart or a new catalog
 * snapshot is computed for by nobody's visit. One page at a time: the server is small. The only warm-up there is:
 * nothing else has to ask for pages after a deploy or a snapshot load.
 */
const PAGES = ["/", "/discover", "/browse", "/browse?sort=newest", "/genre", "/authors", "/publishers", "/topic", ...GENRES.map((g) => genreHref(g.slug)), ...[...FEATURED_TOPICS, "bangabandhu", "folk-culture"].map(topicHref)];
const EVERY = 10 * 60_000;
const DAY = 24 * 60 * 60_000;

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "production" || process.env.NEXT_PHASE === "phase-production-build") return;
  const warm = async () => {
    for (const p of PAGES)
      await fetch(`http://127.0.0.1:${process.env.PORT ?? 3000}${p}`, { cache: "no-store", signal: AbortSignal.timeout(60_000) })
        .then((r) => r.arrayBuffer())
        .catch(() => {});
  };
  setTimeout(warm, 2_000).unref();
  setInterval(warm, EVERY).unref();

  // In this form the bundler leaves it out of the edge build, which has no files.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { sweepPageCache } = await import("@/server/page-cache-sweep");
    setTimeout(sweepPageCache, EVERY / 2).unref(); // not while the first lists are made
    setInterval(sweepPageCache, DAY).unref();
  }
}
