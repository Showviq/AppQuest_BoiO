// "Which character are you?": fifteen everyday questions, each answer leaning to two traits. Who that makes the
// reader is worked out in src/server/characters/match.ts. The order of questions and answers links the two.
// Wording: a whole sentence anyone understands at first reading, the same meaning in both languages.

import type { TraitId, Two } from "@/lib/characters";

type Option = { text: Two; to: [TraitId, TraitId] };
export const QUESTIONS: { /** The picture beside it (character-quiz.tsx). */ art: string; q: Two; options: Option[] }[] = [
  {
    art: "dark",
    q: ["The power goes out at night. What do you do?", "রাতে হঠাৎ কারেন্ট চলে গেল। আপনি কী করবেন?"],
    options: [
      { text: ["Start telling ghost stories", "ভূতের গল্প শুরু করব"], to: ["funny", "mysterious"] },
      { text: ["Go up to the roof to see the stars", "ছাদে গিয়ে তারা দেখব"], to: ["dreamy", "romantic"] },
      { text: ["Light a candle and carry on with my work", "মোমবাতি জ্বেলে নিজের কাজ চালিয়ে যাব"], to: ["calm", "patient"] },
      { text: ["Go outside to find out what happened", "কী হয়েছে দেখতে বাইরে যাব"], to: ["curious", "restless"] },
    ],
  },
  {
    art: "feast",
    q: ["At a wedding, one last piece of roast is left. Who gets it?", "বিয়েবাড়িতে রোস্টের শেষ টুকরোটা পড়ে আছে। কে পাবে?"],
    options: [
      { text: ["Me, before anyone notices", "আমি, কেউ খেয়াল করার আগেই"], to: ["cunning", "funny"] },
      { text: ["Someone who hasn't had any yet", "যে এখনো পায়নি, সে"], to: ["kind", "patient"] },
      { text: ["Not me. I want it, but I won't ask", "আমি না। খেতে ইচ্ছা করছে, কিন্তু চাইব না"], to: ["proud", "lonely"] },
      { text: ["Everyone. I'll bring more from the kitchen", "সবাই। রান্নাঘর থেকে আরও নিয়ে আসব"], to: ["brave", "loyal"] },
    ],
  },
  {
    art: "book",
    q: ["A friend borrowed your favourite book two years ago and still has it.", "বন্ধু দুই বছর আগে আপনার প্রিয় বইটা ধার নিয়েছে। এখনো ফেরত দেয়নি।"],
    options: [
      { text: ["I'll keep asking until I get it back", "ফেরত না পাওয়া পর্যন্ত চাইতেই থাকব"], to: ["stubborn", "restless"] },
      { text: ["I'll borrow their favourite book, and keep it", "ওর প্রিয় বইটা ধার নিয়ে নিজের কাছে রেখে দেব"], to: ["cunning", "clever"] },
      { text: ["They can keep it. They must love it too", "ওর কাছেই থাক। ওরও নিশ্চয়ই ভালো লেগেছে"], to: ["kind", "calm"] },
      { text: ["I'll say nothing, but I haven't forgotten", "কিছু বলব না, তবে ভুলিনি"], to: ["proud", "patient"] },
    ],
  },
  {
    art: "notice",
    q: ["An unfair new rule starts at your school or office.", "আপনার স্কুলে বা অফিসে একটা অন্যায় নিয়ম চালু হলো।"],
    options: [
      { text: ["I'll say openly that I won't follow it", "সোজা বলে দেব, এই নিয়ম মানব না"], to: ["rebellious", "brave"] },
      { text: ["I'll read it closely and find a way around it", "ভালো করে পড়ে নিয়মের ফাঁক খুঁজে বের করব"], to: ["clever", "cunning"] },
      { text: ["I'll make jokes about it until everyone laughs", "এটা নিয়ে এমন মজা করব যে সবাই হাসবে"], to: ["funny", "rebellious"] },
      { text: ["I'll stand by the people it hurts", "যাদের ক্ষতি হচ্ছে, তাদের পাশে দাঁড়াব"], to: ["loyal", "kind"] },
    ],
  },
  {
    art: "phone",
    q: ["A friend calls at two in the morning, crying.", "রাত দুইটায় এক বন্ধু ফোন করে কাঁদছে।"],
    options: [
      { text: ["I'll go to them right now", "এখনই ওর কাছে চলে যাব"], to: ["loyal", "brave"] },
      { text: ["I'll ask what happened, step by step", "কী হয়েছে, এক এক করে সব জেনে নেব"], to: ["logical", "curious"] },
      { text: ["I'll listen quietly for as long as it takes", "যতক্ষণ লাগে, চুপ করে শুনব"], to: ["calm", "kind"] },
      { text: ["I was awake too. We'll talk till morning", "আমিও জেগে ছিলাম। ভোর পর্যন্ত কথা বলব"], to: ["lonely", "dreamy"] },
    ],
  },
  {
    art: "key",
    q: ["In an old house, one room is always locked.", "পুরোনো একটা বাড়ি। তার একটা ঘরে সব সময় তালা।"],
    options: [
      { text: ["I'll get inside tonight", "আজ রাতেই ভেতরে ঢুকব"], to: ["brave", "restless"] },
      { text: ["First, I'll look for clues", "আগে সূত্র খুঁজব"], to: ["logical", "clever"] },
      { text: ["I'll imagine what's inside. That's more fun", "ভেতরে কী আছে, কল্পনা করব। সেটাই বেশি মজার"], to: ["dreamy", "mysterious"] },
      { text: ["I'll befriend the caretaker and learn the secret", "কেয়ারটেকারের সঙ্গে ভাব জমিয়ে রহস্যটা জেনে নেব"], to: ["cunning", "curious"] },
    ],
  },
  {
    art: "letter",
    q: ["You've fallen in love. How will you tell them?", "কাউকে ভালোবেসে ফেলেছেন। কীভাবে জানাবেন?"],
    options: [
      { text: ["I'll just say it", "সোজাসুজি বলে দেব"], to: ["brave", "romantic"] },
      { text: ["I'll write a long letter", "লম্বা একটা চিঠি লিখব"], to: ["romantic", "dreamy"] },
      { text: ["I'll drop hints and wait", "ইশারায় বোঝাব, তারপর অপেক্ষা করব"], to: ["mysterious", "patient"] },
      { text: ["I won't. I'll keep it to myself", "জানাব না। নিজের মনেই রাখব"], to: ["lonely", "proud"] },
    ],
  },
  {
    art: "tea",
    q: ["You're losing an argument at the tea stall.", "চায়ের দোকানের আড্ডায় আপনি তর্কে হেরে যাচ্ছেন।"],
    options: [
      { text: ["I'll never admit it", "কিছুতেই হার মানব না"], to: ["stubborn", "proud"] },
      { text: ["I'll tell a joke and change the subject", "একটা মজার কথা বলে প্রসঙ্গ বদলে দেব"], to: ["funny", "clever"] },
      { text: ["If they're right, I'll say so", "ওদের কথা ঠিক হলে মেনে নেব"], to: ["calm", "logical"] },
      { text: ["I'll get up and leave", "উঠে চলে যাব"], to: ["restless", "rebellious"] },
    ],
  },
  {
    art: "boat",
    q: ["A flood is coming. You can take only one thing from home.", "বন্যা আসছে। বাড়ি থেকে শুধু একটা জিনিস নিতে পারবেন।"],
    options: [
      { text: ["My old letters and photos", "পুরোনো চিঠি আর ছবি"], to: ["romantic", "lonely"] },
      { text: ["The neighbour's goat. They forgot it!", "পাশের বাড়ির ছাগলটা। ওরা ভুলে ফেলে গেছে!"], to: ["kind", "funny"] },
      { text: ["A bag with food, medicine and a torch", "খাবার, ওষুধ আর টর্চ ভরা একটা ব্যাগ"], to: ["logical", "calm"] },
      { text: ["Nothing. I won't leave my home", "কিছুই না। আমি বাড়ি ছেড়ে যাব না"], to: ["stubborn", "loyal"] },
    ],
  },
  {
    art: "road",
    q: ["You're lost in a town you don't know.", "অচেনা এক শহরে পথ হারিয়ে ফেলেছেন।"],
    options: [
      { text: ["Great, I'll look around!", "ভালোই হলো, ঘুরে দেখব!"], to: ["restless", "curious"] },
      { text: ["I'll work out the way from the signs", "সাইনবোর্ড দেখে দেখে পথ বের করব"], to: ["logical", "clever"] },
      { text: ["I'll sit down for a while. There's no hurry", "কোথাও একটু বসব। কোনো তাড়া নেই"], to: ["calm", "dreamy"] },
      { text: ["I'll walk as if I know the place well", "এমনভাবে হাঁটব যেন সব চিনি"], to: ["proud", "funny"] },
    ],
  },
  {
    art: "day",
    q: ["You have a whole day off. How will you spend it?", "আজ সারা দিন ছুটি। কীভাবে কাটাবেন?"],
    options: [
      { text: ["Alone, with a book", "একা, একটা বই নিয়ে"], to: ["lonely", "calm"] },
      { text: ["With my friends, until late", "বন্ধুদের সঙ্গে, অনেক রাত পর্যন্ত"], to: ["loyal", "funny"] },
      { text: ["Walking, without telling anyone where", "কাউকে না বলে কোথাও হাঁটতে বেরিয়ে"], to: ["restless", "mysterious"] },
      { text: ["Finishing something I started long ago", "অনেক দিন আগে শুরু করা একটা কাজ শেষ করে"], to: ["patient", "stubborn"] },
    ],
  },
  {
    art: "wallet",
    q: ["You find a wallet full of money on the road.", "রাস্তায় টাকাভরা একটা মানিব্যাগ পেলেন।"],
    options: [
      { text: ["I'll look inside to find out whose it is", "কার ব্যাগ, ভেতরে দেখে বের করব"], to: ["curious", "logical"] },
      { text: ["I'll wait there until the owner comes", "মালিক না আসা পর্যন্ত সেখানেই অপেক্ষা করব"], to: ["patient", "kind"] },
      { text: ["I'll return it without giving my name", "ফেরত দেব, কিন্তু নিজের নাম বলব না"], to: ["mysterious", "proud"] },
      { text: ["I'll return it, minus one plate of biryani", "ফেরত দেব, শুধু এক প্লেট বিরিয়ানির টাকা রেখে"], to: ["cunning", "funny"] },
    ],
  },
  {
    art: "shield",
    q: ["An older boy is bullying a younger one.", "একটা বড় ছেলে একটা ছোট ছেলেকে জ্বালাচ্ছে।"],
    options: [
      { text: ["I'll step in at once", "সঙ্গে সঙ্গে গিয়ে বাধা দেব"], to: ["brave", "rebellious"] },
      { text: ["I'll trick the older one into leaving", "বুদ্ধি করে বড় ছেলেটাকে সরিয়ে দেব"], to: ["clever", "cunning"] },
      { text: ["I'll sit with the younger one and talk", "ছোট ছেলেটার পাশে বসে কথা বলব"], to: ["kind", "calm"] },
      { text: ["I'll walk him home every day until it stops", "এসব বন্ধ না হওয়া পর্যন্ত রোজ ওকে বাড়ি পৌঁছে দেব"], to: ["loyal", "stubborn"] },
    ],
  },
  {
    art: "train",
    q: ["On a night train, a stranger sits down beside you.", "রাতের ট্রেনে একজন অচেনা মানুষ আপনার পাশে বসলেন।"],
    options: [
      { text: ["I'll ask about their life", "তাঁর জীবনের গল্প শুনতে চাইব"], to: ["curious", "kind"] },
      { text: ["I'll make up a story about who I am", "আমি কে, তা নিয়ে একটা বানানো গল্প বলব"], to: ["mysterious", "funny"] },
      { text: ["I'll look out of the window and think", "জানালার বাইরে তাকিয়ে ভাবব"], to: ["dreamy", "lonely"] },
      { text: ["I'll guess their job from their shoes and bag", "জুতা আর ব্যাগ দেখে আন্দাজ করব, তিনি কী করেন"], to: ["clever", "logical"] },
    ],
  },
  {
    art: "quote",
    q: ["What would you like people to say about you?", "আপনি চান, মানুষ আপনার সম্পর্কে কী বলুক?"],
    options: [
      { text: ["“Never gave up.”", "“কখনো হাল ছাড়েনি।”"], to: ["stubborn", "rebellious"] },
      { text: ["“Was always there for us.”", "“সব সময় আমাদের পাশে ছিল।”"], to: ["loyal", "patient"] },
      { text: ["“Loved with a whole heart.”", "“মনপ্রাণ দিয়ে ভালোবেসেছে।”"], to: ["romantic", "dreamy"] },
      { text: ["“Nobody ever fully understood them.”", "“ওকে কেউ পুরোপুরি বুঝতে পারেনি।”"], to: ["mysterious", "rebellious"] },
    ],
  },
];

/** `you`: what someone like them is like. `shared`: what the answers and the character have in common. `also`: the two most like them. `opposite`: the least. */
export type Match = { id: string; line: Two; you: Two; shared: TraitId[]; also: string[]; opposite: string };
