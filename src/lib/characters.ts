// The characters (D-104, D-106): only what lists and search need, so any page can carry it. Their texts,
// ties and books stay on the server (src/server/characters/cast.ts); their drawings are files,
// public/characters/<id>.svg. scripts/character-rules.ts checks that the three agree and stay small.

import { matchScore } from "@/lib/search";

export type Two = readonly [en: string, bn: string];

export const TRAITS = {
  brave: ["Brave", "সাহসী"],
  calm: ["Calm", "শান্ত"],
  clever: ["Clever", "বুদ্ধিমান"],
  cunning: ["Cunning", "ধূর্ত"],
  curious: ["Curious", "কৌতূহলী"],
  dreamy: ["Dreamy", "স্বপ্নালু"],
  funny: ["Funny", "মজার"],
  kind: ["Kind", "দয়ালু"],
  logical: ["Logical", "যুক্তিবাদী"],
  lonely: ["Lonely", "নিঃসঙ্গ"],
  loyal: ["Loyal", "বিশ্বস্ত"],
  mysterious: ["Mysterious", "রহস্যময়"],
  patient: ["Patient", "ধৈর্যশীল"],
  proud: ["Proud", "আত্মাভিমানী"],
  rebellious: ["Rebellious", "বিদ্রোহী"],
  restless: ["Restless", "অস্থির"],
  romantic: ["Romantic", "প্রেমময়"],
  stubborn: ["Stubborn", "জেদি"],
} as const satisfies Record<string, Two>;
export type TraitId = keyof typeof TRAITS;
export const TRAITS_PER_READER = 3;

const HUMAYUN: Two = ["Humayun Ahmed", "হুমায়ূন আহমেদ"];
const RAY: Two = ["Satyajit Ray", "সত্যজিৎ রায়"];
const BIBHUTI: Two = ["Bibhutibhushan Bandyopadhyay", "বিভূতিভূষণ বন্দ্যোপাধ্যায়"];
const TARA: Two = ["Tarashankar Bandyopadhyay", "তারাশঙ্কর বন্দ্যোপাধ্যায়"];
const WALIULLAH: Two = ["Syed Waliullah", "সৈয়দ ওয়ালীউল্লাহ্‌"];
const ZAHIR: Two = ["Zahir Raihan", "জহির রায়হান"];
const SAMARESH: Two = ["Samaresh Majumdar", "সমরেশ মজুমদার"];
const ZAFAR: Two = ["Muhammed Zafar Iqbal", "মুহম্মদ জাফর ইকবাল"];

/** Where they live. A shelf of several writers has no `by`: each of its characters names theirs. */
export const WORLDS: { id: string; en: string; bn: string; by?: Two }[] = [
  { id: "himu", en: "Himu's Dhaka", bn: "হিমুর ঢাকা", by: HUMAYUN },
  { id: "misir-ali", en: "Misir Ali's cases", bn: "মিসির আলির রহস্য", by: HUMAYUN },
  { id: "humayun", en: "Baker Bhai and Shubhro", bn: "বাকের ভাই আর শুভ্র", by: HUMAYUN },
  { id: "feluda", en: "Feluda & co.", bn: "ফেলুদা অ্যান্ড কোং", by: RAY },
  { id: "byomkesh", en: "The truth-seeker's Kolkata", bn: "সত্যান্বেষীর কলকাতা", by: ["Sharadindu Bandyopadhyay", "শরদিন্দু বন্দ্যোপাধ্যায়"] },
  { id: "tin-goyenda", en: "Rocky Beach", bn: "রকি বিচ", by: ["Rakib Hasan", "রকিব হাসান"] },
  { id: "far", en: "Far from home", bn: "দূরের ডাক" },
  { id: "boys", en: "School and the street corner", bn: "স্কুল আর পাড়ার মোড়" },
  { id: "nischindipur", en: "Nischindipur", bn: "নিশ্চিন্দিপুর", by: BIBHUTI },
  { id: "sarat", en: "Sarat Chandra's people", bn: "শরৎচন্দ্রের মানুষ", by: ["Sarat Chandra Chattopadhyay", "শরৎচন্দ্র চট্টোপাধ্যায়"] },
  { id: "tagore", en: "Rabindranath's people", bn: "রবীন্দ্রনাথের মানুষ", by: ["Rabindranath Tagore", "রবীন্দ্রনাথ ঠাকুর"] },
  { id: "bankim", en: "Sea and forest", bn: "সাগর আর অরণ্য", by: ["Bankim Chandra Chattopadhyay", "বঙ্কিমচন্দ্র চট্টোপাধ্যায়"] },
  { id: "manik", en: "By the Padma, and in Gaodia", bn: "পদ্মার পাড়, আর গাওদিয়া", by: ["Manik Bandyopadhyay", "মানিক বন্দ্যোপাধ্যায়"] },
  { id: "village", en: "Fairs, fields and shrines", bn: "মেলা, মাঠ, মাজার" },
  { id: "fire", en: "Years of fire", bn: "আগুনঝরা দিন" },
  { id: "own", en: "Their own road", bn: "নিজের পথে" },
];

type Row = { id: string; en: string; bn: string; world: string; /** The colour behind the drawing. */ ground: string; by?: Two; /** Other names and spellings, for search. */ aka?: string };
const LIST = [
  { id: "himu", en: "Himu", bn: "হিমু", world: "himu", ground: "#24435a", aka: "himalay|হিমালয়" },
  { id: "rupa", en: "Rupa", bn: "রূপা", world: "himu", ground: "#d9c9a3", aka: "roopa|রুপা" },
  { id: "misir-ali", en: "Misir Ali", bn: "মিসির আলি", world: "misir-ali", ground: "#5a6b52", aka: "misir|মিসির|মিসির আলী" },
  { id: "baker-bhai", en: "Baker Bhai", bn: "বাকের ভাই", world: "humayun", ground: "#5b3a2e", aka: "bakar bhai|বাকের" },
  { id: "shubhro", en: "Shubhro", bn: "শুভ্র", world: "humayun", ground: "#8fb3bf", aka: "shuvro|shubhra" },
  { id: "feluda", en: "Feluda", bn: "ফেলুদা", world: "feluda", ground: "#8c3b2a", aka: "felu|ফেলু|pradosh mitter|prodosh mitter|প্রদোষ মিত্র" },
  { id: "topshe", en: "Topshe", bn: "তোপসে", world: "feluda", ground: "#2f6b6a", aka: "tapesh|topse|তপেশ" },
  { id: "jatayu", en: "Jatayu", bn: "জটায়ু", world: "feluda", ground: "#3c4f3a", aka: "lalmohan ganguly|lalmohan babu|লালমোহন গাঙ্গুলি|লালমোহনবাবু" },
  { id: "maganlal", en: "Maganlal Meghraj", bn: "মগনলাল মেঘরাজ", world: "feluda", ground: "#4a2a4d", aka: "maganlal|মগনলাল" },
  { id: "byomkesh", en: "Byomkesh Bakshi", bn: "ব্যোমকেশ বক্সী", world: "byomkesh", ground: "#22303c", aka: "byomkesh|bomkesh|ব্যোমকেশ|সত্যান্বেষী" },
  { id: "ajit", en: "Ajit", bn: "অজিত", world: "byomkesh", ground: "#6b5437", aka: "ajit bandyopadhyay|অজিত বন্দ্যোপাধ্যায়" },
  { id: "satyabati-bakshi", en: "Satyabati", bn: "সত্যবতী", world: "byomkesh", ground: "#7a4b57", aka: "byomkesh's wife|ব্যোমকেশের স্ত্রী" },
  { id: "kishore-pasha", en: "Kishore Pasha", bn: "কিশোর পাশা", world: "tin-goyenda", ground: "#1f5c57", aka: "kishor|kishore|কিশোর|tin goyenda|তিন গোয়েন্দা" },
  { id: "musa-aman", en: "Musa Aman", bn: "মুসা আমান", world: "tin-goyenda", ground: "#a4552f", aka: "musa|মুসা|tin goyenda|তিন গোয়েন্দা" },
  { id: "robin-milford", en: "Robin Milford", bn: "রবিন মিলফোর্ড", world: "tin-goyenda", ground: "#3d5a80", aka: "robin|রবিন|tin goyenda|তিন গোয়েন্দা" },
  { id: "zina-parker", en: "Zina Parker", bn: "জিনা পার্কার", world: "tin-goyenda", ground: "#c08a3e", aka: "zina|jina|georgina parker|জিনা|জরজিনা পার্কার|rafian|রাফিয়ান" },
  { id: "shankar", en: "Shankar", bn: "শঙ্কর", world: "far", by: BIBHUTI, ground: "#b8652f", aka: "shonkor|চাঁদের পাহাড়" },
  { id: "shonku", en: "Professor Shonku", bn: "প্রোফেসর শঙ্কু", world: "far", by: RAY, ground: "#3a3560", aka: "shanku|শঙ্কু|trilokeshwar|ত্রিলোকেশ্বর শঙ্কু" },
  { id: "kakababu", en: "Kakababu", bn: "কাকাবাবু", world: "far", by: ["Sunil Gangopadhyay", "সুনীল গঙ্গোপাধ্যায়"], ground: "#4f6f8f", aka: "raja roychowdhury|রাজা রায়চৌধুরী" },
  { id: "ghanada", en: "Ghanada", bn: "ঘনাদা", world: "far", by: ["Premendra Mitra", "প্রেমেন্দ্র মিত্র"], ground: "#6a3f35", aka: "ghanashyam das|ঘনশ্যাম দাস" },
  { id: "masud-rana", en: "Masud Rana", bn: "মাসুদ রানা", world: "far", by: ["Qazi Anwar Hussain", "কাজী আনোয়ার হোসেন"], ground: "#2a2a2e", aka: "rana|mr 9|রানা|এমআর নাইন" },
  { id: "tenida", en: "Tenida", bn: "টেনিদা", world: "boys", by: ["Narayan Gangopadhyay", "নারায়ণ গঙ্গোপাধ্যায়"], ground: "#3f7a5a", aka: "bhajahari mukherjee|ভজহরি মুখুজ্যে|ভজহরি মুখার্জি" },
  { id: "pagla-dashu", en: "Pagla Dashu", bn: "পাগলা দাশু", world: "boys", by: ["Sukumar Ray", "সুকুমার রায়"], ground: "#c4682f", aka: "dashu|দাশু" },
  { id: "dipu", en: "Dipu", bn: "দীপু", world: "boys", by: ZAFAR, ground: "#5d9a8b", aka: "dipu number two|দীপু নাম্বার টু" },
  { id: "rashed", en: "Rashed", bn: "রাশেদ", world: "boys", by: ZAFAR, ground: "#1f4d3a", aka: "amar bondhu rashed|আমার বন্ধু রাশেদ" },
  { id: "apu", en: "Apu", bn: "অপু", world: "nischindipur", ground: "#e6a14b", aka: "opu|apurba|অপূর্ব" },
  { id: "durga", en: "Durga", bn: "দুর্গা", world: "nischindipur", ground: "#7fb0c4", aka: "dugga|দুগ্গা" },
  { id: "sarbajaya", en: "Sarbajaya", bn: "সর্বজয়া", world: "nischindipur", ground: "#33304f", aka: "sarbojaya|shorbojoya" },
  { id: "devdas", en: "Devdas", bn: "দেবদাস", world: "sarat", ground: "#3a2530", aka: "debdas" },
  { id: "parbati", en: "Parbati", bn: "পার্বতী", world: "sarat", ground: "#8a4a3a", aka: "paro|parvati|পারু|পারো" },
  { id: "chandramukhi", en: "Chandramukhi", bn: "চন্দ্রমুখী", world: "sarat", ground: "#5c2f4a" },
  { id: "srikanta", en: "Srikanta", bn: "শ্রীকান্ত", world: "sarat", ground: "#8d7a4c", aka: "shrikanto|srikanto" },
  { id: "rajlakshmi", en: "Rajlakshmi", bn: "রাজলক্ষ্মী", world: "sarat", ground: "#6d2f3a", aka: "piyari bai|পিয়ারী বাইজি" },
  { id: "indranath", en: "Indranath", bn: "ইন্দ্রনাথ", world: "sarat", ground: "#16283f", aka: "indra|ইন্দ্র" },
  { id: "sabyasachi", en: "Sabyasachi", bn: "সব্যসাচী", world: "sarat", ground: "#40332a", aka: "pather dabi|পথের দাবী" },
  { id: "gora", en: "Gora", bn: "গোরা", world: "tagore", ground: "#c9803a", aka: "gourmohan|গৌরমোহন" },
  { id: "binodini", en: "Binodini", bn: "বিনোদিনী", world: "tagore", ground: "#3f3a4f", aka: "chokher bali|চোখের বালি" },
  { id: "charulata", en: "Charulata", bn: "চারুলতা", world: "tagore", ground: "#7b6a86", aka: "charu|চারু|nastanirh|নষ্টনীড়" },
  { id: "amit-ray", en: "Amit Ray", bn: "অমিত রায়", world: "tagore", ground: "#567a6a", aka: "amit|অমিত|shesher kobita|শেষের কবিতা" },
  { id: "labanya", en: "Labanya", bn: "লাবণ্য", world: "tagore", ground: "#3d5f63", aka: "labonno|shesher kobita|শেষের কবিতা" },
  { id: "rahmat", en: "Rahmat", bn: "রহমত", world: "tagore", ground: "#8f6b45", aka: "kabuliwala|কাবুলিওয়ালা" },
  { id: "ratan", en: "Ratan", bn: "রতন", world: "tagore", ground: "#5a6f7a", aka: "postmaster|পোস্টমাস্টার" },
  { id: "kapalkundala", en: "Kapalkundala", bn: "কপালকুণ্ডলা", world: "bankim", ground: "#1d3f4a", aka: "mrinmoyee|মৃন্ময়ী" },
  { id: "prafulla", en: "Prafulla", bn: "প্রফুল্ল", world: "bankim", ground: "#7a2f2a", aka: "devi chaudhurani|debi chowdhurani|দেবী চৌধুরাণী" },
  { id: "kuber", en: "Kuber", bn: "কুবের", world: "manik", ground: "#2b4a55", aka: "padma nadir majhi|পদ্মানদীর মাঝি" },
  { id: "kapila", en: "Kapila", bn: "কপিলা", world: "manik", ground: "#3f6b5a", aka: "padma nadir majhi|পদ্মানদীর মাঝি" },
  { id: "hossain-miya", en: "Hossain Miya", bn: "হোসেন মিয়া", world: "manik", ground: "#c2a15a", aka: "hosen mia|হোসেন মিঞা|ময়নাদ্বীপ" },
  { id: "shashi", en: "Shashi", bn: "শশী", world: "manik", ground: "#4d5a4a", aka: "shoshi daktar|শশী ডাক্তার|পুতুলনাচের ইতিকথা" },
  { id: "kusum", en: "Kusum", bn: "কুসুম", world: "manik", ground: "#9a5a4a", aka: "পুতুলনাচের ইতিকথা" },
  { id: "majid", en: "Majid", bn: "মজিদ", world: "village", by: WALIULLAH, ground: "#4a4238", aka: "mojid|lalsalu|লালসালু" },
  { id: "jamila", en: "Jamila", bn: "জমিলা", world: "village", by: WALIULLAH, ground: "#38454f", aka: "lalsalu|লালসালু" },
  { id: "tuni", en: "Tuni", bn: "টুনি", world: "village", by: ZAHIR, ground: "#2f5a4f", aka: "hajar bachhor dhore|হাজার বছর ধরে" },
  { id: "montu", en: "Montu", bn: "মন্তু", world: "village", by: ZAHIR, ground: "#6f8a8f", aka: "মন্টু|hajar bachhor dhore|হাজার বছর ধরে" },
  { id: "nitai", en: "Nitai", bn: "নিতাই", world: "village", by: TARA, ground: "#8a3f2a", aka: "নিতাইচরণ|kobi|কবি|কবিয়াল" },
  { id: "jiban-mashay", en: "Jiban Mashay", bn: "জীবন মশায়", world: "village", by: TARA, ground: "#5a5038", aka: "jibon moshai|arogya niketan|আরোগ্য নিকেতন" },
  { id: "hajari-thakur", en: "Hajari Thakur", bn: "হাজারি ঠাকুর", world: "village", by: BIBHUTI, ground: "#b5743a", aka: "hajari|হাজারি|adarsha hindu hotel|আদর্শ হিন্দু হোটেল" },
  { id: "animesh", en: "Animesh", bn: "অনিমেষ", world: "fire", by: SAMARESH, ground: "#6a2424", aka: "kalbela|কালবেলা" },
  { id: "madhabilata", en: "Madhabilata", bn: "মাধবীলতা", world: "fire", by: SAMARESH, ground: "#4a6a4a", aka: "kalbela|কালবেলা" },
  { id: "sujata", en: "Sujata", bn: "সুজাতা", world: "fire", by: ["Mahasweta Devi", "মহাশ্বেতা দেবী"], ground: "#2f3336", aka: "hajar churashir ma|mother of 1084|হাজার চুরাশির মা" },
  { id: "haddi-khijir", en: "Haddi Khijir", bn: "হাড্ডি খিজির", world: "fire", by: ["Akhteruzzaman Elias", "আখতারুজ্জামান ইলিয়াস"], ground: "#7a3a22", aka: "khijir|খিজির|chilekothar sepai|চিলেকোঠার সেপাই" },
  { id: "satyabati", en: "Satyabati", bn: "সত্যবতী", world: "own", by: ["Ashapurna Devi", "আশাপূর্ণা দেবী"], ground: "#5a3a5a", aka: "pratham pratishruti|প্রথম প্রতিশ্রুতি" },
  { id: "dipabali", en: "Dipabali", bn: "দীপাবলী", world: "own", by: SAMARESH, ground: "#234034", aka: "deepaboli|দীপা|satkahon|সাতকাহন" },
  { id: "shabnam", en: "Shabnam", bn: "শবনম", world: "own", by: ["Syed Mujtaba Ali", "সৈয়দ মুজতবা আলী"], ground: "#5f7f9f", aka: "shobnom" },
] as const satisfies Row[];

export type CharacterId = (typeof LIST)[number]["id"];
/** A character as lists show one. */
export type Character = Omit<Row, "id"> & { id: CharacterId };
export const CHARACTERS: readonly Character[] = LIST;

const BY_ID = new Map<string, Character>(CHARACTERS.map((c) => [c.id, c]));
export const getCharacter = (id: string) => BY_ID.get(id);
export const worldOf = (c: Character) => WORLDS.find((w) => w.id === c.world)!;
export const writerOf = (c: Character): Two => c.by ?? worldOf(c).by!;
export const characterHref = (id: CharacterId) => `/characters/${id}`;
/** By name in any script or spelling. */
export const findCharacters = (q: string) => CHARACTERS.filter((c) => matchScore([c.bn, c.en, ...(c.aka?.split("|") ?? [])], q) > 0);

/** What a character's own page adds. */
export type CharacterText = {
  line: Two;
  about: Two;
  /** What readers choose from: eight, some of them arguable, the truest first ("Which character are you?" reads the order). */
  traits: TraitId[];
  ties: { id: CharacterId; is: Two }[];
  /** The catalog series they are in all of. */
  series?: string;
  /** The book to begin with. */
  start: string;
};
export type CastBook = { id: string; slug: string | null; title: string; author: string | null; cover: string | null; /** A volume that collects several. */ collection: boolean };
export type CharacterSocial = {
  hearts: number;
  hearted: boolean;
  /** Whether this was read for a signed-in reader. */
  known: boolean;
  /** Readers who said how they see the character. */
  voters: number;
  mine: TraitId[];
  /** Readers per trait; only once I said mine. */
  votes?: Partial<Record<TraitId, number>>;
};

/**
 * Whom a reader has met, worked out in the browser from the books they read. Characters who share books share a
 * list, and a book is the first 12 hex digits of its id: a few kilobytes for thousands of books.
 */
export type CastIndex = { lists: { books: string; volumes: string }[]; of: Record<string, number> };
export const SHORT_ID = 12;
export const shortId = (id: string) => id.slice(0, 8) + id.slice(9, 13);
