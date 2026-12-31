// Topics (D-125): what a book is set in or about, finer than a genre: a period, an event, a place. A short list of our
// own. Which books belong is decided in the catalog, book by book (catalog/RULES.md "Topics"), and arrives as a subject.
// "When it was published" is another question: that is the period filter of every list.

import { Anchor, Castle, Crown, Flame, Globe, Landmark, Megaphone, Scissors, Trees, Wheat } from "lucide-react";
import { type Genre, TOPIC_MARK, getGenre } from "@/lib/genres";

export type TopicGroup = "period" | "event" | "place";
/** Drawn as a genre is (icon, tint, one line). */
export type Topic = Pick<Genre, "slug" | "en" | "bn" | "icon" | "tint" | "about"> & { group: TopicGroup; /** Other words readers type. */ also?: RegExp };

export const TOPIC_GROUPS: { id: TopicGroup; en: string; bn: string }[] = [
  { id: "event", en: "Events", bn: "ঘটনা" },
  { id: "period", en: "Periods", bn: "সময়" },
  { id: "place", en: "Places", bn: "জায়গা" },
];

export const TOPICS: Topic[] = [
  { slug: "language-movement", group: "event", en: "Language Movement", bn: "ভাষা আন্দোলন", icon: Megaphone, tint: "#b3392f", about: ["February 1952, and what led to it.", "বায়ান্নর ফেব্রুয়ারি, তার আগে ও পরে।"], also: /^(1952|২১|একুশ|ekush|বায়ান্ন|১৯৫২)/i },
  { slug: "partition", group: "event", en: "Partition of 1947", bn: "দেশভাগ", icon: Scissors, tint: "#8a5a2b", about: ["Bengal and India divided, and the people who had to leave.", "বাংলা ও ভারতের ভাগ, আর যাঁদের ঘর ছাড়তে হলো।"], also: /^(1947|১৯৪৭|সাতচল্লিশ|ভারত ভাগ|desh ?bhag)/i },
  { slug: "famine-1943", group: "event", en: "Famine of 1943", bn: "পঞ্চাশের মন্বন্তর", icon: Wheat, tint: "#a07a10", about: ["Bengal's great hunger, in stories and in testimony.", "বাংলার মহাদুর্ভিক্ষ, গল্পে ও সাক্ষ্যে।"], also: /^(1943|১৯৪৩|মন্বন্তর|দুর্ভিক্ষ|bengal fam)/i },
  { slug: "naxalite", group: "event", en: "Naxalite years", bn: "নকশাল আন্দোলন", icon: Flame, tint: "#c2512a", about: ["Naxalbari and the 1970s.", "নকশালবাড়ি ও সত্তরের দশক।"], also: /^(naxal|সত্তর)/i },
  { slug: "world-war-2", group: "event", en: "World War II", bn: "দ্বিতীয় বিশ্বযুদ্ধ", icon: Globe, tint: "#4d5b6b", about: ["The war, the Holocaust and Hiroshima.", "যুদ্ধ, হলোকস্ট ও হিরোশিমা।"], also: /^(second world|ww ?2|ww ?ii|বিশ্বযুদ্ধ|holocaust|hitler|হিটলার)/i },
  { slug: "ancient-bengal", group: "period", en: "Ancient Bengal", bn: "প্রাচীন বাংলা", icon: Landmark, tint: "#7a5230", about: ["Pundra to the Senas, up to 1204.", "পুণ্ড্র থেকে সেন যুগ, ১২০৪ পর্যন্ত।"], also: /^(pala|পাল যুগ|সেন যুগ|মহাস্থান)/i },
  { slug: "mughal", group: "period", en: "Mughal period", bn: "মুঘল আমল", icon: Crown, tint: "#6b3d7a", about: ["Emperors, court and Bengal under the Mughals.", "সম্রাট, দরবার ও মুঘল বাংলা।"], also: /^(mogh?ul|মোগল|মোঘল)/i },
  { slug: "british-rule", group: "period", en: "British rule", bn: "ব্রিটিশ আমল", icon: Anchor, tint: "#2f5d7c", about: ["Plassey to 1947: rebels, indigo and the Swadeshi years.", "পলাশী থেকে ১৯৪৭: বিদ্রোহ, নীল চাষ ও স্বদেশী।"], also: /^(colonial|ইংরেজ|বৃটিশ|উপনিবেশ|ঔপনিবেশিক|পলাশী|swadeshi)/i },
  { slug: "dhaka", group: "place", en: "Dhaka", bn: "ঢাকা", icon: Castle, tint: "#2c7a68", about: ["The city, old and new.", "পুরোনো ও নতুন শহর।"], also: /^(dacca|পুরান ঢাকা|old dhaka)/i },
  { slug: "sundarbans", group: "place", en: "Sundarbans", bn: "সুন্দরবন", icon: Trees, tint: "#3b7a3b", about: ["Tigers, honey collectors, Bonbibi.", "বাঘ, মৌয়াল আর বনবিবি।"], also: /^(sunder|বাদাবন|বনবিবি)/i },
];

/** 1971 is a genre of its own; readers look for it among the events. */
export const LIBERATION_WAR = getGenre("liberation-war")!;

/** With fewer books than this a topic is not offered: a page of five books answers nobody. */
export const TOPIC_MIN = 15;

const BY_SLUG = new Map(TOPICS.map((x) => [x.slug, x]));
export const getTopic = (slug: string | null | undefined) => (slug ? BY_SLUG.get(slug) : undefined);
export const topicHref = (slug: string) => `/topic/${slug}`;
/** A topic among a shelf's themes (social.shelf.themes), beside genre slugs. */
export const topicTheme = (slug: string) => `topic:${slug}`;

export const topicsOfSubjects = (subjects: string[]) => TOPICS.filter((x) => subjects.includes(TOPIC_MARK + x.slug));

/** Topics whose name begins a word of the search (English or Bangla), for the suggest box. */
export function matchTopics(q: string, max = 2): Topic[] {
  const n = q.trim().toLowerCase();
  if (n.length < 2) return [];
  const starts = (name: string) => name.toLowerCase().startsWith(n) || name.toLowerCase().split(" ").some((w) => w.startsWith(n));
  return TOPICS.filter((x) => starts(x.en) || starts(x.bn) || x.also?.test(n)).slice(0, max);
}
