// Where each section lives in the app, so breadcrumbs and "back" agree.
// Keyed by the first path segment. `parent` is the section a user came from.

type Section = { label: string; bn?: string; parent?: string };

const sections: Record<string, Section> = {
  "/": { bn: "হোম", label: "Home" },
  "/discover": { bn: "আবিষ্কার", label: "Discover", parent: "/" },
  "/library": { bn: "লাইব্রেরি", label: "Library", parent: "/" },
  "/community": { bn: "কমিউনিটি", label: "Community", parent: "/" },
  "/profile": { bn: "প্রোফাইল", label: "Profile", parent: "/" },
  "/more": { bn: "আরও", label: "More", parent: "/" },

  "/activity": { bn: "অ্যাক্টিভিটি", label: "Activity", parent: "/" },

  "/search": { bn: "খুঁজুন", label: "Search", parent: "/discover" },
  "/browse": { bn: "ব্রাউজ", label: "Browse", parent: "/discover" },
  "/moods": { bn: "মুড", label: "Moods", parent: "/discover" },
  "/scan": { bn: "স্ক্যান", label: "Scan", parent: "/discover" },
  "/book": { bn: "বই", label: "Books", parent: "/discover" },
  "/author": { bn: "লেখক", label: "Authors", parent: "/authors" },
  "/publisher": { bn: "প্রকাশক", label: "Publishers", parent: "/publishers" },
  "/authors": { bn: "লেখক", label: "Authors", parent: "/discover" },
  "/publishers": { bn: "প্রকাশক", label: "Publishers", parent: "/discover" },
  "/shelf": { bn: "শেলফ", label: "Shelves", parent: "/discover" },

  "/diary": { bn: "ডায়েরি", label: "Diary", parent: "/library" },
  "/goals": { bn: "লক্ষ্য", label: "Goals", parent: "/library" },
  "/stats": { bn: "পরিসংখ্যান", label: "Stats", parent: "/library" },
  "/shelves": { bn: "শেলফ", label: "Shelves", parent: "/profile" },
  "/quote": { bn: "উদ্ধৃতি কার্ড", label: "Quote card", parent: "/library" },

  "/clubs": { bn: "বুক ক্লাব", label: "Book clubs", parent: "/community" },
  "/compose": { bn: "বই লগ করুন", label: "Log a book", parent: "/" },
  "/post": { bn: "পোস্ট", label: "Post", parent: "/" },
  "/review": { bn: "রিভিউ", label: "Review", parent: "/" },
  "/u": { bn: "পাঠক", label: "Readers", parent: "/community" },

  "/market": { bn: "মার্কেটপ্লেস", label: "Marketplace", parent: "/more" },
  "/audio": { bn: "অডিওবুক", label: "Audiobooks", parent: "/more" },
  "/story": { bn: "গল্প", label: "Stories", parent: "/more" },
  "/characters": { bn: "চরিত্র", label: "Characters", parent: "/more" },
  "/quiz": { bn: "কুইজ", label: "Quizzes", parent: "/more" },
  "/achievements": { bn: "অর্জন", label: "Achievements", parent: "/more" },
  "/leaderboard": { bn: "লিডারবোর্ড", label: "Leaderboard", parent: "/achievements" },
  "/events": { bn: "ইভেন্ট", label: "Events", parent: "/more" },
  "/boimela": { bn: "বইমেলা", label: "Boi Mela", parent: "/more" },
  "/magazine": { bn: "ম্যাগাজিন", label: "Magazine", parent: "/more" },
  "/settings": { bn: "সেটিংস", label: "Settings", parent: "/profile" },
  "/partner": { bn: "পার্টনার", label: "Partner", parent: "/more" },
  "/studio": { bn: "স্টুডিও", label: "Studio", parent: "/more" },
  "/admin": { bn: "অ্যাডমিন", label: "Admin", parent: "/more" },
};

// Sections that are only containers for /x/[id] pages (no index page of their own).
const noIndex = new Set(["/book", "/author", "/publisher", "/post", "/review", "/u", "/story", "/admin", "/shelf"]);

export type Crumb = { href: string; label: string; bn?: string };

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
    trail.unshift({ href: at, label: s.label, bn: s.bn });
    at = s.parent;
  }
  return trail;
}
