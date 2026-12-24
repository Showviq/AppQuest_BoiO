// Demo groups and channels (D-083): starter groups run by invented demo readers, so Groups is not an empty
// room before real readers come. Every host and writer is is_demo; seed-demo.mts --remove takes the groups
// with them, unless a real reader helps run one. Same input, same rows: ids come from the keys, and running it
// again adds only what is missing. Threads give opinions and questions, never facts about a book.

import { createHash } from "node:crypto";

type Query = (text: string, values?: unknown[]) => Promise<{ rows: Record<string, string>[]; rowCount: number | null }>;
type Book = [author: string, title: string];
type Say = { who: string; text: string; replies?: { who: string; text: string }[] };
type Thread = { key: string; who: string; title: string; body?: string; book?: Book; books?: Book[]; spoiler?: boolean; pin?: boolean; hoursAgo: number; say?: Say[]; share?: "shelf" | "review" };
type Group = {
  key: string; name: string; about: string; channel?: boolean; private?: boolean; owner: string; mods: string[]; /** One reader in this many is a member. */ every: number;
  reading?: { book: Book; startedDaysAgo: number; parts: string[]; say: Say[] };
  past?: Book[]; suggested?: Book[]; threads: Thread[];
};

const HA = "হুমায়ূন আহমেদ";
const NAZIM = "মোহাম্মদ নাজিম উদ্দিন";
const RAY = "সত্যজিৎ রায়";
const BIBHUTI = "বিভূতিভূষণ বন্দ্যোপাধ্যায়";
const MANIK = "মানিক বন্দ্যোপাধ্যায়";
const DAS = "জীবনানন্দ দাশ";

const GROUPS: Group[] = [
  {
    key: "thriller", name: "থ্রিলার আড্ডা", about: "রহস্য, গোয়েন্দা আর টানটান গল্প। স্পয়লার দিলে চিহ্ন দিন।", owner: "soumik.b", mods: ["rezwan.kabir"], every: 2,
    reading: {
      book: [NAZIM, "নেমেসিস"], startedDaysAgo: 9, parts: ["1–90", "91–180", "181–270"],
      say: [
        { who: "maruf.bt", text: "প্রথম কয়েক পাতাতেই আটকে গেছি। এক বসায় ৫০ পৃষ্ঠা!", replies: [{ who: "soumik.b", text: "আমারও তাই হয়েছিল। ধীরে পড়ুন, পরের সপ্তাহে জমবে।" }] },
        { who: "paromita.a", text: "I keep guessing and I keep being wrong. Love it." },
      ],
    },
    past: [[RAY, "বাদশাহী আংটি"]], suggested: [[NAZIM, "কন্ট্রাক্ট"], [RAY, "গ্যাংটকে গণ্ডগোল"], ["আগাথা ক্রিস্টি", "And Then There Were None"]],
    threads: [
      { key: "hello", who: "soumik.b", title: "নিজের প্রিয় গোয়েন্দা কে?", body: "নতুন যাঁরা এলেন, একটা নাম বলে পরিচয় দিন। আমি শুরু করি: ফেলুদা।", pin: true, hoursAgo: 500, say: [
        { who: "tushar.boidya", text: "ব্যোমকেশ। তাঁর ঠান্ডা মাথাটাই আসল।", replies: [{ who: "anik.mondal", text: "একমত!" }] }, { who: "samin.reads", text: "Feluda, always. Topshe is underrated too." }, { who: "lamia.tar", text: "মিসির আলি গোয়েন্দা না হলেও আমার ভোট তাঁকে।" } ] },
      { key: "start", who: "raisa.nawar", title: "থ্রিলার আগে পড়িনি, কোনটা দিয়ে শুরু করব?", body: "ছোট বই হলে ভালো হয়। খুব ভয়ের কিছু না।", hoursAgo: 52, say: [
        { who: "rezwan.kabir", text: "ফেলুদার যেকোনো একটা দিয়ে শুরু করুন। ছোট, আর রেখে দেওয়া যায় না।", replies: [{ who: "raisa.nawar", text: "ধন্যবাদ, আজই ধরছি।" }] }, { who: "gourab.dey", text: "বাদশাহী আংটি!" } ] },
      { key: "ending", who: "koushik.pal", title: "শেষটা কি আপনাদের মনের মতো ছিল?", body: "শেষ অধ্যায় নিয়ে কথা বলতে চাই। আমার মনে হয়েছে একটু তাড়াহুড়ো।", book: [RAY, "বাদশাহী আংটি"], spoiler: true, hoursAgo: 30, say: [{ who: "tithi.barua", text: "আমার কাছে ঠিকঠাক লেগেছে, ছোট গল্পের গতি এমনই।" }] },
    ],
  },
  {
    key: "humayun", name: "হুমায়ূনের পাঠক", about: "হিমু, মিসির আলি আর বাকি সবাইকে নিয়ে গল্প।", owner: "tanima.h", mods: ["jannat.mawa", "iftekhar.m"], every: 3,
    past: [[HA, "দেবী"], [HA, "নন্দিত নরকে"]], suggested: [[HA, "কোথাও কেউ নেই"], [HA, "জোছনা ও জননীর গল্প"], [HA, "শঙ্খনীল কারাগার"], [HA, "ময়ূরাক্ষী"]],
    threads: [
      { key: "first", who: "tanima.h", title: "আপনার পড়া প্রথম হুমায়ূন কোনটি?", body: "আর কত বছর বয়সে?", pin: true, hoursAgo: 700, say: [
        { who: "sumaiya.bk", text: "নন্দিত নরকে, ক্লাস এইটে। লুকিয়ে পড়েছিলাম।", replies: [{ who: "tanima.h", text: "লুকিয়ে পড়ার বই সবচেয়ে বেশি মনে থাকে।" }] }, { who: "nafisa.rub", text: "Moyurakkhi. I read it on a bus and missed my stop." }, { who: "rakib.alam", text: "দেবী। রাতে একা পড়া ঠিক হয়নি!" } ] },
      { key: "himu", who: "fahim.mun", title: "হিমু না মিসির আলি?", book: [HA, "ময়ূরাক্ষী"], hoursAgo: 20, say: [
        { who: "labiba.f", text: "দিনে হিমু, রাতে মিসির আলি।" }, { who: "arko.deb", text: "মিসির আলি। যুক্তি দিয়ে ভয়টাকে ধরার চেষ্টাটা ভালো লাগে।", replies: [{ who: "fahim.mun", text: "এই কারণেই আমারও।" }] } ] },
      { key: "reread", who: "orpita.k", title: "কোন বইটা দ্বিতীয়বার পড়ে অন্যরকম লেগেছে?", hoursAgo: 75, say: [{ who: "salsabil.u", text: "শঙ্খনীল কারাগার। ছোটবেলায় গল্পটা দেখেছিলাম, এবার মানুষগুলোকে দেখলাম।" }] },
    ],
  },
  {
    key: "campus", name: "ক্যাম্পাস পাঠচক্র", about: "বিশ্ববিদ্যালয়ের বন্ধুদের জন্য, মাসে একটা বই।", private: true, owner: "arafat.mridha", mods: ["tasnia.pore"], every: 6,
    reading: { book: [MANIK, "পদ্মানদীর মাঝি"], startedDaysAgo: 3, parts: ["Chapters 1–3", "Chapters 4–7"], say: [{ who: "tasnia.pore", text: "ভাষাটা কানে লেগে থাকে।" }] },
    suggested: [[BIBHUTI, "আরণ্যক"], [DAS, "রূপসী বাংলা"]],
    threads: [{ key: "when", who: "arafat.mridha", title: "এই মাসে কোন বই?", body: "বই ট্যাবে প্রস্তাব দিন, সবচেয়ে বেশি ভোট পাওয়া বইটা পড়ব।", hoursAgo: 120, say: [{ who: "shihab.uk", text: "আমি আরণ্যক দিলাম।" }] }],
  },
  {
    key: "ek-boi", name: "এক সপ্তাহ এক বই", about: "প্রতি সপ্তাহে একটা বই, দুই কথায় কেন।", channel: true, owner: "nusrat.reads", mods: ["imran.h"], every: 2,
    threads: [
      { key: "w3", who: "nusrat.reads", title: "এই সপ্তাহে: আরণ্যক", body: "মন ক্লান্ত থাকলে এই বইটা খুলুন। তাড়া নেই, ঘটনা কম, গাছ অনেক।", book: [BIBHUTI, "আরণ্যক"], hoursAgo: 14, say: [{ who: "ritu.mondal", text: "ঠিক এটাই দরকার ছিল।" }, { who: "protyasha", text: "Adding it to my list tonight." }] },
      { key: "w2", who: "imran.h", title: "Short, and it stays with you", book: [HA, "নন্দিত নরকে"], body: "You can finish it in one evening. Keep the next morning free.", hoursAgo: 190, say: [{ who: "ahnaf.sid", text: "The next morning part is true." }] },
      { key: "winter", who: "imran.h", title: "শীতের ছুটির জন্য তিনটি থ্রিলার", body: "লেপের নিচে, এক কাপ চা নিয়ে।", books: [[RAY, "বাদশাহী আংটি"], [NAZIM, "নেমেসিস"], [NAZIM, "কন্ট্রাক্ট"]], hoursAgo: 8 },
      { key: "ask", who: "nusrat.reads", title: "সামনের মাসে কী নিয়ে লিখব?", body: "কবিতা, না ভ্রমণ? মন্তব্যে জানান।", hoursAgo: 4, say: [{ who: "protyasha", text: "Travel, please!" }, { who: "ahnaf.sid", text: "কবিতা।" }] },
      { key: "shelf", who: "nusrat.reads", title: "যেগুলো বারবার ফিরে পড়ি", body: "আমার শেলফটা এখানে রেখে গেলাম।", share: "shelf", hoursAgo: 340 },
    ],
  },
  {
    key: "purono", name: "পুরোনো বই, নতুন চোখ", about: "Classics, read again and slowly.", channel: true, owner: "dipanwita.h", mods: [], every: 4,
    threads: [
      { key: "p2", who: "dipanwita.h", title: "Why I came back to this one", share: "review", hoursAgo: 60, say: [{ who: "moumita.pages", text: "পড়ে আবার পড়তে ইচ্ছে করছে।" }] },
      { key: "p1", who: "dipanwita.h", title: "একটু একটু করে পড়ুন", body: "এক দিনে দুইটার বেশি কবিতা না। বাকিটা জানালার পাশে বসে ভাবার জন্য।", book: [DAS, "বনলতা সেন"], hoursAgo: 260 },
    ],
  },
];

const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const idOf = (key: string) => {
  const h = hash(`demo-group:${key}`);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
const share = (key: string, one: number) => parseInt(hash(key).slice(0, 8), 16) % one === 0;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const dateOf = (t: number) => new Date(t).toISOString().slice(0, 10);

export async function seedGroups(q: Query) {
  const uid = new Map((await q("SELECT id, handle::text AS handle FROM identity.app_user WHERE is_demo AND NOT is_private")).rows.map((r) => [r.handle, r.id]));
  const books = new Map<string, string | undefined>();
  const find = async (b: Book) => {
    const k = b.join("|");
    if (!books.has(k)) {
      books.set(k, (await q("SELECT work_id FROM serving.book_search WHERE authors = $1 AND title = $2 AND visibility = 'listed' ORDER BY popularity DESC NULLS LAST LIMIT 1", b)).rows[0]?.work_id);
      if (!books.get(k)) console.log(`  book not in the catalog, left out: ${b[1]}`);
    }
    return books.get(k);
  };
  const now = Date.now();
  let made = 0;
  for (const g of GROUPS) {
    const owner = uid.get(g.owner);
    const id = idOf(g.key);
    if (!owner) {
      console.log(`  @${g.owner} is missing (run --readers first): ${g.name} left out`);
      continue;
    }
    if ((await q("SELECT 1 FROM community.reading_group WHERE id = $1", [id])).rows.length) continue;
    made++;
    const born = now - 60 * DAY;
    await q("INSERT INTO community.reading_group (id, name, about, who_posts, is_private, created_at, last_active_at) VALUES ($1, $2, $3, $4, $5, $6, $6)", [id, g.name, g.about, g.channel ? "mods" : "members", !!g.private, new Date(born)]);
    // Everyone who says something is in it.
    const voices = [...g.threads.flatMap((x) => [{ who: x.who, replies: [] as { who: string }[] }, ...(x.say ?? [])]), ...(g.reading?.say ?? [])].flatMap((s) => [s.who, ...(s.replies ?? []).map((r) => r.who)]);
    const inside = [...uid.keys()].filter((h) => h === g.owner || g.mods.includes(h) || voices.includes(h) || share(`${g.key}:${h}`, g.every));
    for (const [i, h] of inside.entries())
      await q("INSERT INTO community.group_member (group_id, user_id, role, joined_at) VALUES ($1, $2, $3, $4)", [id, uid.get(h), h === g.owner ? "owner" : g.mods.includes(h) ? "mod" : "member", new Date(h === g.owner ? born : born + (i + 1) * DAY)]);

    const say = async (thread: string, key: string, from: number, list: Say[]) => {
      const step = Math.max(HOUR / 4, (now - from) / (list.length + 1) / 2);
      for (const [k, c] of list.entries()) {
        const at = from + step * (k + 1);
        const put = (cid: string, parent: string | null, who: string, text: string, t: number) =>
          q("INSERT INTO community.comment (id, target_type, target_id, parent_id, author_id, body, created_at) VALUES ($1, 'thread', $2, $3, $4, $5, $6)", [cid, thread, parent, uid.get(who), text, new Date(t)]);
        await put(idOf(`${key}:${k}`), null, c.who, c.text, at);
        for (const [j, r] of (c.replies ?? []).entries()) await put(idOf(`${key}:${k}:${j}`), idOf(`${key}:${k}`), r.who, r.text, at + step / 4);
      }
    };
    for (const x of g.threads) {
      const writer = uid.get(x.who);
      const shelf = x.share === "shelf" ? (await q("SELECT id FROM social.shelf WHERE owner_id = $1 AND is_public AND deleted_at IS NULL ORDER BY created_at LIMIT 1", [writer])).rows[0]?.id : null;
      const log = x.share === "review" ? (await q("SELECT id, work_id FROM library.log WHERE user_id = $1 AND review IS NOT NULL AND NOT has_spoiler AND deleted_at IS NULL ORDER BY length(review) DESC, id LIMIT 1", [writer])).rows[0] : undefined;
      const named = [...new Set([log?.work_id, ...(await Promise.all((x.books ?? (x.book ? [x.book] : [])).map(find)))].filter(Boolean))];
      // What it was going to share or talk about is missing: not posted.
      if ((x.share && !shelf && !log) || ((x.book || x.books) && !named.length)) continue;
      const key = `${g.key}:${x.key}`;
      const at = now - x.hoursAgo * HOUR;
      await q(
        `INSERT INTO community.thread (id, group_id, author_id, title, body, shelf_id, log_id, has_spoiler, pinned_at, created_at, last_active_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10)`,
        [idOf(key), id, writer, x.title, x.body ?? null, shelf ?? null, log?.id ?? null, !!x.spoiler, x.pin ? new Date(at) : null, new Date(at)],
      );
      for (const [i, w] of named.entries()) await q("INSERT INTO community.thread_book (thread_id, work_id, pos) VALUES ($1, $2, $3)", [idOf(key), w, i + 1]);
      for (const h of inside) if (h !== x.who && share(`heart:${key}:${h}`, 4)) await q("INSERT INTO community.thread_heart (user_id, thread_id) VALUES ($1, $2)", [uid.get(h), idOf(key)]);
      await say(idOf(key), key, at, x.say ?? []);
    }

    for (const [i, b] of (g.past ?? []).entries()) {
      const work = await find(b);
      if (work) await q("INSERT INTO community.group_read (id, group_id, work_id, starts_on, started_by, created_at, finished_at) VALUES ($1, $2, $3, $4, $5, $6, $7)", [idOf(`${g.key}:past:${i}`), id, work, dateOf(born + (i * 25 + 1) * DAY), owner, new Date(born + i * 25 * DAY), new Date(born + (i * 25 + 22) * DAY)]);
    }
    const work = g.reading && (await find(g.reading.book));
    if (g.reading && work) {
      const { parts, startedDaysAgo } = g.reading;
      const start = now - startedDaysAgo * DAY;
      const read = idOf(`${g.key}:read`);
      await q("INSERT INTO community.group_read (id, group_id, work_id, starts_on, started_by, created_at) VALUES ($1, $2, $3, $4, $5, $6)", [read, id, work, dateOf(start), owner, new Date(start)]);
      for (const [i, label] of parts.entries()) {
        const part = idOf(`${g.key}:part:${i}`);
        const thread = idOf(`${g.key}:week:${i}`);
        await q("INSERT INTO community.group_read_part (id, read_id, n, label, due_on) VALUES ($1, $2, $3, $4, $5)", [part, read, i + 1, label, dateOf(start + ((i + 1) * 7 - 1) * DAY)]);
        await q("INSERT INTO community.thread (id, group_id, author_id, title, part_id, has_spoiler, created_at, last_active_at) VALUES ($1, $2, $3, $4, $5, true, $6, $6)", [thread, id, owner, label, part, new Date(start)]);
        await q("INSERT INTO community.thread_book (thread_id, work_id, pos) VALUES ($1, $2, 1)", [thread, work]);
        if (i === 0) {
          for (const h of inside) if (share(`done:${g.key}:${h}`, 3) || g.reading.say.some((s) => s.who === h)) await q("INSERT INTO community.group_part_done (part_id, user_id) VALUES ($1, $2)", [part, uid.get(h)]);
          await say(thread, `${g.key}:week`, start + DAY, g.reading.say);
        }
      }
    }
    for (const [i, b] of (g.suggested ?? []).entries()) {
      const w = await find(b);
      if (!w) continue;
      await q("INSERT INTO community.group_suggestion (group_id, work_id, suggested_by) VALUES ($1, $2, $3)", [id, w, uid.get(inside[(i * 3 + 1) % inside.length])]);
      for (const h of inside) if (share(`vote:${g.key}:${i}:${h}`, i + 2)) await q("INSERT INTO community.group_vote (group_id, work_id, user_id) VALUES ($1, $2, $3)", [id, w, uid.get(h)]);
    }
    await q("UPDATE community.reading_group g SET last_active_at = coalesce((SELECT max(last_active_at) FROM community.thread WHERE group_id = g.id), created_at) WHERE id = $1", [id]);
  }
  return made;
}
