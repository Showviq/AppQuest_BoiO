// Where each section lives in the app, so breadcrumbs and "back" agree.
// Keyed by the first path segment. `parent` is the section a user came from.

type Section = { label: string; parent?: string };

const sections: Record<string, Section> = {
  "/": { label: "Home" },
  "/discover": { label: "Discover", parent: "/" },
  "/library": { label: "Library", parent: "/" },
  "/community": { label: "Community", parent: "/" },
  "/profile": { label: "Profile", parent: "/" },
  "/more": { label: "More", parent: "/" },

  "/search": { label: "Search", parent: "/discover" },
  "/browse": { label: "Browse", parent: "/discover" },
  "/moods": { label: "Moods", parent: "/discover" },
  "/scan": { label: "Scan", parent: "/discover" },
  "/book": { label: "Books", parent: "/discover" },
  "/author": { label: "Authors", parent: "/discover" },
  "/publisher": { label: "Publishers", parent: "/more" },

  "/diary": { label: "Diary", parent: "/library" },
  "/goals": { label: "Goals", parent: "/library" },
  "/stats": { label: "Stats", parent: "/library" },
  "/shelves": { label: "Shelves", parent: "/library" },
  "/quote": { label: "Quote card", parent: "/library" },

  "/clubs": { label: "Book clubs", parent: "/community" },
  "/compose": { label: "New post", parent: "/" },
  "/post": { label: "Post", parent: "/" },
  "/review": { label: "Review", parent: "/" },
  "/u": { label: "Readers", parent: "/community" },

  "/market": { label: "Marketplace", parent: "/more" },
  "/audio": { label: "Audiobooks", parent: "/more" },
  "/story": { label: "Stories", parent: "/more" },
  "/characters": { label: "Characters", parent: "/more" },
  "/quiz": { label: "Quizzes", parent: "/more" },
  "/achievements": { label: "Achievements", parent: "/more" },
  "/leaderboard": { label: "Leaderboard", parent: "/achievements" },
  "/events": { label: "Events", parent: "/more" },
  "/boimela": { label: "Boi Mela", parent: "/more" },
  "/magazine": { label: "Magazine", parent: "/more" },
  "/settings": { label: "Settings", parent: "/profile" },
  "/partner": { label: "Partner", parent: "/more" },
  "/studio": { label: "Studio", parent: "/more" },
  "/admin": { label: "Admin", parent: "/more" },
};

// Sections that are only containers for /x/[id] pages (no index page of their own).
const noIndex = new Set(["/book", "/author", "/publisher", "/post", "/review", "/u", "/story", "/admin"]);

export type Crumb = { href: string; label: string };

/** Ancestor trail for a path, ending at the page's parent (the h1 names the page itself). */
export function crumbsFor(path: string): Crumb[] {
  const segs = path.split("/").filter(Boolean);
  if (segs.length === 0) return [];
  const root = `/${segs[0]}`;
  const trail: Crumb[] = [];
  // A detail page's parent is its section (when it has an index page).
  let at: string | undefined = segs.length > 1 && !noIndex.has(root) ? root : sections[root]?.parent;
  const seen = new Set<string>();
  while (at && !seen.has(at)) {
    seen.add(at);
    const s = sections[at];
    if (!s) break;
    trail.unshift({ href: at, label: s.label });
    at = s.parent;
  }
  return trail;
}
