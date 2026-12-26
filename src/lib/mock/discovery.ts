// Demo data for search and browse.


export type GenreNode = { id: string; label: string; subs: { id: string; label: string }[] };

/** Two-level genre tree. Sub ids match Book.genres values. */
export const genreTree: GenreNode[] = [
  {
    id: "fiction",
    label: "Fiction",
    subs: [
      { id: "Fiction", label: "Literary" },
      { id: "Classic", label: "Classics" },
      { id: "Young adult", label: "Young adult" },
      { id: "Dystopia", label: "Dystopia" },
    ],
  },
  {
    id: "mystery",
    label: "Mystery & Adventure",
    subs: [
      { id: "Mystery", label: "Detective" },
      { id: "Psychological", label: "Psychological" },
      { id: "Adventure", label: "Adventure" },
    ],
  },
  { id: "poetry", label: "Poetry", subs: [{ id: "Poetry", label: "Poetry" }] },
  {
    id: "nonfiction",
    label: "Non-fiction",
    subs: [
      { id: "Memoir", label: "Memoir" },
      { id: "History", label: "History" },
      { id: "Philosophy", label: "Philosophy" },
    ],
  },
];

export const trendingSearches = ["হিমু", "Feluda", "Nazrul", "মুক্তিযুদ্ধ", "প্রথমা", "Misir Ali", "Orwell"];
