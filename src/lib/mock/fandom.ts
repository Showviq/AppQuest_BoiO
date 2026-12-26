// Demo fandom data. Quotes and passages are invented for the mockup, not taken from the books.

import { W } from "@/lib/mock/catalog-map";

/* ── Quizzes ───────────────────────────────────────────────────────────── */

// qBn / optionsBn / quoteBn: optional Bangla for app-authored question text.
export type Question =
  | { kind: "mcq"; q: string; qBn?: string; options: string[]; optionsBn?: string[]; answer: number }
  | { kind: "tf"; q: string; qBn?: string; answer: boolean }
  | { kind: "fill"; q: string; qBn?: string; answer: string[] } // accepted answers, lowercase
  | { kind: "quote"; quote: string; quoteBn?: string; options: string[]; answer: number } // options = book ids
  | { kind: "image"; bookId: string; q: string; qBn?: string; options: string[]; optionsBn?: string[]; answer: number };

export type Quiz = {
  id: string;
  title: string;
  titleBn?: string;
  category: string;
  xp: number;
  seconds: number; // per question when timed
  questions: Question[];
};

export const quizCategories = ["Bangla classics", "Detectives", "Poetry", "Fandom"];

export const quizzes: Quiz[] = [
  {
    id: "daily",
    title: "Daily challenge",
    titleBn: "আজকের চ্যালেঞ্জ",
    category: "Bangla classics",
    xp: 50,
    seconds: 20,
    questions: [
      { kind: "mcq", q: "Who wrote Pather Panchali?", qBn: "পথের পাঁচালী কে লিখেছেন?", options: ["Bibhutibhushan", "Sarat Chandra", "Tagore", "Manik"], optionsBn: ["বিভূতিভূষণ", "শরৎচন্দ্র", "রবীন্দ্রনাথ", "মানিক"], answer: 0 },
      { kind: "tf", q: "Gitanjali is a collection of songs and poems.", qBn: "গীতাঞ্জলি গান ও কবিতার সংকলন।", answer: true },
      { kind: "fill", q: "Feluda's cousin is called ___.", qBn: "ফেলুদার খুড়তুতো ভাইয়ের নাম ___।", answer: ["topshe", "তোপসে", "tapesh"] },
      { kind: "quote", quote: "Notice the thing nobody bothered to notice.", quoteBn: "যা কেউ খেয়াল করেনি, সেটাই খেয়াল করো।", options: ["feluda", "himu", "lalsalu"], answer: 0 },
      { kind: "image", bookId: W.agnibina, q: "Who wrote this book?", qBn: "এই বইটি কে লিখেছেন?", options: ["Kazi Nazrul Islam", "Jibanananda Das", "Tagore"], optionsBn: ["কাজী নজরুল ইসলাম", "জীবনানন্দ দাশ", "রবীন্দ্রনাথ"], answer: 0 },
    ],
  },
  {
    id: "detectives",
    title: "Detectives of Bangla",
    titleBn: "বাংলার গোয়েন্দারা",
    category: "Detectives",
    xp: 40,
    seconds: 15,
    questions: [
      { kind: "mcq", q: "Misir Ali teaches…", qBn: "মিসির আলি পড়ান…", options: ["Psychology", "Physics", "History"], optionsBn: ["মনোবিজ্ঞান", "পদার্থবিজ্ঞান", "ইতিহাস"], answer: 0 },
      { kind: "tf", q: "Jatayu is a thriller writer.", qBn: "জটায়ু একজন রহস্য-রোমাঞ্চ লেখক।", answer: true },
      { kind: "image", bookId: W.feluda, q: "Which detective stars here?", qBn: "এখানে কোন গোয়েন্দা?", options: ["Feluda", "Byomkesh", "Kiriti"], optionsBn: ["ফেলুদা", "ব্যোমকেশ", "কিরীটী"], answer: 0 },
      { kind: "fill", q: "Feluda's real first name: ___ C. Mitter", qBn: "ফেলুদার আসল নাম: ___ চন্দ্র মিত্র", answer: ["pradosh", "প্রদোষ"] },
    ],
  },
  {
    id: "poetry",
    title: "Poets & poems",
    titleBn: "কবি ও কবিতা",
    category: "Poetry",
    xp: 30,
    seconds: 15,
    questions: [
      { kind: "mcq", q: "Agnibina's poet is known as the…", qBn: "অগ্নিবীণার কবি পরিচিত…", options: ["Rebel poet", "Nature poet", "Court poet"], optionsBn: ["বিদ্রোহী কবি", "প্রকৃতির কবি", "রাজকবি"], answer: 0 },
      { kind: "tf", q: "Tagore won the Nobel Prize in 1913.", qBn: "রবীন্দ্রনাথ ১৯১৩ সালে নোবেল পুরস্কার পান।", answer: true },
      { kind: "image", bookId: W.gitanjali, q: "Name this collection", qBn: "এই সংকলনের নাম কী?", options: ["Gitanjali", "Sonar Tori", "Balaka"], optionsBn: ["গীতাঞ্জলি", "সোনার তরী", "বলাকা"], answer: 0 },
    ],
  },
  {
    id: "trivia-himu",
    title: "Himu trivia",
    titleBn: "হিমু কুইজ",
    category: "Fandom",
    xp: 30,
    seconds: 15,
    questions: [
      { kind: "mcq", q: "Himu's panjabi colour?", qBn: "হিমুর পাঞ্জাবির রং?", options: ["Yellow", "Blue", "White"], optionsBn: ["হলুদ", "নীল", "সাদা"], answer: 0 },
      { kind: "tf", q: "Himu always wears shoes.", qBn: "হিমু সবসময় জুতা পরে।", answer: false },
      { kind: "fill", q: "Himu's creator: Humayun ___", qBn: "হিমুর স্রষ্টা: হুমায়ূন ___", answer: ["ahmed", "আহমেদ"] },
    ],
  },
];

export const getQuiz = (id: string) => quizzes.find((q) => q.id === id);

/* ── Illustrated Classics, চিত্রকথা (D-027; original demo retellings) ──────── */

export type SceneKind = "night" | "rain" | "river" | "dawn";
export type Scene = { id: string; scene: SceneKind; text: string; textBn?: string };

export type Classic = { title: string; titleBn?: string; bookId: string; blurb: string; blurbBn: string; scenes: Scene[] };

export const stories: Record<string, Classic> = {
  himu: {
    title: "A walk at midnight",
    titleBn: "মাঝরাতের হাঁটা",
    bookId: W.himu,
    blurb: "A night in the city with a barefoot wanderer.",
    blurbBn: "খালি পায়ে এক পথিকের সঙ্গে শহরের এক রাত।",
    scenes: [
      { id: "s1", scene: "night", text: "The city had gone quiet. A young man in a yellow panjabi stepped onto the empty road, barefoot, as if the asphalt were a riverbank.", textBn: "শহর চুপ হয়ে গিয়েছিল। হলুদ পাঞ্জাবি পরা এক তরুণ খালি পায়ে ফাঁকা রাস্তায় নামল, যেন পিচ নয়, নদীর পাড়।" },
      { id: "s2", scene: "rain", text: "Rain arrived without warning. He didn't hurry. A rickshaw puller under a tin roof watched him and laughed — some people are simply not in a hurry to be dry.", textBn: "হঠাৎ বৃষ্টি এল। সে তাড়াহুড়া করল না। টিনের চালার নিচে এক রিকশাওয়ালা তাকে দেখে হাসল — কিছু মানুষের শুকনো থাকার তাড়া থাকে না।" },
      { id: "s3", scene: "river", text: "In his mind there was a river no map showed. He went there when the city became too loud, and tonight it was very loud.", textBn: "তার মনে একটা নদী ছিল, কোনো মানচিত্রে যার দেখা মেলে না। শহর বেশি শোরগোল করলে সে সেখানে যেত, আর আজ রাতে শোরগোল ছিল খুব।" },
      { id: "s4", scene: "dawn", text: "By dawn the tea stalls opened. He sat on a bench, counted three crows, and decided today was a good day to do nothing important.", textBn: "ভোর হতেই চায়ের দোকান খুলল। সে বেঞ্চে বসে তিনটা কাক গুনল, আর ঠিক করল আজ কোনো জরুরি কাজ না করার জন্য চমৎকার দিন।" },
    ],
  },
  "rail-line": {
    title: "To see the train",
    titleBn: "রেলগাড়ি দেখা",
    bookId: W["pather-panchali"],
    blurb: "Two children run through the kash flowers after a sound.",
    blurbBn: "একটা শব্দের পিছনে কাশবন পেরিয়ে দুই ভাইবোন।",
    scenes: [
      { id: "r1", scene: "dawn", text: "Somewhere past the fields a whistle sounded, thin as a thread. Apu stopped mid-step. Durga was already running.", textBn: "মাঠ পেরিয়ে কোথাও একটা বাঁশি বাজল, সুতোর মতো সরু। অপু থমকে দাঁড়াল। দুর্গা ততক্ষণে দৌড়াচ্ছে।" },
      { id: "r2", scene: "river", text: "The kash flowers stood taller than them, white and soft, closing behind them like water.", textBn: "কাশফুল তাদের চেয়েও উঁচু, সাদা আর নরম, পিছনে জলের মতো বুজে আসছে।" },
      { id: "r3", scene: "rain", text: "A cloud broke over the field. They didn't care; the sound was getting closer.", textBn: "মাঠের ওপর মেঘ ভাঙল। তাদের পরোয়া নেই; শব্দটা কাছে আসছে।" },
      { id: "r4", scene: "night", text: "Long after the smoke had gone, they walked home slowly, carrying the train between them like a secret.", textBn: "ধোঁয়া মিলিয়ে যাওয়ার অনেক পরে তারা ধীরে বাড়ি ফিরল, রেলগাড়িটাকে দুজনের মাঝে গোপন কথার মতো বয়ে নিয়ে।" },
    ],
  },
  "river-boatman": {
    title: "The boatman's night",
    titleBn: "মাঝির রাত",
    bookId: W["padma-nadir-majhi"],
    blurb: "Fishing boats, lanterns and a wide, hungry river.",
    blurbBn: "জেলেনৌকা, লণ্ঠন আর বিশাল ক্ষুধার্ত নদী।",
    scenes: [
      { id: "b1", scene: "night", text: "On the Padma at night the lanterns of the boats look like a second sky, floating and unsure.", textBn: "রাতের পদ্মায় নৌকার লণ্ঠনগুলো যেন দ্বিতীয় আকাশ, ভাসমান আর দ্বিধাগ্রস্ত।" },
      { id: "b2", scene: "river", text: "Kuber pulls the net in hand over hand. The river gives a little and keeps the rest.", textBn: "কুবের হাতে হাতে জাল টানে। নদী একটু দেয়, বাকিটা রেখে দেয়।" },
      { id: "b3", scene: "rain", text: "Rain on the river is loud and private. Nobody on shore can hear what the boatmen say to it.", textBn: "নদীর বৃষ্টি জোরালো আর একান্ত। মাঝিরা তাকে কী বলে, পাড়ের কেউ শোনে না।" },
      { id: "b4", scene: "dawn", text: "At dawn the catch is counted twice: once for the market, once for home.", textBn: "ভোরে মাছ দুবার গোনা হয়: একবার বাজারের জন্য, একবার ঘরের জন্য।" },
    ],
  },
};
