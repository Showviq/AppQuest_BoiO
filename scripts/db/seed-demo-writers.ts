// Demo writers (D-079): three invented writers with their own original short pieces and notes, so the
// Pieces page shows how posts look before real authors join. They are is_demo accounts nobody can sign
// in to, carry the Demo label and say so in their bio; no real author's name or words are used.
// Ids are fixed: running it again updates the texts and adds nothing twice.

import { createHash } from "node:crypto";

type Query = (text: string, values?: unknown[]) => Promise<{ rows: Record<string, string>[]; rowCount: number | null }>;
type Post = {
  key: string;
  kind: "piece" | "note" | "update";
  form?: "poem" | "story" | "essay";
  title?: string;
  place?: string;
  hoursAgo: number;
  /** [author, title] in the catalog; skipped when it is not there. */
  book?: [string, string];
  body: string;
  /** Comments by demo readers; `reply` is the writer's answer, `pin` keeps the comment first. */
  comments?: { who: string; text: string; reply?: string; pin?: boolean }[];
};
type Writer = { handle: string; name: string; bio: string; genres: string[]; cover: string; posts: Post[] };

export const demoWriters: Writer[] = [
  {
    handle: "kagojer.nouka",
    name: "কাগজের নৌকা",
    bio: "ডেমো লেখক, বাস্তবে কেউ নন। ছোট কবিতা লেখেন। Demo writer, not a real person.",
    genres: ["Poetry"],
    cover: "linear-gradient(135deg, #0f766e, #2c5866)",
    posts: [
      {
        key: "bristir-thikana",
        kind: "piece",
        form: "poem",
        title: "বৃষ্টির ঠিকানা",
        place: "ঢাকা",
        hoursAgo: 9,
        body: `বৃষ্টি এসে জানতে চাইল,
এ বাড়িতে কে থাকে?
বললাম, এক পুরোনো ছাতা,
দরজার ঠিক ফাঁকে।

আর থাকে এক চায়ের কাপ,
কানা-ভাঙা, নীল,
আর জানালার কাচে আঁকা
আধখানা এক বিল।

বৃষ্টি হেসে বলল, তবে
তুমি থাকো কোথায়?
আমি তখন খাতা খুলে
নাম লিখি পাতায়।`,
        comments: [
          { who: "nusrat.reads", text: "শেষ চার লাইন দুবার পড়লাম।", reply: "দুবার পড়ার জন্যই লেখা। ধন্যবাদ!", pin: true },
          { who: "rafi.bd", text: "কানা-ভাঙা নীল কাপটা চোখে ভাসছে।" },
        ],
      },
      {
        key: "shesh-pata",
        kind: "piece",
        form: "poem",
        title: "শেষ পাতা",
        place: "রাজশাহী",
        hoursAgo: 150,
        body: `বইটা শেষ হলে
আমি আলো নেভাই না।
শেষ পাতার পরের সাদা পাতাটায়
কিছুক্ষণ বসে থাকি,
যেন স্টেশনে,
ট্রেন চলে যাওয়ার পর।`,
        comments: [{ who: "sadia.islam", text: "প্রতিটা ভালো বইয়ের পর ঠিক এমন লাগে।", reply: "সাদা পাতাটা তাই কখনও ছিঁড়ি না।" }],
      },
      {
        key: "note-title-first",
        kind: "note",
        title: "কবিতার নাম আগে, না পরে?",
        hoursAgo: 60,
        body: "আমি নাম দিই সবার শেষে। নাম আগে দিলে কবিতা নামের কথা শোনে, আমার কথা শোনে না। আপনারা কেমন করেন?",
        comments: [{ who: "ayesha_k", text: "আমি আগে নাম লিখি, পরে কেটে দিই।", reply: "কাটা নামগুলো জমিয়ে রাখুন, ওখানেই পরের কবিতা।" }],
      },
    ],
  },
  {
    handle: "shesh.tram",
    name: "শেষ ট্রাম",
    bio: "ডেমো লেখক, বাস্তবে কেউ নন। এক পাতার গল্প লেখেন। Demo writer, not a real person.",
    genres: ["Short stories"],
    cover: "linear-gradient(135deg, #5e2a84, #b4235a)",
    posts: [
      {
        key: "dhar-deoa-boi",
        kind: "piece",
        form: "story",
        title: "ধার দেওয়া বই",
        place: "চট্টগ্রাম",
        hoursAgo: 28,
        body: `বইটা ফেরত এল এগারো বছর পর, ডাকে।

মোড়কের ওপর প্রেরকের নাম নেই। ভেতরে আমার সেই পুরোনো বই, প্রথম পাতায় আমারই হাতের লেখা: "পড়া হলে ফেরত দিয়ো।" নিচে নতুন কালিতে আরেকটা লাইন: "পড়া হয়নি। তবু দিলাম।"

পাতা উল্টে দেখি, বাহান্ন পৃষ্ঠায় একটা বাসের টিকিট। তারিখটা যেদিন সে চলে গিয়েছিল, সেদিনের। বাহান্ন পৃষ্ঠার পরে বইটা একেবারে নতুন, কেউ খোলেনি।

সে রাতে আমি তিপ্পান্ন পৃষ্ঠা থেকে পড়তে শুরু করলাম। জোরে জোরে, যেন পাশের ঘরে কেউ শুনছে।

শেষ করে টিকিটটা আবার বাহান্নতেই রাখলাম। তারপর মোড়কটা উল্টে, আমার ঠিকানা কেটে, একটা কাগজ লিখলাম: "বাকিটা আমি পড়েছি। এবার তুমি শোনো।"

কিন্তু কোথায় পাঠাব, তা তো লেখা নেই।

বইটা এখনও টেবিলে। ডাকপিয়ন এলে আমি আজও একবার করে জিজ্ঞেস করি।`,
        comments: [
          { who: "tanvir", text: "বাহান্ন পৃষ্ঠায় থেমে যাওয়াটা মাথা থেকে যাচ্ছে না।", reply: "আমিও ওখানেই আটকে ছিলাম অনেক দিন।", pin: true },
          { who: "imran.h", text: "এর পরের গল্পটা লিখবেন?" },
        ],
      },
      {
        key: "update-one-page",
        kind: "update",
        hoursAgo: 5,
        body: "এ সপ্তাহে একটা ভূতের গল্প লিখছি। শর্ত একটাই: গল্পে কোথাও ‘ভূত’ শব্দটা থাকবে না।",
      },
    ],
  },
  {
    handle: "chayer.kap",
    name: "চায়ের কাপ",
    bio: "ডেমো লেখক, বাস্তবে কেউ নন। বই পড়া নিয়ে লেখেন। Demo writer, not a real person.",
    genres: ["Essays"],
    cover: "linear-gradient(135deg, #9a6500, #c4672f)",
    posts: [
      {
        key: "abar-pora",
        kind: "piece",
        form: "essay",
        title: "একই বই আবার",
        place: "সিলেট",
        hoursAgo: 75,
        book: ["বিভূতিভূষণ বন্দ্যোপাধ্যায়", "পথের পাঁচালী"],
        body: `একই বই দুবার পড়া যায় না, এ কথা আমি বিশ্বাস করি। বই বদলায় না, কিন্তু যে পড়ে সে তো আর আগের জন নেই।

‘পথের পাঁচালী’ প্রথম পড়েছিলাম অপুর বয়সে। তখন মনে হয়েছিল, এটা ছুটির বই: মাঠ, কাশবন, রেলগাড়ি। দ্বিতীয়বার পড়লাম চাকরি পাওয়ার পর। সেবার চোখ আটকে গেল সর্বজয়ার রান্নাঘরে। এত হিসাব, এত চুপ করে থাকা, আগে দেখিনি কেন?

তাই এখন বইয়ের শেষ পাতায় পেনসিলে তারিখ লিখে রাখি। তারিখের নিচে এক লাইন: এবার কাকে দেখলাম। পরেরবার খুলে আগে সেই লাইনটা পড়ি, তারপর প্রথম পাতা।

আপনার তাকে এমন কোন বই আছে, যেটা আবার পড়ার সময় হয়েছে?`,
        comments: [
          { who: "anika.r", text: "শেষ পাতায় তারিখ লেখার বুদ্ধিটা নিলাম।", reply: "এক লাইন লিখতে ভুলবেন না, ওটাই আসল।", pin: true },
          { who: "nusrat.reads", text: "আমারও এবার সর্বজয়াকে আলাদা করে চোখে পড়েছে।" },
        ],
      },
      {
        key: "note-ten-pages",
        kind: "note",
        title: "দশ পাতার নিয়ম",
        hoursAgo: 200,
        body: "ঘুমের আগে দশ পাতা। কম হলে ক্ষতি নেই, বেশি হলে সকালে চা একটু কড়া। এই নিয়মে গত মাসে চারটা বই শেষ হয়েছে।",
      },
    ],
  },
];

/** The same text always gives the same UUID. */
const idOf = (key: string) => {
  const h = createHash("sha256").update(`boio-demo-writer:${key}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

export async function seedWriters(q: Query) {
  const readers = (await q("SELECT id, handle::text AS handle FROM identity.app_user WHERE is_demo ORDER BY handle")).rows.filter((r) => !demoWriters.some((w) => w.handle === r.handle));
  const uid = new Map(readers.map((r) => [r.handle, r.id]));
  let posts = 0;
  for (const w of demoWriters) {
    const there = (await q("SELECT id, is_demo::text AS demo FROM identity.app_user WHERE handle = $1", [w.handle])).rows[0];
    if (there && there.demo !== "true") throw new Error(`@${w.handle} is a real reader's handle: rename the demo writer`);
    const profile = JSON.stringify({ genres: w.genres, languages: ["Bangla"], cover: w.cover });
    const writer = there
      ? (await q("UPDATE identity.app_user SET display_name = $2, bio = $3, profile = $4 WHERE id = $1 RETURNING id", [there.id, w.name, w.bio, profile])).rows[0].id
      : (await q("INSERT INTO identity.app_user (handle, display_name, bio, is_demo, profile) VALUES ($1, $2, $3, true, $4) RETURNING id", [w.handle, w.name, w.bio, profile])).rows[0].id;
    for (const p of w.posts) {
      const id = idOf(p.key);
      const at = new Date(Date.now() - p.hoursAgo * 3_600_000);
      const work = p.book && (await q("SELECT work_id FROM serving.book_search WHERE authors = $1 AND title = $2 AND visibility = 'listed' ORDER BY popularity DESC NULLS LAST LIMIT 1", p.book)).rows[0]?.work_id;
      if (p.book && !work) console.log(`  book not in the catalog, posted without it: ${p.book[1]}`);
      await q(
        `INSERT INTO community.author_post (id, user_id, kind, title, body, form, written_on, place, work_id, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, body = EXCLUDED.body, place = EXCLUDED.place, work_id = EXCLUDED.work_id`,
        [id, writer, p.kind, p.title ?? null, p.body, p.form ?? null, p.kind === "piece" ? at.toISOString().slice(0, 10) : null, p.place ?? null, work ?? null, at],
      );
      posts++;
      // Likes are real rows from the demo readers, in a fixed pattern.
      for (const [j, r] of readers.entries())
        if ((p.key.length + j) % 3) await q("INSERT INTO community.author_post_reaction (user_id, post_id, value) VALUES ($1, $2, 1) ON CONFLICT DO NOTHING", [r.id, id]);
      const say = (key: string, author: string, text: string, hours: number, parent: string | null) =>
        q("INSERT INTO community.comment (id, target_type, target_id, parent_id, author_id, body, created_at) VALUES ($1, 'author_post', $2, $3, $4, $5, $6) ON CONFLICT (id) DO NOTHING", [
          idOf(key), id, parent, author, text, new Date(at.getTime() + hours * 3_600_000),
        ]);
      for (const [k, c] of (p.comments ?? []).entries()) {
        const who = uid.get(c.who);
        if (!who) continue;
        const key = `${p.key}:${k}`;
        await say(key, who, c.text, 1 + k, null);
        if (c.reply) await say(`${key}:reply`, writer, c.reply, 2 + k, idOf(key));
        if (c.pin) await q("UPDATE community.author_post SET pinned_comment_id = $2 WHERE id = $1", [id, idOf(key)]);
      }
    }
  }
  return posts;
}
