// Catalog subjects are raw seller categories (English). Bangla labels for the common ones;
// anything else shows as-is in both languages.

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

/** Subject rails on Discover, in order. Rails with too few books are hidden. */
export const DISCOVER_SUBJECTS = ["Contemporary Novel", "Thriller", "Translated Novel", "Poem- Bangla", "Story: Children and Teens"];


/**
 * Broad subjects for URLs like /browse?subject=novel. The catalog only has raw seller categories
 * ("Contemporary Novel", "Novel: Romance" …), so a group key matches every category whose name fits
 * `match` (case-insensitive POSIX regex, run in SQL) and not `except`.
 */
export const SUBJECT_GROUPS: Record<string, { title: [string, string]; match: string; except?: string }> = {
  novel: { title: ["Novels", "উপন্যাস"], match: "novel", except: "graphic|comic" },
  story: { title: ["Stories", "গল্প"], match: "\\mstor(y|ies)\\M", except: "comic|graphic|history" },
  poetry: { title: ["Poetry", "কবিতা"], match: "\\m(poem|poetry|rhymes?)\\M" },
  thriller: { title: ["Thrillers and mysteries", "থ্রিলার ও রহস্য"], match: "thriller|mystery|detective" },
  children: { title: ["Children and teens", "শিশু-কিশোর"], match: "children|teens|\\mwhen [0-9]" },
  translated: { title: ["Translations", "অনুবাদ"], match: "^translated" },
  islamic: { title: ["Islamic books", "ইসলামি বই"], match: "islam|hadith|quran|qur'aan|sirat|prophets|tafseer|salah|dua" },
};

export const subjectGroup = (s: string) => (Object.hasOwn(SUBJECT_GROUPS, s.toLowerCase()) ? SUBJECT_GROUPS[s.toLowerCase()] : undefined);

export const subjectTitle = (s: string): [string, string] => subjectGroup(s)?.title ?? [s, SUBJECT_BN[s] ?? s];
