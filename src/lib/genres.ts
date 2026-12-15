// Boi-O genres (D-028): one short reader-facing list, Bangla and English, with a few sub-genres.
// The catalog only has raw seller categories ("Contemporary Novel", "Poem- Bangla", "When 8-12:
// Story" …, ~15k of them), so each genre maps to raw subjects by rules: exact names plus
// case-insensitive regexes, minus `except`. A raw subject can belong to several genres
// ("Translated Novel" is Novel and Translated). The server turns a genre into its raw subject
// list once an hour (genreSubjects in server/catalog/db.ts) so SQL stays `subjects && $1`
// on the GIN index. Mirrors content.genre / content.genre_subject in db/.
// Mock books (genres: string[]) map through MOCK_GENRE.

import {
  Atom, Backpack, BookImage, BookOpen, Contact, Drama, Feather, Fingerprint, Flag, Ghost, Heart, Hourglass, Landmark,
  Languages, Laugh, MoonStar, Music, PenLine, Plane, Rocket, Scroll, ScrollText, Shapes, Sparkles, Sprout,
  type LucideIcon,
} from "lucide-react";

export type Genre = {
  slug: string;
  en: string;
  bn: string;
  icon: LucideIcon;
  /** Accent colour (icon, tile tint). Mid tones that read on light and dark surfaces. */
  tint: string;
  /** One line for the genre page header. */
  about: [string, string];
  /** Sub-genre of this slug. */
  parent?: string;
  /** Raw subjects that always belong (exact, case-insensitive). */
  exact?: string[];
  /** Raw subjects whose name fits (JS regex, case-insensitive). */
  match?: RegExp;
  /** …unless they also fit this. */
  except?: RegExp;
  /**
   * A subject the catalog build derives (serving.book_search, catalog/sql/002_serving.sql): when set, the genre is
   * exactly the works carrying it; exact / match / except only apply to a catalog built before the marker existed.
   */
  mark?: string;
};

/** D-058: a Bangla edition of a book first written in another language (catalog/RULES.md "Translated"). */
export const TRANSLATED_MARK = "Boi-O: translated into Bangla";

// Seller "department" textbooks and exam guides are not reading genres.
const TEXTBOOK = /department of|\bhsc\b|\bssc\b|admission|job preparation|engineering|medical|nursing|dental|class [0-9]/i;

export const GENRES: Genre[] = [
  {
    slug: "novel",
    en: "Novel",
    bn: "উপন্যাস",
    icon: BookOpen,
    tint: "#4f46e5",
    about: ["Long fiction, Bangla and from around the world.", "দীর্ঘ কথাসাহিত্য, বাংলা ও বিশ্বের।"],
    match: /novel|\bfiction\b/i,
    except: /graphic|comic|science fiction|non-?fiction/i,
  },
  {
    slug: "short-stories",
    en: "Short stories",
    bn: "ছোটগল্প",
    icon: ScrollText,
    tint: "#0d9488",
    about: ["Stories and story collections.", "গল্প ও গল্পসংকলন।"],
    match: /\bstor(y|ies)\b/i,
    except: /comic|graphic|histor|islamic stor/i,
  },
  {
    slug: "poetry",
    en: "Poetry",
    bn: "কবিতা",
    icon: Feather,
    tint: "#db2777",
    about: ["Poems, rhymes and songs.", "কবিতা, ছড়া ও গান।"],
    match: /\bpoe(m|ms|try|t|ts)\b|\brhymes?\b|\bsongs?\b/i,
    except: /criticism/i,
  },
  {
    slug: "rhymes",
    parent: "poetry",
    en: "Rhymes",
    bn: "ছড়া",
    icon: Music,
    tint: "#e11d48",
    about: ["Rhymes for all ages.", "সব বয়সের ছড়া।"],
    match: /\brhymes?\b/i,
  },
  {
    slug: "classics",
    en: "Classics",
    bn: "ক্লাসিক",
    icon: Landmark,
    tint: "#a16207",
    about: ["Books that have lasted.", "যে বই টিকে আছে সময় পেরিয়ে।"],
    match: /\bclassic/i,
  },
  {
    slug: "thriller-mystery",
    en: "Thriller & mystery",
    bn: "থ্রিলার ও রহস্য",
    icon: Fingerprint,
    tint: "#475569",
    about: ["Detectives, suspense and adventure.", "গোয়েন্দা, রহস্য আর রোমাঞ্চ।"],
    match: /thriller|mystery|detective|horror|supernatural|adventure/i,
  },
  {
    slug: "horror",
    parent: "thriller-mystery",
    en: "Horror",
    bn: "ভৌতিক",
    icon: Ghost,
    tint: "#7c3aed",
    about: ["Ghosts and the supernatural.", "ভূত আর অতিপ্রাকৃত।"],
    match: /horror|supernatural/i,
  },
  {
    slug: "sf-fantasy",
    en: "Science fiction & fantasy",
    bn: "সায়েন্স ফিকশন ও ফ্যান্টাসি",
    icon: Rocket,
    tint: "#2563eb",
    about: ["Other worlds, futures and magic.", "অন্য জগৎ, ভবিষ্যৎ আর জাদু।"],
    match: /science fiction|fantasy|\bmyth/i,
    except: /detective/i,
  },
  {
    slug: "romance",
    en: "Romance",
    bn: "প্রেম",
    icon: Heart,
    tint: "#e11d48",
    about: ["Love stories and love poems.", "প্রেমের গল্প, উপন্যাস ও কবিতা।"],
    match: /romanc|romantic|\blove\b/i,
  },
  {
    slug: "historical-fiction",
    en: "Historical fiction",
    bn: "ঐতিহাসিক উপন্যাস",
    icon: Hourglass,
    tint: "#b45309",
    about: ["Fiction set in the past.", "অতীতের পটভূমিতে লেখা কথাসাহিত্য।"],
    match: /historical (novel|fiction|stor)/i,
  },
  {
    slug: "children",
    en: "Children",
    bn: "শিশু",
    icon: Shapes,
    tint: "#ea580c",
    about: ["Picture books, fables and first stories.", "ছবির বই, উপকথা আর প্রথম গল্প।"],
    match: /\bchild|childish|when [048]-|fables?\b|primary learning/i,
    except: TEXTBOOK,
  },
  {
    slug: "teen",
    en: "Teen & young adult",
    bn: "কিশোর",
    icon: Backpack,
    tint: "#16a34a",
    about: ["Stories for readers from 12.", "বারো বছর থেকে পাঠকদের জন্য।"],
    match: /\bteens?\b|when 12-17|young adult/i,
    except: TEXTBOOK,
  },
  {
    slug: "translated",
    en: "Translated",
    bn: "অনুবাদ",
    icon: Languages,
    tint: "#0891b2",
    about: ["World books in Bangla.", "বিশ্বের বই বাংলায়।"],
    mark: TRANSLATED_MARK,
    match: /translat/i,
    except: /translations into english|tafseer/i,
  },
  {
    slug: "comics",
    en: "Comics & graphic",
    bn: "কমিকস ও গ্রাফিক",
    icon: BookImage,
    tint: "#ca8a04",
    about: ["Comics and graphic novels.", "কমিকস ও গ্রাফিক নভেল।"],
    match: /comic|graphic (novel|story)|pictorial/i,
  },
  {
    slug: "biography",
    en: "Biography & memoir",
    bn: "জীবনী ও স্মৃতিকথা",
    icon: Contact,
    tint: "#9333ea",
    about: ["Lives, memoirs, diaries and letters.", "জীবনী, আত্মজীবনী, ডায়েরি ও চিঠি।"],
    match:
      /biograph|memoir|memor(y|ies)\b|diar(y|ies)|letters|correspondence|interviews?|personal narratives|renowned persons|literary person|personalit|^(politicians|scientists?|singers|painters|journalists|revolutionaries|educators|nationalists|communists)$|bengali (authors|poets)|^authors, bengali/i,
    except: /memorials/i,
  },
  {
    slug: "history",
    en: "History",
    bn: "ইতিহাস",
    icon: Scroll,
    tint: "#92400e",
    about: ["Bangladesh, the subcontinent and the world.", "বাংলাদেশ, উপমহাদেশ ও বিশ্বের ইতিহাস।"],
    match: /histor|civilization|antiquities|language movement/i,
    except: /historical (novel|fiction|stor)|historically|history and criticism|islamic history/i,
  },
  {
    slug: "liberation-war",
    en: "Liberation War",
    bn: "মুক্তিযুদ্ধ",
    icon: Flag,
    tint: "#15803d",
    about: ["1971: history, memoirs, novels and poems.", "১৯৭১: ইতিহাস, স্মৃতি, উপন্যাস ও কবিতা।"],
    match: /liberation war|1971|freedom fighters|genocide|sector commander|sector based war/i,
  },
  {
    slug: "religion",
    en: "Religion & spirituality",
    bn: "ধর্ম ও আধ্যাত্মিকতা",
    icon: Sparkles,
    tint: "#0f766e",
    about: ["Faith, scripture and the spiritual life.", "বিশ্বাস, ধর্মগ্রন্থ ও আধ্যাত্মিক জীবন।"],
    match:
      /islam|hadith|quran|qur'aan|sirat|prophet|tafseer|salah|\bdua\b|sufism|spiritual|religio|hindu|faith|ramadan|fiqh|fatwa|tabligue|muslim|sunnah|afterlife|buddh|christian|bible|zikr|sahaba/i,
    except: TEXTBOOK,
  },
  {
    slug: "islamic",
    parent: "religion",
    en: "Islamic",
    bn: "ইসলামি",
    icon: MoonStar,
    tint: "#047857",
    about: ["Qur'an, hadith, seerah and Islamic life.", "কুরআন, হাদিস, সিরাত ও ইসলামি জীবন।"],
    match: /islam|hadith|quran|qur'aan|sirat|prophets|tafseer|salah|\bdua\b|ramadan|fiqh|fatwa|sunnah|sahaba|tabligue|muslim|zikr|tawbah|daoyat/i,
  },
  {
    slug: "science",
    en: "Science & nature",
    bn: "বিজ্ঞান ও প্রকৃতি",
    icon: Atom,
    tint: "#0284c7",
    about: ["Popular science, space, animals and the natural world.", "জনপ্রিয় বিজ্ঞান, মহাকাশ, প্রাণী ও প্রকৃতি।"],
    match: /\bscien(ce|tific|tists?)\b|\bnature\b|animal|space|astronomy|environment|outdoors/i,
    except: /science fiction|computer science|social science|political|\bscientist and|^scientists?$|islam & science/i,
  },
  {
    slug: "self-help",
    en: "Self-help",
    bn: "আত্মোন্নয়ন",
    icon: Sprout,
    tint: "#65a30d",
    about: ["Habits, motivation and a better life.", "অভ্যাস, অনুপ্রেরণা আর ভালো থাকা।"],
    match: /self-?help|self-?development|motivation|meditation|career development|ideal lifestyle|student life/i,
  },
  {
    slug: "essays",
    en: "Essays & criticism",
    bn: "প্রবন্ধ ও সমালোচনা",
    icon: PenLine,
    tint: "#6d28d9",
    about: ["Essays, columns and literary criticism.", "প্রবন্ধ, কলাম ও সাহিত্য সমালোচনা।"],
    match: /\barticles?\b|essay|criticism|\bcolumns?\b/i,
    except: TEXTBOOK,
  },
  {
    slug: "drama",
    en: "Drama",
    bn: "নাটক",
    icon: Drama,
    tint: "#be123c",
    about: ["Plays for the page and the stage.", "পড়ার ও মঞ্চের নাটক।"],
    match: /drama|\bplays?\b|theat(er|re)/i,
  },
  {
    slug: "travel",
    en: "Travel",
    bn: "ভ্রমণ",
    icon: Plane,
    tint: "#0369a1",
    about: ["Journeys near and far.", "কাছে-দূরের যাত্রা।"],
    match: /travel/i,
  },
  {
    slug: "humour",
    en: "Humour",
    bn: "রম্য",
    icon: Laugh,
    tint: "#d97706",
    about: ["Funny stories and satire.", "হাসির গল্প আর ব্যঙ্গ।"],
    match: /humou?r|jokes|delightful literature|satire/i,
  },
];

const BY_SLUG = new Map(GENRES.map((g) => [g.slug, g]));
export const getGenre = (slug: string | undefined | null) => (slug ? BY_SLUG.get(slug.toLowerCase()) : undefined);
export const topGenres = GENRES.filter((g) => !g.parent);
export const subGenres = (slug: string) => GENRES.filter((g) => g.parent === slug);
export const genreHref = (slug: string) => `/genre/${slug}`;

/** Does a raw catalog subject belong to the genre? */
/** marked: the catalog carries g.mark (false only on an older build, where the subject rules stand in). */
export function genreHas(g: Genre, subject: string, marked = true) {
  const s = subject.trim();
  if (g.mark && marked) return s === g.mark;
  if (g.exact?.some((x) => x.toLowerCase() === s.toLowerCase())) return true;
  return Boolean(g.match?.test(s) && !g.except?.test(s));
}

/** Genres of a set of raw subjects, best first (most matching subjects, then list order). */
export function genresOfSubjects(subjects: string[]): Genre[] {
  const score = new Map<Genre, number>();
  for (const g of GENRES) {
    const n = subjects.filter((s) => genreHas(g, s)).length;
    if (n) score.set(g, n);
  }
  // A sub-genre implies its parent: keep both, parent first.
  for (const g of [...score.keys()]) if (g.parent && !score.has(BY_SLUG.get(g.parent)!)) score.set(BY_SLUG.get(g.parent)!, score.get(g)!);
  return [...score.entries()].sort((a, b) => b[1] - a[1] || GENRES.indexOf(a[0]) - GENRES.indexOf(b[0])).map(([g]) => g);
}

/** Demo (mock) books carry simple genre words. */
export const MOCK_GENRE: Record<string, string> = {
  Classic: "classics",
  Fiction: "novel",
  Poetry: "poetry",
  Mystery: "thriller-mystery",
  Adventure: "thriller-mystery",
  "Young adult": "teen",
  Psychological: "novel",
  Philosophy: "essays",
  Memoir: "biography",
  History: "history",
  Dystopia: "sf-fantasy",
  // Group genres used before D-028
  "Bangla fiction": "novel",
  Thriller: "thriller-mystery",
  Romance: "romance",
  "Science fiction": "sf-fantasy",
  "World literature": "translated",
  "Children & YA": "teen",
};

/** A mock genre word, a genre slug or an old group label → the Boi-O genre. */
export const genreOfWord = (w: string) => getGenre(w) ?? getGenre(MOCK_GENRE[w]);

/** Genres for a book page: raw catalog subjects first, then the demo genre words, deduplicated. */
export function bookGenres(subjects: string[], words: string[] = []): Genre[] {
  const out = genresOfSubjects(subjects);
  for (const w of words) {
    const g = genreOfWord(w);
    if (g && !out.includes(g)) out.push(g);
  }
  return out;
}

/**
 * Genres whose name matches a search query (EN or BN, word start), for the suggest box.
 * Cheap: ~25 genres, no database.
 */
export function matchGenres(q: string, max = 3): Genre[] {
  const n = q.trim().toLowerCase();
  if (n.length < 2) return [];
  const hit = (s: string) => s.toLowerCase().split(/[\s&,·-]+/).some((w) => w.startsWith(n)) || s.toLowerCase().startsWith(n);
  return GENRES.filter((g) => hit(g.en) || hit(g.bn) || g.slug.startsWith(n)).slice(0, max);
}

/**
 * Old `/browse?subject=<key>` keys (SUBJECT_GROUPS before D-028) → genre slug. A subject that
 * is a genre slug or an old key filters by the genre; anything else is a raw subject.
 */
export const LEGACY_SUBJECT: Record<string, string> = {
  novel: "novel",
  story: "short-stories",
  poetry: "poetry",
  thriller: "thriller-mystery",
  children: "children",
  translated: "translated",
  islamic: "islamic",
};
export const genreOfSubjectParam = (s: string | undefined) => (s ? (getGenre(LEGACY_SUBJECT[s.toLowerCase()] ?? s) ?? undefined) : undefined);

/** Periods for lists (D-028): Classic up to 1960, Modern 1961 to two years ago, New the last two years. */
export type Period = "classic" | "modern" | "new";
export const PERIODS: { id: Period; en: string; bn: string }[] = [
  { id: "classic", en: "Classic · before 1960", bn: "ক্লাসিক · ১৯৬০-এর আগে" },
  { id: "modern", en: "Modern", bn: "আধুনিক" },
  { id: "new", en: "New · last 2 years", bn: "নতুন · গত ২ বছর" },
];
export const CLASSIC_UNTIL = 1960;
