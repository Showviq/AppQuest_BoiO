// Where each section lives in the app, so breadcrumbs and "back" agree.
// Keyed by the first path segment. `parent` is the section a user came from.

type Section = { label: string; bn?: string; parent?: string };

const sections: Record<string, Section> = {
  "/": { bn: "হোম", label: "Home" },
  "/discover": { bn: "আবিষ্কার", label: "Discover", parent: "/" },
  "/library": { bn: "লাইব্রেরি", label: "Library", parent: "/profile" },
  "/community": { bn: "কমিউনিটি", label: "Community", parent: "/" },
  "/reviews": { bn: "রিভিউ", label: "Reviews", parent: "/community" },
  "/pieces": { bn: "রচনা", label: "Pieces", parent: "/community" },
  "/profile": { bn: "প্রোফাইল", label: "Profile", parent: "/" },
  "/more": { bn: "আরও", label: "More", parent: "/" },

  "/polls": { bn: "পোল", label: "Polls", parent: "/community" },
  "/activity": { bn: "অ্যাক্টিভিটি", label: "Activity", parent: "/community" },

  "/search": { bn: "খুঁজুন", label: "Search", parent: "/discover" },
  "/browse": { bn: "ব্রাউজ", label: "Browse", parent: "/discover" },
  "/genre": { bn: "ধরন", label: "Genres", parent: "/discover" },
  "/study": { bn: "পড়াশোনা", label: "Study", parent: "/genre" },
  "/sacred-texts": { bn: "ধর্মগ্রন্থ", label: "Sacred texts", parent: "/genre" },
  "/request-book": { bn: "বই যোগের অনুরোধ", label: "Request a book", parent: "/search" },
  "/scan": { bn: "স্ক্যান", label: "Scan", parent: "/discover" },
  "/book": { bn: "বই", label: "Books", parent: "/discover" },
  "/author": { bn: "লেখক", label: "Authors", parent: "/authors" },
  "/publisher": { bn: "প্রকাশক", label: "Publishers", parent: "/publishers" },
  "/authors": { bn: "লেখক", label: "Authors", parent: "/discover" },
  "/topic": { bn: "বিষয়", label: "Topics", parent: "/discover" },
  "/authors/all": { bn: "সব লেখক", label: "All authors", parent: "/authors" },
  "/publishers": { bn: "প্রকাশক", label: "Publishers", parent: "/discover" },
  "/shelf": { bn: "শেলফ", label: "Shelves", parent: "/discover" },

  "/diary": { bn: "ডায়েরি", label: "Diary", parent: "/library" },
  "/goals": { bn: "লক্ষ্য", label: "Goals", parent: "/profile" },
  "/stats": { bn: "পরিসংখ্যান", label: "Stats", parent: "/profile" },
  "/year": { bn: "বইয়ের বছর", label: "Year in Books", parent: "/profile" },
  "/shelves": { bn: "শেলফ", label: "Shelves", parent: "/library" },
  "/shelves/explore": { bn: "শেলফ খুঁজুন", label: "Explore shelves", parent: "/discover" },
  "/highlights": { bn: "হাইলাইট", label: "Highlights", parent: "/library" },
  // Full paths (checked before the first segment): Browse is Community (D-059), the card belongs to mine.
  "/highlights/browse": { bn: "পাঠকদের হাইলাইট", label: "Readers' highlights", parent: "/community" },
  "/highlights/card": { bn: "কার্ড", label: "Card", parent: "/highlights" },

  "/thread": { bn: "আলোচনা", label: "Thread", parent: "/community" },
  "/compose": { bn: "রিভিউ লিখুন", label: "Write a review", parent: "/" },
  "/post": { bn: "পোস্ট", label: "Post", parent: "/pieces" },
  "/review": { bn: "রিভিউ", label: "Review", parent: "/" },
  "/u": { bn: "পাঠক", label: "Readers", parent: "/community" },

  "/audio": { bn: "অডিওবুক", label: "Audiobooks", parent: "/more" },
  "/classics": { bn: "চিত্রকথা", label: "Illustrated Classics", parent: "/more" },
  "/characters": { bn: "চরিত্র", label: "Characters", parent: "/more" },
  "/characters/all": { bn: "সব চরিত্র", label: "All characters", parent: "/characters" },
  "/quiz": { bn: "আজকের কুইজ", label: "Daily quiz", parent: "/more" },
  "/quiz/which-character": { bn: "আপনি কোন চরিত্র?", label: "Which character are you?", parent: "/characters" },
  "/achievements": { bn: "অর্জন", label: "Achievements", parent: "/profile" },
  "/leaderboard": { bn: "লিডারবোর্ড", label: "Leaderboard", parent: "/achievements" },
  "/events": { bn: "ইভেন্ট", label: "Events", parent: "/more" },
  "/boimela": { bn: "বইমেলা", label: "Boi Mela", parent: "/more" },
  "/magazine": { bn: "সাময়িকী", label: "Magazine", parent: "/more" },
  "/settings": { bn: "সেটিংস", label: "Settings", parent: "/profile" },
  "/settings/profile": { bn: "প্রোফাইল সম্পাদনা", label: "Edit profile", parent: "/profile" },
  "/studio": { bn: "স্টুডিও", label: "Studio", parent: "/more" },
};

// Sections that are only containers for /x/[id] pages (no index page of their own).
const noIndex = new Set(["/book", "/author", "/publisher", "/post", "/review", "/u", "/shelf", "/thread"]);

// Detail pages whose fallback parent is not the section index: a highlight (/highlights/[id])
// may be anyone's, so it falls back to Browse. Back itself uses history when there is one.
const detailParent: Record<string, string> = { "/highlights": "/highlights/browse" };

export type Crumb = { href: string; label: string; bn?: string };

/** Ancestor trail for a path, ending at the page's parent (the h1 names the page itself). */
export function crumbsFor(path: string): Crumb[] {
  const segs = path.split("/").filter(Boolean);
  if (segs.length === 0) return [];
  const root = `/${segs[0]}`;
  const trail: Crumb[] = [];
  // A page with its own entry starts at its parent; a detail page's parent is its section
  // (when it has an index page), or the section's list for detail pages (detailParent).
  const exact = segs.length > 1 ? sections[`/${segs.join("/")}`] : undefined;
  let at: string | undefined = exact
    ? exact.parent
    : segs.length > 1 && !noIndex.has(root)
      ? detailParent[root] ?? root
      : sections[root]?.parent;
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

/**
 * Pages that are only a UI today (D-036): sample data, nothing saved to the reader's account. The app
 * layout shows the shared Demo label on them. Remove a path here in the same change that makes it real.
 */
const demoPaths = [
  // Later layers (D-035): reading, play, partners, events. The marketplace is off for now (D-048).
  "/audio", "/classics", "/magazine", "/quiz", "/achievements", "/leaderboard",
  "/events", "/boimela", "/goals", "/stats", "/year",
];

/** Real pages under a section that is otherwise a demo. */
const realPaths = ["/quiz/which-character"];

/** Tabs that are real on a page that is otherwise a demo, and the other way round. */
const realTabs: Record<string, string[]> = { "/community": ["readers", "groups"] };
const demoTabs: Record<string, string[]> = { "/studio": ["insights"] };

/**
 * Real for a signed-in reader (PostgreSQL, D-036 chunk B); signed out they still show other readers'
 * sample data, so they carry the Demo label then. My own pages (library, diary, shelves, highlights)
 * are real signed out too: empty, or what the reader saved on this device (D-060).
 */
const guestDemoPaths = ["/community", "/reviews", "/compose", "/profile", "/highlights/browse"];

const under = (list: string[], path: string) => list.some((p) => path === p || path.startsWith(`${p}/`));

/** `tab` is the page's ?tab= (Community's sub-tabs). */
export function isDemoPath(path: string, signedIn = true, tab?: string | null) {
  if (realPaths.includes(path)) return false;
  if (tab && realTabs[path]?.includes(tab)) return false;
  if (tab && demoTabs[path]?.includes(tab)) return true;
  // A group's own page (/community/<id>) is real for everyone; the list follows the rule below.
  if (path.startsWith("/community/")) return false;
  return under(demoPaths, path) || (!signedIn && under(guestDemoPaths, path));
}
