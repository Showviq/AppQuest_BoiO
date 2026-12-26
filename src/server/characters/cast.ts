// What each character's own page says (D-105, D-107): editorial text, reviewed like code. Short, no spoilers,
// from the books and never the films. A heavy story is told quietly: depth, not a lesson. Books come from the
// catalog by id (./index.ts). It stays on the server: a page gets the one it shows. Adding a character: a row in
// src/lib/characters.ts, its text here, its drawing in public/characters/<id>.svg, then `npm run rules`.

import type { CharacterId, TraitId, Two } from "@/lib/characters";

const HIMU = "af203cbd-b44a-4b54-9891-1a6eaeafe1f2";
const MISIR_ALI = "caeb4f05-400c-4c41-be64-2ad9e1837cac";
const FELUDA = "5e9d5c45-5686-4173-9e23-9ac6ab65b219";
const MOYURAKKHI = "40d3de0f-d406-432b-b800-a846bfc23463";
const HIMU_AND_MISIR_ALI = "dc515ca3-92cd-49d6-9e10-364538c350ca"; // হিমুর দ্বিতীয় প্রহর
const BADSHAHI_ANGTI = "0c67f452-5b48-4e68-88b9-bd2126b78bb6";
const SONAR_KELLA = "4d9d8f71-0637-4b36-ac36-91082c29c5eb";
const JOY_BABA_FELUNATH = "2640fef1-8d61-463d-8956-94cf9327e250";
const KATHMANDU = "6988809a-f3fb-4033-82f5-d9ee38ad5cad";
const GOLAPI_MUKTA = "f3c5cfc2-a417-4b44-b012-0294d62460b5";
const PATHER_PANCHALI = "3fc528ba-5ee1-4ea7-9f00-b56ce301efb5";
const AAM_ANTIR_BHENPU = "2954705e-6770-47f6-bf14-c793361e8449";
const APARAJITO = "8a64eb34-3eeb-4954-aa52-857427022c82";
const SHUBHRO = "c05211cf-af17-49e0-92ed-20988ebbef40";
const TIN_GOYENDA = "72bd578c-e30a-4a65-b4b4-b215078a042a";
const TIN_GOYENDA_1 = "30c5ac1f-0386-4daa-a41c-813524a3c7f8";
const SHONKU = "6e2ac000-8924-4b5d-ad48-39f2035a1486";
const KAKABABU = "e6924c5e-39f3-4d56-841f-c5f11eb2b51a";
const GHANADA = "07a9944b-17f3-438d-9737-7f1d78be67f3";
const MASUD_RANA = "4661731b-cbaf-4e1d-adba-7a0b2bf5356e";
const TENIDA = "4bb02e79-1710-4cbe-83ca-904386d9bce3";
const SRIKANTA = "8a42314d-2909-4491-9856-f713a2f7d904";
const SRIKANTA_ALL = "2443307a-18a8-44dc-9fe5-2d40d562c116";
const SRIKANTA_1 = "1dc0dcf6-855a-4265-913e-3da18a800687";
const BYOMKESH_SAMAGRA = "db04ac9e-6d17-47d0-adaa-5a1d7de1885f";
// The books of the stories; the series page also holds single stories printed as books.
const BYOMKESH_BOOKS = [
  BYOMKESH_SAMAGRA,
  "2ef2f464-f6cb-4ffc-885c-9dcb22c8b29e", // ব্যোমকেশ বক্সী
  "bb875933-5d54-4569-92d0-37498e3d962e", // ব্যোমকেশের ডায়েরি
  "7ca809b0-775d-4bd6-9e19-4af3a767a2f1", // ব্যোমকেশের কাহিনী
  "fe23bf1c-3252-40c7-a522-ca631bbc573d", // ব্যোমকেশের গল্প
  "3bde7bc1-fe68-4a0e-a4ce-df8f32373379", // অর্থমনর্থম, ব্যোমকেশ ও বরোদা
];
const DEVDAS = "9953f7ca-a7aa-442b-ae19-81ca64b0acc6";
const SHESHER_KOBITA = "317f68ee-5bec-4b34-95e8-931e0555998d";
const GOLPOGUCHCHHO = "219fc22e-92b6-40c5-b037-20c50c6faa90";
const PADMA = "0b11a918-4e7e-49ed-96bc-0ca706f943da";
const PUTUL = "0d89def3-4b23-4340-b1c0-eff2daebab4b";
const LALSALU = "1369af84-4960-47f6-af34-d19641ef7513";
const LALSALU_AND_OTHERS = "633dbe6f-f3cb-4d0e-b5ed-9d02394f2526"; // চিলেকোঠার সেপাই, খোয়াবনামা, লালসালু
const HAJAR = "f2c644c3-17c9-4520-961d-f9fb2d4d372d";
const KALBELA = "8dc149fd-8148-430f-965c-4805b05b278c";
const KALPURUSH = "bf95dba4-73a1-40fe-9211-27714ea4cb03";
const RASHED = "2020bb17-b03f-4208-b9a2-ad3e712afe1f"; // the English translation: the catalog has no Bangla edition yet

const w = (page: string) => `https://en.wikipedia.org/wiki/${page.replaceAll(" ", "_")}`;
const b = (page: string) => `https://bn.wikipedia.org/wiki/${page.replaceAll(" ", "_")}`;

type Entry = {
  line: Two;
  about: Two;
  /** Eight, the truest first: "Which character are you?" reads the order. */
  traits: TraitId[];
  /** In every book of this catalog series … */
  series?: string;
  /** … and of these others … */
  more?: string[];
  /** … and in these works, in reading order. */
  works?: string[];
  /** Surely in more books than these: their page says so. */
  partial?: boolean;
  /** The series they belong to, when they are not in all of it. */
  of?: string;
  start: string;
  sources: string[];
};

export const CAST: Record<CharacterId, Entry> = {
  himu: {
    line: ["A yellow panjabi, bare feet, no job.", "হলুদ পাঞ্জাবি, খালি পা, চাকরি নেই।"],
    about: [
      "Himalay, Himu to everyone, walks the streets of Dhaka barefoot in a yellow panjabi with no pockets. He could have a job and doesn't take one. His father wanted to raise a great man; what came of it is someone whose guesses have a way of coming true.",
      "আসল নাম হিমালয়, সবার কাছে হিমু। পকেট ছাড়া হলুদ পাঞ্জাবি পরে খালি পায়ে ঢাকার পথে হাঁটে। সুযোগ থাকলেও চাকরি করে না। বাবা চেয়েছিলেন ছেলেকে মহাপুরুষ বানাবেন; হয়েছে এমন একজন, যার কথা প্রায়ই ফলে যায়।",
    ],
    traits: ["restless", "mysterious", "kind", "calm", "funny", "lonely", "stubborn", "dreamy"],
    series: HIMU,
    start: MOYURAKKHI,
    sources: [b("হিমু (চরিত্র)"), w("Himu (character)")],
  },
  rupa: {
    line: ["A blue sari, a balcony.", "নীল শাড়ি, একটা বারান্দা।"],
    about: [
      "Himu's friend from university; two years went by there before they first spoke. She likes blue saris. When he stands in the street outside, she comes out to the balcony.",
      "বিশ্ববিদ্যালয়ের দিন থেকে হিমুর বান্ধবী; প্রথম কথা হতেই লেগেছিল দুই বছর। নীল শাড়ি তার পছন্দ। হিমু রাস্তায় এসে দাঁড়ালে সে বারান্দায় আসে।",
    ],
    traits: ["patient", "kind", "lonely", "proud", "dreamy", "stubborn", "loyal", "mysterious"],
    works: [
      MOYURAKKHI,
      "50bdbfa3-4832-4cb1-9220-4fb365969de0", // হিমু
      "1b9de3e7-3c65-4014-bd3c-5731d15d1dd3", // পারাপার
      "d371faf2-34be-466f-80c6-7e8e516e716e", // এবং হিমু
      "ae110ac2-dafc-4bb4-a9bf-c3828f5c2a19", // হিমুর হাতে কয়েকটি নীলপদ্ম
      "25724799-73c8-4125-aec2-10e97c5bff60", // হিমুর নীল জোছনা
    ],
    of: HIMU,
    start: MOYURAKKHI,
    sources: [b("ময়ূরাক্ষী (উপন্যাস)"), "https://bangla.thedailystar.net/tags/হুমায়ূন-আহমেদ"],
  },
  "misir-ali": {
    line: ["There is a reason for everything. Usually.", "সবকিছুরই কারণ আছে। সাধারণত।"],
    about: [
      "A part-time teacher of abnormal psychology at Dhaka University, with untidy hair and a cigarette he keeps meaning to give up. People bring him what they can't explain. He answers with logic alone, takes no money, and keeps a notebook for the ones he could not solve.",
      "ঢাকা বিশ্ববিদ্যালয়ে অস্বাভাবিক মনোবিজ্ঞানের খণ্ডকালীন শিক্ষক। চুল উসকোখুসকো, সিগারেটটা ছাড়ি ছাড়ি করেও ছাড়া হয় না। যার ব্যাখ্যা মেলে না, মানুষ তা নিয়ে তাঁর কাছে আসে। তিনি শুধু যুক্তি দিয়ে উত্তর খোঁজেন, টাকা নেন না, আর যেগুলোর সমাধান পাননি সেগুলো একটা খাতায় লিখে রাখেন।",
    ],
    traits: ["logical", "curious", "lonely", "kind", "patient", "stubborn", "clever", "calm"],
    series: MISIR_ALI,
    works: [HIMU_AND_MISIR_ALI],
    start: "a196bbe4-e159-420b-b448-bb851c21f058", // দেবী
    sources: [b("মিসির আলি"), w("Misir Ali"), b("হিমুর দ্বিতীয় প্রহর")],
  },
  feluda: {
    line: ["His best weapon is his brain.", "সেরা অস্ত্র: মগজাস্ত্র।"],
    about: [
      "Pradosh Chandra Mitter, private investigator, 21 Rajani Sen Road, Kolkata. Up early for yoga, and never off to a new place without reading up on it first. He owns a Colt revolver but trusts his “magajastra”, the brain-weapon.",
      "প্রদোষচন্দ্র মিত্র, প্রাইভেট ইনভেস্টিগেটর, ২১ রজনী সেন রোড, কলকাতা। ভোরে উঠে যোগব্যায়াম করেন, আর কোথাও যাওয়ার আগে জায়গাটা নিয়ে পড়ে নেন। কোল্ট রিভলভার একটা আছে, তবে ভরসা মগজাস্ত্রে।",
    ],
    traits: ["clever", "logical", "brave", "calm", "curious", "proud", "kind", "funny"],
    series: FELUDA,
    start: BADSHAHI_ANGTI,
    sources: [w("Feluda"), b("ফেলুদা")],
  },
  topshe: {
    line: ["He was there, and he wrote it down.", "সে সঙ্গে ছিল, আর সব লিখে রেখেছে।"],
    about: [
      "Tapeshranjan Mitter, Feluda's young cousin, assistant and storyteller. Feluda lives with Topshe's family and gave him the nickname. We see every case through his eyes.",
      "তপেশরঞ্জন মিত্র, ফেলুদার খুড়তুতো ভাই, সহকারী আর গল্পের কথক। ফেলুদা থাকেন তোপসেদের বাড়িতেই, ডাকনামটাও তাঁর দেওয়া। প্রতিটি রহস্য আমরা দেখি তোপসের চোখে।",
    ],
    traits: ["loyal", "curious", "brave", "clever", "calm", "patient", "funny", "kind"],
    series: FELUDA,
    start: BADSHAHI_ANGTI,
    sources: [w("Feluda"), b("ফেলুদা")],
  },
  jatayu: {
    line: ["Bestselling thrillers, a few small errors.", "বেস্টসেলার থ্রিলার, ভুল সামান্যই।"],
    about: [
      "Lalmohan Ganguly, who writes hugely popular thrillers as Jatayu; their hero is Prakhar Rudra. Feluda corrects his facts. Short, bald, with a neat moustache, a fondness for reciting his old teacher's poems, and later a green Ambassador.",
      "লালমোহন গাঙ্গুলি, জটায়ু নামে লেখেন তুমুল জনপ্রিয় থ্রিলার; নায়ক প্রখর রুদ্র। তথ্যের ভুল ধরিয়ে দেন ফেলুদা। বেঁটেখাটো, মাথায় টাক, পরিপাটি গোঁফ। সুযোগ পেলেই পুরোনো মাস্টারমশাইয়ের কবিতা আবৃত্তি করেন। পরে একটা সবুজ অ্যাম্বাসাডরও হয়।",
    ],
    traits: ["funny", "loyal", "kind", "brave", "curious", "dreamy", "proud", "restless"],
    works: [
      // Every Feluda story in the catalog from সোনার কেল্লা on, but the ones he is not in
      // (সমাদ্দারের চাবি, ঘুরঘুটিয়ার ঘটনা; গোলোকধাম রহস্য is not a book of its own here).
      SONAR_KELLA,
      "883812fc-b988-4856-8f99-15f38ab85088", // কৈলাসে কেলেঙ্কারী
      "22b27918-18b2-45f1-9dab-d17b43363781", // রয়েল বেঙ্গল রহস্য
      JOY_BABA_FELUNATH,
      "31e8c8cf-61da-4ae6-99ca-a23e4bd3cf05", // বোম্বাইয়ের বোম্বেটে
      "ada09df7-dd94-42b4-bb70-0b048ca41b61", // গোঁসাইপুর সরগরম
      "25bc2319-04f3-4c09-bad1-d511255ca565", // গোরস্থানে সাবধান
      "1c12c6dc-2ed6-4c8b-9817-5334e92b4bec", // ছিন্নমস্তার অভিশাপ
      "9de7597e-800e-4dcf-8244-d69aecd82363", // হত্যাপুরী
      KATHMANDU,
      "172357aa-883d-4507-aafe-b86977cf61ef", // টিনটোরেটোর যীশু
      "3997e50e-7972-43c2-9cb2-e1fd795f5b93", // অম্বর সেন অন্তর্ধান রহস্য
      "d51caac7-ec77-45c4-a0c2-c0e14f326ed0", // জাহাঙ্গীরের স্বর্ণমুদ্রা
      "768ffb04-5163-4a34-b1cf-9521b5ceded7", // এবার কাণ্ড কেদারনাথে
      "8757a103-4ce6-43dd-a861-533fe402c25f", // বোসপুকুরে খুনখারাপি
      "e0828b2d-fe8f-4fbc-9fe0-65045f9f6d38", // দার্জিলিং জমজমাট
      "d918ef9b-ec06-4778-95cf-bc8f40befb74", // ভূস্বর্গ ভয়ঙ্কর
      "378db72a-9a9f-40da-8007-8332f93e8b65", // নয়ন রহস্য
      "6c18ff06-92f8-478b-807f-042e89b41787", // রবার্টসনের রুবি
      GOLAPI_MUKTA,
    ],
    of: FELUDA,
    start: SONAR_KELLA,
    sources: [b("লালমোহন গাঙ্গুলি"), w("Lalmohan Ganguly"), w("Feluda"), w("Feluda (series)")],
  },
  maganlal: {
    line: ["The one Feluda takes seriously.", "যাকে ফেলুদাও হালকাভাবে নেন না।"],
    about: [
      "A money-lender of Benares on paper, a smuggler in fact, and Feluda's great adversary. He calls Jatayu “Uncle” and enjoys making him squirm.",
      "কাগজে-কলমে বেনারসের মহাজন, আসলে চোরাকারবারি, আর ফেলুদার সবচেয়ে বড় প্রতিপক্ষ। জটায়ুকে ডাকেন ‘আঙ্কল’, আর তাঁকে নাকাল করে মজা পান।",
    ],
    traits: ["cunning", "clever", "calm", "proud", "funny", "brave", "stubborn", "patient"],
    works: [JOY_BABA_FELUNATH, KATHMANDU, GOLAPI_MUKTA],
    of: FELUDA,
    start: JOY_BABA_FELUNATH,
    sources: [w("Feluda"), w("Feluda (series)"), b("ফেলুদা")],
  },
  apu: {
    line: ["The road began at his own door.", "পথটা শুরু হয়েছিল তার নিজের দুয়ার থেকেই।"],
    about: [
      "The younger child of a poor family in Nischindipur. He follows his sister Durga through the woods and looks at a field, a bird, a railway line as if each were keeping something from him. He does not yet know that they are poor, or what the road takes from those who follow it.",
      "নিশ্চিন্দিপুরের এক দরিদ্র পরিবারের ছোট ছেলে। দিদি দুর্গার পিছু পিছু বনে ঘোরে, আর মাঠ, পাখি, রেললাইন এমনভাবে দেখে যেন প্রত্যেকে তার কাছে কিছু লুকিয়ে রেখেছে। তারা যে গরিব, সে তখনো জানে না; পথ যে কী কী কেড়ে নেয়, তা-ও না।",
    ],
    traits: ["dreamy", "curious", "lonely", "kind", "restless", "loyal", "calm", "stubborn"],
    works: [PATHER_PANCHALI, AAM_ANTIR_BHENPU, APARAJITO],
    start: PATHER_PANCHALI,
    sources: [w("Pather Panchali (novel)"), b("পথের পাঁচালী")],
  },
  durga: {
    line: ["She wanted so little.", "কত অল্পই তো চেয়েছিল।"],
    about: [
      "Apu's elder sister. She knows every path in the woods and which tree is in fruit, and is called a thief for a handful of it. What she has, she shares: with her brother, with old Indir Thakrun, whom nobody else has time for. What she would have liked, she rarely says.",
      "অপুর দিদি। বনের সব পথ তার চেনা, কোন গাছে ফল এসেছে তা-ও; আর সেই একমুঠো ফলের জন্যই শুনতে হয় চোর অপবাদ। যা পায়, ভাগ করে নেয়: ভাইয়ের সঙ্গে, আর বুড়ি ইন্দির ঠাকরুনের সঙ্গে, যাঁর জন্য আর কারও সময় নেই। নিজের কী ভালো লাগত, সে কথা বড় একটা বলে না।",
    ],
    traits: ["brave", "restless", "kind", "curious", "stubborn", "loyal", "funny", "lonely"],
    works: [PATHER_PANCHALI, AAM_ANTIR_BHENPU],
    start: PATHER_PANCHALI,
    sources: [w("Pather Panchali (novel)"), b("পথের পাঁচালী"), "https://bn.wikisource.org/wiki/পথের_পাঁচালী/দশম_পরিচ্ছেদ"],
  },
  sarbajaya: {
    line: ["She counts the rice, and says nothing.", "চাল গুনে রাখেন, কাউকে বলেন না।"],
    about: [
      "Mother of Durga and Apu, wife of Harihar, who is often away and always hopeful. She keeps the house standing on almost nothing. It has made her sharp, with neighbours, with old Indir, with her daughter. She feeds Apu by hand and dreams of a better house, somewhere else.",
      "দুর্গা আর অপুর মা, হরিহরের স্ত্রী; হরিহর প্রায়ই দূরে, আর সব সময় আশায়। প্রায় কিছু না থেকেও সংসারটা তিনি দাঁড় করিয়ে রাখেন। তাতে কথায় ধার এসেছে: পড়শির সঙ্গে, বুড়ি ইন্দিরের সঙ্গে, মেয়ের সঙ্গেও। অপুকে নিজের হাতে খাইয়ে দেন, আর স্বপ্ন দেখেন অন্য কোথাও একটা ভালো ঘরের।",
    ],
    traits: ["patient", "proud", "stubborn", "kind", "loyal", "brave", "lonely", "restless"],
    works: [PATHER_PANCHALI, AAM_ANTIR_BHENPU, APARAJITO],
    start: PATHER_PANCHALI,
    sources: [w("Pather Panchali (novel)"), b("পথের পাঁচালী"), "https://bn.wikisource.org/wiki/পথের_পাঁচালী/দশম_পরিচ্ছেদ"],
  },
  "baker-bhai": {
    line: ["The whole street is his business.", "পুরো পাড়াটাই তার দায়িত্ব।"],
    about: [
      "On paper, the neighbourhood tough. In fact, the one who turns up when somebody weak is being pushed around. He looks out for Muna and her family, and has never found a good way to tell her why. Being good, in his city, is not the same as being safe.",
      "লোকে জানে পাড়ার মাস্তান। আসলে দুর্বলের ওপর জুলুম হলে যে এসে দাঁড়ায়, সে-ই। মুনা আর তার পরিবারের খোঁজ রাখে; কেন রাখে, সে কথাটা গুছিয়ে বলা হয় না। যে শহরে সে থাকে, সেখানে ভালো হওয়া আর নিরাপদ থাকা এক কথা নয়।",
    ],
    traits: ["loyal", "brave", "kind", "rebellious", "romantic", "stubborn", "lonely", "funny"],
    works: ["19dbd584-4eb2-4eb3-ad31-7fe61d36c2bd"],
    start: "19dbd584-4eb2-4eb3-ad31-7fe61d36c2bd",
    sources: [b("কোথাও কেউ নেই")],
  },
  shubhro: {
    line: ["Without his glasses, almost nothing. With them, too much.", "চশমা খুললে প্রায় কিছুই দেখে না। পরলে বড্ড বেশি দেখে।"],
    about: [
      "A rich man's only son with very weak eyes; his classmates have a nickname for him about it. He is honest in a way that makes other people uneasy, and asks simple questions that nobody at home wants to answer.",
      "ধনী বাবার একমাত্র ছেলে। চোখ খুব দুর্বল, তা নিয়ে বন্ধুদের দেওয়া একটা নামও আছে। এমন সরল সত্যি কথা বলে যে শুনে মানুষের অস্বস্তি হয়, আর এমন সহজ প্রশ্ন করে যার উত্তর বাড়ির কেউ দিতে চায় না।",
    ],
    traits: ["kind", "calm", "lonely", "curious", "dreamy", "patient", "mysterious", "stubborn"],
    series: SHUBHRO,
    works: ["18406225-9fad-4299-a062-9b86e1d279e5"], // শুভ্র সমগ্র
    start: "07361d24-a1ec-45a7-999c-29583669a402", // দারুচিনি দ্বীপ
    sources: [b("শুভ্র (চরিত্র)")],
  },
  byomkesh: {
    line: ["Don't call him a detective.", "তাঁকে গোয়েন্দা বলবেন না।"],
    about: [
      "He dislikes the word and prefers “satyanweshi”, seeker of truth. No strange habits: a married man in a dhoti who listens to people until what they are hiding shows. The truth he finds is not always one the law can use.",
      "‘গোয়েন্দা’ শব্দটা পছন্দ নয়; নিজেকে বলেন সত্যান্বেষী। অদ্ভুত কোনো অভ্যাস নেই, ধুতি পরা সংসারী মানুষ। লোকের কথা শোনেন, যতক্ষণ না লুকোনো কথাটা নিজেই বেরিয়ে আসে। যে সত্য খুঁজে পান, আইনের কাজে তা সব সময় লাগে না।",
    ],
    traits: ["logical", "clever", "calm", "curious", "patient", "brave", "proud", "loyal"],
    works: BYOMKESH_BOOKS,
    start: BYOMKESH_SAMAGRA,
    sources: [b("ব্যোমকেশ বক্সী"), w("Byomkesh Bakshi")],
  },
  ajit: {
    line: ["A writer who found a better story next door.", "লেখক; পাশেই পেয়ে গেলেন আরও ভালো গল্প।"],
    about: [
      "Ajit Bandyopadhyay, writer, Byomkesh's friend and the teller of most of his cases. He sees everything Byomkesh sees, tells us all of it, and is usually as surprised as we are.",
      "অজিত বন্দ্যোপাধ্যায়, লেখক, ব্যোমকেশের বন্ধু, আর তাঁর বেশির ভাগ রহস্যের কথক। ব্যোমকেশ যা দেখেন অজিতও তা-ই দেখেন, আমাদের সবটাই বলেন, আর শেষে আমাদের মতোই অবাক হন।",
    ],
    traits: ["loyal", "curious", "patient", "calm", "kind", "funny", "dreamy", "brave"],
    works: BYOMKESH_BOOKS,
    start: BYOMKESH_SAMAGRA,
    sources: [b("ব্যোমকেশ বক্সী"), w("Byomkesh Bakshi")],
  },
  "satyabati-bakshi": {
    line: ["She came into his life in the middle of a case.", "একটা মামলার মাঝখানেই তাঁর আসা।"],
    about: [
      "Byomkesh met her during a case, when her own family was under suspicion, and married her. At home he is the one who gets cross-examined.",
      "একটা মামলায় দেখা, যখন সন্দেহ তাঁর নিজের পরিবারের দিকেই। পরে ব্যোমকেশের সঙ্গে বিয়ে। বাড়িতে জেরার মুখে পড়েন সত্যান্বেষী নিজেই।",
    ],
    traits: ["clever", "proud", "loyal", "funny", "brave", "stubborn", "kind", "calm"],
    works: [BYOMKESH_SAMAGRA, "3bde7bc1-fe68-4a0e-a4ce-df8f32373379"], // ব্যোমকেশ সমগ্র, অর্থমনর্থম
    start: BYOMKESH_SAMAGRA,
    sources: [b("ব্যোমকেশ বক্সী"), w("Byomkesh Bakshi")],
  },
  "kishore-pasha": {
    line: ["Head of the three, and he knows it.", "তিনজনের প্রধান, আর সেটা সে জানে।"],
    about: [
      "A boy of Bangladeshi origin in Rocky Beach, California, raised by his uncle and aunt beside a salvage yard. The Three Investigators work from a headquarters hidden in its junk. He talks like someone much older, and is usually right, which doesn't help.",
      "ক্যালিফোর্নিয়ার রকি বিচে থাকা বাংলাদেশি বংশের ছেলে, বড় হয়েছে চাচা-চাচির কাছে, পুরোনো মালের ইয়ার্ডের পাশে। সেই জঞ্জালের আড়ালেই তিন গোয়েন্দার হেডকোয়ার্টার। কথা বলে বয়সের চেয়ে অনেক বড়র মতো, আর বেশির ভাগ সময় ঠিকই বলে; তাতে সুবিধা হয় না।",
    ],
    traits: ["clever", "logical", "proud", "curious", "stubborn", "brave", "restless", "calm"],
    series: TIN_GOYENDA,
    start: TIN_GOYENDA_1,
    sources: [w("Tin Goyenda"), b("তিন গোয়েন্দা")],
  },
  "musa-aman": {
    line: ["Strong as an ox, afraid of ghosts.", "গায়ে প্রচণ্ড জোর, ভয় শুধু ভূতের।"],
    about: [
      "The muscle of the Three Investigators: swims, runs, climbs, and eats whenever there is a pause. One word covers every emergency: “খাইছে!” He says he won't go into the dark house, and then goes in.",
      "তিন গোয়েন্দার পেশিশক্তি: সাঁতার, দৌড়, পাহাড় চড়া, আর ফাঁক পেলেই খাওয়া। যেকোনো বিপদে মুখে একটাই কথা: ‘খাইছে!’ অন্ধকার বাড়িটায় ঢুকবে না বলে, তারপর ঢোকে।",
    ],
    traits: ["funny", "brave", "loyal", "kind", "restless", "stubborn", "curious", "calm"],
    series: TIN_GOYENDA,
    start: TIN_GOYENDA_1,
    sources: [w("Tin Goyenda"), b("তিন গোয়েন্দা")],
  },
  "robin-milford": {
    line: ["If it was ever written down, he'll find it.", "কোথাও লেখা থাকলে সে খুঁজে বের করবেই।"],
    about: [
      "Records and research for the Three Investigators. He works part-time at the library, keeps the notes of every case, and notices the small thing in the old newspaper.",
      "তিন গোয়েন্দার নথি আর গবেষণার ভার তার। লাইব্রেরিতে খণ্ডকালীন কাজ করে, প্রতিটি কেসের নোট রাখে, আর পুরোনো খবরের কাগজের ছোট্ট সূত্রটা তার চোখেই পড়ে।",
    ],
    traits: ["curious", "patient", "calm", "clever", "loyal", "logical", "kind", "dreamy"],
    series: TIN_GOYENDA,
    start: TIN_GOYENDA_1,
    sources: [w("Tin Goyenda"), b("তিন গোয়েন্দা")],
  },
  "zina-parker": {
    line: ["Where she goes, the dog goes.", "সে যেখানে, কুকুরটাও সেখানে।"],
    about: [
      "Georgina Parker, Zina to her friends, joins the three detectives when she feels like it, with her dog Rafian. Quick-tempered, fearless, and certain that he is the best dog in the world.",
      "জরজিনা পার্কার, বন্ধুদের কাছে জিনা। ইচ্ছে হলেই তিন গোয়েন্দার সঙ্গে জুটে যায়, সঙ্গে কুকুর রাফিয়ান। মেজাজ চড়া, ভয়ডর নেই, আর রাফিয়ান যে দুনিয়ার সেরা কুকুর, তাতে তার সন্দেহ নেই।",
    ],
    traits: ["stubborn", "brave", "restless", "proud", "loyal", "curious", "rebellious", "funny"],
    // Only the ones she is surely in; the series has many more.
    works: ["eb2f7cce-72f6-441f-a7cb-3c97106d04af", "cb74088d-648a-4eff-b977-3a705bf0b1b9", "5093ec36-7e9c-4763-a693-5bde4c400db4"], // মৃত্যুখনি, গোলাপী মুক্তো, জিনার সেই দ্বীপ
    partial: true,
    of: TIN_GOYENDA,
    start: "eb2f7cce-72f6-441f-a7cb-3c97106d04af",
    sources: [w("Tin Goyenda"), b("তিন গোয়েন্দা")],
  },
  shankar: {
    line: ["A village boy with a map of Africa in his head.", "গ্রামের ছেলে, মাথার ভেতর আফ্রিকার মানচিত্র।"],
    about: [
      "In 1909 a job in a jute mill is waiting for him at home. He takes a post on a railway in East Africa instead: lions at the station, a drought, and then Alvarez, an old Portuguese prospector with a story about a mountain and diamonds.",
      "১৯০৯ সাল। দেশে পাটকলের চাকরি তৈরি, সে গেল পূর্ব আফ্রিকায় রেলের কাজে। স্টেশনে সিংহ, পানির কষ্ট, তারপর আলভারেজ: এক বুড়ো পর্তুগিজ ভাগ্যান্বেষী, মুখে এক পাহাড় আর হীরার গল্প।",
    ],
    traits: ["brave", "restless", "dreamy", "curious", "stubborn", "patient", "lonely", "loyal"],
    works: ["ea73038f-f181-4289-baae-e4cd9c4a9a5c"],
    start: "ea73038f-f181-4289-baae-e4cd9c4a9a5c",
    sources: [w("Chander Pahar")],
  },
  shonku: {
    line: ["Inventions: many. Patents: none needed.", "আবিষ্কার অনেক। বেচার ইচ্ছে নেই একটাও।"],
    about: [
      "Trilokeshwar Shonku, scientist and inventor of Giridih, whose diaries tell of a pill that cures nearly everything and a pistol that makes things vanish. At home there are his cat Newton and his servant Prahlad; abroad, colleagues, and a few who wish him ill.",
      "ত্রিলোকেশ্বর শঙ্কু, গিরিডির বৈজ্ঞানিক আর আবিষ্কারক। তাঁর ডায়েরিতে আছে প্রায় সব রোগ সারানো বড়ি, আর এমন পিস্তল যাতে জিনিস স্রেফ উধাও হয়ে যায়। বাড়িতে বেড়াল নিউটন আর চাকর প্রহ্লাদ; বিদেশে বন্ধু বিজ্ঞানীরা, আর দু-একজন যারা তাঁর ভালো চায় না।",
    ],
    traits: ["clever", "curious", "proud", "logical", "brave", "calm", "lonely", "funny"],
    series: SHONKU,
    works: ["30305d00-f3d4-423e-81c2-d132a27d088a"], // শঙ্কু সমগ্র
    start: "820a35ef-0c98-4736-aa6b-9d14f22ce499", // প্রোফেসর শঙ্কু
    sources: [b("প্রোফেসর শঙ্কু"), w("Professor Shonku")],
  },
  kakababu: {
    line: ["Two crutches. No turning back.", "দুই বগলে ক্রাচ। ফেরার কথা নেই।"],
    about: [
      "Raja Roychowdhury, who lost the use of one foot and kept going, on crutches, up mountains and into forests. He goes after unsolved mysteries rather than criminals, with his nephew Shontu beside him, and does not like being helped.",
      "রাজা রায়চৌধুরী। একটা পা অকেজো, তবু ক্রাচে ভর দিয়ে পাহাড়ে ওঠেন, জঙ্গলে ঢোকেন। অপরাধীর চেয়ে অমীমাংসিত রহস্যের টানই বেশি, সঙ্গে ভাইপো সন্তু। কেউ সাহায্য করতে এলে পছন্দ করেন না।",
    ],
    traits: ["brave", "stubborn", "proud", "clever", "patient", "curious", "calm", "lonely"],
    series: KAKABABU,
    works: ["59886e24-55d2-4992-b00b-300c9420558d"], // ভয়ংকর সুন্দর
    start: "59886e24-55d2-4992-b00b-300c9420558d",
    sources: [b("কাকাবাবু"), w("Kakababu")],
  },
  ghanada: {
    line: ["He saved the world. Then he borrowed a cigarette.", "পৃথিবী বাঁচিয়েছেন। তারপর একটা সিগারেট ধার নিয়েছেন।"],
    about: [
      "Ghanashyam Das of 72 Banamali Naskar Lane, a lodging house in Kolkata. Feed him well and he will tell how he, alone, once saved everything. The science and the history hold up. Whether he ever left the armchair, nobody can prove.",
      "ঘনশ্যাম দাস, বাহাত্তর নম্বর বনমালি নস্কর লেনের মেসবাসী। ভালোমন্দ খাওয়ালে বলবেন, কীভাবে একা হাতে সব রক্ষা করেছিলেন। বিজ্ঞান আর ইতিহাসে খুঁত নেই। আরামকেদারা ছেড়ে কোনো দিন উঠেছিলেন কি না, সেটাই কেউ প্রমাণ করতে পারে না।",
    ],
    traits: ["funny", "clever", "proud", "cunning", "mysterious", "calm", "dreamy", "lonely"],
    series: GHANADA,
    start: "7c338639-d4e0-42db-91b6-6eca4fca283b", // যাঁর নাম ঘনাদা
    sources: [b("ঘনাদা"), w("Ghanada")],
  },
  "masud-rana": {
    line: ["He will be gone before morning.", "ভোরের আগেই সে চলে যাবে।"],
    about: [
      "Agent of Bangladesh Counter Intelligence, code name MR-9. Major General Rahat Khan sends for him, and he goes, to any country, under any name. People are drawn to him; he does not stay.",
      "বাংলাদেশ কাউন্টার ইন্টেলিজেন্সের এজেন্ট, সাংকেতিক নাম এমআর-নাইন। মেজর জেনারেল রাহাত খানের ডাক আসে, আর সে যায়: যেকোনো দেশে, যেকোনো নামে। মানুষ তার দিকে টানে; সে থাকে না।",
    ],
    traits: ["brave", "mysterious", "cunning", "restless", "lonely", "clever", "calm", "romantic"],
    series: MASUD_RANA,
    start: "875d0799-be3d-4bfb-baae-7a359e86e5e4", // ধ্বংস-পাহাড়
    sources: [w("Masud Rana"), b("মাসুদ রানা")],
  },
  tenida: {
    line: ["Bravest in Potoldanga, until something moves.", "পটলডাঙার সেরা বীর, যতক্ষণ কিছু না নড়ে।"],
    about: [
      "Bhajahari Mukherjee, leader of the four of Potoldanga by size, voice and appetite; school exams are another matter. He eats your share while telling you how brave he is. When it truly counts, he turns out to be right about that.",
      "ভজহরি মুখুজ্যে, পটলডাঙার চার বন্ধুর নেতা: গলায়, গায়ে, আর খাওয়ায়। পরীক্ষার কথা আলাদা। আপনার ভাগটা খেতে খেতে নিজের বীরত্বের গল্প শোনাবে। তবে সত্যিকারের বিপদে দেখা যায়, কথাটা মিথ্যে নয়।",
    ],
    traits: ["funny", "loyal", "brave", "proud", "cunning", "kind", "restless", "stubborn"],
    series: TENIDA,
    works: ["e1379617-2805-4d1a-9a24-ac26cbfa7aa2"], // টেনিদা সমগ্র
    start: "0122a431-cf0c-4306-812b-aad674bf536d", // চারমূর্তি
    sources: [w("Tenida")],
  },
  "pagla-dashu": {
    line: ["Mad, or the only one paying attention?", "পাগল, না কি একমাত্র সে-ই সব খেয়াল করে?"],
    about: [
      "The strangest boy in the school. Clever boys set out to make a fool of him, and somehow it is they who end up standing there, with the whole class laughing. Nobody has worked out whether he plans it.",
      "স্কুলের সবচেয়ে অদ্ভুত ছেলে। চালাক ছেলেরা তাকে বোকা বানাতে যায়, শেষে দেখা যায় বোকা হয়ে দাঁড়িয়ে আছে তারাই, আর ক্লাসসুদ্ধ সবাই হাসছে। এসব সে ভেবে করে কি না, আজও কেউ ধরতে পারেনি।",
    ],
    traits: ["funny", "cunning", "mysterious", "rebellious", "clever", "curious", "restless", "calm"],
    works: ["32f08853-8b76-44d5-b8e0-5b0b9799dc75", "0647c636-1cef-4739-ad93-a8601d0ddb04"], // পাগলা দাশু, and the comics
    start: "32f08853-8b76-44d5-b8e0-5b0b9799dc75",
    sources: [b("পাগলা দাশু")],
  },
  dipu: {
    line: ["A new school every year. This one he may miss.", "বছর বছর নতুন স্কুল। এটা হয়তো মনে থাকবে।"],
    about: [
      "He and his father move to a new town every year. In this class there is already a Dipu, so he becomes Number Two. The school bully, Tariq, picks on him; he tells no one, and that is where a friendship starts.",
      "বাবার সঙ্গে তাকে প্রতিবছর নতুন শহরে যেতে হয়। এই ক্লাসে একজন দীপু আগেই আছে, তাই সে হলো নাম্বার টু। স্কুলের দাপুটে ছেলে তারিক তার পেছনে লাগে; সে কাউকে কিছু বলে না, আর বন্ধুত্বের শুরু সেখানেই।",
    ],
    traits: ["brave", "kind", "loyal", "calm", "lonely", "curious", "stubborn", "funny"],
    works: ["fb52622e-a9be-4ae4-a7c0-fa180fe9a1a1"],
    start: "fb52622e-a9be-4ae4-a7c0-fa180fe9a1a1",
    sources: [w("Dipu Number Two")],
  },
  rashed: {
    line: ["He knew what was coming, and did not step aside.", "কী আসছে সে জানত। তবু সরে দাঁড়ায়নি।"],
    about: [
      "He walked into Ibu's class one day, and the teacher gave him a proper name. While other boys talked about games, he talked about the country. Then it was 1971, and the war came to their small town. Ibu tells the story, because someone has to remember.",
      "একদিন হঠাৎ ইবুদের ক্লাসে এসে হাজির; ভালো নামটা স্যারের দেওয়া। অন্য ছেলেরা যখন খেলার কথা বলে, সে বলে দেশের কথা। তারপর একাত্তর, আর যুদ্ধ এসে পৌঁছায় তাদের ছোট শহরে। গল্পটা বলে ইবু, কারণ কাউকে না কাউকে তো মনে রাখতে হয়।",
    ],
    traits: ["brave", "loyal", "rebellious", "clever", "stubborn", "kind", "calm", "mysterious"],
    works: [RASHED],
    start: RASHED,
    sources: [w("Amar Bondhu Rashed"), b("আমার বন্ধু রাশেদ")],
  },
  devdas: {
    line: ["He could have said yes.", "একবার শুধু ‘হ্যাঁ’ বলতে পারত।"],
    about: [
      "He and Parbati grew up as one childhood. When the moment came to choose her against his family, he hesitated, and the moment did not come again. What follows is a man punishing himself for a single weakness, one bottle at a time.",
      "পার্বতীর সঙ্গে তার শৈশবটা ছিল একটাই। পরিবারের বিরুদ্ধে গিয়ে তাকে বেছে নেওয়ার সময় যখন এল, সে দ্বিধা করল; সে সময় আর ফিরে আসেনি। তারপর শুধু নিজেকে শাস্তি দেওয়া, একটা দুর্বলতার জন্য, দিনের পর দিন, বোতলের পর বোতল।",
    ],
    traits: ["romantic", "lonely", "restless", "proud", "stubborn", "kind", "dreamy", "rebellious"],
    works: [DEVDAS],
    start: DEVDAS,
    sources: [b("দেবদাস"), w("Devdas")],
  },
  parbati: {
    line: ["She came to his door at night. He sent her home.", "রাতে সে নিজেই এসেছিল। দেবদাস ফিরিয়ে দিয়েছিল।"],
    about: [
      "Paro, the girl next door. She had the courage Devdas lacked, and asked him herself. Married into another house, she runs it with dignity and is respected by all. No one there knows how much of her was left behind.",
      "পাশের বাড়ির পারু। যে সাহস দেবদাসের ছিল না, তার ছিল; কথাটা সে নিজেই বলেছিল। অন্য ঘরে বিয়ে হয়ে সংসার সামলায় মর্যাদার সঙ্গে, সবাই মান্য করে। তার কতখানি পেছনে পড়ে রইল, সে বাড়ির কেউ জানে না।",
    ],
    traits: ["proud", "brave", "loyal", "patient", "romantic", "stubborn", "lonely", "kind"],
    works: [DEVDAS],
    start: DEVDAS,
    sources: [b("দেবদাস"), w("Devdas")],
  },
  chandramukhi: {
    line: ["He despised her. She understood him.", "দেবদাস তাকে ঘৃণা করত। সে দেবদাসকে বুঝত।"],
    about: [
      "A courtesan in Kolkata, used to men who flatter. Devdas came with open contempt, and it was he whom she loved, asking nothing back. Of everyone around him, she judged him least.",
      "কলকাতার বাইজি; তোষামোদ শুনে অভ্যস্ত। দেবদাস এসেছিল খোলা ঘৃণা নিয়ে, আর ভালোবাসল সে তাকেই, বিনিময়ে কিছু না চেয়ে। দেবদাসের চারপাশে যারা ছিল, তাদের মধ্যে তার বিচার করেছে সবচেয়ে কম সে-ই।",
    ],
    traits: ["kind", "patient", "romantic", "loyal", "lonely", "calm", "brave", "proud"],
    works: [DEVDAS],
    start: DEVDAS,
    sources: [b("দেবদাস"), w("Devdas")],
  },
  srikanta: {
    line: ["He never settled anywhere. He forgot no one.", "থিতু হননি কোথাও। ভোলেননি কাউকে।"],
    about: [
      "A wanderer who tells his own life: a reckless boyhood, a prince's camp, a ship to Burma, villages in time of plague. He drifts, watches, and is loved more than he thinks he deserves.",
      "ভবঘুরে, নিজের জীবনের কথক নিজেই: দুরন্ত কৈশোর, রাজকুমারের শিকারের তাঁবু, বর্মার জাহাজ, মহামারির গ্রাম। ভেসে চলেন, দেখেন, আর যতটা প্রাপ্য মনে করেন তার চেয়ে বেশি ভালোবাসা পান।",
    ],
    traits: ["restless", "kind", "lonely", "curious", "dreamy", "calm", "patient", "romantic"],
    series: SRIKANTA,
    works: [SRIKANTA_ALL],
    start: SRIKANTA_1,
    sources: [b("শ্রীকান্ত (উপন্যাস)"), w("Srikanta (novel)")],
  },
  rajlakshmi: {
    line: ["The world knows her by another name.", "দুনিয়া তাকে চেনে অন্য নামে।"],
    about: [
      "As a girl she gave Srikanta garlands of wild berries. Years later he meets a famous singer, Piyari, and she knows him at once. She has wealth, a will of iron and a past that society will not forgive; what she wants is a home.",
      "ছোটবেলায় শ্রীকান্তকে বঁইচি ফলের মালা গেঁথে দিত। বহু বছর পরে নামকরা বাইজি পিয়ারীর সঙ্গে দেখা, আর সে-ই তাঁকে প্রথমে চেনে। তার অর্থ আছে, লোহার মতো মন আছে, আর আছে এমন অতীত যা সমাজ ক্ষমা করে না। সে চায় একটা ঘর।",
    ],
    traits: ["loyal", "proud", "stubborn", "romantic", "kind", "clever", "patient", "lonely"],
    series: SRIKANTA,
    works: [SRIKANTA_ALL],
    start: SRIKANTA_1,
    sources: [b("শ্রীকান্ত (উপন্যাস)"), w("Srikanta (novel)")],
  },
  indranath: {
    line: ["Midnight, a small boat, the river in flood.", "মাঝরাত, ছোট ডিঙি, ভরা গঙ্গা।"],
    about: [
      "The boy who pulled Srikanta out of a fight and then into the night. He steals fish, fears neither snakes nor the dead, and gives away whatever he has. Srikanta, grown old, is still looking for someone like him.",
      "যে ছেলে শ্রীকান্তকে মারামারি থেকে টেনে বের করেছিল, তারপর টেনে নিয়েছিল রাতের নদীতে। মাছ চুরি করে, সাপ বা মড়া কিছুতেই ভয় নেই, আর হাতে যা থাকে দিয়ে দেয়। তার মতো আরেকজনকে শ্রীকান্ত সারা জীবনেও পাননি।",
    ],
    traits: ["brave", "restless", "kind", "rebellious", "mysterious", "loyal", "calm", "stubborn"],
    works: [SRIKANTA_ALL, SRIKANTA_1],
    of: SRIKANTA,
    start: SRIKANTA_1,
    sources: [b("শ্রীকান্ত (উপন্যাস)"), w("Srikanta (novel)")],
  },
  sabyasachi: {
    line: ["A country first. Everything else after, if there is time.", "আগে দেশ। বাকি সব পরে, যদি সময় থাকে।"],
    about: [
      "They call him Doctor. He leads a secret society in Burma against British rule, and the police who hunt him have looked him in the face without knowing it. He has given up home, name and rest, and asks others to count that price before they join.",
      "সবাই ডাকে ডাক্তার। বর্মায় ব্রিটিশ শাসনের বিরুদ্ধে এক গুপ্ত সমিতির নেতা। যে পুলিশ তাঁকে খুঁজছে, মুখোমুখি হয়েও চিনতে পারেনি। ঘর, নাম, বিশ্রাম, সব ছেড়েছেন; যারা সঙ্গে আসতে চায়, দামটা তাদের আগে হিসাব করে নিতে বলেন।",
    ],
    traits: ["rebellious", "brave", "mysterious", "clever", "calm", "lonely", "stubborn", "cunning"],
    works: ["5205fe45-7cbc-4d17-ae18-e04a26348aa2"],
    start: "5205fe45-7cbc-4d17-ae18-e04a26348aa2",
    sources: [b("পথের দাবী"), w("Pather Dabi")],
  },
  gora: {
    line: ["So sure of what he is.", "সে কে, তা নিয়ে তার কোনো সংশয় নেই।"],
    about: [
      "Tall, fair, with a voice like thunder: Gourmohan, Gora to everyone, defends every custom of his faith in the Kolkata of the 1880s, and argues with friends, reformers and himself. The book asks what a country is, and who may belong to it.",
      "লম্বা, গৌরবর্ণ, মেঘের মতো গলা: গৌরমোহন, সবার গোরা। আঠারো শ আশির দশকের কলকাতায় নিজের ধর্মের প্রতিটি আচার আগলে রাখে, তর্ক করে বন্ধুর সঙ্গে, সংস্কারকদের সঙ্গে, নিজের সঙ্গেও। দেশ কী, আর কে তার আপন, বইটা এই প্রশ্ন করে।",
    ],
    traits: ["stubborn", "proud", "brave", "loyal", "rebellious", "restless", "kind", "clever"],
    works: ["02e14896-a093-45cb-ae84-3169248afdd4"],
    start: "02e14896-a093-45cb-ae84-3169248afdd4",
    sources: [b("গোরা (উপন্যাস)"), w("Gora (novel)")],
  },
  binodini: {
    line: ["Young, educated, widowed. Told to want nothing.", "অল্প বয়স, শিক্ষিতা, বিধবা। তার নাকি কিছু চাইতে নেই।"],
    about: [
      "She enters a household where a man once refused to marry her, and sees his wife holding the life she might have had. She is sharper than anyone in the house, and she is not resigned. Rabindranath lets her be angry, and does not look away.",
      "যে পুরুষ একদিন তাকে বিয়ে করতে রাজি হয়নি, তারই সংসারে এসে সে দেখে, যে জীবন তার হতে পারত, তা অন্যের হাতে। বাড়ির সবার চেয়ে তার বুদ্ধি ধারালো, আর ভাগ্য সে মেনে নেয়নি। রবীন্দ্রনাথ তাকে রাগতে দিয়েছেন, চোখ ফিরিয়ে নেননি।",
    ],
    traits: ["clever", "lonely", "proud", "cunning", "rebellious", "romantic", "restless", "mysterious"],
    works: ["26b97183-6108-4ce9-a8a1-1dae6a2ef6d0"],
    start: "26b97183-6108-4ce9-a8a1-1dae6a2ef6d0",
    sources: [b("চোখের বালি"), w("Chokher Bali (novel)")],
  },
  charulata: {
    line: ["A large house, and no one to talk to.", "মস্ত বাড়ি, কথা বলার কেউ নেই।"],
    about: [
      "Her husband Bhupati is kind, and busy with his newspaper. She reads, and waits, without knowing for what. Then his young cousin Amal comes to stay, and they begin to write. By the time she can name what has happened, it is too late to be innocent of it.",
      "স্বামী ভূপতি ভালো মানুষ, খবরের কাগজ নিয়ে ব্যস্ত। চারু পড়ে, আর অপেক্ষা করে; কিসের, তা জানে না। তারপর ভূপতির ভাই অমল আসে, দুজনে লিখতে শুরু করে। কী ঘটে গেছে তা যখন সে বোঝে, তখন আর না-বোঝার ভান করার উপায় নেই।",
    ],
    traits: ["lonely", "dreamy", "romantic", "proud", "curious", "patient", "clever", "restless"],
    works: ["c5ad4bd2-37f7-4687-ad8b-670637ea80ea", GOLPOGUCHCHHO],
    start: "c5ad4bd2-37f7-4687-ad8b-670637ea80ea",
    sources: [b("নষ্টনীড়"), w("Nastanirh")],
  },
  "amit-ray": {
    line: ["He disagrees, on principle, beautifully.", "নীতিগতভাবেই দ্বিমত, এবং চমৎকার ভাষায়।"],
    about: [
      "An Oxford barrister who can't bear to say what others say, and has invented a rival poet to attack Rabindranath with. On a hill road in Shillong his car meets another car. For once, he runs out of clever things to say.",
      "অক্সফোর্ড-ফেরত ব্যারিস্টার; পাঁচজনে যা বলে তা বলতে পারেন না, রবি ঠাকুরকে আক্রমণ করতে নিজেই এক কবি বানিয়ে নিয়েছেন। শিলংয়ের পাহাড়ি রাস্তায় তাঁর গাড়ির সঙ্গে আরেক গাড়ির ধাক্কা। সেই প্রথম তাঁর চোখা কথা ফুরিয়ে যায়।",
    ],
    traits: ["romantic", "clever", "funny", "restless", "proud", "dreamy", "rebellious", "lonely"],
    works: [SHESHER_KOBITA],
    start: SHESHER_KOBITA,
    sources: [b("শেষের কবিতা"), w("Shesher Kabita")],
  },
  labanya: {
    line: ["She loved him enough to see him clearly.", "এতটাই ভালোবেসেছিলেন যে মানুষটাকে স্পষ্ট দেখতে পেয়েছিলেন।"],
    about: [
      "A scholar's daughter earning her living as a tutor in Shillong. Amit loves an idea of her, brilliantly; she knows the difference. She has read a great deal, says little, and is afraid of being loved for someone she is not.",
      "পণ্ডিত বাবার মেয়ে, শিলংয়ে পড়িয়ে নিজের খরচ চালান। অমিত ভালোবাসে তাঁকে নিয়ে গড়া এক ছবিকে, অপূর্বভাবে; তফাতটা তিনি বোঝেন। পড়েছেন অনেক, বলেন কম। ভয় একটাই: যা তিনি নন, তার জন্য ভালোবাসা পাওয়া।",
    ],
    traits: ["calm", "clever", "romantic", "patient", "lonely", "proud", "kind", "brave"],
    works: [SHESHER_KOBITA],
    start: SHESHER_KOBITA,
    sources: [b("শেষের কবিতা"), w("Shesher Kabita")],
  },
  rahmat: {
    line: ["He carries nuts, raisins, and a daughter far away.", "ঝোলায় কিশমিশ-বাদাম। মনে দূর দেশের এক মেয়ে।"],
    about: [
      "A fruit seller from Kabul who walks the lanes of Kolkata with a sack on his shoulder. Five-year-old Mini talks without stopping, and he listens as no one else does. He has a little girl at home. Years pass; children do not wait.",
      "কাবুলের ফলওয়ালা, কাঁধে ঝোলা, কলকাতার গলিতে গলিতে হাঁটে। পাঁচ বছরের মিনি একটানা কথা বলে, আর সে শোনে, যেমন আর কেউ শোনে না। দেশে তারও একটা ছোট্ট মেয়ে আছে। বছর যায়; ছেলেমেয়েরা অপেক্ষা করে না।",
    ],
    traits: ["kind", "lonely", "patient", "funny", "loyal", "proud", "restless", "brave"],
    works: ["81e4f447-c6b8-4840-8de1-5ec37d541f57", GOLPOGUCHCHHO],
    start: "81e4f447-c6b8-4840-8de1-5ec37d541f57",
    sources: [b("কাবুলিওয়ালা"), w("Kabuliwala (short story)")],
  },
  ratan: {
    line: ["He taught her the letters. She learnt more than that.", "তিনি অক্ষর শিখিয়েছিলেন। সে শিখেছিল আরও বেশি।"],
    about: [
      "An orphan girl who does the housework for the new postmaster of Ulapur, a homesick young man from Kolkata. In the evenings he teaches her to read and tells her about his family, until she speaks of them as her own. For him it is a posting.",
      "উলাপুরের নতুন পোস্টমাস্টারের ঘরের কাজ করে দেয় এই অনাথ মেয়ে। কলকাতার ছেলে, মন টেকে না; সন্ধ্যায় তাকে পড়তে শেখান, বাড়ির গল্প বলেন। একসময় সে তাঁদের নিজের মা, দিদি, দাদা বলেই ডাকে। তাঁর কাছে এটা শুধু একটা চাকরির জায়গা।",
    ],
    traits: ["loyal", "lonely", "patient", "kind", "curious", "proud", "dreamy", "calm"],
    works: ["ec9bb8d2-6e5f-4c14-b252-0568a3dbcc7d", "bd5eff65-cd04-49d6-b3b4-e54a27550351", GOLPOGUCHCHHO],
    start: "ec9bb8d2-6e5f-4c14-b252-0568a3dbcc7d",
    sources: [b("পোস্টমাস্টার (ছোটগল্প)"), w("The Postmaster (short story)")],
  },
  kapalkundala: {
    line: ["“Traveller, have you lost your way?”", "“পথিক, তুমি কি পথ হারাইয়াছ?”"],
    about: [
      "Raised by a tantric on a lonely shore, among sand, forest and sea. She saves a stranger's life and goes with him into a world of houses, husbands and rules. She learns its customs. She never learns to belong to it.",
      "জনহীন সাগরতীরে, বালি আর বনের মধ্যে, এক কাপালিকের কাছে মানুষ। এক অচেনা পথিকের প্রাণ বাঁচিয়ে তার সঙ্গে চলে আসে ঘর, স্বামী আর নিয়মের জগতে। নিয়মগুলো সে শেখে। সেখানকার মানুষ হয়ে ওঠা আর হয় না।",
    ],
    traits: ["mysterious", "kind", "lonely", "brave", "calm", "restless", "dreamy", "rebellious"],
    works: ["0af20d33-751d-440b-80ae-a493b5879b79", "28f91f0d-8d85-4063-821d-d852f75c83f5"],
    start: "0af20d33-751d-440b-80ae-a493b5879b79",
    sources: [b("কপালকুণ্ডলা"), w("Kapalkundala")],
  },
  prafulla: {
    line: ["Turned away at the door. Feared across the country.", "দুয়ার থেকে ফেরানো বউ। দেশজোড়া যার নাম।"],
    about: [
      "A poor bride whose father-in-law would not have her in the house. The bandit chief Bhabani Pathak found her and taught her: books, wrestling, restraint. She became Devi Chaudhurani, whom the rich feared and the poor blessed.",
      "গরিব ঘরের বউ, শ্বশুর ঘরে তোলেননি। ডাকাত-সর্দার ভবানী পাঠক তাকে খুঁজে পেয়ে গড়ে তুললেন: শাস্ত্র, কুস্তি, সংযম। সে হয়ে উঠল দেবী চৌধুরাণী; ধনীর ভয়, গরিবের আশীর্বাদ।",
    ],
    traits: ["brave", "patient", "kind", "calm", "loyal", "rebellious", "clever", "proud"],
    works: ["4987a1b6-16a7-43d6-9e1c-5b7d86798c0a"],
    start: "4987a1b6-16a7-43d6-9e1c-5b7d86798c0a",
    sources: [w("Devi Chaudhurani")],
  },
  kuber: {
    line: ["He works the river all night. The fish are never his.", "সারা রাত নদীতে। মাছ তার নয় কোনো দিন।"],
    about: [
      "A fisherman of Ketupur on the Padma, poorest among the poor. He has no boat of his own, so others take their share first and cheat him of some of his. He is tired, he is not a hero, and he wants things he is not allowed to want.",
      "পদ্মাপাড়ের কেতুপুরের জেলে, গরিবের মধ্যেও গরিব। নিজের নৌকা নেই, তাই আগে ভাগ নেয় অন্যেরা, আর তার ভাগেও ঠকায়। সে ক্লান্ত, সে বীর নয়, আর এমন কিছু চায় যা তার চাইতে নেই।",
    ],
    traits: ["patient", "lonely", "restless", "stubborn", "loyal", "romantic", "brave", "kind"],
    works: [PADMA],
    start: PADMA,
    sources: [w("Padma Nadir Majhi")],
  },
  kapila: {
    line: ["She laughs like someone with nothing to lose.", "এমন হাসে, যেন হারানোর কিছু নেই।"],
    about: [
      "Sister of Kuber's wife Mala, come back from a husband who did not keep her. Playful, provoking, never quite saying what she means. In a village where everyone is watched, she is alive where people can see it.",
      "কুবেরের বউ মালার বোন; স্বামীর ঘর টেকেনি, ফিরে এসেছে। হাসে, খেপায়, মনের কথাটা কখনো পুরো বলে না। যে গ্রামে সবার ওপর সবার চোখ, সেখানে সে সবার সামনেই বেঁচে থাকে।",
    ],
    traits: ["restless", "mysterious", "funny", "romantic", "cunning", "rebellious", "brave", "lonely"],
    works: [PADMA],
    start: PADMA,
    sources: [w("Padma Nadir Majhi")],
  },
  "hossain-miya": {
    line: ["He is generous. That is what frightens people.", "লোকটা দয়ালু। ভয়টা সেখানেই।"],
    about: [
      "Once penniless, now a trader with boats, he smiles, lends, and forgives debts. He owns an island, Moynadwip, far down in the sea, and he needs people to live on it. Those who owe him most tend to go.",
      "একদিন কিছুই ছিল না, এখন নৌকা আছে, কারবার আছে। হাসেন, ধার দেন, ধার মাফও করেন। দূর সাগরে তাঁর একটা দ্বীপ আছে, ময়নাদ্বীপ; সেখানে থাকার লোক চাই। যাদের দেনা সবচেয়ে বেশি, তারাই একদিন রওনা হয়।",
    ],
    traits: ["mysterious", "cunning", "patient", "dreamy", "clever", "calm", "kind", "stubborn"],
    works: [PADMA],
    start: PADMA,
    sources: [w("Padma Nadir Majhi")],
  },
  shashi: {
    line: ["He is always about to leave.", "চলে যাবে বলে তৈরি, বরাবর।"],
    about: [
      "He studied medicine in Kolkata and came home to Gaodia, meaning to stay a little while. He treats the village, sees through it, and cannot get free of it. Someone has been trying to tell him something for years; he understands it the way he understands everything, a little late.",
      "কলকাতায় ডাক্তারি পড়ে গাওদিয়ায় ফেরা, অল্প কদিনের জন্য। গ্রামের চিকিৎসা করে, গ্রামটাকে চেনে, আর ছাড়তে পারে না। একজন তাকে বহু বছর ধরে একটা কথা বলতে চেয়েছে; সব কথার মতো এটাও সে বোঝে একটু দেরিতে।",
    ],
    traits: ["lonely", "logical", "kind", "dreamy", "patient", "calm", "clever", "restless"],
    works: [PUTUL],
    start: PUTUL,
    sources: [b("পুতুলনাচের ইতিকথা")],
  },
  kusum: {
    line: ["She waited years for one man to understand.", "একজন বুঝবে বলে বহু বছর অপেক্ষা করেছিল।"],
    about: [
      "Wife of Paran, a farmer in Gaodia. She invents illnesses so that Shashi the doctor will have to come. People call her odd. She is only saying, in every way a married woman can, what she can't say. No one waits for ever.",
      "গাওদিয়ার চাষি পরানের বউ। মিছিমিছি অসুখ বানায়, যাতে শশী ডাক্তারকে আসতে হয়। লোকে বলে খেয়ালি। আসলে ঘরের বউ যেভাবে পারে, যে কথা বলা যায় না, সেভাবেই সে তা বলে। কেউ চিরকাল অপেক্ষা করে না।",
    ],
    traits: ["romantic", "mysterious", "patient", "restless", "stubborn", "cunning", "proud", "funny"],
    works: [PUTUL],
    start: PUTUL,
    sources: [b("পুতুলনাচের ইতিকথা")],
  },
  majid: {
    line: ["He found an old grave, and draped it in red.", "একটা পুরোনো কবর পেল, আর তাতে লালসালু বিছাল।"],
    about: [
      "He walks into the village of Mahabbatnagar with nothing and declares that a forgotten grave is a saint's. The village is ashamed, and believes. Land, a house, a wife and power follow. He knows what lies under the cloth, and lives in fear of the day someone laughs.",
      "শূন্য হাতে মহব্বতনগরে এসে সে ঘোষণা করে, অবহেলায় পড়ে থাকা কবরটা এক পীরের। গ্রাম লজ্জা পায়, আর বিশ্বাস করে। তারপর জমি, ঘর, বউ, ক্ষমতা। কাপড়ের নিচে কী আছে সে জানে, আর ভয়ে থাকে: কেউ একদিন হেসে ফেলবে।",
    ],
    traits: ["cunning", "clever", "patient", "lonely", "stubborn", "calm", "proud", "brave"],
    works: [LALSALU, LALSALU_AND_OTHERS],
    start: LALSALU,
    sources: [b("লালসালু (উপন্যাস)"), w("Tree Without Roots")],
  },
  jamila: {
    line: ["So young, and not afraid.", "বয়স অল্প। ভয় আরও অল্প।"],
    about: [
      "Majid's second wife, hardly more than a girl. The whole village bows its head before the shrine; she laughs aloud, falls asleep at prayer, and looks at him as if he were only a man. He has no answer to that.",
      "মজিদের দ্বিতীয় বউ, এখনো প্রায় কিশোরী। পুরো গ্রাম যে মাজারের সামনে মাথা নোয়ায়, সেখানে সে শব্দ করে হাসে, জায়নামাজে ঘুমিয়ে পড়ে, আর মজিদের দিকে এমনভাবে তাকায় যেন সে শুধুই একজন মানুষ। এর জবাব মজিদের জানা নেই।",
    ],
    traits: ["rebellious", "brave", "restless", "stubborn", "funny", "lonely", "calm", "mysterious"],
    works: [LALSALU, LALSALU_AND_OTHERS],
    start: LALSALU,
    sources: [b("লালসালু (উপন্যাস)"), w("Tree Without Roots")],
  },
  tuni: {
    line: ["The youngest wife of an old man. By night, a girl again.", "বুড়োর ছোট বউ। রাত হলে আবার সেই কিশোরী।"],
    about: [
      "Third wife of old Mokbul, in a homestead where days are work and the nights belong to puthi readings and ghosts. She slips out to the water with Montu to catch fish. She is laughing. Everything in that house was decided long before she was born.",
      "বুড়ো মকবুলের তিন নম্বর বউ। সে বাড়িতে দিনভর খাটুনি, রাতে পুঁথিপাঠ আর ভূতের গল্প। লুকিয়ে মন্তুর সঙ্গে মাছ ধরতে যায়, আর হাসে। অথচ সে বাড়ির সবকিছু ঠিক হয়ে আছে তার জন্মের বহু আগে।",
    ],
    traits: ["restless", "funny", "romantic", "brave", "stubborn", "lonely", "rebellious", "curious"],
    works: [HAJAR],
    start: HAJAR,
    sources: [w("Hajar Bachhor Dhore"), b("জহির রায়হান")],
  },
  montu: {
    line: ["He does not say it. The river knows.", "মুখে বলে না। নদী জানে।"],
    about: [
      "He has no one of his own, and lives in Mokbul's homestead, rowing a boat and working other men's fields. He is easy to ask favours of and slow to ask for anything. There is one thing he should have said while there was time.",
      "আপন বলতে কেউ নেই। মকবুলের বাড়িতে থাকে, নৌকা বায়, পরের জমিতে খাটে। তার কাছে সবাই চায়, সে নিজে কিছু চায় না। একটা কথা সময় থাকতে তার বলা উচিত ছিল।",
    ],
    traits: ["patient", "kind", "lonely", "romantic", "loyal", "calm", "dreamy", "brave"],
    works: [HAJAR],
    start: HAJAR,
    sources: [w("Hajar Bachhor Dhore"), b("জহির রায়হান")],
  },
  nitai: {
    line: ["Born among robbers. He wanted to sing.", "ডাকাতের বংশে জন্ম। সে চেয়েছিল গান বাঁধতে।"],
    about: [
      "Nitaicharan comes from a low caste and a family of dacoits, and will not join them. One night at a fair a poet fails to turn up, and he steps on to the stage. Song brings him a name, and love, twice; it does not give him time enough for either.",
      "নিচু জাত, পরিবারের পেশা ডাকাতি; সে পথে সে যায়নি। একদিন মেলার আসরে কবিয়াল আসে না, আর নিতাইচরণ উঠে দাঁড়ায়। গান তাকে নাম দেয়, ভালোবাসাও দেয়, দুবার; কিন্তু ভালোবাসার মতো যথেষ্ট সময় দেয় না।",
    ],
    traits: ["romantic", "dreamy", "kind", "lonely", "patient", "stubborn", "proud", "brave"],
    works: ["edbc5615-9ecf-4a1a-9902-90a67a070c44"],
    start: "edbc5615-9ecf-4a1a-9902-90a67a070c44",
    sources: [b("কবি (উপন্যাস)")],
  },
  "jiban-mashay": {
    line: ["Three fingers on the wrist, and he knows.", "কবজিতে তিন আঙুল রাখেন। তারপর জেনে যান।"],
    about: [
      "An old village healer who reads the pulse so finely that he can tell when a life is ending, and says so. A young doctor with new medicines calls that cruelty. The old man has spent a lifetime with death, and is still learning how to meet it.",
      "গ্রামের বৃদ্ধ কবিরাজ। নাড়ি দেখে বুঝতে পারেন জীবন কখন ফুরিয়ে আসছে, আর সে কথা বলেও দেন। নতুন ওষুধ নিয়ে আসা তরুণ ডাক্তারের কাছে তা নিষ্ঠুরতা। সারা জীবন মৃত্যুর পাশে বসেছেন; কেমন করে তার মুখোমুখি হতে হয়, এখনো শিখছেন।",
    ],
    traits: ["calm", "patient", "proud", "lonely", "logical", "kind", "stubborn", "mysterious"],
    works: ["feeaf9e7-71c8-4d39-b98b-436a948ea3a4"],
    start: "feeaf9e7-71c8-4d39-b98b-436a948ea3a4",
    sources: [w("Arogya Niketan")],
  },
  "hajari-thakur": {
    line: ["A cook with one dream and clean hands.", "রাঁধুনি বামুন। স্বপ্ন একটাই, হাত পরিষ্কার।"],
    about: [
      "He cooks at Bechu Chakraborty's hotel by Ranaghat station, where customers are cheated and Padma the maid insults him daily. He is past forty. At night by the river he plans, down to the last dish, an honest hotel of his own.",
      "রানাঘাট স্টেশনের পাশে বেচু চক্কত্তির হোটেলে রাঁধেন। সেখানে খদ্দের ঠকানো হয়, আর পদ্ম ঝি রোজ অপমান করে। বয়স চল্লিশ পেরিয়েছে। নদীর ধারে বসে শেষ পদটা পর্যন্ত ভেবে রাখেন, নিজের একটা সৎ হোটেল কেমন হবে।",
    ],
    traits: ["patient", "kind", "dreamy", "stubborn", "loyal", "calm", "proud", "curious"],
    works: ["1b1b247c-940f-46fb-85a4-15ca1ecc833f"],
    start: "1b1b247c-940f-46fb-85a4-15ca1ecc833f",
    sources: [w("Adarsha Hindu Hotel")],
  },
  animesh: {
    line: ["He came to the city to study. The city was burning.", "শহরে এসেছিল পড়তে। শহর তখন জ্বলছে।"],
    about: [
      "A boy from the tea country of North Bengal. On his first day in Kolkata he is caught in the street violence of the time, and it marks him. University, party, doubt, and then a more dangerous faith. He believed the country could be remade, and paid what that cost.",
      "উত্তরবঙ্গের চা-বাগানের ছেলে। কলকাতায় পা রাখার দিনই রাস্তার গোলমালে জড়িয়ে পড়ে, সে দাগ থেকে যায়। বিশ্ববিদ্যালয়, পার্টি, সংশয়, তারপর আরও বিপজ্জনক এক বিশ্বাস। দেশটা নতুন করে গড়া যায়, সে মেনেছিল; আর তার দামও দিয়েছিল।",
    ],
    traits: ["rebellious", "stubborn", "dreamy", "brave", "restless", "lonely", "romantic", "proud"],
    works: ["5a641e28-2d1b-4ce6-957a-5ce575186d2e", KALBELA, KALPURUSH], // উত্তরাধিকার first
    start: "5a641e28-2d1b-4ce6-957a-5ce575186d2e",
    sources: [b("কালবেলা (উপন্যাস)")],
  },
  madhabilata: {
    line: ["She chose once, and stood by it.", "একবারই বেছে নিয়েছিল। তারপর আর সরেনি।"],
    about: [
      "Animesh's classmate. She leaves a comfortable home rather than be given away, earns her own living, and asks no one's permission to love. He fights for a revolution. She is one, and nobody writes slogans about it.",
      "অনিমেষের সহপাঠী। কারও হাতে তুলে দেওয়া হবে, তা মানেনি; সচ্ছল বাড়ি ছেড়ে নিজের রোজগারে দাঁড়িয়েছে। ভালোবাসতে কারও অনুমতি চায়নি। অনিমেষ বিপ্লবের জন্য লড়ে। মাধবীলতা নিজেই এক বিপ্লব, যা নিয়ে কেউ স্লোগান লেখে না।",
    ],
    traits: ["loyal", "brave", "patient", "romantic", "proud", "rebellious", "calm", "stubborn"],
    works: [KALBELA, KALPURUSH],
    start: KALBELA,
    sources: [b("কালবেলা (উপন্যাস)")],
  },
  sujata: {
    line: ["The telephone rang before dawn.", "ভোরের আগে টেলিফোনটা বেজেছিল।"],
    about: [
      "They called her to the morgue. Her youngest son, Brati, was body number 1084. Her family hurried to hide the shame of it. Two years later, on his birthday, she goes looking, house by house, for the boy she had not known, and for what everyone agreed not to say.",
      "মর্গ থেকে ডাক এসেছিল। ছোট ছেলে ব্রতী তখন এক হাজার চুরাশি নম্বর লাশ। পরিবার ব্যস্ত হয়ে পড়ল লজ্জা ঢাকতে। দুবছর পর, ছেলের জন্মদিনে, তিনি এক এক করে মানুষের কাছে যান; খোঁজেন সেই ছেলেকে, যাকে চেনা হয়নি, আর সেই কথা, যা সবাই মিলে চেপে গেছে।",
    ],
    traits: ["lonely", "patient", "brave", "loyal", "calm", "kind", "stubborn", "rebellious"],
    works: ["30f1efe4-d017-4196-ba52-0e090bf96574"],
    start: "30f1efe4-d017-4196-ba52-0e090bf96574",
    sources: [b("হাজার চুরাশির মা"), w("Hajar Churashir Maa")],
  },
  "haddi-khijir": {
    line: ["All bones, all noise, at the front of the march.", "হাড্ডিসার শরীর, গলায় আগুন, মিছিলের সামনে।"],
    about: [
      "He looks after a rickshaw garage in old Dhaka and owns almost nothing, not even his thinness, which gave him his name. In 1969 the city rises. While educated men discuss it over tea, Khijir is already in the street.",
      "পুরান ঢাকায় রিকশার গ্যারেজ দেখে। নিজের বলতে প্রায় কিছুই নেই; হাড়-বের-করা শরীর থেকেই নামটা। ঊনসত্তরে শহর জেগে ওঠে। শিক্ষিত লোকেরা যখন চায়ের কাপে তর্ক করে, খিজির ততক্ষণে রাস্তায়।",
    ],
    traits: ["rebellious", "restless", "brave", "loyal", "funny", "stubborn", "lonely", "kind"],
    works: ["d83942a8-b7ef-4895-9d42-fe3a3d7b4f6a", LALSALU_AND_OTHERS],
    start: "d83942a8-b7ef-4895-9d42-fe3a3d7b4f6a",
    sources: [b("চিলেকোঠার সেপাই")],
  },
  satyabati: {
    line: ["Married at eight. Still asking why.", "আট বছরে বিয়ে। প্রশ্ন করা থামেনি।"],
    about: [
      "Daughter of the village physician Ramkali, in a century when girls were not taught to read. She taught herself. She asks aloud what other women only think, and every answer costs her something. She meant to open a door for those who came after.",
      "গ্রামের কবিরাজ রামকালীর মেয়ে, এমন এক কালে যখন মেয়েদের পড়তে শেখানো হতো না। সে নিজেই শিখে নেয়। অন্য মেয়েরা যা শুধু ভাবে, সে তা মুখে বলে, আর প্রতিটি উত্তরের জন্য তাকে কিছু না কিছু দিতে হয়। যারা পরে আসবে, দরজাটা সে তাদের জন্য খুলতে চেয়েছিল।",
    ],
    traits: ["rebellious", "stubborn", "brave", "clever", "proud", "curious", "kind", "lonely"],
    works: ["aa94c467-982b-432a-8fa5-67edddcd0c7d"],
    start: "aa94c467-982b-432a-8fa5-67edddcd0c7d",
    sources: [b("প্রথম প্রতিশ্রুতি (উপন্যাস)"), w("Pratham Pratishruti")],
  },
  dipabali: {
    line: ["Nobody handed her a life. She made one.", "জীবনটা কেউ হাতে তুলে দেয়নি। নিজেই গড়েছে।"],
    about: [
      "A girl from the tea gardens of North Bengal, married off while she was still a child, and widowed almost at once. She goes back to her books. School, college, work, one step and then the next, and at each one somebody waiting to tell her that it is not for her.",
      "উত্তরবঙ্গের চা-বাগানের মেয়ে। শৈশব না ফুরোতেই বিয়ে, আর প্রায় সঙ্গে সঙ্গেই বৈধব্য। সে ফিরে যায় বইয়ের কাছে। স্কুল, কলেজ, চাকরি, এক ধাপ, তারপর আরেক ধাপ; আর প্রতিটি ধাপে কেউ না কেউ দাঁড়িয়ে, বলার জন্য যে এটা তার নয়।",
    ],
    traits: ["stubborn", "brave", "proud", "lonely", "clever", "rebellious", "patient", "logical"],
    works: ["a0f70a6e-e717-461b-b495-0e4b79b5646f", "b288fa9c-8068-4f92-a3de-628073e4f961", "f2f71b79-96b2-4d99-b78f-5a1cfb5a036b"], // সাতকাহন, in parts and whole
    start: "f2f71b79-96b2-4d99-b78f-5a1cfb5a036b",
    sources: ["https://www.goodreads.com/book/show/12733905"],
  },
  shabnam: {
    line: ["Her name means dew.", "নামের মানে শিশির।"],
    about: [
      "A chieftain's daughter in the Kabul of the 1920s, who quotes poets, teases, and decides for herself. A young Bengali teacher falls in love with her at a dance; she had decided first. The kingdom around them is coming apart.",
      "বিশের দশকের কাবুলে সর্দারের মেয়ে। কথায় কথায় কবিতা, ঠাট্টা, আর সিদ্ধান্ত নেয় নিজে। বাঙালি এক তরুণ শিক্ষক তাকে প্রথম দেখাতেই ভালোবাসে; সিদ্ধান্তটা অবশ্য আগে নিয়েছিল শবনমই। চারপাশে তখন একটা রাজ্য ভেঙে পড়ছে।",
    ],
    traits: ["romantic", "brave", "clever", "funny", "proud", "loyal", "rebellious", "mysterious"],
    works: ["86abe643-fa3e-4625-979a-4b9a5f6baa7a"],
    start: "86abe643-fa3e-4625-979a-4b9a5f6baa7a",
    sources: [b("শবনম (উপন্যাস)")],
  },
  kiriti: {
    line: ["Solver of mysteries, he says, and leaves it there.", "নিজের পরিচয় দেন এক কথায়: রহস্যভেদী।"],
    about: [
      "Six and a half feet tall, curly hair brushed back, thick black glasses. He lives in Tollygunge with his wife Krishna; Subrata goes with him on his cases. He is polite to everyone in the room, and that is what makes the guilty one nervous.",
      "সাড়ে ছয় ফুট লম্বা, ব্যাকব্রাশ করা কোঁকড়া চুল, পুরু কালো চশমা। টালিগঞ্জে থাকেন স্ত্রী কৃষ্ণাকে নিয়ে; রহস্যের পেছনে সঙ্গী সুব্রত। ঘরের সবার সঙ্গে ভদ্র ব্যবহার করেন, আর দোষী মানুষটা ঠিক তাতেই ঘামতে থাকে।",
    ],
    traits: ["logical", "proud", "calm", "clever", "mysterious", "brave", "patient", "stubborn"],
    series: "057b05fb-9503-4162-b972-b8f2a779b527",
    start: "2e3dc669-457b-43aa-aeff-b89b97dbb87c",
    sources: [b("কিরীটী রায়")],
  },
  mitin: {
    line: ["Karate, forensics, a revolver. And dinner is ready.", "ক্যারাটে, ফরেনসিক, রিভলভার। আর রান্নাটাও তৈরি।"],
    about: [
      "Pragyaparamita Mukherjee of Dhakuria, Mitin Mashi to her niece Tupur, who assists her. She reads law, anatomy and the criminal mind; her husband Partha thinks mostly about food. When the police are stuck, a senior officer drops in, just for tea.",
      "ঢাকুরিয়ার প্রজ্ঞাপারমিতা মুখার্জী; বোনঝি টুপুরের মিতিন মাসি, আর টুপুরই তাঁর সহকারী। আইন, অ্যানাটমি, অপরাধীর মন, সব নিয়ে তাঁর পড়াশোনা; স্বামী পার্থর চিন্তা প্রধানত খাওয়া নিয়ে। পুলিশ আটকে গেলে বড় কর্তা নিজেই আসেন, শুধু চা খেতে।",
    ],
    traits: ["clever", "kind", "logical", "brave", "calm", "curious", "patient", "funny"],
    works: ["e83d06a2-7e45-483d-bef7-530e3665fa1b", "cce41077-6911-4db4-b935-4f9eaea88ebe", "cf1ffec6-ae3c-4108-9feb-93128c225cb6", "ba3e77ea-113e-4f4a-b3ba-cad1a1c17d53"],
    partial: true,
    start: "e83d06a2-7e45-483d-bef7-530e3665fa1b",
    sources: [b("মিতিন মাসি")],
  },
  colonel: {
    line: ["Came to watch the birds. Found a body.", "এসেছিলেন পাখি দেখতে। পেলেন লাশ।"],
    about: [
      "Retired from the army, bald, with a beard like Father Christmas. He calls himself a naturalist: birds, butterflies, rare plants, and coffee at all hours. Crime is not his profession. It just keeps happening within range of his binoculars.",
      "সেনাবাহিনী থেকে অবসর নিয়েছেন; মাথায় টাক, মুখে সান্তা ক্লজের মতো সাদা দাড়ি। নিজেকে বলেন প্রকৃতিপ্রেমিক: পাখি, প্রজাপতি, দুর্লভ গাছ, আর যখন-তখন কফি। গোয়েন্দাগিরি তাঁর পেশা নয়। তবে তাঁর বাইনোকুলারের আওতায় কিছু না কিছু ঘটেই।",
    ],
    traits: ["curious", "calm", "funny", "logical", "kind", "brave", "patient", "clever"],
    series: "5dffbda2-90a3-4612-b806-bf616c9d490b",
    more: ["6b0933a5-a964-48ac-a5ce-be05d4b10351"],
    start: "84384495-22e0-4e59-844d-b7f5f58c7614",
    sources: [b("কর্নেল নীলাদ্রি সরকার")],
  },
  eken: {
    line: ["Talks too much, spends too little, misses nothing.", "কথা বেশি, খরচ কম, চোখ এড়ায় না কিছুই।"],
    about: [
      "Ekendra Sen looks like anything but a detective, and has stopped minding. He worries about the price of things and asks one silly question after another, in Kolkata, Dhaka or Manhattan. Then one of the questions turns out not to be silly.",
      "একেন্দ্র সেনকে দেখে কেউ গোয়েন্দা ভাবে না, আর তাতে তাঁর কিছু যায় আসে না। জিনিসের দাম নিয়ে দুশ্চিন্তা করেন, একের পর এক বোকা বোকা প্রশ্ন করেন; কলকাতায়, ঢাকায়, ম্যানহাটানে। তারপর দেখা যায়, একটা প্রশ্ন মোটেই বোকার মতো ছিল না।",
    ],
    traits: ["funny", "clever", "curious", "logical", "kind", "stubborn", "calm", "cunning"],
    works: ["1e887066-d05f-4ded-84c5-aae578b02125"],
    partial: true,
    start: "1e887066-d05f-4ded-84c5-aae578b02125",
    sources: [b("একেনবাবু")],
  },
  shontu: {
    line: ["When his uncle picks up the crutches, it begins.", "কাকাবাবু ক্রাচ তুলে নিলেই তার অভিযান শুরু।"],
    about: [
      "Kakababu's nephew. Other boys get a holiday; he gets snow peaks, islands, deserts, and people who point guns. He does the running his uncle's leg no longer allows, and has learnt from him how to be afraid without showing it.",
      "কাকাবাবুর ভাইপো। অন্যরা পায় ছুটি; সে পায় বরফের পাহাড়, দ্বীপ, মরুভূমি, আর বন্দুক হাতে কিছু লোক। কাকাবাবুর পা যে দৌড় আর পারে না, সেটা দৌড়ায় সে। ভয় পেয়েও কীভাবে তা দেখাতে নেই, সেটা শিখেছে তাঁর কাছেই।",
    ],
    traits: ["loyal", "brave", "curious", "restless", "clever", "kind", "dreamy", "calm"],
    series: KAKABABU,
    works: ["59886e24-55d2-4992-b00b-300c9420558d"],
    start: "59886e24-55d2-4992-b00b-300c9420558d",
    sources: [b("কাকাবাবু")],
  },
  rijuda: {
    line: ["Once he hunted the forest. Now he listens to it.", "একদিন জঙ্গলে শিকার করতেন। এখন কান পেতে শোনেন।"],
    about: [
      "Riju Bose reads a forest the way others read a street: a pugmark, an alarm call, a silence that should not be there. He is sent for when a tiger turns man-eater or an elephant goes mad. He also takes camp cooking very seriously.",
      "ঋজু বোস জঙ্গল পড়েন, যেমন অন্যরা চেনে নিজের পাড়া: থাবার ছাপ, হরিণের ডাক, আর যে নীরবতা থাকার কথা নয়। বাঘ মানুষখেকো হলে, হাতি পাগল হলে তাঁর ডাক পড়ে। আর ক্যাম্পের রান্না? সেটাও তিনি হালকাভাবে নেন না।",
    ],
    traits: ["calm", "brave", "patient", "curious", "kind", "stubborn", "proud", "funny"],
    series: "c23e62ef-b8c7-41de-a36b-40322bd7679a",
    start: "86f8cca3-87e3-4005-946b-2fc0ccb81a3c",
    sources: [b("ঋজুদা")],
  },
  bonhur: {
    line: ["The rich fear his name. The poor wait for it.", "ধনীরা নাম শুনলে কাঁপে। গরিবেরা পথ চেয়ে থাকে।"],
    about: [
      "A lost child called Monir, found and raised by the bandit chief Kalu Khan. He grew into the outlaw who takes from the greedy and gives it away by morning. He has one life in the forest and another in the city, and is wanted in both.",
      "হারিয়ে যাওয়া ছেলে মনির; কুড়িয়ে পেয়ে মানুষ করেছিল ডাকাত সর্দার কালু খাঁ। বড় হয়ে সে হলো সেই দস্যু, যে লোভীর ধন কেড়ে ভোরের আগেই বিলিয়ে দেয়। তার এক জীবন জঙ্গলে, আরেক জীবন শহরে; দুই জায়গাতেই তাকে খোঁজা হচ্ছে।",
    ],
    traits: ["brave", "rebellious", "mysterious", "kind", "romantic", "restless", "cunning", "loyal"],
    series: "fe4da237-d9bd-4182-813a-1c723c6adf8c",
    start: "c1c85aa8-108d-44f2-b24f-5c9a896c50cf",
    sources: [b("দস্যু বনহুর")],
  },
  sohana: {
    line: ["She does not wait for news of Rana. She goes.", "রানার খবরের জন্য বসে থাকে না। নিজেই যায়।"],
    about: [
      "Sohana Chowdhury, agent of Bangladesh Counter Intelligence, the same as Rana. The work is the same too, and so is the danger. What there is between the two of them has gone unsaid for a very long time; in their trade, that is a kind of care.",
      "সোহানা চৌধুরী, বাংলাদেশ কাউন্টার ইন্টেলিজেন্সের এজেন্ট, রানার মতোই। কাজটাও এক, বিপদটাও এক। দুজনের মধ্যে যা আছে, তা বহুদিন ধরে না-বলাই রয়ে গেছে; এ পেশায় সেটাও একরকম যত্ন।",
    ],
    traits: ["brave", "clever", "loyal", "calm", "romantic", "proud", "patient", "mysterious"],
    works: ["69df949b-c595-409c-ad61-501f6a5735b3", "b8f2b4ad-c72a-4f15-9bae-ae6825a8994b", "73513155-712a-4f2a-a00a-b7dd16b0c2de", "f8adfe56-c189-4d80-818f-1032703c1035", "2229dd47-343b-42f8-8e4a-defbd5bb18bb", "6d063a22-90a4-4f66-8b91-0abae7edf3ee", "df034f0d-bdb7-4e94-b544-bc06b98f3b75"], // the ones with her in the title
    partial: true,
    of: MASUD_RANA,
    start: "69df949b-c595-409c-ad61-501f6a5735b3",
    sources: [b("মাসুদ রানা")],
  },
  kuasha: {
    line: ["The name means fog. That is all anyone is sure of.", "নাম কুয়াশা। এর বেশি কেউ নিশ্চিত জানে না।"],
    about: [
      "A brilliant young Bengali scientist who lives behind a false name. Shahid, an amateur detective, is always one step behind him, and is married to his sister Mohua. Family dinners must be difficult. Sheba Prokashoni's very first series began with him.",
      "ছদ্মনামের আড়ালে এক তুখোড় তরুণ বাঙালি বিজ্ঞানী। শখের গোয়েন্দা শহীদ সব সময় তার এক পা পেছনে, আর সেই শহীদেরই স্ত্রী কুয়াশার বোন মহুয়া। এক টেবিলে খেতে বসাটা নিশ্চয়ই সহজ নয়। সেবা প্রকাশনীর প্রথম সিরিজ শুরু তাকে দিয়েই।",
    ],
    traits: ["mysterious", "clever", "lonely", "brave", "rebellious", "curious", "logical", "proud"],
    series: "e6594840-c781-44c0-9dd8-759faa1c79b9",
    works: ["1b26b326-103a-4631-8657-930a90ff0db2", "f3ff66b4-cd75-40d9-b425-c482ed56fd90", "a363fff1-0dfa-4dc2-b638-61a21e72af7a"],
    start: "e8fce6d2-1a96-47f6-80a0-608461c26e0e",
    sources: [b("কুয়াশা সিরিজ")],
  },
  bantul: {
    line: ["Bullets bounce off him. Shoes do not last a day.", "গায়ে লেগে গুলি ঠিকরে যায়। পায়ে জুতো টেকে না।"],
    about: [
      "The strongest man in Bangla comics, and the worst dressed: a vest, black shorts, bare feet. A hammer on the head feels to him like a drop of water. Two rascals, Bachchhu and Bichchhu, plan his downfall every week, and fall into it themselves.",
      "বাংলা কমিকসের সবচেয়ে শক্তিশালী মানুষ, আর সাজে সবচেয়ে বেখেয়াল: গেঞ্জি, কালো হাফপ্যান্ট, খালি পা। মাথায় হাতুড়ি পড়লে ভাবে, এক ফোঁটা জল পড়ল। বাচ্চু আর বিচ্ছু নামের দুই বিচ্ছু রোজ তাকে জব্দ করার ফন্দি আঁটে, আর জব্দ হয় নিজেরাই।",
    ],
    traits: ["brave", "funny", "kind", "loyal", "calm", "stubborn", "restless", "curious"],
    series: "3ccab897-a198-4ed4-b0ca-885b14719083",
    start: "52298e46-184a-47ce-ac65-5f91d473ef0e",
    sources: [b("বাঁটুল দি গ্রেট")],
  },
  "nonte-fonte": {
    line: ["Two boys, one hostel, no peace for anyone.", "দুই বন্ধু, এক হোস্টেল, কারও শান্তি নেই।"],
    about: [
      "Hard to tell apart: look for the tuft of hair at the back, that one is Nonte. Litchis vanish, the superintendent shouts, and Keltuda gives them orders. They carry out his orders so faithfully that he is sorry he ever gave them.",
      "দুজনকে আলাদা করা মুশকিল; মাথার পেছনে টিকি থাকলে সে নন্টে। গাছের লিচু উধাও হয়, সুপারিনটেনডেন্ট স্যার চেঁচান, আর কেল্টুদা হুকুম দেয়। সে হুকুম তারা এমন নিখুঁতভাবে পালন করে যে কেল্টুদাই শেষে পস্তায়।",
    ],
    traits: ["funny", "cunning", "loyal", "restless", "clever", "rebellious", "curious", "brave"],
    series: "9a0d9614-ff5a-46d0-b29d-11ed73cf61c1",
    start: "cd9c73e3-fa27-4be4-aa5b-22070d6eb2a1",
    sources: [b("নন্টে ফন্টে")],
  },
  keltuda: {
    line: ["Failed six times. Still class monitor.", "এক ক্লাসে ছয়বার ফেল। তবু মনিটর সে-ই।"],
    about: [
      "The only one in the hostel who wears long trousers. He always has a plan: free sweets, an easy job, somebody else doing the work. The plan is perfect right up to the last picture, where the superintendent is standing behind him.",
      "হোস্টেলে একমাত্র তারই পরনে ফুলপ্যান্ট। মাথায় সব সময় একটা ফন্দি: বিনা পয়সার মিঠাই, আরামের চাকরি, নিজের কাজ অন্যের ঘাড়ে। ফন্দিটা একদম নিখুঁত, শেষ ছবিটা পর্যন্ত; সেখানে পেছনে দাঁড়িয়ে আছেন সুপারিনটেনডেন্ট স্যার।",
    ],
    traits: ["cunning", "funny", "stubborn", "restless", "proud", "clever", "dreamy", "lonely"],
    series: "9a0d9614-ff5a-46d0-b29d-11ed73cf61c1",
    start: "cd9c73e3-fa27-4be4-aa5b-22070d6eb2a1",
    sources: [b("নন্টে ফন্টে")],
  },
  "indir-thakrun": {
    line: ["Bent with age, and still full of rhymes.", "বয়সে নুয়ে পড়া, মুখে তবু ছড়া।"],
    about: [
      "An old, old cousin of Harihar's, widowed before anyone can remember, living on a corner of his veranda. Sarbajaya counts what she eats. Little Durga comes at dusk to hear the stories. She quarrels, leaves with her bundle, and comes back. There is nowhere else.",
      "হরিহরের দূর সম্পর্কের দিদি; কবে বিধবা হয়েছেন, কারও মনে নেই। থাকেন দাওয়ার এক কোণে। সর্বজয়া তাঁর খাওয়ার হিসাব রাখে। সন্ধ্যা হলে ছোট্ট দুর্গা আসে গল্প শুনতে। ঝগড়া হয়, পুঁটলি নিয়ে চলে যান, আবার ফেরেন। যাওয়ার আর জায়গা নেই।",
    ],
    traits: ["lonely", "patient", "funny", "kind", "stubborn", "dreamy", "proud", "calm"],
    works: [PATHER_PANCHALI],
    start: PATHER_PANCHALI,
    sources: [b("পথের পাঁচালী")],
  },
  gafur: {
    line: ["He goes hungry so that Mahesh can eat.", "নিজে না খেয়ে মহেশকে খাওয়ায়।"],
    about: [
      "A poor farmer in Kashipur: a daughter, Amina, a roof with no straw left in it, and an old bull he calls his son. There is no rain. The landlord has sold the grazing ground. Learned men explain to him how a cow should be honoured. None of them will spare any hay.",
      "কাশীপুরের গরিব চাষি। আছে মেয়ে আমিনা, খড়হীন একটা চালা, আর এক বুড়ো ষাঁড়, যাকে সে ছেলে বলে ডাকে। বৃষ্টি নেই। গোচরের মাঠ জমিদার বেচে দিয়েছেন। গরুকে কেমন সম্মান করতে হয়, পণ্ডিতেরা তাকে বোঝান। এক আঁটি খড় কেউ দেন না।",
    ],
    traits: ["loyal", "lonely", "kind", "patient", "stubborn", "proud", "restless", "brave"],
    works: ["23131e34-01e3-4ae0-9f4e-242fe8df3da3"],
    partial: true,
    start: "23131e34-01e3-4ae0-9f4e-242fe8df3da3",
    sources: [b("মহেশ")],
  },
  achala: {
    line: ["Two men are sure of her. She is not.", "দুজন পুরুষ তাকে নিয়ে নিশ্চিত। সে নিজে নয়।"],
    about: [
      "An educated girl from a Brahmo home in Kolkata. She chooses Mahim, who is poor, upright and silent. His friend Suresh is rich, warm and reckless, and is always at the door. The book does not judge her, and does not let the reader do it easily.",
      "কলকাতার ব্রাহ্ম পরিবারের শিক্ষিতা মেয়ে। বেছে নিয়েছে মহিমকে: গরিব, সৎ, চুপচাপ। আর মহিমের বন্ধু সুরেশ ধনী, উষ্ণ, বেপরোয়া; সে সব সময় দরজায়। বইটা অচলার বিচার করে না, পাঠককেও সহজে করতে দেয় না।",
    ],
    traits: ["restless", "romantic", "lonely", "proud", "dreamy", "stubborn", "curious", "kind"],
    works: ["34ec8e7b-1dd5-4e30-9d90-9ffe576c4595"],
    start: "34ec8e7b-1dd5-4e30-9d90-9ffe576c4595",
    sources: ["https://www.ebanglalibrary.com/lessons/গৃহদাহ-০১-০৫/"],
  },
  nandini: {
    line: ["Red oleanders, in a city without sun.", "যে নগরে রোদ ঢোকে না, সেখানে রক্তকরবী।"],
    about: [
      "In Yakshapuri men dig gold underground and are called by numbers. The King lives behind a net, and no one has seen him. Nandini walks in wearing red oleanders, asks people their names, and tells the King to come out. She has no weapon. They are right to be afraid.",
      "যক্ষপুরীতে মানুষ মাটির তলা থেকে সোনা তোলে; তাদের ডাকা হয় নম্বর ধরে। রাজা থাকেন জালের আড়ালে, কেউ তাঁকে দেখেনি। রক্তকরবী পরে নন্দিনী ঢোকে, মানুষের নাম জিজ্ঞেস করে, আর রাজাকে বলে বেরিয়ে আসতে। হাতে কোনো অস্ত্র নেই। তবু ওদের ভয়টা মিথ্যে নয়।",
    ],
    traits: ["brave", "dreamy", "rebellious", "romantic", "kind", "curious", "loyal", "restless"],
    works: ["22ec7888-c484-4f91-9ec6-cf9d7750da2c"],
    start: "22ec7888-c484-4f91-9ec6-cf9d7750da2c",
    sources: [w("Raktakarabi (play)")],
  },
  amal: {
    line: ["He may not go out. So the road comes to his window.", "বাইরে যাওয়া বারণ। তাই পথটাই আসে জানালায়।"],
    about: [
      "The physician has said: no sun, no wind. So the boy sits at the window and talks to whoever goes by, the curd-seller, the watchman, a girl with flowers, and would like to be each of them in turn. The King has opened a post office across the road. Amal is sure a letter will come.",
      "কবিরাজ বলেছেন, রোদ না, হাওয়াও না। ছেলেটা তাই জানালায় বসে পথের মানুষের সঙ্গে কথা বলে: দইওয়ালা, পাহারাওয়ালা, ফুল কুড়োনো মেয়ে; পালা করে সবার মতো হতে চায়। রাস্তার ওপারে রাজার ডাকঘর বসেছে। অমল জানে, তার নামে চিঠি আসবে।",
    ],
    traits: ["dreamy", "curious", "kind", "calm", "lonely", "patient", "restless", "loyal"],
    works: ["a27c7d2c-2ad0-44f7-8d79-eb0fa54da4f2"],
    start: "a27c7d2c-2ad0-44f7-8d79-eb0fa54da4f2",
    sources: [b("ডাকঘর (নাটক)")],
  },
  phatik: {
    line: ["He only asked when the holidays would come.", "সে শুধু জানতে চেয়েছিল, ছুটি কবে।"],
    about: [
      "The leader of the village boys, all noise and new games, until an uncle takes him to Kolkata to study. There is no river there and no field to fly a kite in. To his aunt he is one more mouth. No one is exactly cruel. No one is glad to see him, either.",
      "গাঁয়ের ছেলেদের সর্দার, রোজ নতুন খেলা তার মাথায়। মামা তাকে কলকাতায় নিয়ে এলেন পড়াতে। সেখানে নদী নেই, ঘুড়ি ওড়ানোর মাঠ নেই। মামির কাছে সে একটা বাড়তি মুখ। কেউ ঠিক নিষ্ঠুর নয়। তবে তাকে দেখে কেউ খুশিও হয় না।",
    ],
    traits: ["restless", "lonely", "funny", "rebellious", "dreamy", "proud", "brave", "curious"],
    works: ["886eb0c3-1c5b-4d83-ad73-e011f2adc441", GOLPOGUCHCHHO],
    start: "886eb0c3-1c5b-4d83-ad73-e011f2adc441",
    sources: [b("ছুটি (ছোটগল্প)")],
  },
  haimanti: {
    line: ["She never learnt to lie.", "মিথ্যে বলতে সে শেখেনি।"],
    about: [
      "She grew up in the hills with a father who was also her friend. Married into a Kolkata house, she is asked her age and told to give a smaller number. She gives the true one. Her husband tells the story. He loved her, and when it mattered he said nothing.",
      "পাহাড়ে বড় হয়েছে বাবার কাছে; বাবা ছিলেন তার বন্ধুও। কলকাতায় বিয়ে হয়ে এলে তাকে বলা হলো বয়সটা কমিয়ে বলতে। সে সত্যিটাই বলল। গল্পটা বলে তার স্বামী। সে ভালোবাসত, আর যখন দরকার ছিল, তখন চুপ করে ছিল।",
    ],
    traits: ["proud", "calm", "kind", "lonely", "patient", "loyal", "stubborn", "dreamy"],
    works: [GOLPOGUCHCHHO],
    start: GOLPOGUCHCHHO,
    sources: ["https://chintasutra.com/?p=26823"],
  },
  bimala: {
    line: ["Her husband opened the door. The storm was outside.", "দরজাটা খুলেছিলেন স্বামীই। ঝড় ছিল বাইরে।"],
    about: [
      "Nikhilesh wants a wife who loves him freely, so he asks her to step out of the inner rooms. It is the time of Swadeshi, and his friend Sandip arrives with fire and fine speeches. He calls her the spirit of the country. It takes her a while to ask what he wants for it.",
      "নিখিলেশ চান, স্ত্রী তাঁকে ভালোবাসুক স্বাধীনভাবে; তাই তাকে অন্দরমহল থেকে বেরিয়ে আসতে বলেন। তখন স্বদেশির সময়। বন্ধু সন্দীপ আসে আগুন আর বড় বড় কথা নিয়ে, বিমলাকে বলে দেশের প্রতিমা। বিনিময়ে সে কী চায়, এ প্রশ্ন করতে বিমলার কিছুটা সময় লাগে।",
    ],
    traits: ["romantic", "restless", "proud", "curious", "brave", "dreamy", "lonely", "loyal"],
    works: ["9302e5c0-f255-4d97-b496-f3bffa27db0c"],
    start: "9302e5c0-f255-4d97-b496-f3bffa27db0c",
    sources: [b("ঘরে-বাইরে (উপন্যাস)")],
  },
  anandamoyi: {
    line: ["Before caste, before custom: the person.", "জাতের আগে, আচারের আগে: মানুষ।"],
    about: [
      "Gora's mother. He will not eat in her room, because she keeps a Christian maid; she smiles, and loves him no less. She wins no arguments, since she never starts one. Everyone in the book who is turned away somewhere finds the way to her door.",
      "গোরার মা। ঘরে খ্রিষ্টান দাসী আছে বলে গোরা তাঁর হাতে খায় না; তিনি হাসেন, ভালোবাসা একটুও কমে না। তর্কে জেতেন না, কারণ তর্ক শুরুই করেন না। এ বইয়ে যে-ই কোথাও থেকে ফিরে আসে, সে শেষে তাঁর দরজা খুঁজে পায়।",
    ],
    traits: ["kind", "calm", "patient", "brave", "loyal", "rebellious", "lonely", "proud"],
    works: ["02e14896-a093-45cb-ae84-3169248afdd4"],
    start: "02e14896-a093-45cb-ae84-3169248afdd4",
    sources: [b("গোরা (উপন্যাস)"), w("Gora (novel)")],
  },
  rupai: {
    line: ["A staff in one hand, a flute in the other.", "এক হাতে লাঠি, আরেক হাতে বাঁশি।"],
    about: [
      "A farmer's son, dark and good to look at, first at the harvest, the stick-fight and the song. Across the field, in the next village, lives Saju. Jasimuddin tells it almost in the village's own voice. Then there is a fight over a crop, and a road he cannot come home by.",
      "চাষির ছেলে, কালো, সুন্দর; ধান কাটায়, লাঠিখেলায়, গানে সবার আগে। মাঠের ওপারের গাঁয়ে থাকে সাজু। জসীম উদ্‌দীন গল্পটা বলেন যেন গাঁয়ের নিজের গলায়। তারপর একদিন ফসল নিয়ে মারামারি, আর এমন এক পথ, যে পথে ঘরে ফেরা যায় না।",
    ],
    traits: ["romantic", "brave", "restless", "loyal", "proud", "kind", "dreamy", "lonely"],
    works: ["f802d743-dc78-4355-ac6d-ecbcbe2b6709"],
    start: "f802d743-dc78-4355-ac6d-ecbcbe2b6709",
    sources: [b("নকশী কাঁথার মাঠ")],
  },
  saju: {
    line: ["What she could not say, she sewed.", "যা বলা যায়নি, কাঁথায় সেলাই করেছে।"],
    about: [
      "The girl from the village across the field. For a while her house was full of a flute. Now Rupai is gone, and she spreads out a quilt and stitches it all in: the field, the house, the night he left, and herself, waiting. The village still points out the place.",
      "মাঠের ওপারের গাঁয়ের মেয়ে। কিছুদিন তার ঘর ভরে ছিল বাঁশির সুরে। এখন রূপাই নেই; সে একটা কাঁথা মেলে সেলাই করে রাখে সব: মাঠ, ঘর, তার চলে যাওয়ার রাত, আর নিজেকে, অপেক্ষায়। গাঁয়ের মানুষ আজও জায়গাটা দেখিয়ে দেয়।",
    ],
    traits: ["patient", "romantic", "loyal", "lonely", "dreamy", "kind", "calm", "stubborn"],
    works: ["f802d743-dc78-4355-ac6d-ecbcbe2b6709"],
    start: "f802d743-dc78-4355-ac6d-ecbcbe2b6709",
    sources: [b("নকশী কাঁথার মাঠ")],
  },
  behula: {
    line: ["They told her to come back to the bank. She did not.", "সবাই বলেছিল পাড়ে ফিরতে। সে ফেরেনি।"],
    about: [
      "An iron room was built for the wedding night, and it had one gap, as wide as a hair. By custom a man killed by a snake is given to the river on a raft. Behula goes with him. Village after village calls to her from the bank. She is on her way to argue with the gods.",
      "বাসররাতের জন্য লোহার ঘর, তাতে একটাই ফুটো, চুলের মতো সরু। সাপে কাটা মানুষকে ভেলায় ভাসিয়ে দেওয়াই নিয়ম। বেহুলা সেই ভেলায় ওঠে। ঘাটের পর ঘাট থেকে মানুষ তাকে ডাকে। সে চলেছে দেবতাদের সঙ্গে বোঝাপড়া করতে।",
    ],
    traits: ["loyal", "brave", "patient", "stubborn", "romantic", "lonely", "dreamy", "proud"],
    works: ["636701ed-4a0e-4e7f-a747-9b47a68fa060", "bd07e64d-f1a6-45a3-b76b-6e7bc06b2e57", "2124bd06-5386-4ab6-bf51-b8f9a7691ac6"],
    start: "636701ed-4a0e-4e7f-a747-9b47a68fa060",
    sources: [b("মনসামঙ্গল")],
  },
  "chand-sadagar": {
    line: ["He lost his ships and his sons. He did not bow.", "ডিঙা গেছে, ছেলেরা গেছে। মাথা নোয়াননি।"],
    about: [
      "A rich merchant and a worshipper of Shiva. Manasa, goddess of snakes, needs his flowers: if he gives them, the world will follow. He refuses, first out of faith and then out of everything it has cost him. The poem never quite decides whether to scold him.",
      "ধনী বণিক, শিবের ভক্ত। সাপের দেবী মনসার চাই তাঁর হাতের ফুল; তিনি দিলে দুনিয়াও দেবে। চাঁদ রাজি নন। প্রথমে ভক্তির জোরে, পরে যা যা হারিয়েছেন তার জোরে। তাঁকে বকা উচিত কি না, কাব্যটাও যেন ঠিক করতে পারে না।",
    ],
    traits: ["stubborn", "proud", "brave", "rebellious", "loyal", "lonely", "patient", "restless"],
    works: ["bd07e64d-f1a6-45a3-b76b-6e7bc06b2e57", "2124bd06-5386-4ab6-bf51-b8f9a7691ac6", "636701ed-4a0e-4e7f-a747-9b47a68fa060"],
    start: "bd07e64d-f1a6-45a3-b76b-6e7bc06b2e57",
    sources: [b("মনসামঙ্গল")],
  },
  mahua: {
    line: ["Stolen as a child, raised to walk the rope.", "শিশু বয়সে চুরি যাওয়া মেয়ে, দড়ির খেলায় মানুষ।"],
    about: [
      "A travelling troupe of Bedes took her when she was small, and Humra, their chief, taught her to perform. In one village young Nader Chand watches, and forgets to go home. Between the two of them stand caste, clan and a knife. Mymensingh sang this long before anyone wrote it down.",
      "ছোটবেলায় তাকে তুলে এনেছিল বেদের দল; সর্দার হুমরা শিখিয়েছে খেলা। এক গাঁয়ে খেলা দেখতে এসে নদের চাঁদ ঘরে ফিরতে ভুলে যায়। দুজনের মাঝখানে জাত, দল, আর একটা ছুরি। কেউ লিখে রাখার বহু আগে থেকেই ময়মনসিংহের মানুষ এ গান গেয়েছে।",
    ],
    traits: ["romantic", "restless", "brave", "loyal", "mysterious", "rebellious", "lonely", "kind"],
    works: ["5a78210e-69e1-4962-80ad-a50576436bd9"],
    start: "5a78210e-69e1-4962-80ad-a50576436bd9",
    sources: [b("মৈমনসিংহ গীতিকা")],
  },
  "lalkamal-neelkamal": {
    line: ["“Who is awake?” The answer has to be right.", "“কে জাগে?” উত্তরটা ঠিক হওয়া চাই।"],
    about: [
      "Two princes, brothers with different mothers, one of them an ogress. Outside the room, in the dark, the ogres ask who is awake. One brother keeps watch while the other sleeps, and as long as the right name is spoken, the door stays shut.",
      "দুই রাজপুত্র, দুই মায়ের ছেলে; এক মা আবার রাক্ষসী। ঘরের বাইরে অন্ধকারে রাক্ষসেরা জিজ্ঞেস করে, কে জাগে। এক ভাই ঘুমায়, আরেক ভাই পাহারা দেয়; আর যতক্ষণ ঠিক নামটা বলা হয়, দরজা বন্ধই থাকে।",
    ],
    traits: ["brave", "loyal", "clever", "kind", "curious", "restless", "mysterious", "proud"],
    works: ["18a3f284-d28a-4225-badd-7c33b797e812"],
    start: "18a3f284-d28a-4225-badd-7c33b797e812",
    sources: [b("ঠাকুরমার ঝুলি")],
  },
};

/** Each tie once: what `b` is to `a`, and `a` to `b`. Nothing that gives a story away. */
export const TIES: { a: CharacterId; b: CharacterId; toA: Two; toB: Two }[] = [
  { a: "himu", b: "rupa", toA: ["Friend", "বান্ধবী"], toB: ["Friend", "বন্ধু"] },
  { a: "himu", b: "misir-ali", toA: ["His opposite", "উল্টো মেরু"], toB: ["His opposite", "উল্টো মেরু"] },
  { a: "feluda", b: "topshe", toA: ["Cousin", "খুড়তুতো ভাই"], toB: ["Cousin", "খুড়তুতো দাদা"] },
  { a: "feluda", b: "jatayu", toA: ["Friend", "বন্ধু"], toB: ["Friend", "বন্ধু"] },
  { a: "feluda", b: "maganlal", toA: ["Adversary", "প্রতিপক্ষ"], toB: ["Adversary", "প্রতিপক্ষ"] },
  { a: "topshe", b: "jatayu", toA: ["Travels along", "সফরসঙ্গী"], toB: ["Travels along", "সফরসঙ্গী"] },
  { a: "jatayu", b: "maganlal", toA: ["Torments him", "নাকাল করেন"], toB: ["His target", "যাঁকে নাকাল করেন"] },
  { a: "apu", b: "durga", toA: ["Elder sister", "দিদি"], toB: ["Little brother", "ছোট ভাই"] },
  { a: "apu", b: "sarbajaya", toA: ["Mother", "মা"], toB: ["Son", "ছেলে"] },
  { a: "durga", b: "sarbajaya", toA: ["Mother", "মা"], toB: ["Daughter", "মেয়ে"] },
  { a: "byomkesh", b: "ajit", toA: ["Friend", "বন্ধু"], toB: ["Friend", "বন্ধু"] },
  { a: "byomkesh", b: "satyabati-bakshi", toA: ["Wife", "স্ত্রী"], toB: ["Husband", "স্বামী"] },
  { a: "ajit", b: "satyabati-bakshi", toA: ["Friend's wife", "বন্ধুর স্ত্রী"], toB: ["Husband's friend", "স্বামীর বন্ধু"] },
  { a: "kishore-pasha", b: "musa-aman", toA: ["Friend", "বন্ধু"], toB: ["Friend", "বন্ধু"] },
  { a: "kishore-pasha", b: "robin-milford", toA: ["Friend", "বন্ধু"], toB: ["Friend", "বন্ধু"] },
  { a: "musa-aman", b: "robin-milford", toA: ["Friend", "বন্ধু"], toB: ["Friend", "বন্ধু"] },
  { a: "kishore-pasha", b: "zina-parker", toA: ["Friend", "বন্ধু"], toB: ["Friend", "বন্ধু"] },
  { a: "musa-aman", b: "zina-parker", toA: ["Friend", "বন্ধু"], toB: ["Friend", "বন্ধু"] },
  { a: "robin-milford", b: "zina-parker", toA: ["Friend", "বন্ধু"], toB: ["Friend", "বন্ধু"] },
  { a: "devdas", b: "parbati", toA: ["Childhood love", "ছোটবেলার ভালোবাসা"], toB: ["Childhood love", "ছোটবেলার ভালোবাসা"] },
  { a: "devdas", b: "chandramukhi", toA: ["Loves him", "তাকে ভালোবাসে"], toB: ["Whom she loves", "যাকে ভালোবাসে"] },
  { a: "srikanta", b: "rajlakshmi", toA: ["Childhood friend", "ছোটবেলার সাথি"], toB: ["Childhood friend", "ছোটবেলার সাথি"] },
  { a: "srikanta", b: "indranath", toA: ["Friend of his boyhood", "কৈশোরের বন্ধু"], toB: ["Friend", "বন্ধু"] },
  { a: "amit-ray", b: "labanya", toA: ["Love", "ভালোবাসা"], toB: ["Love", "ভালোবাসা"] },
  { a: "kuber", b: "kapila", toA: ["Wife's sister", "শ্যালিকা"], toB: ["Sister's husband", "বোনের স্বামী"] },
  { a: "kuber", b: "hossain-miya", toA: ["Lends to him", "যার কাছে ঋণী"], toB: ["Owes him", "যে তাঁর কাছে ঋণী"] },
  { a: "shashi", b: "kusum", toA: ["Waits for him", "তার অপেক্ষায়"], toB: ["Whom she waits for", "যার অপেক্ষায়"] },
  { a: "majid", b: "jamila", toA: ["Second wife", "দ্বিতীয় স্ত্রী"], toB: ["Husband", "স্বামী"] },
  { a: "tuni", b: "montu", toA: ["Goes out with her at night", "রাতের সঙ্গী"], toB: ["Goes out with him at night", "রাতের সঙ্গী"] },
  { a: "animesh", b: "madhabilata", toA: ["Love", "ভালোবাসা"], toB: ["Love", "ভালোবাসা"] },
  { a: "kakababu", b: "shontu", toA: ["Nephew", "ভাইপো"], toB: ["Uncle", "কাকা"] },
  { a: "masud-rana", b: "sohana", toA: ["Fellow agent", "সহযোদ্ধা"], toB: ["Fellow agent", "সহযোদ্ধা"] },
  { a: "nonte-fonte", b: "keltuda", toA: ["Gives them orders", "হুকুম দেয়"], toB: ["Carry out his orders", "হুকুম পালন করে"] },
  { a: "durga", b: "indir-thakrun", toA: ["Tells her stories", "গল্প শোনান"], toB: ["Comes for the stories", "গল্প শুনতে আসে"] },
  { a: "sarbajaya", b: "indir-thakrun", toA: ["Lives on her veranda", "দাওয়ায় থাকেন"], toB: ["Counts what she eats", "খাওয়ার হিসাব রাখে"] },
  { a: "gora", b: "anandamoyi", toA: ["Mother", "মা"], toB: ["Son", "ছেলে"] },
  { a: "rupai", b: "saju", toA: ["Love", "ভালোবাসা"], toB: ["Love", "ভালোবাসা"] },
  { a: "behula", b: "chand-sadagar", toA: ["Father-in-law", "শ্বশুর"], toB: ["Son's wife", "ছেলের বউ"] },
];
