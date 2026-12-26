// "Which character are you?": ten questions, each answer leaning to two traits. Who that makes the reader is
// worked out in src/server/characters/match.ts. The order of questions and answers is the link between them.

import type { TraitId, Two } from "@/lib/characters";

export const QUESTIONS: { q: Two; options: { text: Two; to: [TraitId, TraitId] }[] }[] = [
  {
    q: ["A free evening, no plans. You…", "হাতে একটা খালি সন্ধ্যা। আপনি…"],
    options: [
      { text: ["walk, and see where it ends", "হাঁটতে বেরোন, কোথায় শেষ হয় দেখা যাক"], to: ["restless", "mysterious"] },
      { text: ["read until it is far too late", "পড়তে থাকেন, কখন রাত হয় টের পান না"], to: ["curious", "patient"] },
      { text: ["call everyone over", "সবাইকে ডেকে আনেন"], to: ["funny", "kind"] },
      { text: ["sit by the window with one thought", "জানালার পাশে বসে একটা কথাই ভাবেন"], to: ["dreamy", "lonely"] },
    ],
  },
  {
    q: ["There is a rule, and it is unfair.", "একটা নিয়ম আছে, আর সেটা অন্যায়।"],
    options: [
      { text: ["I break it, in front of everyone", "সবার সামনেই ভাঙি"], to: ["rebellious", "brave"] },
      { text: ["I find the gap in it", "ফাঁকটা খুঁজে বের করি"], to: ["cunning", "clever"] },
      { text: ["I ask who made it, and why", "জানতে চাই কে বানিয়েছে, কেন"], to: ["logical", "curious"] },
      { text: ["I keep it, and I don't forget", "মেনে নিই, কিন্তু ভুলি না"], to: ["patient", "proud"] },
    ],
  },
  {
    q: ["A friend is in trouble at midnight.", "মাঝরাতে বন্ধু বিপদে।"],
    options: [
      { text: ["I am already at the door", "আমি ততক্ষণে দরজায়"], to: ["loyal", "brave"] },
      { text: ["Three questions first", "আগে তিনটা প্রশ্ন"], to: ["logical", "calm"] },
      { text: ["Tea, and I listen", "চা বানাই, আর শুনি"], to: ["kind", "patient"] },
      { text: ["I make them laugh, somehow", "যে করেই হোক হাসাই"], to: ["funny", "loyal"] },
    ],
  },
  {
    q: ["Someone you love is leaving.", "ভালোবাসার মানুষটা চলে যাচ্ছে।"],
    options: [
      { text: ["I run after them", "পেছনে ছুটি"], to: ["romantic", "restless"] },
      { text: ["I say nothing, and regret it", "কিছু বলি না, পরে আফসোস করি"], to: ["lonely", "proud"] },
      { text: ["I ask them to stay. Once.", "থাকতে বলি। একবারই।"], to: ["romantic", "brave"] },
      { text: ["I leave the light on", "আলোটা জ্বেলে রাখি"], to: ["patient", "loyal"] },
    ],
  },
  {
    q: ["An old house, one locked room.", "পুরোনো বাড়ি, একটা ঘরে তালা।"],
    options: [
      { text: ["It was locked for a reason. I look for it.", "তালার একটা কারণ আছে। সেটা খুঁজি।"], to: ["logical", "curious"] },
      { text: ["I am already inside", "আমি এর মধ্যেই ভেতরে"], to: ["brave", "restless"] },
      { text: ["I get the caretaker talking", "কেয়ারটেকারের সঙ্গে গল্প জমাই"], to: ["cunning", "calm"] },
      { text: ["I would rather imagine what's there", "ভেতরে কী আছে, ভাবতেই ভালো লাগে"], to: ["dreamy", "mysterious"] },
    ],
  },
  {
    q: ["You are losing an argument.", "তর্কে হেরে যাচ্ছেন।"],
    options: [
      { text: ["Then they're right. I say so.", "তাহলে ওরাই ঠিক। মেনে নিই।"], to: ["calm", "kind"] },
      { text: ["A joke, and we're on another topic", "একটা রসিকতা, আর কথা অন্যদিকে"], to: ["funny", "clever"] },
      { text: ["I am not losing", "হারছি না তো"], to: ["stubborn", "proud"] },
      { text: ["I start arguing their side, better", "ওদের পক্ষ নিয়েই আরও ভালো তর্ক করি"], to: ["clever", "rebellious"] },
    ],
  },
  {
    q: ["A procession passes your door.", "দরজার সামনে দিয়ে মিছিল যাচ্ছে।"],
    options: [
      { text: ["I'm in it, near the front", "আমি মিছিলেই, সামনের দিকে"], to: ["rebellious", "loyal"] },
      { text: ["I watch the faces", "মুখগুলো দেখি"], to: ["mysterious", "lonely"] },
      { text: ["I ask someone what they want", "কাউকে জিজ্ঞেস করি, দাবিটা কী"], to: ["curious", "kind"] },
      { text: ["I had somewhere to be, and I go", "আমার কাজ ছিল, সেখানেই যাই"], to: ["stubborn", "calm"] },
    ],
  },
  {
    q: ["The river is rising. You take…", "নদীর পানি বাড়ছে। সঙ্গে নেন…"],
    options: [
      { text: ["the letters", "চিঠিগুলো"], to: ["romantic", "dreamy"] },
      { text: ["the neighbour's children first", "আগে পাশের বাড়ির বাচ্চাদের"], to: ["kind", "brave"] },
      { text: ["tools, money, rice: there is a tomorrow", "যন্ত্রপাতি, টাকা, চাল: কালকের দিনও আছে"], to: ["logical", "patient"] },
      { text: ["nothing", "কিছুই না"], to: ["restless", "mysterious"] },
    ],
  },
  {
    q: ["What do people get wrong about you?", "আপনাকে নিয়ে মানুষের ভুল ধারণা?"],
    options: [
      { text: ["That I am cold", "আমি নাকি ঠান্ডা"], to: ["lonely", "logical"] },
      { text: ["That I am joking", "আমি নাকি ঠাট্টা করছি"], to: ["funny", "mysterious"] },
      { text: ["That I am difficult", "আমি নাকি ঝামেলার"], to: ["stubborn", "rebellious"] },
      { text: ["That I am harmless", "আমি নাকি নিরীহ"], to: ["cunning", "clever"] },
    ],
  },
  {
    q: ["The road divides.", "পথটা দুই ভাগ হয়ে গেছে।"],
    options: [
      { text: ["The longer way", "যেটা বেশি লম্বা"], to: ["dreamy", "curious"] },
      { text: ["The way someone is waiting", "যে পথে কেউ অপেক্ষায় আছে"], to: ["loyal", "romantic"] },
      { text: ["The one I was told not to take", "যেটায় যেতে মানা"], to: ["rebellious", "stubborn"] },
      { text: ["I wait, and see who comes back", "দাঁড়াই, দেখি কে ফেরে"], to: ["calm", "cunning"] },
    ],
  },
];

export type Match = { id: string; line: Two; /** What the answers and the character share most. */ shared: TraitId[]; also: string[] };
