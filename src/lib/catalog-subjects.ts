// Catalog subjects are raw seller categories (English). Bangla labels for the common ones;
// anything else shows as-is in both languages.

import { genreOfSubjectParam } from "@/lib/genres";

export const SUBJECT_BN: Record<string, string> = {
  "Poem- Bangla": "বাংলা কবিতা",
  "Contemporary Novel": "সমকালীন উপন্যাস",
  "Contemporary Story": "সমকালীন গল্প",
  "West Bengal Books": "পশ্চিমবঙ্গের বই",
  "Story: Children and Teens": "শিশু-কিশোর গল্প",
  "Novel: Children and Teens": "শিশু-কিশোর উপন্যাস",
  "Computer Science & Engineering": "কম্পিউটার বিজ্ঞান ও প্রকৌশল",
  Rhymes: "ছড়া",
  "Romantic Poem": "প্রেমের কবিতা",
  "Musician, Artist and Literary Person": "শিল্পী ও সাহিত্যিক",
  "Novel: West Bengal": "পশ্চিমবঙ্গের উপন্যাস",
  "Countries and Travel": "দেশ ও ভ্রমণ",
  "Translated Novel": "অনুবাদ উপন্যাস",
  "Novel: Romance": "রোমান্টিক উপন্যাস",
  Thriller: "থ্রিলার",
  "Literature Collection": "সাহিত্য সংকলন",
  "Children and Teens: Mystery, Detective, Horror, Thriller and Adventure": "কিশোর রহস্য ও অ্যাডভেঞ্চার",
};

/**
 * A ?subject= value's title. Old group keys (novel, poetry …) and genre slugs are Boi-O genres now
 * (lib/genres.ts, D-028); anything else is a raw seller category.
 */
export const subjectTitle = (s: string): [string, string] => {
  const g = genreOfSubjectParam(s);
  return g ? [g.en, g.bn] : [s, SUBJECT_BN[s] ?? s];
};
