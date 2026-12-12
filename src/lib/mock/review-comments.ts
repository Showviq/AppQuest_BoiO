import type { Comment } from "@/lib/mock/social";

/** Sample threads on sample reviews (review id → comments): shown signed out, and seeded for the demo readers. */
export const reviewComments: Record<string, Comment[]> = {
  l1: [
    { id: "rc1", user: "Tanvir", handle: "tanvir", text: "দুর্গার অংশটা আমিও ভুলতে পারি না।", ago: "1h", replies: [
      { id: "rc1r1", user: "Nusrat", handle: "nusrat.reads", text: "কাশবনের দৃশ্যটা!", ago: "45m" },
    ] },
    { id: "rc2", user: "Ayesha", handle: "ayesha_k", text: "Film or book first?", ago: "30m" },
  ],
  l4: [{ id: "rc3", user: "Imran", handle: "imran.h", text: "Animal Farm next?", ago: "20h" }],
  r2: [
    { id: "rc4", user: "Nusrat", handle: "nusrat.reads", text: "A mood! ঠিক বলেছ।", ago: "2mo" },
    { id: "rc5", user: "Sadia", handle: "sadia.islam", text: "মিসির আলি না হিমু? চিরকালের প্রশ্ন।", ago: "2mo", replies: [
      { id: "rc5r1", user: "Rafi", handle: "rafi.bd", text: "হিমু, সবসময়।", ago: "2mo" },
    ] },
  ],
  "c-himu-1": [{ id: "rc6", user: "Anika", handle: "anika.r", text: "হলুদ পাঞ্জাবি কিনে ফেলো 😄", ago: "6d" }],
};
