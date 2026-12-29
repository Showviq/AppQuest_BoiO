// Sacred texts (D-121). Two levels: a faith's main texts get one plain page each, with our own short About and no
// translator, publisher, year or editions; the others (hadith collections, Puranas …) name their compiler or author.
// Asked only of a book already typed as scripture: a book about the Quran or the Gita is a book.

import type { BookType } from "@/lib/book-types";

const QURAN = "কুরআন|কোরআন|কুরান|কোরান|qur.?an|koran";

/**
 * The first that fits the title. `match` also runs in SQL: plain alternatives only.
 * The About texts keep one pattern for every faith: what it is, what its believers hold (said as theirs), what is in it.
 * Nothing on disputes, dates scholars disagree on, or other faiths. Changing one: catalog/RULES.md "Scripture".
 */
const MAIN_TEXTS: { match: string; about: { en: string; bn: string } }[] = [
  {
    match: QURAN,
    about: {
      en: "The Quran is the sacred book of Islam. Muslims believe it is the word of Allah, revealed in Arabic to the Prophet Muhammad (peace be upon him) over about 23 years. It has 114 surahs.",
      bn: "কুরআন ইসলাম ধর্মের পবিত্র গ্রন্থ। মুসলমানরা বিশ্বাস করেন, এটি আল্লাহর বাণী, যা আরবি ভাষায় প্রায় ২৩ বছর ধরে মহানবী হযরত মুহাম্মদ (সা.)-এর ওপর নাজিল হয়েছে। এতে ১১৪টি সূরা আছে।",
    },
  },
  {
    match: "নতুন নিয়ম|নতুন নিয়ম|new testament",
    about: {
      en: "The New Testament is the second part of the Christian Bible. Christians believe it was written under God's inspiration. Its 27 books tell of the life and teaching of Jesus Christ and of the first Christians. It was first written in Greek.",
      bn: "নতুন নিয়ম খ্রিস্টধর্মের পবিত্র গ্রন্থ বাইবেলের দ্বিতীয় ভাগ। খ্রিস্টানরা বিশ্বাস করেন, এটি ঈশ্বরের অনুপ্রেরণায় লেখা। এর ২৭টি পুস্তকে আছে যিশু খ্রিস্টের জীবন ও শিক্ষা এবং প্রথম যুগের খ্রিস্টানদের কথা। এটি প্রথমে গ্রিক ভাষায় লেখা হয়।",
    },
  },
  {
    match: "বাইবেল|bible",
    about: {
      en: "The Bible is the sacred book of Christianity. Christians believe it was written under God's inspiration. It brings together many books in two parts, the Old Testament and the New Testament. The list of books is not the same in every church.",
      bn: "বাইবেল খ্রিস্টধর্মের পবিত্র গ্রন্থ। খ্রিস্টানরা বিশ্বাস করেন, এটি ঈশ্বরের অনুপ্রেরণায় লেখা। এতে অনেকগুলো পুস্তক দুই ভাগে আছে: পুরাতন নিয়ম ও নতুন নিয়ম। সব মণ্ডলীতে পুস্তকের তালিকা এক নয়।",
    },
  },
  {
    match: "ভগব[দৎত]্? ?গীতা|^গীতা$|bhagavad.?g[iī]t[aā]",
    about: {
      en: "The Bhagavad Gita is a sacred book of Hinduism. Hindus revere it as the words of Lord Krishna. It is part of the Mahabharata, written in Sanskrit: in 18 chapters, Krishna speaks with Arjuna on the field of Kurukshetra about duty, knowledge and devotion.",
      bn: "শ্রীমদ্ভগবদ্গীতা হিন্দুধর্মের পবিত্র গ্রন্থ। হিন্দুরা একে ভগবান শ্রীকৃষ্ণের বাণী হিসেবে শ্রদ্ধা করেন। সংস্কৃত ভাষার এই গ্রন্থ মহাভারতের অংশ। এর ১৮টি অধ্যায়ে কুরুক্ষেত্রে অর্জুনের সঙ্গে শ্রীকৃষ্ণের কথোপকথনে কর্তব্য, জ্ঞান ও ভক্তির কথা আছে।",
    },
  },
  {
    match: "উপনিষ|upanishad",
    about: {
      en: "The Upanishads are sacred texts of Hinduism, in Sanskrit. The oldest of them are the closing part of the Vedas. Hindus hold them as shruti, “that which is heard”. They speak of the self (atman) and the ultimate reality (Brahman), often as talks between teacher and pupil.",
      bn: "উপনিষদ হিন্দুধর্মের পবিত্র গ্রন্থ, সংস্কৃত ভাষায়। প্রাচীন উপনিষদগুলো বেদের শেষ অংশ। হিন্দুরা একে শ্রুতি, অর্থাৎ ‘যা শোনা হয়েছে’, বলে মানেন। এতে আত্মা ও ব্রহ্মের কথা আছে, অনেক জায়গায় গুরু ও শিষ্যের কথোপকথনে।",
    },
  },
  {
    match: "ঋগ্‌?বেদ|ঋগ্বেদ|ঋগবেদ|সামবেদ|যজুর্বেদ|যজুর্ব্বেদ|অথর্ববেদ|অথর্ব্ববেদ|বেদ.?সংহিতা|^বেদ|[vV]eda",
    about: {
      en: "The Vedas are sacred texts of Hinduism, in ancient Sanskrit. Hindus hold them as shruti, “that which is heard”, not made by any person. There are four: the Rigveda, Samaveda, Yajurveda and Atharvaveda.",
      bn: "বেদ হিন্দুধর্মের পবিত্র গ্রন্থ, প্রাচীন সংস্কৃত ভাষায়। হিন্দুরা একে শ্রুতি (‘যা শোনা হয়েছে’) ও অপৌরুষেয় (কোনো মানুষের রচনা নয়) বলে মানেন। বেদ চারটি: ঋগ্বেদ, সামবেদ, যজুর্বেদ ও অথর্ববেদ।",
    },
  },
  {
    match: "ধম্মপদ|ধর্মপদ|ধর্ম্মপদ|dhammapada",
    about: {
      en: "The Dhammapada is a sacred book of Buddhism. Buddhists hold its verses as the words of the Buddha. It has 423 verses in Pali, in 26 chapters, and belongs to the Tripitaka.",
      bn: "ধম্মপদ বৌদ্ধধর্মের পবিত্র গ্রন্থ। বৌদ্ধরা এর গাথাগুলোকে গৌতম বুদ্ধের বাণী বলে মানেন। পালি ভাষার এই গ্রন্থে ২৬টি বর্গে ৪২৩টি গাথা আছে। এটি ত্রিপিটকের অংশ।",
    },
  },
  {
    match: "ত্রিপিটক|tripi[tṭ]aka|tipi[tṭ]aka",
    about: {
      en: "The Tripitaka is the sacred canon of Buddhism. Buddhists hold that it preserves the teaching of the Buddha. The name means “three baskets”. Its three parts are the Vinaya, the Sutta and the Abhidhamma. The Theravada canon is in Pali.",
      bn: "ত্রিপিটক বৌদ্ধধর্মের পবিত্র গ্রন্থ। বৌদ্ধরা মানেন, এতে গৌতম বুদ্ধের শিক্ষা রক্ষিত আছে। নামের অর্থ ‘তিনটি পেটিকা’। এর তিন ভাগ: বিনয় পিটক, সূত্র পিটক ও অভিধর্ম পিটক। থেরবাদী ত্রিপিটক পালি ভাষায়।",
    },
  },
];

/** Any main text, for SQL. */
export const MAIN_TEXT = MAIN_TEXTS.map((m) => m.match).join("|");
export const mainText = (type: BookType | undefined, title: string) => (type === "scripture" ? MAIN_TEXTS.find((m) => new RegExp(m.match, "i").test(title)) : undefined);

/** In a hadith collection whoever is credited, as author or editor, compiled it; of any other an editor is just this printing's (also run in SQL). */
export const HADITH = "hadith|হাদিস|হাদীস|বুখারি|বুখারী|বোখারী|মুসলিম শরীফ|সহীহ মুসলিম|সহিহ মুসলিম|তিরমি|সালেহীন";
export const isHadith = (title: string, subjects: string[]) => new RegExp(HADITH, "i").test([title, ...subjects].join(" · "));

/** Covers are ours, never a shop's picture: the Quran has its own, every other one of the flower covers, always the same one. */
const FLOWER_COVERS = 12;
export const isFlowerCover = (url: string) => url.startsWith("/sacred/");
export const sacredCover = (id: string, title: string) =>
  new RegExp(QURAN, "i").test(title) ? "/quran-cover.webp" : `/sacred/${(parseInt(id.slice(-2), 16) % FLOWER_COVERS) + 1}.svg`;
/** The same pick in SQL. */
export const sacredCoverSql = (id: string, title: string) =>
  `CASE WHEN ${title} ~* '${QURAN}' THEN '/quran-cover.webp' ELSE '/sacred/' || (('x' || right(${id}::text, 2))::bit(8)::int % ${FLOWER_COVERS} + 1) || '.svg' END`;
