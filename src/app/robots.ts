import type { MetadataRoute } from "next";

/** Crawlers read every book, author and list, but not searches or far pages: each of those is worked out for that one visit. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      // The longest rule that fits wins, so pages 2 to 9 stay open.
      allow: ["/", ...[2, 3, 4, 5, 6, 7, 8, 9].map((n) => `/*?page=${n}$`)],
      disallow: ["/*?q=", "/*&q=", "/*?page=", "/*&page=", "/api/catalog/", "/staff"],
    },
  };
}
