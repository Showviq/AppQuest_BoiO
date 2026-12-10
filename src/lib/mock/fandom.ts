// Demo fandom data. Quotes and passages are invented for the mockup, not taken from the books.

import { W } from "@/lib/mock/catalog-map";

export type Character = {
  id: string;
  name: string;
  nameAlt: string;
  universe: string;
  tagline: string;
  traits: string[];
  background: string;
  relations: { id: string; label: string; bn?: string }[];
  quotes: string[];
  books: string[]; // book ids
  connections: string[];
  tint: string;
  // Bangla for app-authored copy (optional; falls back to English)
  taglineBn?: string;
  traitsBn?: string[];
  backgroundBn?: string;
  quotesBn?: string[];
  connectionsBn?: string[];
};

export const universes = ["Himu-verse", "Misir Ali", "Feluda-verse", "Apu trilogy"];

export const characters: Character[] = [
  {
    id: "himu",
    name: "হিমু",
    nameAlt: "Himu",
    universe: "Himu-verse",
    tagline: "Yellow panjabi, bare feet, no plans.",
    taglineBn: "হলুদ পাঞ্জাবি, খালি পা, কোনো পরিকল্পনা নেই।",
    traits: ["Wanderer", "Unpredictable", "Kind", "Mystic"],
    traitsBn: ["ভবঘুরে", "অনিশ্চিত", "দয়ালু", "রহস্যময়"],
    backgroundBn: "এক তরুণ, যে রাতে ঢাকার রাস্তায় হাঁটে, রুটিন মানে না, আর যেন ঘটনার আগেই সব জেনে যায়। যুক্তি তার কাছে ঐচ্ছিক।",
    background:
      "A young man who walks the streets of Dhaka at night, rejects routine, and seems to know things before they happen. He treats logic as optional.",
    relations: [
      { id: "rupa", label: "Rupa · the one who waits", bn: "রূপা · যে অপেক্ষা করে" },
      { id: "misir-ali", label: "Misir Ali · opposite worldview", bn: "মিসির আলি · বিপরীত দৃষ্টিভঙ্গি" },
    ],
    quotes: ["A road at midnight has more answers than a room at noon."],
    quotesBn: ["দুপুরের ঘরের চেয়ে মাঝরাতের রাস্তায় উত্তর বেশি।"],
    books: [W.himu],
    connections: ["Same author as Misir Ali", "Intuition vs. logic"],
    connectionsBn: ["মিসির আলির একই লেখক", "অনুভব বনাম যুক্তি"],
    tint: "#e2b33c",
  },
  {
    id: "rupa",
    name: "রূপা",
    nameAlt: "Rupa",
    universe: "Himu-verse",
    tagline: "Blue sari, an open window.",
    taglineBn: "নীল শাড়ি, খোলা জানালা।",
    traits: ["Patient", "Hopeful", "Quiet"],
    traitsBn: ["ধৈর্যশীল", "আশাবাদী", "শান্ত"],
    background: "Himu's steady anchor. She waits, and her waiting is its own kind of story.",
    backgroundBn: "হিমুর স্থির নোঙর। সে অপেক্ষা করে, আর তার অপেক্ষাই এক আলাদা গল্প।",
    relations: [{ id: "himu", label: "Himu", bn: "হিমু" }],
    quotes: ["Some promises are kept just by remembering them."],
    quotesBn: ["কিছু প্রতিশ্রুতি শুধু মনে রাখলেই রাখা হয়।"],
    books: [W.himu],
    connections: ["Recurring across the Himu series"],
    connectionsBn: ["হিমু সিরিজে বারবার ফিরে আসে"],
    tint: "#3e6fa3",
  },
  {
    id: "misir-ali",
    name: "মিসির আলি",
    nameAlt: "Misir Ali",
    universe: "Misir Ali",
    tagline: "Every mystery has a reason.",
    taglineBn: "প্রতিটি রহস্যের পেছনে কারণ আছে।",
    traits: ["Logical", "Curious", "Lonely", "Patient"],
    traitsBn: ["যুক্তিবাদী", "কৌতূহলী", "নিঃসঙ্গ", "ধৈর্যশীল"],
    backgroundBn: "মনোবিজ্ঞানের এক শিক্ষক, যিনি খাতা আর যুক্তি দিয়ে অব্যাখ্যাতের তদন্ত করেন, তবু যা ব্যাখ্যা করতে পারেন না তা পুরোপুরি উড়িয়ে দেন না।",
    background:
      "A psychology teacher who investigates the unexplained with notebooks and reason, never quite dismissing what he cannot explain.",
    relations: [{ id: "himu", label: "Himu · opposite worldview", bn: "হিমু · বিপরীত দৃষ্টিভঙ্গি" }],
    quotes: ["Fear is a question that hasn't been asked properly."],
    quotesBn: ["ভয় হলো এমন এক প্রশ্ন, যা ঠিকমতো করা হয়নি।"],
    books: [W["misir-ali"]],
    connections: ["Logic counterpart to Himu"],
    connectionsBn: ["হিমুর যুক্তিনির্ভর প্রতিরূপ"],
    tint: "#3b2a4a",
  },
  {
    id: "feluda",
    name: "ফেলুদা",
    nameAlt: "Feluda",
    universe: "Feluda-verse",
    tagline: "The brain is the weapon.",
    taglineBn: "মগজই অস্ত্র।",
    traits: ["Sharp", "Observant", "Witty", "Fit"],
    traitsBn: ["তীক্ষ্ণ", "পর্যবেক্ষক", "রসিক", "সুঠাম"],
    background: "Pradosh C. Mitter, a private investigator from Kolkata who travels with his cousin and a writer friend.",
    backgroundBn: "প্রদোষ চন্দ্র মিত্র, কলকাতার এক গোয়েন্দা, যিনি খুড়তুতো ভাই আর এক লেখক বন্ধুকে নিয়ে ঘুরে বেড়ান।",
    relations: [
      { id: "topshe", label: "Topshe · cousin & narrator", bn: "তোপসে · ভাই ও কথক" },
      { id: "jatayu", label: "Jatayu · friend", bn: "জটায়ু · বন্ধু" },
    ],
    quotes: ["Notice the thing nobody bothered to notice."],
    quotesBn: ["যা কেউ খেয়াল করেনি, সেটাই খেয়াল করো।"],
    books: [W.feluda],
    connections: ["Travel mysteries across India"],
    connectionsBn: ["ভারতজুড়ে ভ্রমণ-রহস্য"],
    tint: "#c4672f",
  },
  {
    id: "topshe",
    name: "তোপসে",
    nameAlt: "Topshe",
    universe: "Feluda-verse",
    tagline: "The one taking notes.",
    taglineBn: "যে নোট নেয়।",
    traits: ["Loyal", "Curious", "Young"],
    traitsBn: ["বিশ্বস্ত", "কৌতূহলী", "তরুণ"],
    background: "Feluda's teenage cousin, assistant and the voice telling the stories.",
    backgroundBn: "ফেলুদার কিশোর ভাই, সহকারী, আর গল্পগুলোর কথক।",
    relations: [
      { id: "feluda", label: "Feluda · cousin", bn: "ফেলুদা · ভাই" },
      { id: "jatayu", label: "Jatayu", bn: "জটায়ু" },
    ],
    quotes: ["I wrote everything down. He remembered it anyway."],
    quotesBn: ["আমি সব লিখে রাখতাম। উনি তবু সব মনে রাখতেন।"],
    books: [W.feluda],
    connections: ["Narrator of the series"],
    connectionsBn: ["সিরিজের কথক"],
    tint: "#56713f",
  },
  {
    id: "jatayu",
    name: "জটায়ু",
    nameAlt: "Jatayu",
    universe: "Feluda-verse",
    tagline: "Thriller writer, comic relief.",
    taglineBn: "রহস্য-রোমাঞ্চ লেখক, হাসির খোরাক।",
    traits: ["Funny", "Brave-ish", "Generous"],
    traitsBn: ["মজার", "খানিক সাহসী", "উদার"],
    background: "Lalmohan Ganguly, a popular thriller writer who joins the trips — and the trouble.",
    backgroundBn: "লালমোহন গাঙ্গুলী, জনপ্রিয় রহস্য-রোমাঞ্চ লেখক, যিনি সফরে যোগ দেন — আর ঝামেলাতেও।",
    relations: [{ id: "feluda", label: "Feluda · friend", bn: "ফেলুদা · বন্ধু" }],
    quotes: ["In my novels this part goes much faster."],
    quotesBn: ["আমার উপন্যাসে এই অংশটা অনেক তাড়াতাড়ি হয়।"],
    books: [W.feluda],
    connections: ["Comic relief across the series"],
    connectionsBn: ["পুরো সিরিজের হাসির খোরাক"],
    tint: "#8c2b25",
  },
  {
    id: "apu",
    name: "অপু",
    nameAlt: "Apu",
    universe: "Apu trilogy",
    tagline: "A boy who looks at the world in wonder.",
    taglineBn: "যে ছেলে বিস্ময় নিয়ে পৃথিবী দেখে।",
    traits: ["Dreamer", "Sensitive", "Curious"],
    traitsBn: ["স্বপ্নবাজ", "সংবেদনশীল", "কৌতূহলী"],
    background: "Growing up in a village in Bengal, Apu discovers trains, books, loss and the wide world.",
    backgroundBn: "বাংলার এক গ্রামে বড় হতে হতে অপু চিনে নেয় রেলগাড়ি, বই, হারানো আর বিশাল পৃথিবী।",
    relations: [{ id: "durga", label: "Durga · sister", bn: "দুর্গা · দিদি" }],
    quotes: ["Past the fields there must be something more."],
    quotesBn: ["মাঠের ওপারে নিশ্চয়ই আরও কিছু আছে।"],
    books: [W["pather-panchali"]],
    connections: ["Classic coming-of-age"],
    connectionsBn: ["চিরায়ত বেড়ে ওঠার গল্প"],
    tint: "#2c5866",
  },
  {
    id: "durga",
    name: "দুর্গা",
    nameAlt: "Durga",
    universe: "Apu trilogy",
    tagline: "Rain, mango orchards, freedom.",
    taglineBn: "বৃষ্টি, আমবাগান, মুক্তি।",
    traits: ["Spirited", "Protective", "Free"],
    traitsBn: ["প্রাণবন্ত", "আগলে রাখে", "মুক্ত"],
    background: "Apu's elder sister, wild and loving, who shows him the secrets of the village.",
    backgroundBn: "অপুর দিদি, দুরন্ত আর স্নেহময়ী, যে তাকে গ্রামের সব গোপন কথা চেনায়।",
    relations: [{ id: "apu", label: "Apu · brother", bn: "অপু · ভাই" }],
    quotes: ["Run faster, the rain won't wait for us."],
    quotesBn: ["জোরে দৌড়া, বৃষ্টি আমাদের জন্য বসে থাকবে না।"],
    books: [W["pather-panchali"]],
    connections: ["One of Bangla literature's most loved characters"],
    connectionsBn: ["বাংলা সাহিত্যের সবচেয়ে প্রিয় চরিত্রগুলোর একটি"],
    tint: "#b23a1e",
  },
];

export const getCharacter = (id: string) => characters.find((c) => c.id === id);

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

/** Character-matching personality quiz. Each option scores characters. */
export const matchQuiz: { q: string; bn?: string; options: { label: string; bn?: string; ids: string[] }[] }[] = [
  {
    q: "A free evening. You…",
    bn: "একটা অবসর সন্ধ্যা। আপনি…",
    options: [
      { label: "Walk with no destination", bn: "গন্তব্য ছাড়া হাঁটেন", ids: ["himu", "apu"] },
      { label: "Solve a puzzle", bn: "ধাঁধা সমাধান করেন", ids: ["feluda", "misir-ali"] },
      { label: "Wait for a friend", bn: "বন্ধুর জন্য অপেক্ষা করেন", ids: ["rupa", "topshe"] },
      { label: "Run out into the rain", bn: "বৃষ্টিতে ছুটে যান", ids: ["durga", "jatayu"] },
    ],
  },
  {
    q: "Pick a tool",
    bn: "একটা জিনিস বাছুন",
    options: [
      { label: "Notebook", bn: "নোটখাতা", ids: ["misir-ali", "topshe"] },
      { label: "Magnifying glass", bn: "আতশ কাচ", ids: ["feluda"] },
      { label: "Nothing at all", bn: "কিছুই না", ids: ["himu", "durga"] },
      { label: "A typewriter", bn: "টাইপরাইটার", ids: ["jatayu", "apu"] },
    ],
  },
  {
    q: "Friends call you…",
    bn: "বন্ধুরা আপনাকে বলে…",
    options: [
      { label: "Weird but kind", bn: "অদ্ভুত কিন্তু ভালো", ids: ["himu", "jatayu"] },
      { label: "Too logical", bn: "বড্ড যুক্তিবাদী", ids: ["misir-ali", "feluda"] },
      { label: "Dreamy", bn: "স্বপ্নালু", ids: ["apu", "rupa"] },
      { label: "Fearless", bn: "নির্ভীক", ids: ["durga", "topshe"] },
    ],
  },
];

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
