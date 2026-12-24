// Shelves the demo readers made with the shelf tools (D-079): covers, views, notes, hearts and comments.
// Owners are public readers (a private reader's shelves show only to followers). Books are found in the catalog by author and title, so a missing one is skipped, not guessed.

type Query = (text: string, values?: unknown[]) => Promise<{ rows: Record<string, string>[]; rowCount: number | null }>;
type Book = [author: string, title: string, note?: string];
type Shelf = {
  owner: string;
  name: string;
  description?: string;
  color: string;
  view: "covers" | "spines" | "list";
  cover: "collage" | "fan" | "spines" | "plain";
  numbered?: boolean;
  daysAgo: number;
  books: Book[];
  comments?: [who: string, text: string, reply?: [who: string, text: string]][];
};

const HA = "হুমায়ূন আহমেদ";
const RAY = "সত্যজিৎ রায়";
const BIBHUTI = "বিভূতিভূষণ বন্দ্যোপাধ্যায়";
const SARAT = "শরৎচন্দ্র চট্টোপাধ্যায়";
const TAGORE = "রবীন্দ্রনাথ ঠাকুর";
const ILIAS = "আখতারুজ্জামান ইলিয়াস";
const SAMARESH = "সমরেশ মজুমদার";
const SHARADINDU = "শরদিন্দু বন্দ্যোপাধ্যায়";
const NAZIM = "মোহাম্মদ নাজিম উদ্দিন";
const SHIRSHENDU = "শীর্ষেন্দু মুখোপাধ্যায়";
const DAS = "জীবনানন্দ দাশ";
const ZAFAR = "মুহম্মদ জাফর ইকবাল";
const IMAM = "জাহানারা ইমাম";
const SUNIL = "সুনীল গঙ্গোপাধ্যায়";

export const demoShelves: Shelf[] = [
  {
    owner: "rafi.bd",
    name: "গোয়েন্দার তাক",
    description: "রাত জাগার জন্য। আলো নেভাবেন না।",
    color: "#12143a",
    view: "spines",
    cover: "spines",
    daysAgo: 1,
    books: [
      [RAY, "বাদশাহী আংটি", "ফেলুদা এখান থেকেই শুরু করুন।"],
      [RAY, "গ্যাংটকে গণ্ডগোল"],
      [RAY, "টিনটোরেটোর যীশু"],
      [RAY, "পাহাড়ে ফেলুদা"],
      [RAY, "ফেলুদা এন্ড কোং"],
      [SHARADINDU, "ব্যোমকেশ সমগ্র", "গোয়েন্দা নয়, সত্যান্বেষী।"],
      [SHARADINDU, "ঝিন্দের বন্দী"],
      [NAZIM, "নেমেসিস", "বেগ-বাস্টার্ড সিরিজের প্রথম বই।"],
      [NAZIM, "কন্ট্রাক্ট"],
      [NAZIM, "কনফেশন"],
      [NAZIM, "করাচি"],
      [NAZIM, "কসমোজাহি"],
      [NAZIM, "দরিয়া ই নুর"],
      [SHIRSHENDU, "গোঁসাইবাগানের ভূত", "ভূত আছে, তবে ভয় কম, হাসি বেশি।"],
    ],
    comments: [
      ["nusrat.reads", "বাদশাহী আংটি দিয়ে শুরু করাটাই ঠিক।", ["rafi.bd", "একমত! তারপর গ্যাংটক।"]],
      ["sadia.islam", "নেমেসিস যোগ করার জন্য ধন্যবাদ, এবার পড়ব।"],
    ],
  },
  {
    owner: "imran.h",
    name: "হুমায়ূন কোথা থেকে শুরু করবেন",
    description: "নতুন পাঠকদের জন্য আমার ক্রম।",
    color: "#0f766e",
    view: "list",
    cover: "fan",
    numbered: true,
    daysAgo: 2,
    books: [
      [HA, "নন্দিত নরকে", "প্রথম প্রকাশিত উপন্যাস। ছোট, এক বসায় শেষ, কিন্তু মাথা থেকে যায় না।"],
      [HA, "আগুনের পরশমণি", "অবরুদ্ধ ঢাকায় মুক্তিযুদ্ধ। পরে লেখক নিজেই এ থেকে সিনেমা বানিয়েছেন।"],
      [HA, "কোথাও কেউ নেই", "বাকের ভাই। আর কিছু বলার দরকার আছে?"],
      [HA, "১৯৭১", "একটা গ্রাম, একটা দিন। যুদ্ধ নিয়ে সবচেয়ে চাপা লেখাগুলোর একটা।"],
      [HA, "অন্ধকারের গান"],
      [HA, "প্রিয়তমেষু"],
      [HA, "এই বসন্তে"],
    ],
    comments: [["tanvir", "১৯৭১-কে আমি এক নম্বরে রাখতাম।", ["imran.h", "ভারী, তাই একটু পরে রেখেছি।"]]],
  },
  {
    owner: "ayesha_k",
    name: "Forests, mountains, trouble",
    description: "Books that made me want a tent.",
    color: "#c4672f",
    view: "covers",
    cover: "fan",
    daysAgo: 3,
    books: [
      [BIBHUTI, "চাঁদের পাহাড়", "Shankar leaves a village in Bengal for Africa. Still the best adventure in Bangla."],
      [BIBHUTI, "আরণ্যক", "Slow, green and sad. Read it outdoors."],
      [BIBHUTI, "সুন্দরবনে সাত বৎসর"],
      [BIBHUTI, "হীরামানিক জ্বলে"],
      [RAY, "গ্যাংটকে গণ্ডগোল"],
      [SHIRSHENDU, "পটাশগড়ের জঙ্গলে"],
      [SUNIL, "অরণ্যের দিনরাত্রি", "Four friends, one forest, bad decisions."],
      [ZAFAR, "টি-রেক্সের সন্ধানে"],
    ],
    comments: [["anika.r", "আরণ্যক বাইরে বসে পড়া, দারুণ বুদ্ধি!"]],
  },
  {
    owner: "tanvir",
    name: "বড় উপন্যাস, লম্বা ছুটি",
    description: "এক সপ্তাহের ছুটি লাগবে, কমপক্ষে।",
    color: "#5e2a84",
    view: "covers",
    cover: "collage",
    daysAgo: 4,
    books: [
      [ILIAS, "চিলেকোঠার সেপাই", "ঊনসত্তরের ঢাকা। শুরুটা কঠিন, লেগে থাকুন।"],
      [SAMARESH, "সাতকাহন (অখণ্ড)", "দীপাবলির সঙ্গে বড় হওয়া।"],
      [SAMARESH, "উত্তরাধিকার"],
      [SAMARESH, "কালপুরুষ"],
      [SHIRSHENDU, "দূরবীন"],
      [SHIRSHENDU, "পার্থিব"],
      [SHIRSHENDU, "মানবজমিন"],
      [TAGORE, "গোরা"],
      [SARAT, "শ্রীকান্ত"],
      [SARAT, "পথের দাবী"],
      [BIBHUTI, "পথের পাঁচালী"],
      [BIBHUTI, "অপরাজিত"],
    ],
  },
  {
    owner: "nusrat.reads",
    name: "এক বিকেলে শেষ",
    description: "ছোট বই, বড় রেশ।",
    color: "#b4235a",
    view: "covers",
    cover: "collage",
    daysAgo: 6,
    books: [
      [HA, "নন্দিত নরকে"],
      [SARAT, "পরিণীতা"],
      [SARAT, "রামের সুমতি"],
      [SARAT, "বড়দিদি"],
      [TAGORE, "চতুরঙ্গ", "চার ভাগ, চারটা আলাদা মানুষ।"],
      [TAGORE, "শেষের কবিতা"],
      [RAY, "ফটিকচাঁদ"],
      [RAY, "যখন ছোট ছিলাম", "নিজের ছোটবেলার কথা, নিজের আঁকা ছবিসহ।"],
      [IMAM, "সাতটি তারার ঝিকিমিকি"],
    ],
    comments: [["ayesha_k", "Saving this for the bus."]],
  },
  {
    owner: "nusrat.reads",
    name: "কার্তিকের কবিতা",
    color: "#9a6500",
    view: "covers",
    cover: "plain",
    daysAgo: 8,
    books: [
      [DAS, "রূপসী বাংলা", "আবার আসিব ফিরে।"],
      [DAS, "বনলতা সেন"],
      [DAS, "ধূসর পাণ্ডুলিপি"],
      [DAS, "মহাপৃথিবী"],
      [TAGORE, "সোনার তরী"],
      [TAGORE, "সঞ্চয়িতা"],
      [TAGORE, "গীতাঞ্জলি"],
    ],
  },
];

/** Add them for the demo readers in `uid` (handle → id). Returns how many were made; already there = 0. */
export async function seedShelves(q: Query, uid: Map<string, string>) {
  const find = async (author: string, title: string) =>
    (await q(`SELECT work_id FROM serving.book_search WHERE authors = $1 AND title = $2 AND visibility = 'listed' ORDER BY (cover_url IS NOT NULL) DESC, popularity DESC NULLS LAST LIMIT 1`, [author, title])).rows[0]?.work_id;
  const readers = [...uid.keys()];
  let made = 0;
  for (const [i, s] of demoShelves.entries()) {
    const owner = uid.get(s.owner);
    if (!owner || (await q(`SELECT 1 FROM social.shelf WHERE owner_id = $1 AND name = $2 AND deleted_at IS NULL`, [owner, s.name])).rowCount) continue;
    const at = new Date(Date.now() - s.daysAgo * 86_400_000 - i * 3_600_000);
    const shelf = (
      await q(
        `INSERT INTO social.shelf (owner_id, name, description, is_public, color, view, cover_style, is_numbered, created_at) VALUES ($1, $2, $3, true, $4, $5, $6, $7, $8) RETURNING id`,
        [owner, s.name, s.description ?? null, s.color, s.view, s.cover, !!s.numbered, at],
      )
    ).rows[0].id;
    let pos = 0;
    for (const [author, title, note] of s.books) {
      const work = await find(author, title);
      if (!work) {
        console.log(`  skipped, not in the catalog: ${title} (${author})`);
        continue;
      }
      await q(`INSERT INTO social.shelf_item (shelf_id, work_id, position, note) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`, [shelf, work, ++pos, note ?? null]);
    }
    for (const [j, h] of readers.entries()) {
      if (h === s.owner) continue;
      if ((i + j) % 3) await q(`INSERT INTO social.shelf_heart (user_id, shelf_id) VALUES ($1, $2)`, [uid.get(h), shelf]);
      if ((i + j) % 2) await q(`INSERT INTO social.shelf_save (user_id, shelf_id) VALUES ($1, $2)`, [uid.get(h), shelf]);
    }
    const say = async (who: string, text: string, hours: number, parent: string | null) =>
      (
        await q(`INSERT INTO community.comment (id, target_type, target_id, parent_id, author_id, body, created_at) VALUES (gen_random_uuid(), 'shelf', $1, $2, $3, $4, $5) RETURNING id`, [
          shelf,
          parent,
          uid.get(who),
          text,
          new Date(at.getTime() + hours * 3_600_000),
        ])
      ).rows[0].id;
    for (const [k, [who, text, reply]] of (s.comments ?? []).entries()) {
      if (!uid.has(who)) continue;
      const top = await say(who, text, 3 + k * 4, null);
      if (reply && uid.has(reply[0])) await say(reply[0], reply[1], 5 + k * 4, top);
    }
    await q(`INSERT INTO social.activity (actor_id, verb, object_id, created_at) VALUES ($1, 'shelf_created', $2, $3)`, [owner, shelf, at]);
    made++;
  }
  return made;
}
