// The demo books, authors and publishers mapped onto real catalog entities (catalog/, D-023).
// Matched once by title + author against the catalog DB and checked by hand (2026-12-10).
// Ids are catalog UUIDs (stable across rebuilds via catalog.key_map); slugs come from
// catalog.slug and never change. Everything Boi-O keeps per book (shelves, logs, demo
// enrichment) is keyed by the work id; old demo ids (/book/himu) redirect here.

/** Demo book id → catalog work. */
export const MOCK_WORKS = {
  himu: { id: "40d3de0f-d406-432b-b800-a846bfc23463", slug: "moyurakkhi" },
  "misir-ali": { id: "a196bbe4-e159-420b-b448-bb851c21f058", slug: "debi-humayun-ahmed" },
  feluda: { id: "ca9f1254-cf7b-4bbd-8961-e1a1c4ea6ed6", slug: "sonar-kella" },
  "pather-panchali": { id: "3fc528ba-5ee1-4ea7-9f00-b56ce301efb5", slug: "pather-panchali" },
  lalsalu: { id: "1369af84-4960-47f6-af34-d19641ef7513", slug: "lalsalu" },
  "padma-nadir-majhi": { id: "0b11a918-4e7e-49ed-96bc-0ca706f943da", slug: "padma-nadir-majhi" },
  srikanta: { id: "2443307a-18a8-44dc-9fe5-2d40d562c116", slug: "srikanta" },
  gitanjali: { id: "61624ec4-05da-4493-a9a1-982818ade68b", slug: "gitanjali" },
  agnibina: { id: "697975bf-8321-40f3-89d3-ce56b2a0bb11", slug: "ognibinna" },
  "ekattorer-dingulo": { id: "db7cd1ce-7183-4df0-b170-d974e9cf99b7", slug: "ekattorer-dinguli" },
  "hajar-bochor": { id: "f2c644c3-17c9-4520-961d-f9fb2d4d372d", slug: "hajar-bachhar-dhare" },
  dipu: { id: "fb52622e-a9be-4ae4-a7c0-fa180fe9a1a1", slug: "dipu-number-two" },
  "1984": { id: "a3d78d82-6842-4f9d-b34e-d5dc2cbcf6bd", slug: "1984" },
  alchemist: { id: "25d9a589-fbb7-448f-a1e1-24662f262692", slug: "the-alchemist" },
} as const;
export type MockBookId = keyof typeof MOCK_WORKS;

/** Work id of a demo book: `W.himu`, `W["pather-panchali"]`. Use this in demo data, never the old id. */
export const W = Object.fromEntries(Object.entries(MOCK_WORKS).map(([k, v]) => [k, v.id])) as Record<MockBookId, string>;

/** Demo author id (lib/search allAuthors) → catalog person. */
export const MOCK_PEOPLE: Record<string, { id: string; slug: string }> = {
  "humayun-ahmed": { id: "52b82b64-be07-4f38-a0d0-1697507e5810", slug: "humayun-ahmed" },
  "zafar-iqbal": { id: "3aaef37b-2794-4e96-97eb-b350bd251767", slug: "muhammed-zafar-iqbal" },
  "satyajit-ray": { id: "0c968fcd-0a0a-4623-b537-ba8671e64f3f", slug: "satyajit-ray" },
  "bibhutibhushan-bandyopadhyay": { id: "00980717-6d0c-4edf-8193-07127286247e", slug: "bibhutibhushan-bandyopadhyay" },
  "syed-waliullah": { id: "363ea0ee-7938-4ac9-8a47-45c5bf62a591", slug: "syed-waliullah" },
  "manik-bandopadhyay": { id: "9f5ebeef-329f-4699-91ce-1c8a630fb699", slug: "manik-bandyopadhyay" },
  "sarat-chandra-chattopadhyay": { id: "e07715cd-9a5c-405a-8771-fddf35a4a34d", slug: "sarat-chandra-chattopadhyay" },
  "rabindranath-tagore": { id: "4c810149-1243-49ec-9d09-48f5fd4eadaf", slug: "rabindranath-tagore" },
  "kazi-nazrul-islam": { id: "1f16632b-ead5-440c-b3a1-c4594d061e2e", slug: "kazi-nazrul-islam" },
  "jahanara-imam": { id: "66d0dffa-b4f3-4677-ac28-af53f8b029e3", slug: "jahanara-imam" },
  "zahir-raihan": { id: "d4a10fdb-98c5-4edb-a3dc-c1df650faaba", slug: "zahir-raihan" },
  "george-orwell": { id: "09842595-27a6-4164-b504-cc63c966dc3b", slug: "george-orwell" },
  "paulo-coelho": { id: "02a2cfa3-e4fc-440d-856e-190d00abc7fe", slug: "paulo-coelho" },
};

/** Demo publisher (lib/mock/market) → catalog publisher. A mapped publisher is "claimed": it gets the storefront extras. */
export const MOCK_PUBLISHERS: Record<string, { id: string; slug: string }> = {
  onnoprokash: { id: "c82f6d3e-9182-40c5-a229-8ddd8cf55392", slug: "anyaprokash" },
  prothoma: { id: "3708a9d3-4de9-48a8-9796-468f6f5794a0", slug: "prothoma-prokashon" },
  batighor: { id: "4c120841-6e89-4baf-8428-25e9c8c32034", slug: "baatighar" },
};

const byId = <T extends { id: string; slug: string }>(m: Record<string, T>) =>
  new Map(Object.entries(m).map(([k, v]) => [v.id, { ...v, mock: k }]));
const WORKS_BY_ID = byId(MOCK_WORKS as Record<string, { id: string; slug: string }>);
const PEOPLE_BY_ID = byId(MOCK_PEOPLE);
const PUBLISHERS_BY_ID = byId(MOCK_PUBLISHERS);

/** An old demo id (or a key that already is a work id) → the work id; other keys unchanged. */
export const workIdFor = (key: string) => (MOCK_WORKS as Record<string, { id: string }>)[key]?.id ?? key;
/** The demo author entry for a catalog person, if any. */
export const mockAuthorFor = (personId: string) => PEOPLE_BY_ID.get(personId)?.mock;
/** The demo (claimed) publisher for a catalog publisher, if any. */
export const mockPublisherFor = (publisherId: string) => PUBLISHERS_BY_ID.get(publisherId)?.mock;
/** Known slug of a mapped work (saves a redirect for demo links). */
export const workSlugFor = (workId: string) => WORKS_BY_ID.get(workId)?.slug;
