// How the Study page and the Sacred texts page sort their books (D-121). Like genres (lib/genres.ts), a field is a
// set of rules over the raw seller categories; a book can be in several fields.

import type { BookType } from "@/lib/book-types";

export type StudyField = { slug: string; en: string; bn: string; match: RegExp; except?: RegExp };

const TESTS = /\bbcs\b|job preparation|recruitment|bank(ing)? (diploma|job)|judicial service|\bntrca\b|teachers? registration|ielts|toefl|\bgre\b|gmat|\bsat\b/i;

export const STUDY_FIELDS: StudyField[] = [
  { slug: "jobs", en: "Job tests", bn: "চাকরির প্রস্তুতি", match: /\bbcs\b|job preparation|recruitment|bank(ing)? (diploma|job)|judicial service|\bntrca\b|teachers? registration/i },
  { slug: "language-tests", en: "IELTS & language tests", bn: "আইইএলটিএস ও ভাষা পরীক্ষা", match: /ielts|toefl|\bgre\b|gmat|\bsat\b/i },
  { slug: "medicine", en: "Medicine & nursing", bn: "চিকিৎসা ও নার্সিং", match: /medical|medicine|nursing|dental|pharmac|anatomy|surgery|physiology/i, except: TESTS },
  { slug: "engineering", en: "Engineering", bn: "প্রকৌশল", match: /engineering|architecture/i, except: new RegExp(`computer|${TESTS.source}`, "i") },
  { slug: "computing", en: "Computing", bn: "কম্পিউটার", match: /computer|programming|software|information technology|\bict\b/i, except: TESTS },
  { slug: "law", en: "Law", bn: "আইন", match: /\blaws?\b|\blegal\b|\bllb\b/i, except: TESTS },
  { slug: "business", en: "Business & economics", bn: "ব্যবসা ও অর্থনীতি", match: /accounting|business|management|financ|marketing|banking|econom|\bbba\b|\bmba\b/i, except: TESTS },
  { slug: "science", en: "Science & mathematics", bn: "বিজ্ঞান ও গণিত", match: /physics|chemistry|\bmath|statistics|biology|botany|zoology|agricultur/i, except: TESTS },
  { slug: "arts", en: "Arts & social science", bn: "কলা ও সমাজবিজ্ঞান", match: /history|sociology|social (work|science)|political|philosophy|geography|psychology|(bangla|english|islamic studies|arabic) department|education/i, except: TESTS },
];

const BY_SLUG = new Map(STUDY_FIELDS.map((f) => [f.slug, f]));
export const getStudyField = (slug: string | undefined | null) => (slug ? BY_SLUG.get(slug) : undefined);
export const fieldHas = (f: StudyField, subject: string) => f.match.test(subject) && !f.except?.test(subject);

/** Whose sacred text it is. The words only sort a page of books a person already chose; they never make a book scripture. */
export const FAITHS = [
  // Islam first (the user, D-121), the others by English name.
  { slug: "islamic", en: "Islamic", bn: "ইসলামি", match: /islam|qur|koran|hadith|sunnah|কুরআন|কোরআন|কুরআনুল|হাদিস|হাদীস|বুখারি|বুখারী|মুসলিম শরীফ|তিরমি/i },
  { slug: "buddhist", en: "Buddhist", bn: "বৌদ্ধ", match: /buddh|tripi?ṭ?t?aka|dhammapada|ত্রিপিটক|ধম্মপদ|ধর্মপদ|সুত্ত|জাতক/i },
  { slug: "christian", en: "Christian", bn: "খ্রিস্টান", match: /christian|\bbible\b|testament|gospel|বাইবেল|ইঞ্জিল|সুসমাচার/i },
  { slug: "hindu", en: "Hindu", bn: "হিন্দু", match: /hindu|\bvedas?\b|upanishad|\bg[iī]t[aā]\b|purana|ramayana|mahabharata|গীতা|বেদ|উপনিষ|পুরাণ|রামায়ণ|রামায়ণ|মহাভারত|চণ্ডী/i },
] as const;
export const OTHER_FAITH = { slug: "other", en: "Other", bn: "অন্যান্য" } as const;
export type FaithSlug = (typeof FAITHS)[number]["slug"] | "other";
/** Only a hadith collection has a compiler to name; of any other sacred text an editor is just this printing's (also run in SQL). */
export const HADITH = "hadith|হাদিস|হাদীস|বুখারি|বুখারী|বোখারী|মুসলিম শরীফ|সহীহ মুসলিম|সহিহ মুসলিম|তিরমি|সালেহীন";
export const isHadith = (title: string, subjects: string[]) => new RegExp(HADITH, "i").test([title, ...subjects].join(" · "));
/**
 * The Quran has one page with its name and our own cover: no translator, publisher, year or editions (D-121).
 * Asked only of a book already typed as scripture: a book about the Quran is a book. Also run in SQL.
 */
export const QURAN = "কুরআন|কোরআন|কুরান|কোরান|qur.?an|koran";
export const isQuran = (type: BookType, title: string) => type === "scripture" && new RegExp(QURAN, "i").test(title);
export const QURAN_COVER = "/quran-cover.webp";
/** Every other sacred text has one of these flower covers, always the same one, never a shop's picture (D-121). */
export const FLOWER_COVERS = 12;
export const isFlowerCover = (url: string) => url.startsWith("/sacred/");
/** The same pick as SACRED_COVER in SQL (server/catalog/db.ts). */
export const sacredCover = (id: string, title: string) =>
  isQuran("scripture", title) ? QURAN_COVER : `/sacred/${(parseInt(id.slice(-2), 16) % FLOWER_COVERS) + 1}.svg`;
/** By its own title first: a seller files a Gita under "Hinduism" and, at times, a shelf of everything religious. */
export function faithOf(title: string, subjects: string[]): FaithSlug {
  const by = (text: string) => FAITHS.find((f) => f.match.test(text))?.slug;
  return by(title) ?? by(subjects.join(" · ")) ?? "other";
}
