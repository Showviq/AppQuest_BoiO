// Public shelves = Letterboxd lists (D-018). Anyone's public shelf can be
// discovered on Home ("Popular shelves") and in Search. No likes; ranked by saves.

import { W } from "@/lib/mock/catalog-map";

export type PublicShelf = {
  id: string;
  name: string;
  owner: string; // people.ts handle
  description?: string;
  bookIds: string[];
  saves: number;
  /** From the database: how its cover looks, hearts, when it was made. */
  color?: string;
  coverBookId?: string;
  coverStyle?: import("@/lib/reader-data").ShelfCoverStyle;
  photo?: string;
  hearts?: number;
  created?: number;
};

export const publicShelves: PublicShelf[] = [
  { id: "ps-rain", name: "বর্ষার বই", owner: "nusrat.reads", description: "Rainy afternoon reads.", bookIds: [W["padma-nadir-majhi"], W["pather-panchali"], W["hajar-bochor"], W.himu], saves: 1240 },
  { id: "ps-detectives", name: "Bangla detectives, ranked", owner: "rafi.bd", bookIds: [W.feluda, W["misir-ali"], W.dipu], saves: 980 },
  { id: "ps-1971", name: "1971: read these", owner: "tanvir", description: "Memoirs and novels of the Liberation War.", bookIds: [W["ekattorer-dingulo"], W["hajar-bochor"], W.lalsalu], saves: 860 },
  { id: "ps-first", name: "First Bangla books for new readers", owner: "ayesha_k", bookIds: [W.dipu, W.himu, W.feluda, W.gitanjali], saves: 640 },
  { id: "ps-poetry", name: "কবিতা, ধীরে", owner: "nusrat.reads", bookIds: [W.gitanjali, W.agnibina], saves: 410 },
  { id: "ps-classics", name: "Classics in one year", owner: "rafi.bd", bookIds: [W["pather-panchali"], W.srikanta, W["padma-nadir-majhi"], W.lalsalu, W["1984"]], saves: 390 },
];

export const getPublicShelf = (id: string) => publicShelves.find((s) => s.id === id);
export const shelvesBy = (handle: string) => publicShelves.filter((s) => s.owner === handle);
