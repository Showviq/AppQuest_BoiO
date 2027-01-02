// Boi-O genres (D-028): one short reader-facing list, Bangla and English, with a few sub-genres.
// The catalog only has raw seller categories ("Contemporary Novel", "Poem- Bangla", "When 8-12:
// Story" …, ~15k of them), so each genre maps to raw subjects by rules: exact names plus
// case-insensitive regexes, minus `except`. A raw subject can belong to several genres
// ("Translated Novel" is Novel and Translated). The server turns a genre into its raw subject
// list once an hour (genreSubjects in server/catalog/db.ts) so SQL stays `subjects && $1`
// on the GIN index. Mirrors content.genre / content.genre_subject in db/.
// Beyond the categories, the catalog adds genres to single books and takes wrong categories off them (GENRE_MARK).
// Mock books (genres: string[]) map through MOCK_GENRE.

import {
  Atom, Backpack, BookImage, BookOpen, Contact, Cpu, Drama, Feather, Fingerprint, Flag, Ghost, Globe, Heart, HeartPulse, Hourglass,
  Landmark, Languages, Laugh, Lightbulb, Map as MapIcon, MoonStar, Music, Palette, PenLine, Plane, Rocket, Scale, Scroll, ScrollText,
  Shapes, Sparkles, Sprout, TrendingUp,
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

/** D-058: a Bangla edition of a book first written in another language (docs/catalog/types.md "Translated"). */
export const TRANSLATED_MARK = "Boi-O: translated into Bangla";

/** D-095: a foreign book the catalog holds in no Bangla edition. "Found none", never "there is none". */
export const NO_BANGLA_MARK = "Boi-O: no Bangla edition found";

/**
 * A genre the catalog gives the book itself ("Boi-O genre: philosophy"), from library class numbers, title words, the
 * author's other books or a reader's check (docs/catalog/types.md "Genres"). A sub-genre's marker counts for its parent.
 */
export const GENRE_MARK = "Boi-O genre: ";

/** A topic the catalog gives a book (lib/topics.ts); never a genre, whatever words are in its name. */
export const TOPIC_MARK = "Boi-O topic: ";

// Seller "department" textbooks and exam guides are not reading genres.
const TEXTBOOK = /department of|\bhsc\b|\bssc\b|admission|job preparation|engineering|medical|nursing|dental|class [0-9]/i;
// A category of made-up writing is not also a subject genre ("Political Novel" is not Politics).
const FICTION = /novel|fiction|\bstor(y|ies)\b|\bpoe(m|ms|try)\b|\brhymes?\b|\bdrama\b|\bplays?\b|satire|in literature/i;
/** Fits none of these. */
const not = (...res: RegExp[]) => new RegExp(res.map((x) => x.source).join("|"), "i");

export const GENRES: Genre[] = [
  {
    slug: "novel",
    en: "Novel",
    bn: "উপন্যাস",
    icon: BookOpen,
    tint: "#4f46e5",
    about: ["Long fiction, Bangla and from around the world.", "দীর্ঘ কথাসাহিত্য, বাংলা ও বিশ্বের।"],
    match: /novel|\bfiction\b/i,
    except: /graphic|comic|science fiction|non-?fiction|short stories|novelists|biographical/i,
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
    // "Bengali Poets" are books about poets
    match: /\bpoe(m|ms|try)\b|\brhymes?\b|\bsongs?\b/i,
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
    except: /poems?\b/i, // "Poem and Rhyme" is a mixed shelf
  },
  {
    slug: "classics",
    en: "Classics",
    bn: "ক্লাসিক",
    icon: Landmark,
    tint: "#a16207",
    about: ["Books that have lasted.", "যে বই টিকে আছে সময় পেরিয়ে।"],
    match: /\bclassic/i,
    except: /classical music/i,
  },
  {
    slug: "thriller-mystery",
    en: "Thriller & mystery",
    bn: "থ্রিলার ও রহস্য",
    icon: Fingerprint,
    tint: "#475569",
    about: ["Detectives, suspense and adventure.", "গোয়েন্দা, রহস্য আর রোমাঞ্চ।"],
    match: /thriller|mystery|detective|horror|supernatural|adventure/i,
    except: /in literature/i,
  },
  {
    slug: "horror",
    parent: "thriller-mystery",
    en: "Horror",
    bn: "ভৌতিক",
    icon: Ghost,
    tint: "#7c3aed",
    about: ["Ghosts and the supernatural.", "ভূত আর অতিপ্রাকৃত।"],
    // "Mystery, Detective, Horror, Thriller …" is a mixed shelf, mostly not horror
    match: /horror|supernatural|ghost stor/i,
    except: /mystery|detective|thriller|in literature/i,
  },
  {
    slug: "sf-fantasy",
    en: "Science fiction & fantasy",
    bn: "সায়েন্স ফিকশন ও ফ্যান্টাসি",
    icon: Rocket,
    tint: "#2563eb",
    about: ["Other worlds, futures and magic.", "অন্য জগৎ, ভবিষ্যৎ আর জাদু।"],
    match: /science fiction|fantasy|\bmythological/i,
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
    except: /parenting|romanticism|religious|worship/i,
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
    except: not(TEXTBOOK, /women|child (welfare|marriage|labor|development|care|abuse)|childhood|childbirth/),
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
    match: /comic|graphic (novel|story)/i,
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
    except: /memorials|student life/i,
  },
  {
    slug: "history",
    en: "History",
    bn: "ইতিহাস",
    icon: Scroll,
    tint: "#92400e",
    about: ["Bangladesh, the subcontinent and the world.", "বাংলাদেশ, উপমহাদেশ ও বিশ্বের ইতিহাস।"],
    match: /histor|civilization|antiquities|language movement/i,
    except: not(FICTION, /historically|history and criticism|islamic history|department of/),
  },
  // Which of the two a history book is, the catalog says (genres.py `history_side`): "History" on a shelf does not tell.
  {
    slug: "history-bengal",
    parent: "history",
    en: "Bangladesh & Bengal",
    bn: "বাংলাদেশ ও বাংলা",
    icon: MapIcon,
    tint: "#166534",
    about: ["From ancient Bengal and the sultans to Bangladesh today.", "প্রাচীন বাংলা ও সুলতানি আমল থেকে আজকের বাংলাদেশ।"],
  },
  {
    slug: "history-world",
    parent: "history",
    en: "World history",
    bn: "বিশ্ব ইতিহাস",
    icon: Globe,
    tint: "#1d4ed8",
    about: ["India, Asia, Europe and the rest of the world.", "ভারত, এশিয়া, ইউরোপ ও বাকি পৃথিবী।"],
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
      /islam|hadith|quran|qur'aan|qurʼan|koran|sirat|prophet|tafseer|salah|\bdua\b|sufism|spiritual|religio|hindu(?!stan)|faith|ramadan|fiqh|fatwa|tabligue|muslim|sunnah|afterlife|buddh|christian|bible|zikr|sahaba|vaishnav|tantri|\bvedas?\b|upanishad/i,
    except: not(TEXTBOOK, /^(hindus|muslims)$|muslim (women|authors)/),
  },
  {
    slug: "islamic",
    parent: "religion",
    en: "Islamic",
    bn: "ইসলামি",
    icon: MoonStar,
    tint: "#047857",
    about: ["Qur'an, hadith, seerah and Islamic life.", "কুরআন, হাদিস, সিরাত ও ইসলামি জীবন।"],
    match: /islam|hadith|quran|qur'aan|qurʼan|koran|sirat|prophets|tafseer|salah|\bdua\b|ramadan|fiqh|fatwa|sunnah|sahaba|tabligue|muslim|zikr|tawbah|daoyat/i,
    except: not(TEXTBOOK, /^muslims$|muslim (women|authors)/), // libraries' "Muslims" is a people, not the faith
  },
  {
    slug: "science",
    en: "Science & nature",
    bn: "বিজ্ঞান ও প্রকৃতি",
    icon: Atom,
    tint: "#0284c7",
    about: ["Popular science, space, animals and the natural world.", "জনপ্রিয় বিজ্ঞান, মহাকাশ, প্রাণী ও প্রকৃতি।"],
    match: /\bscien(ce|tific|tists?)\b|\bnature\b|animal|space|astronomy|environment|outdoors|agricultur|farming|gardening|\b(biology|physics|ecology|botany|zoology|mathematics|birds?|climatic changes)\b/i,
    except: not(TEXTBOOK, FICTION, /computer science|social science|political|\bscientist and|^scientists?$|islam (&|and) science|library science|genius/),
  },
  {
    slug: "technology",
    en: "Technology & computing",
    bn: "প্রযুক্তি ও কম্পিউটার",
    icon: Cpu,
    tint: "#4f46e5",
    about: ["Computers, programming, the internet and how things work.", "কম্পিউটার, প্রোগ্রামিং, ইন্টারনেট ও প্রযুক্তি।"],
    match: /computer|programming|software|\binternet\b|information[ -]technology|artificial intelligence|\brobot|^technology$/i,
    // Not TEXTBOOK whole: shops file learn-to-code books under "Computer Science & Engineering".
    except: not(/department of|\bhsc\b|\bssc\b|\bbcs\b|admission|job preparation|class [0-9]|social aspects/, FICTION),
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
    except: /dramatists|play group|department of/i,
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
  {
    slug: "philosophy",
    en: "Philosophy",
    bn: "দর্শন",
    icon: Lightbulb,
    tint: "#7e22ce",
    about: ["Ideas, ethics and the meaning of things.", "ভাবনা, নৈতিকতা ও জীবনজিজ্ঞাসা।"],
    match: /philosoph|\bethics\b|\blogic\b|advaita|vedanta|metaphysic|aesthetics|existentialism|stoic/i,
    except: not(TEXTBOOK, FICTION),
  },
  {
    slug: "politics-society",
    en: "Politics & society",
    bn: "রাজনীতি ও সমাজ",
    icon: Scale,
    tint: "#b91c1c",
    about: ["Power, people, law, education and how we live together.", "ক্ষমতা, মানুষ, আইন, শিক্ষা ও সমাজজীবন।"],
    match:
      /politic|social (condition|life|aspect|polic|change|movement|problem|welfare|service|work|justice|class|science)|societ|government|democra|communis[mt]|socialism|nationalism|communalism|feminis|\bwomen|gender|human rights|civil (service|rights|society|law)|public administration|elections?\b|\blaws?\b|legal|constitution|terrorism|\bcastes?\b|dalit|\btribes?\b|adivasi|indigenous|ethnic|ethnology|refugee|rural|peasant|poverty|\bpoor\b|corruption|journalis[mt]|mass media|\beducation|foreign relations|international relation|globali[sz]ation|minorities|^(hindus|muslims)$|state and|and state/i,
    except: not(
      TEXTBOOK,
      FICTION,
      /history and criticism|political and social views|biograph|memoir|personal narratives|teen & educational|women.*(health|biograph)|health|islamic law|children|^when |evidence law|physical education/,
    ),
  },
  {
    slug: "business-economics",
    en: "Business & economics",
    bn: "ব্যবসা ও অর্থনীতি",
    icon: TrendingUp,
    tint: "#0e7490",
    about: ["Money, work, enterprise and economies.", "টাকা, কাজ, উদ্যোগ ও অর্থনীতি।"],
    match:
      /econom|business|entrepreneur|marketing|management|financ|investment|\bbank(s|ing)?\b|accounting|\bindustr|commerc|\btrade\b|freelanc|branding|\bbudget|capitalism|micro-?credit|rural credit/i,
    except: not(TEXTBOOK, FICTION, /home economics|(water|waste|disaster|crop|soil|classroom|natural resources) management|trade union/),
  },
  {
    slug: "health-food",
    en: "Health & food",
    bn: "স্বাস্থ্য ও রান্না",
    icon: HeartPulse,
    tint: "#dc2626",
    about: ["Body, mind, parenting and the kitchen.", "শরীর, মন, সন্তান পালন ও রান্নাঘর।"],
    match:
      /health|\bmedicine\b|medical care|recipe|\bcook|nutrition|fitness|\byoga\b|\bdiet|disease|parenting|pregnan|ayurved|hom(o?)eopath|psycholog|counsel|skin care|\bexercise\b/i,
    except: not(FICTION, /department of|nursing|dental|engineering|admission/),
  },
  {
    slug: "arts-music",
    en: "Arts & music",
    bn: "শিল্প ও সংগীত",
    icon: Palette,
    tint: "#c026d3",
    about: ["Painting, film, photography, music and dance.", "চিত্রকলা, চলচ্চিত্র, আলোকচিত্র, সংগীত ও নৃত্য।"],
    match:
      /\barts?\b|\bartists?\b|painting|painters|\bmusic|\bfilms?\b|cinema|motion pictures?\b|photograph|\bdance|architecture|sculpture|^singers$|^notation$|drawing|calligraphy|handicraft|decoration and ornament|pictorial works/i,
    except: not(TEXTBOOK, FICTION, /artist and literary|poet, musician|martial/),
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
  if (s.startsWith(TOPIC_MARK)) return false;
  if (s.startsWith(GENRE_MARK)) return s === GENRE_MARK + g.slug || BY_SLUG.get(s.slice(GENRE_MARK.length))?.parent === g.slug;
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
  Philosophy: "philosophy",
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
 * Cheap: ~30 genres, no database.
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
