// More demo readers (D-036, D-079), so "Similar taste", "Read by" and the rest have someone to match.
// The people are invented: no real person's name is used on purpose, none can sign in, all are is_demo
// (removed by seed-demo.mts --remove with everything they wrote). Their books are real catalog books, found
// by author and title; a missing one is skipped, not guessed. Reviews give an opinion, never a fact about a book.
// Same input, same readers: every "random" choice comes from the handle.

import { createHash } from "node:crypto";

type Query = (text: string, values?: unknown[]) => Promise<{ rows: Record<string, string>[]; rowCount: number | null }>;

const HA = "হুমায়ূন আহমেদ";
const RAY = "সত্যজিৎ রায়";
const BIBHUTI = "বিভূতিভূষণ বন্দ্যোপাধ্যায়";
const SARAT = "শরৎচন্দ্র চট্টোপাধ্যায়";
const TAGORE = "রবীন্দ্রনাথ ঠাকুর";
const ILIAS = "আখতারুজ্জামান ইলিয়াস";
const SAMARESH = "সমরেশ মজুমদার";
const SHARADINDU = "শরদিন্দু বন্দ্যোপাধ্যায়";
const NAZIM = "মোহাম্মদ নাজিম উদ্দিন";
const SHIRSHENDU = "শীর্ষেন্দু মুখোপাধ্যায়";
const DAS = "জীবনানন্দ দাশ";
const ZAFAR = "মুহম্মদ জাফর ইকবাল";
const IMAM = "জাহানারা ইমাম";
const SUNIL = "সুনীল গঙ্গোপাধ্যায়";
const MANIK = "মানিক বন্দ্যোপাধ্যায়";
const TARA = "তারাশঙ্কর বন্দ্যোপাধ্যায়";
const RAIHAN = "জহির রায়হান";
const MUJTABA = "সৈয়দ মুজতবা আলী";
const NAZRUL = "কাজী নজরুল ইসলাম";
const SELINA = "সেলিনা হোসেন";
const ZAHIR = "শহীদুল জহির";
const SOFA = "আহমদ ছফা";
const AZIZUL = "হাসান আজিজুল হক";
const HAQ = "সৈয়দ শামসুল হক";
const RAHMAN = "শামসুর রাহমান";
const SUKUMAR = "সুকুমার রায়";
const GUHA = "বুদ্ধদেব গুহ";
const DEVI = "মহাশ্বেতা দেবী";
const ORWELL = "জর্জ অরওয়েল";
const COELHO = "পাওলো কোয়েলহো";

type Theme = { genres: string[]; authors: string[]; books: [author: string, title: string][] };
/** Best known first: a reader takes more from the top, so readers of one theme share books. */
const THEMES = {
  classic: {
    genres: ["Classic", "Fiction"],
    authors: [BIBHUTI, SARAT],
    books: [
      [BIBHUTI, "পথের পাঁচালী"], [SARAT, "দেবদাস"], [MANIK, "পদ্মানদীর মাঝি"], [BIBHUTI, "আরণ্যক"], [SARAT, "শ্রীকান্ত"], [TAGORE, "শেষের কবিতা"],
      [BIBHUTI, "অপরাজিত"], [MANIK, "পুতুলনাচের ইতিকথা"], [TAGORE, "চোখের বালি"], [TARA, "কবি"], [SARAT, "গৃহদাহ"], [TAGORE, "গল্পগুচ্ছ"],
      [BIBHUTI, "আদর্শ হিন্দু হোটেল"], [TAGORE, "গোরা"], [TARA, "গণদেবতা"], [SARAT, "পরিণীতা"], [SARAT, "পথের দাবী"], [TARA, "হাঁসুলী বাঁকের উপকথা"],
      [TAGORE, "ঘরে বাইরে"], [BIBHUTI, "ইছামতী"], [TARA, "আরোগ্য নিকেতন"], [MANIK, "দিবারাত্রির কাব্য"],
    ],
  },
  humayun: {
    genres: ["Fiction", "Psychological"],
    authors: [HA],
    books: [
      [HA, "নন্দিত নরকে"], [HA, "শঙ্খনীল কারাগার"], [HA, "দেবী"], [HA, "কোথাও কেউ নেই"], [HA, "হিমু"], [HA, "ময়ূরাক্ষী"], [HA, "জোছনা ও জননীর গল্প"],
      [HA, "নিশীথিনী"], [HA, "আগুনের পরশমণি"], [HA, "বহুব্রীহি"], [HA, "প্রিয়তমেষু"], [HA, "দেয়াল"], [HA, "শ্যামল ছায়া"], [HA, "তন্দ্রাবিলাস"],
      [HA, "অমানুষ"], [HA, "এই বসন্তে"], [HA, "দিনের শেষে"], [HA, "অন্ধকারের গান"],
    ],
  },
  mystery: {
    genres: ["Mystery", "Adventure"],
    authors: [RAY, NAZIM],
    books: [
      [RAY, "বাদশাহী আংটি"], [RAY, "গ্যাংটকে গণ্ডগোল"], [SHARADINDU, "ব্যোমকেশ সমগ্র"], [NAZIM, "নেমেসিস"], [RAY, "জয় বাবা ফেলুনাথ"], [NAZIM, "কন্ট্রাক্ট"],
      [RAY, "টিনটোরেটোর যীশু"], [NAZIM, "কনফেশন"], [SHARADINDU, "ঝিন্দের বন্দী"], [NAZIM, "করাচি"], [RAY, "ফেলুদা এন্ড কোং"], [HA, "দেবী"],
      [NAZIM, "কন্ট্রোল"], [RAY, "কোলকাতায় ফেলুদা"], ["নীহাররঞ্জন গুপ্ত", "কালো ভ্রমর"], ["আগাথা ক্রিস্টি", "And Then There Were None"], [HA, "নিশীথিনী"],
    ],
  },
  poetry: {
    genres: ["Poetry", "Classic"],
    authors: [DAS, TAGORE],
    books: [
      [DAS, "বনলতা সেন"], [DAS, "রূপসী বাংলা"], [TAGORE, "গীতাঞ্জলি"], [NAZRUL, "অগ্নিবীণা"], ["হেলাল হাফিজ", "যে জলে আগুন জ্বলে"], [TAGORE, "সঞ্চয়িতা"],
      [NAZRUL, "সঞ্চিতা"], [RAHMAN, "বন্দী শিবির থেকে"], [DAS, "ধূসর পাণ্ডুলিপি"], [TAGORE, "সোনার তরী"], [SUKUMAR, "আবোল তাবোল"], [DAS, "মহাপৃথিবী"],
      [RAHMAN, "রৌদ্র করোটিতে"], [TAGORE, "শেষের কবিতা"], [NAZRUL, "বিষের বাঁশী"], [RAHMAN, "উদ্ভট উটের পিঠে চলেছে স্বদেশ"],
    ],
  },
  liberation: {
    genres: ["History", "Memoir"],
    authors: [IMAM, RAIHAN],
    books: [
      [IMAM, "একাত্তরের দিনগুলি"], [HA, "জোছনা ও জননীর গল্প"], [SELINA, "হাঙর নদী গ্রেনেড"], [RAIHAN, "আরেক ফাল্গুন"], [HA, "আগুনের পরশমণি"], [RAIHAN, "হাজার বছর ধরে"],
      ["আনোয়ার পাশা", "রাইফেল রোটি আওরাত"], [HA, "শ্যামল ছায়া"], ["শওকত ওসমান", "ক্রীতদাসের হাসি"], [RAHMAN, "বন্দী শিবির থেকে"], [HA, "১৯৭১"],
      [RAIHAN, "শেষ বিকেলের মেয়ে"], [RAIHAN, "বরফ গলা নদী"], [SELINA, "কাকতাড়ুয়া"], [ILIAS, "চিলেকোঠার সেপাই"], [IMAM, "বিদায় দে মা ঘুরে আসি"],
    ],
  },
  literary: {
    genres: ["Fiction", "Philosophy"],
    authors: [ILIAS, SOFA, ZAHIR],
    books: [
      [ILIAS, "চিলেকোঠার সেপাই"], ["সৈয়দ ওয়ালীউল্লাহ্‌", "লালসালু"], [SOFA, "গাভী বিত্তান্ত"], [ZAHIR, "জীবন ও রাজনৈতিক বাস্তবতা"], [SOFA, "যদ্যপি আমার গুরু"],
      [ZAHIR, "সে রাতে পূর্ণিমা ছিল"], [AZIZUL, "আত্মজা ও একটি করবী গাছ"], [SOFA, "ওঙ্কার"], ["শওকত আলী", "প্রদোষে প্রাকৃতজন"], [ILIAS, "দোজখের ওম"],
      [SOFA, "পুষ্প বৃক্ষ এবং বিহঙ্গ পুরাণ"], [ILIAS, "দুধভাতে উৎপাত"], [MANIK, "পুতুলনাচের ইতিকথা"], [ZAHIR, "মুখের দিকে দেখি"], [SOFA, "অলাতচক্র"],
      [HAQ, "নূরলদীনের সারাজীবন"], [SOFA, "বাঙালি মুসলমানের মন"], [DEVI, "হাজার চুরাশির মা"],
    ],
  },
  young: {
    genres: ["Young adult", "Adventure"],
    authors: [ZAFAR, RAY],
    books: [
      [ZAFAR, "দীপু নাম্বার টু"], [BIBHUTI, "চাঁদের পাহাড়"], [ZAFAR, "আমি তপু"], [SUKUMAR, "হ য ব র ল"], [RAY, "বাদশাহী আংটি"], [ZAFAR, "হাত কাটা রবিন"],
      [RAY, "ফটিকচাঁদ"], [SUKUMAR, "পাগলা দাশু"], [SUKUMAR, "আবোল তাবোল"], [ZAFAR, "টি-রেক্সের সন্ধানে"], [RAY, "মহাসংকটে শঙ্কু"], [SHIRSHENDU, "গোঁসাইবাগানের ভূত"],
      [ZAFAR, "রুহান রুহান"], [BIBHUTI, "হীরামানিক জ্বলে"], [RAY, "যখন ছোট ছিলাম"], [ZAFAR, "আকাশ বাড়িয়ে দাও"], [ZAFAR, "অবনীল"],
    ],
  },
  kolkata: {
    genres: ["Fiction", "History"],
    authors: [SUNIL, SHIRSHENDU, SAMARESH],
    books: [
      [SAMARESH, "কালবেলা"], [SUNIL, "সেই সময়"], [SUNIL, "প্রথম আলো"], [SAMARESH, "উত্তরাধিকার"], [SHIRSHENDU, "দূরবীন"], [SAMARESH, "কালপুরুষ"], [SHIRSHENDU, "মানবজমিন"],
      [SHIRSHENDU, "পার্থিব"], [SAMARESH, "গর্ভধারিণী"], [GUHA, "একটু উষ্ণতার জন্য"], [SUNIL, "অরণ্যের দিনরাত্রি"], ["আশাপূর্ণা দেবী", "প্রথম প্রতিশ্রুতি"],
      [DEVI, "হাজার চুরাশির মা"], [GUHA, "বাবলি"], [MUJTABA, "শবনম"], [SAMARESH, "মৌষলকাল"], [DEVI, "অরণ্যের অধিকার"], [GUHA, "কোয়েলের কাছে"],
    ],
  },
  world: {
    genres: ["Dystopia", "Philosophy"],
    authors: [ORWELL, COELHO],
    books: [
      [COELHO, "দ্য আলকেমিস্ট"], [ORWELL, "১৯৮৪"], [ORWELL, "অ্যানিমেল ফার্ম"], ["হারুকি মুরাকামি", "Kafka on the Shore"], ["ম্যাক্সিম গোর্কি", "মা"], [MUJTABA, "দেশে বিদেশে"],
      ["আগাথা ক্রিস্টি", "And Then There Were None"], [COELHO, "ইলেভেন মিনিটস"], ["বেগম রোকেয়া সাখাওয়াত হোসেন", "সুলতানার স্বপ্ন"], [MUJTABA, "শবনম"], [COELHO, "ব্রাইডা"],
      [MUJTABA, "চাচা কাহিনী"], [MUJTABA, "পঞ্চতন্ত্র"],
    ],
  },
} satisfies Record<string, Theme>;
type ThemeId = keyof typeof THEMES;

/** What several of them are reading at the same time. */
const NOW_READING: [author: string, title: string][] = [
  [SUNIL, "সেই সময়"], [ILIAS, "চিলেকোঠার সেপাই"], [BIBHUTI, "আরণ্যক"], [HA, "জোছনা ও জননীর গল্প"], [SAMARESH, "কালবেলা"], [ORWELL, "১৯৮৪"], [SHARADINDU, "ব্যোমকেশ সমগ্র"],
];

type Reader = { handle: string; name: string; bio: string; location: string; themes: [ThemeId, ThemeId]; private?: true };
const r = (handle: string, name: string, location: string, themes: [ThemeId, ThemeId], bio: string, priv?: true): Reader => ({ handle, name, bio, location, themes, private: priv });

export const demoReaders: Reader[] = [
  r("tasnia.pore", "তাসনিয়া মাহবুব", "Dhaka", ["humayun", "classic"], "বাসে বসে পড়ি, স্টপেজ মিস করি।"),
  r("zubayer.t", "Zubayer Talukdar", "Sylhet", ["mystery", "world"], "One more chapter, then sleep. Usually a lie."),
  r("orpita.k", "অর্পিতা কুন্ডু", "Khulna", ["poetry", "classic"], "কবিতা আস্তে পড়ি, গল্প তাড়াতাড়ি।"),
  r("rezwan.kabir", "Rezwanul Kabir", "Dhaka", ["literary", "liberation"], "Mostly Bangla fiction. Pencil always in hand."),
  r("labiba.f", "লাবিবা ফেরদৌস", "Chattogram", ["humayun", "young"], "স্কুলের লাইব্রেরি থেকেই শুরু।"),
  r("dipanwita.h", "Dipanwita Halder", "Barishal", ["kolkata", "classic"], "Long novels, longer tea breaks."),
  r("tushar.boidya", "তুষার কান্তি বৈদ্য", "Rajshahi", ["literary", "kolkata"], "কম পড়ি, কিন্তু মন দিয়ে।"),
  r("lopa.reads", "Farhana Sultana Lopa", "Dhaka", ["humayun", "liberation"], "Reading my way through my mother's shelf."),
  r("soumik.b", "সৌমিক বড়াল", "Khulna", ["mystery", "young"], "গোয়েন্দা গল্প পেলে নাওয়া-খাওয়া ভুলি।"),
  r("ishrat.tab", "Ishrat Tabassum", "Cumilla", ["world", "humayun"], "Translations, thrillers and the odd classic."),
  r("rakib.alam", "রাকিবুল আলম", "Rajshahi", ["liberation", "literary"], "ইতিহাস ভালো লাগে, উপন্যাসে আরও বেশি।"),
  r("moumita.pages", "Moumita Karmakar", "Chattogram", ["poetry", "kolkata"], "Poems in the morning, novels at night."),
  r("jannat.mawa", "জান্নাতুল মাওয়া", "Sylhet", ["humayun", "mystery"], "রাত জেগে পড়া আমার একমাত্র বদভ্যাস।"),
  r("arko.deb", "Arko Debnath", "Dhaka", ["mystery", "kolkata"], "I guess the culprit wrong every single time."),
  r("samin.reads", "Samin Yasar", "Dhaka", ["young", "mystery"], "University student. Rereads childhood favourites."),
  r("sharmila.ch", "শর্মিলা চাকমা", "Chattogram", ["classic", "poetry"], "পাহাড়, বৃষ্টি আর বই।"),
  r("nayeem.b", "Nayeem Bhuiyan", "Cumilla", ["world", "literary"], "Slow reader. No regrets.", true),
  r("tanima.h", "তনিমা হক", "Dhaka", ["classic", "kolkata"], "পুরনো বইয়ের গন্ধ নতুন বইয়ের চেয়ে ভালো।"),
  r("protyasha", "Protyasha Biswas", "Khulna", ["liberation", "classic"], "Memoirs first, everything else later."),
  r("arafat.mridha", "আরাফাত মৃধা", "Barishal", ["literary", "poetry"], "বই কিনি বেশি, পড়ি কম। চেষ্টা চলছে।"),
  r("lamia.tar", "Lamia Tarannum", "Rajshahi", ["humayun", "world"], "Give me a sad ending and I'm yours."),
  r("koushik.pal", "কৌশিক পাল", "Sylhet", ["kolkata", "mystery"], "ছুটির দিন মানেই মোটা একটা উপন্যাস।"),
  r("sumaiya.bk", "Sumaiya Binte Karim", "Dhaka", ["young", "humayun"], "Teacher. Always looking for books my students will like."),
  r("anik.mondal", "অনিক মণ্ডল", "Khulna", ["liberation", "humayun"], "একটা বই শেষ না করে আরেকটা ধরি না।"),
  r("raisa.nawar", "Raisa Nawar", "Dhaka", ["world", "poetry"], "Half English, half বাংলা, all of it underlined."),
  r("iftekhar.m", "ইফতেখার মজুমদার", "Cumilla", ["literary", "classic"], "প্রিয় লেখক প্রতি মাসে বদলায়।"),
  r("paromita.a", "Paromita Adhikary", "Barishal", ["classic", "poetry"], "I came for one Tagore and never left."),
  r("shihab.uk", "শিহাব উদ্দিন খান", "Chattogram", ["mystery", "humayun"], "অফিস শেষে এক ঘণ্টা শুধু বই।"),
  r("tithi.barua", "Tithi Barua", "Chattogram", ["kolkata", "humayun"], "Trilogy person. Never read them in order."),
  r("mahira.t", "মাহিরা তাবাসসুম", "Rajshahi", ["poetry", "literary"], "লাইন দাগাই, তারপর ভুলে যাই কেন।", true),
  r("rownak.s", "Rownak Shikder", "Sylhet", ["young", "world"], "Reading with my little brother every Friday."),
  r("sudipta.g", "সুদীপ্ত গায়েন", "Khulna", ["classic", "literary"], "গ্রামের গল্প টানে সবচেয়ে বেশি।"),
  r("nafisa.rub", "Nafisa Rubaiyat", "Dhaka", ["humayun", "kolkata"], "Bookmarks are bus tickets."),
  r("fahim.mun", "ফাহিম মুনতাসির", "Dhaka", ["mystery", "literary"], "থ্রিলার আর ক্লাসিক, পালা করে।"),
  r("ritu.mondal", "Ritu Mondal", "Barishal", ["liberation", "kolkata"], "Nurse. I read on night shifts."),
  r("ahnaf.sid", "Ahnaf Siddiky", "Cumilla", ["world", "mystery"], "Rating honestly. 3 stars is a good book."),
  r("salsabil.u", "উম্মে সালসাবিল", "Sylhet", ["classic", "humayun"], "মন খারাপ হলে পুরনো প্রিয় বই।"),
  r("gourab.dey", "Gourab Dey", "Chattogram", ["poetry", "young"], "Reads aloud, sorry neighbours."),
  r("maruf.bt", "মারুফ বিল্লাহ তালুকদার", "Barishal", ["literary", "liberation"], "তর্ক করতে পারি এমন বই চাই।"),
  r("oishee.s", "Oishee Sengupta", "Rajshahi", ["kolkata", "poetry"], "Fifty pages a day, most days.", true),
  r("tanjim.s", "তানজিম সরদার", "Dhaka", ["young", "liberation"], "এ বছর লক্ষ্য ৩০টা বই।"),
  r("bishal.tri", "Bishal Tripura", "Chattogram", ["world", "classic"], "Discovering Bangla classics one at a time."),
];

/** One opinion each. Given to a reader who has read the book, with this rating. */
const REVIEWS: [title: string, rating: number, text: string][] = [
  ["পথের পাঁচালী", 5, "এত শান্ত একটা বই, অথচ শেষ করে অনেকক্ষণ চুপ করে বসে ছিলাম।"],
  ["পথের পাঁচালী", 4.5, "Slow, and I mean that as praise. I didn't want to be anywhere else."],
  ["আরণ্যক", 5, "পড়তে পড়তে মনে হলো শহর ছেড়ে কোথাও চলে গেছি। বছরে একবার পড়ি।"],
  ["আরণ্যক", 4, "Beautiful sentences on every page. The middle dragged a little for me."],
  ["দেবদাস", 3, "ভাষা ভালো লেগেছে, কিন্তু দেবদাসের ওপর রাগই হলো বেশি।"],
  ["দেবদাস", 3.5, "I wanted to shake him the whole time. Still finished it in a day."],
  ["শ্রীকান্ত", 4.5, "যতবার পড়ি, নতুন কোনো লাইনে আটকে যাই।"],
  ["পদ্মানদীর মাঝি", 4.5, "Short and heavy. It stayed with me for days."],
  ["পদ্মানদীর মাঝি", 5, "কোনো বাড়তি কথা নেই। এমন লেখা কমই পড়েছি।"],
  ["পুতুলনাচের ইতিকথা", 5, "দ্বিতীয়বার পড়ে বেশি ভালো লাগল। প্রথমবার বোধহয় তাড়া ছিল।"],
  ["শেষের কবিতা", 4, "I read it for the dialogue. Half my copy is underlined."],
  ["শেষের কবিতা", 3.5, "কথাগুলো সুন্দর, তবে মাঝে মাঝে একটু বেশি সাজানো লেগেছে।"],
  ["চোখের বালি", 4.5, "বিনোদিনীকে ভুলতে পারছি না।"],
  ["কবি", 4.5, "ছোট্ট বই, বড় মন খারাপ।"],
  ["আদর্শ হিন্দু হোটেল", 5, "মন ভালো করা বই। খিদেও পায়!"],
  ["গোরা", 4, "Needs patience, and rewards it. Best discussed with a friend."],
  ["নন্দিত নরকে", 4.5, "এক বসায় শেষ। তারপর আর কিছু পড়তে ইচ্ছে করেনি সেদিন।"],
  ["শঙ্খনীল কারাগার", 5, "সহজ ভাষায় এত কষ্ট কীভাবে লেখা যায়!"],
  ["শঙ্খনীল কারাগার", 4.5, "Quiet and devastating. Keep tissues nearby."],
  ["দেবী", 4, "রাতে একা পড়বেন না। আমি পড়েছিলাম, ভুল করেছিলাম।"],
  ["দেবী", 4.5, "Creepy in the best way. I kept a light on."],
  ["কোথাও কেউ নেই", 5, "মুনার জন্য এখনো মন কেমন করে।"],
  ["হিমু", 3.5, "হালকা মেজাজে পড়ার জন্য দারুণ। খুব গভীর কিছু আশা করিনি, পাইওনি।"],
  ["ময়ূরাক্ষী", 4, "হিমুর সঙ্গে হাঁটতে ইচ্ছে করে।"],
  ["জোছনা ও জননীর গল্প", 5, "মোটা বই, কিন্তু একবারও ভারী লাগেনি।"],
  ["জোছনা ও জননীর গল্প", 4.5, "I took breaks because it hurt, not because it was slow."],
  ["বহুব্রীহি", 4, "জোরে জোরে হেসেছি, বাসার সবাই তাকিয়ে ছিল।"],
  ["বাদশাহী আংটি", 4.5, "ফেলুদার হাত ধরে ছোটবেলায় ফেরা।"],
  ["গ্যাংটকে গণ্ডগোল", 4, "Perfect rainy-day read. I guessed wrong, again."],
  ["ব্যোমকেশ সমগ্র", 5, "একটা করে গল্প পড়ব ভেবেছিলাম, তিন দিনে শেষ।"],
  ["নেমেসিস", 4, "শুরু থেকেই টানটান। শেষটা নিয়ে বন্ধুদের সঙ্গে তর্ক চলছে।"],
  ["নেমেসিস", 3.5, "Fast and fun. I'd have liked a bit more depth, but I read on straight away."],
  ["কন্ট্রাক্ট", 3.5, "আগেরটার চেয়ে একটু কম লেগেছে, তবু রাত জেগেছি।"],
  ["ঝিন্দের বন্দী", 4, "Pure adventure. I grinned all the way through."],
  ["And Then There Were None", 4.5, "Stop reading reviews and start this one. Best with the lights low."],
  ["বনলতা সেন", 5, "সব বুঝি না, তবু বারবার ফিরে আসি।"],
  ["রূপসী বাংলা", 5, "জোরে পড়ুন। আস্তে পড়ুন। আবার পড়ুন।"],
  ["গীতাঞ্জলি", 4.5, "One poem before bed. It took me a year and I'm glad."],
  ["যে জলে আগুন জ্বলে", 5, "ছোট বই, প্রতিটা পাতায় দাগ।"],
  ["অগ্নিবীণা", 4.5, "চুপচাপ পড়ার বই না, গলা ছেড়ে পড়ার বই।"],
  ["আবোল তাবোল", 5, "My nephew and I fight over who gets to read it out loud."],
  ["একাত্তরের দিনগুলি", 5, "কয়েকবার থামতে হয়েছে। সবার পড়া উচিত।"],
  ["একাত্তরের দিনগুলি", 5, "The hardest book I've read this year, and the one I recommend most."],
  ["হাঙর নদী গ্রেনেড", 4.5, "শেষ কয়েকটা পাতা পড়ে হাত কাঁপছিল।"],
  ["আরেক ফাল্গুন", 4, "Short enough for one evening. Read it in February."],
  ["হাজার বছর ধরে", 4.5, "গ্রামটাকে চোখের সামনে দেখতে পেয়েছি।"],
  ["চিলেকোঠার সেপাই", 5, "কঠিন, কিন্তু ছাড়তে পারিনি। ধৈর্য ধরলে ফল আছে।"],
  ["চিলেকোঠার সেপাই", 4, "It took me two tries to get into. The second time I couldn't stop."],
  ["লালসালু", 4.5, "আজও সমান প্রাসঙ্গিক মনে হলো।"],
  ["গাভী বিত্তান্ত", 4.5, "হাসতে হাসতে হঠাৎ অস্বস্তি লাগে। দারুণ।"],
  ["যদ্যপি আমার গুরু", 4.5, "মনে হলো পাশে বসে আড্ডা শুনছি।"],
  ["জীবন ও রাজনৈতিক বাস্তবতা", 5, "Not an easy page in it, and I'd change nothing."],
  ["দীপু নাম্বার টু", 5, "বড় হয়ে পড়েও একই রকম ভালো লাগল।"],
  ["আমি তপু", 4.5, "I cried on the bus. No shame."],
  ["চাঁদের পাহাড়", 5, "শঙ্করের সঙ্গে আমিও রাত জেগেছি।"],
  ["চাঁদের পাহাড়", 4.5, "The book I give to anyone who says they don't like reading."],
  ["হ য ব র ল", 5, "যুক্তি খুঁজবেন না, শুধু হাসুন।"],
  ["কালবেলা", 4.5, "মাধবীলতার জন্যই পাঁচ তারা দিতে ইচ্ছে করে।"],
  ["কালবেলা", 4, "Made me argue with myself. I like that in a novel."],
  ["সেই সময়", 5, "এত বড় বই, অথচ শেষ হয়ে যাওয়ায় আফসোস হলো।"],
  ["প্রথম আলো", 4.5, "Took me two months. Worth every evening."],
  ["দূরবীন", 4, "ধীরে ধীরে ভালো লাগা বাড়ে। প্রথম একশো পাতা ধৈর্য রাখুন।"],
  ["মানবজমিন", 4.5, "চরিত্রগুলোকে চেনা মানুষ মনে হয়।"],
  ["দ্য আলকেমিস্ট", 3, "Nice lines, but it didn't change my life."],
  ["দ্য আলকেমিস্ট", 4, "মন খারাপের দিনে পড়েছিলাম, কাজে দিয়েছে।"],
  ["১৯৮৪", 4.5, "শেষ করে ফোনটা একটু দূরে সরিয়ে রেখেছি।"],
  ["অ্যানিমেল ফার্ম", 4.5, "One evening, and then a week of thinking about it."],
  ["দেশে বিদেশে", 5, "এমন সঙ্গী পেলে যেকোনো জায়গায় যাওয়া যায়।"],
  ["শবনম", 4, "I read the last chapter twice, slowly."],
];

const NEWS = ["Boi Mela 2026", "Night owl", "50 books", "First review"];
const DAY = 86_400_000;
/** 0…1, always the same for the same words. */
const roll = (...key: (string | number)[]) => createHash("sha256").update(key.join("|")).digest().readUInt32BE(0) / 2 ** 32;
const uuid = (...key: (string | number)[]) => {
  const h = createHash("sha256").update(`demo-reader|${key.join("|")}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
const key = (author: string, title: string) => `${author}\n${title}`;

/**
 * Add the readers above who are not there yet. Run again: nobody is added twice, and what they are reading
 * stays current ("Reading now" leaves out books without progress for 60 days). Returns how many were added.
 */
export async function seedReaders(q: Query) {
  const wanted = new Map<string, [string, string]>();
  for (const [a, t] of [...Object.values(THEMES).flatMap((x) => x.books as [string, string][]), ...NOW_READING]) wanted.set(key(a, t), [a, t]);
  const pairs = [...wanted.values()];
  const found = await q(
    `SELECT DISTINCT ON (b.authors, b.title) b.authors, b.title, b.work_id, b.pages FROM serving.book_search b
     JOIN unnest($1::text[], $2::text[]) AS w(author, title) ON b.authors = w.author AND b.title = w.title
     WHERE b.visibility = 'listed' ORDER BY b.authors, b.title, (b.cover_url IS NOT NULL) DESC, b.popularity DESC NULLS LAST, b.work_id`,
    [pairs.map((p) => p[0]), pairs.map((p) => p[1])],
  );
  const book = new Map(found.rows.map((b) => [key(b.authors, b.title), { id: b.work_id, pages: Number(b.pages) || 200 }]));
  for (const [k, [a, t]] of wanted) if (!book.has(k)) console.log(`  skipped, not in the catalog: ${t} (${a})`);

  // New accounts first: everyone must exist before follows and hearts.
  const added: (Reader & { id: string })[] = [];
  for (const p of demoReaders) {
    const themes = p.themes.map((x) => THEMES[x]);
    const profile = {
      location: p.location,
      genres: [...new Set(themes.flatMap((x) => x.genres))].slice(0, 3),
      languages: roll(p.handle, "lang") < 0.6 ? ["বাংলা", "English"] : ["বাংলা"],
      authors: themes.map((x) => x.authors[Math.floor(roll(p.handle, "author") * x.authors.length)]),
      badges: NEWS.filter((b) => roll(p.handle, b) < 0.35),
      streak: Math.floor(roll(p.handle, "streak") * 25),
    };
    const made = await q(
      `INSERT INTO identity.app_user (id, handle, display_name, bio, is_private, is_demo, profile, created_at)
       VALUES ($1, $2, $3, $4, $5, true, $6, now() - make_interval(days => $7::int)) ON CONFLICT DO NOTHING RETURNING id`,
      [uuid(p.handle), p.handle, p.name, p.bio, !!p.private, JSON.stringify(profile), 130 + Math.floor(roll(p.handle, "age") * 120)],
    );
    if (made.rowCount) added.push({ ...p, id: made.rows[0].id });
  }

  if (added.length) {
    const reviewsOf = new Map<string, Map<string, { rating: number; text: string }>>(added.map((p) => [p.handle, new Map()]));
    const libraries = new Map(
      added.map((p) => {
        // A main theme and a second one; the first books of a list are likelier.
        const picks = new Map<string, number>();
        for (const [n, theme] of p.themes.entries()) {
          const list = THEMES[theme].books;
          for (const [i, [a, t]] of list.entries()) {
            const chance = (n ? 0.55 : 0.92) - (i / list.length) * (n ? 0.4 : 0.5);
            const b = book.get(key(a, t));
            if (b && roll(p.handle, t) < chance) picks.set(t, Math.min(picks.get(t) ?? 9, n));
          }
        }
        return [p.handle, picks];
      }),
    );
    // Each opinion goes to one reader who has the book, the one with the fewest reviews so far.
    for (const [i, [title, rating, text]] of REVIEWS.entries()) {
      const who = added
        .filter((p) => libraries.get(p.handle)!.has(title) && !reviewsOf.get(p.handle)!.has(title) && /[ঀ-৿]/.test(p.bio) === /[ঀ-৿]/.test(text))
        .sort((a, b) => reviewsOf.get(a.handle)!.size - reviewsOf.get(b.handle)!.size || roll(a.handle, i) - roll(b.handle, i))[0];
      if (who) reviewsOf.get(who.handle)!.set(title, { rating, text });
    }

    const idOf = new Map([...wanted.values()].flatMap(([a, t]) => (book.has(key(a, t)) ? [[t, book.get(key(a, t))!] as const] : [])));
    for (const p of added) {
      const reviews = reviewsOf.get(p.handle)!;
      const strict = roll(p.handle, "strict"); // some rate everything high, some don't
      const reading = NOW_READING.map(([, t]) => t)
        .filter((t) => idOf.has(t) && !reviews.has(t))
        .sort((a, b) => roll(p.handle, "now", a) - roll(p.handle, "now", b))
        .slice(0, roll(p.handle, "reads") < 0.7 ? (roll(p.handle, "two") < 0.3 ? 2 : 1) : 0);
      const read = [...libraries.get(p.handle)!].filter(([t]) => !reading.includes(t));
      const rated = read.map(([t, n]) => {
        const base = 4.6 - strict * 0.9 - n * 0.3 + (roll(t, "good") - 0.5) + (roll(p.handle, t, "rate") - 0.5) * 1.2;
        const rating = reviews.get(t)?.rating ?? (roll(p.handle, t, "rates") < 0.75 ? Math.min(5, Math.max(2, Math.round(base * 2) / 2)) : null);
        return { t, rating, days: 4 + Math.floor(roll(p.handle, t, "when") * 120) };
      });
      const favourites = rated.filter((x) => (x.rating ?? 0) >= 4.5).sort((a, b) => b.rating! - a.rating! || roll(p.handle, a.t, "fav") - roll(p.handle, b.t, "fav")).slice(0, 6).map((x) => x.t);
      for (const x of rated) {
        const at = new Date(Date.now() - x.days * DAY);
        await q(
          `INSERT INTO library.entry (user_id, work_id, status, rating, favourite_pos, is_owned, created_at, updated_at) VALUES ($1, $2, 'read', $3, $4, $5, $6, $6) ON CONFLICT DO NOTHING`,
          [p.id, idOf.get(x.t)!.id, x.rating && x.rating * 2, favourites.includes(x.t) ? favourites.indexOf(x.t) + 1 : null, roll(p.handle, x.t, "own") < 0.3, at],
        );
        await q(`INSERT INTO library.reading_session (id, user_id, work_id, read_at, pages, minutes) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`, [
          uuid(p.handle, x.t, "session"), p.id, idOf.get(x.t)!.id, at, Math.min(1000, idOf.get(x.t)!.pages), Math.min(1440, Math.round(idOf.get(x.t)!.pages * 1.6)),
        ]);
        // Dated logs for reviews and a few more: /api/readers sends the newest 600 of everyone's.
        const review = reviews.get(x.t);
        if (!review && (x.rating === null || roll(p.handle, x.t, "log") > 0.2)) continue;
        const log = uuid(p.handle, x.t, "log");
        await q(
          `INSERT INTO library.log (id, user_id, work_id, rating, review, finished_on, created_at) VALUES ($1, $2, $3, $4, $5, $6::timestamptz::date, $6) ON CONFLICT DO NOTHING`,
          [log, p.id, idOf.get(x.t)!.id, x.rating! * 2, review?.text ?? null, at],
        );
        await q(`INSERT INTO social.activity (id, actor_id, verb, work_id, object_id, created_at) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`, [
          uuid(p.handle, x.t, "activity"), p.id, review ? "reviewed" : "logged", idOf.get(x.t)!.id, log, at,
        ]);
        if (review)
          for (const h of added) if (h.id !== p.id && roll(h.handle, log) < 0.04 + 0.2 * roll(p.handle, "liked")) await q(`INSERT INTO library.log_heart (user_id, log_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [h.id, log]);
      }
      for (const t of reading)
        await q(`INSERT INTO library.entry (user_id, work_id, status, current_page) VALUES ($1, $2, 'reading', $3) ON CONFLICT DO NOTHING`, [
          p.id, idOf.get(t)!.id, 10 + Math.floor(roll(p.handle, t, "page") * idOf.get(t)!.pages * 0.8),
        ]);
      // Follow readers who like the same things, and a few of the first demo readers. Never a real account.
      const others = await q("SELECT id, handle::text AS handle FROM identity.app_user WHERE is_demo AND id <> $1 AND deleted_at IS NULL ORDER BY handle", [p.id]);
      for (const o of others.rows) {
        const them = demoReaders.find((x) => x.handle === o.handle);
        const shared = them ? them.themes.filter((x) => p.themes.includes(x)).length : 0;
        if (roll(p.handle, o.handle, "follow") < [0.06, 0.22, 0.45][shared] + (them ? 0 : 0.2))
          await q(`INSERT INTO social.follow (follower_id, followee_id, status, accepted_at) VALUES ($1, $2, 'accepted', now()) ON CONFLICT DO NOTHING`, [p.id, o.id]);
      }
    }
  }

  // Each reading book had progress in the last few days, today and on every later run.
  const now = await q(
    `SELECT e.user_id, e.work_id, u.handle::text AS handle FROM library.entry e JOIN identity.app_user u ON u.id = e.user_id
     WHERE u.is_demo AND e.status = 'reading' AND u.handle::text = ANY($1)`,
    [demoReaders.map((p) => p.handle)],
  );
  for (const e of now.rows) {
    const at = new Date(Date.now() - Math.floor(roll(e.handle, e.work_id) * 9 * DAY));
    await q(`UPDATE library.entry SET last_progress_at = $3, updated_at = $3 WHERE user_id = $1 AND work_id = $2`, [e.user_id, e.work_id, at]);
  }
  return added.length;
}
