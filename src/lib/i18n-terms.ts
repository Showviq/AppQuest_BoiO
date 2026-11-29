"use client";

// Bangla for data vocabulary shown as filters, chips and badges (genres, moods,
// conditions, areas, event types...). UI copy stays inline with t(en, bn); this
// is only for strings that come from mock data. Unknown terms fall back to English.
// Agents: add new terms with a small Edit inside the right block; never rewrite the file.

import { useLang } from "@/components/i18n";

export const TERMS: Record<string, string> = {
  // Genres / literature types
  Fiction: "কথাসাহিত্য",
  "Non-fiction": "ননফিকশন",
  Mystery: "রহস্য",
  Psychological: "মনস্তাত্ত্বিক",
  Adventure: "অ্যাডভেঞ্চার",
  Classic: "ক্লাসিক",
  Classics: "ক্লাসিক",
  Poetry: "কবিতা",
  Memoir: "স্মৃতিকথা",
  History: "ইতিহাস",
  "Young adult": "কিশোর",
  "Children & YA": "শিশু-কিশোর",
  Dystopia: "ডিস্টোপিয়া",
  Philosophy: "দর্শন",
  "Bangla fiction": "বাংলা কথাসাহিত্য",
  "World literature": "বিশ্বসাহিত্য",
  "Science fiction": "বিজ্ঞান কল্পকাহিনি",
  University: "বিশ্ববিদ্যালয়",
  Thriller: "থ্রিলার",
  Romance: "রোমান্স",
  "Bangla classics": "বাংলা ক্লাসিক",
  Detectives: "গোয়েন্দা",
  Fandom: "ফ্যানডম",
  Bangla: "বাংলা",
  English: "ইংরেজি",
  All: "সব",
  Literary: "সাহিত্যধর্মী",
  "Mystery & Adventure": "রহস্য ও অ্যাডভেঞ্চার",
  Detective: "গোয়েন্দা",

  // Moods
  "Comfort reads": "আরামের বই",
  "Short reads": "ছোট বই",
  "Books that make you cry": "যে বই কাঁদায়",
  Perspective: "দৃষ্টিভঙ্গি",
  Philosophical: "দার্শনিক",
  "Emotionally intense": "আবেগঘন",
  Friendship: "বন্ধুত্ব",
  "Change your perspective": "দৃষ্টিভঙ্গি বদলান",
  "Keep tissues close": "টিস্যু হাতের কাছে রাখুন",
  "Warm, familiar, easy": "উষ্ণ, চেনা, সহজ",
  "Finish in a sitting": "এক বসায় শেষ",
  "Stay with you for days": "অনেক দিন মনে থাকে",
  "Slow and deep": "ধীর ও গভীর",
  "Hits hard": "গভীরভাবে নাড়া দেয়",
  "Found family": "আপন মানুষের গল্প",

  // Marketplace
  "Brand New": "একদম নতুন",
  "Like New": "প্রায় নতুন",
  Good: "ভালো",
  Acceptable: "চলনসই",
  Dhanmondi: "ধানমন্ডি",
  Mirpur: "মিরপুর",
  Uttara: "উত্তরা",
  Gulshan: "গুলশান",
  Mohammadpur: "মোহাম্মদপুর",
  Nilkhet: "নীলক্ষেত",
  Dhaka: "ঢাকা",
  Chattogram: "চট্টগ্রাম",
  Sylhet: "সিলেট",
  Rajshahi: "রাজশাহী",
  Khulna: "খুলনা",
  Barishal: "বরিশাল",
  Cumilla: "কুমিল্লা",
  Netrokona: "নেত্রকোনা",
  Pickup: "সরাসরি নেওয়া",
  Delivery: "ডেলিভারি",

  // Events / magazine
  "Book club": "বুক ক্লাব",
  "Book launch": "বই প্রকাশ",
  Meetup: "আড্ডা",
  Workshop: "কর্মশালা",
  Essays: "প্রবন্ধ",
  Interviews: "সাক্ষাৎকার",
  Lists: "তালিকা",
  "Fair diary": "মেলার ডায়েরি",
  Lalmatia: "লালমাটিয়া",
  Banglamotor: "বাংলামোটর",
  Shahbag: "শাহবাগ",
  Buriganga: "বুড়িগঙ্গা",
  "Bangla Academy": "বাংলা একাডেমি",
  "Suhrawardy Udyan": "সোহরাওয়ার্দী উদ্যান",
  // Fandom universes
  "Himu-verse": "হিমু-জগৎ",
  "Misir Ali": "মিসির আলি",
  "Feluda-verse": "ফেলুদা-জগৎ",
  "Apu trilogy": "অপু ত্রয়ী",
  // Studio (campaign status, formats, analytics)
  Live: "চলছে",
  Scheduled: "নির্ধারিত",
  Ended: "শেষ",
  Paperback: "পেপারব্যাক",
  Hardcover: "হার্ডকভার",
  eBook: "ই-বুক",
  Audio: "অডিও",
  Other: "অন্যান্য",
  "Boi Mela": "বইমেলা",
  "Boi Mela launch": "বইমেলায় প্রকাশ",
  "Pre-order soon": "শীঘ্রই প্রি-অর্ডার",
  Announced: "ঘোষিত",

  // Publisher storefronts (sections / offers)
  Bestsellers: "বেস্টসেলার",
  "History & memoir": "ইতিহাস ও স্মৃতিকথা",
  "Staff picks": "আমাদের পছন্দ",
  "Free delivery": "ফ্রি ডেলিভারি",
  "Buy 2 get 1": "২টি কিনলে ১টি ফ্রি",
  "Orders over ৳500": "৳৫০০-এর বেশি অর্ডারে",
  "Boi Mela 2027 pre-order": "বইমেলা ২০২৭ প্রি-অর্ডার",
  "হুমায়ূন সংগ্রহ · Dec only": "হুমায়ূন সংগ্রহ · শুধু ডিসেম্বরে",
  Online: "অনলাইন",

  // Levels
  Low: "কম",
  Medium: "মাঝারি",
  High: "বেশি",
  Easy: "সহজ",
  Hard: "কঠিন",
};

/** term("Mystery") → "রহস্য" when Bangla is on. */
export function useTerm() {
  const { lang } = useLang();
  return (s: string) => (lang === "bn" ? TERMS[s] ?? s : s);
}
