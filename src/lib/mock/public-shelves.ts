// Public shelves = Letterboxd lists (D-018). Anyone's public shelf can be
// discovered on Home ("Popular shelves") and in Search. No likes; ranked by saves.

export type PublicShelf = {
  id: string;
  name: string;
  owner: string; // people.ts handle
  description?: string;
  bookIds: string[];
  saves: number;
};

export const publicShelves: PublicShelf[] = [
  { id: "ps-rain", name: "বর্ষার বই", owner: "nusrat.reads", description: "Rainy afternoon reads.", bookIds: ["padma-nadir-majhi", "pather-panchali", "hajar-bochor", "himu"], saves: 1240 },
  { id: "ps-detectives", name: "Bangla detectives, ranked", owner: "rafi.bd", bookIds: ["feluda", "misir-ali", "dipu"], saves: 980 },
  { id: "ps-1971", name: "1971: read these", owner: "tanvir", description: "Memoirs and novels of the Liberation War.", bookIds: ["ekattorer-dingulo", "hajar-bochor", "lalsalu"], saves: 860 },
  { id: "ps-first", name: "First Bangla books for new readers", owner: "ayesha_k", bookIds: ["dipu", "himu", "feluda", "gitanjali"], saves: 640 },
  { id: "ps-poetry", name: "কবিতা, ধীরে", owner: "nusrat.reads", bookIds: ["gitanjali", "agnibina"], saves: 410 },
  { id: "ps-classics", name: "Classics in one year", owner: "rafi.bd", bookIds: ["pather-panchali", "srikanta", "padma-nadir-majhi", "lalsalu", "1984"], saves: 390 },
];

export const getPublicShelf = (id: string) => publicShelves.find((s) => s.id === id);
export const shelvesBy = (handle: string) => publicShelves.filter((s) => s.owner === handle);
