// Demo reviews with a YouTube video (D-079). The videos are real, public ones about the book, made by
// others: each review names the channel, so no demo reader seems to have made it. Checked 2026-12-23.

type Query = (text: string, values?: unknown[]) => Promise<{ rows: Record<string, string>[]; rowCount: number | null }>;

export const demoVideos: { who: string; author: string; title: string; rating: number; review: string; videoId: string; spoiler?: boolean; hoursAgo: number }[] = [
  {
    who: "nusrat.reads",
    author: "বিভূতিভূষণ বন্দ্যোপাধ্যায়",
    title: "চাঁদের পাহাড়",
    rating: 5,
    review: "শঙ্করের সঙ্গে আফ্রিকা ঘুরে এলাম, ঘর থেকে না বেরিয়েই। সঙ্গে Perception Code চ্যানেলের একটা রিভিউ দিলাম।",
    videoId: "xydrRoSax4Q",
    hoursAgo: 20,
  },
  {
    who: "ayesha_k",
    author: "জর্জ অরওয়েল",
    title: "১৯৮৪",
    rating: 4.5,
    review: "The language part scared me more than the cameras. Adding TED-Ed's short video on what \"Orwellian\" really means.",
    videoId: "oe64p-QzhNE",
    hoursAgo: 44,
  },
  {
    who: "tanvir",
    author: "বিভূতিভূষণ বন্দ্যোপাধ্যায়",
    title: "পথের পাঁচালী",
    rating: 5,
    review: "দুর্গা চলে যাওয়ার পর বাড়িটা যেমন চুপ হয়ে যায়, আমিও চুপ হয়ে গিয়েছিলাম। ভিডিওটা ‘বইয়ের ফেরিওয়ালা’ চ্যানেলের।",
    videoId: "sTidJfL3usg",
    spoiler: true,
    hoursAgo: 70,
  },
];

/** Add them for the demo readers in `uid` (handle → id). Returns how many were made; already there = 0. */
export async function seedVideos(q: Query, uid: Map<string, string>) {
  let made = 0;
  for (const v of demoVideos) {
    const user = uid.get(v.who);
    if (!user || (await q(`SELECT 1 FROM library.log WHERE user_id = $1 AND video_id = $2 AND deleted_at IS NULL`, [user, v.videoId])).rowCount) continue;
    const work = (
      await q(`SELECT work_id FROM serving.book_search WHERE authors = $1 AND title = $2 AND visibility = 'listed' ORDER BY popularity DESC NULLS LAST LIMIT 1`, [v.author, v.title])
    ).rows[0]?.work_id;
    if (!work) {
      console.log(`  skipped, not in the catalog: ${v.title} (${v.author})`);
      continue;
    }
    const at = new Date(Date.now() - v.hoursAgo * 3_600_000);
    const half = Math.round(v.rating * 2);
    // One review per book (D-092): this one replaces what they wrote before.
    await q(`UPDATE library.log SET is_earlier = true WHERE user_id = $1 AND work_id = $2 AND review IS NOT NULL AND deleted_at IS NULL`, [user, work]);
    const log = (
      await q(
        `INSERT INTO library.log (user_id, work_id, rating, review, has_spoiler, video_id, finished_on, created_at) VALUES ($1, $2, $3, $4, $5, $6, ($7::timestamptz)::date, $7::timestamptz) RETURNING id`,
        [user, work, half, v.review, !!v.spoiler, v.videoId, at],
      )
    ).rows[0].id;
    await q(
      `INSERT INTO library.entry (user_id, work_id, status, rating) VALUES ($1, $2, 'read', $3)
       ON CONFLICT (user_id, work_id) DO UPDATE SET status = 'read', rating = EXCLUDED.rating`,
      [user, work, half],
    );
    await q(`INSERT INTO social.activity (actor_id, verb, work_id, object_id, created_at) VALUES ($1, 'reviewed', $2, $3, $4)`, [user, work, log, at]);
    made++;
  }
  return made;
}
