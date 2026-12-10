// Publisher Staff picks (D-027): titles a publisher chooses, shown first on its page.
// Demo seed for the three mapped (claimed) publishers, keyed by catalog publisher id; every
// work is one the publisher actually publishes. Studio edits are kept on the device
// (STAFF_PICKS_KEY) until partner.staff_pick exists (db/schema/app-v0-draft.sql).

import { MOCK_PUBLISHERS } from "@/lib/mock/catalog-map";

export type StaffPick = { workId: string; note?: [string, string] };
export const STAFF_PICKS_MAX = 12;
/** localStorage: Record<publisherId, PickedWork[]> written by Studio, overrides the seed. */
export const STAFF_PICKS_KEY = "boio-staff-picks-v1";
/** What Studio stores per pick: enough to draw the tile without the catalog. */
export type PickedWork = { work_id: string; title: string; authors: string | null; cover_url: string | null; slug: string | null };

export const staffPicks: Record<string, StaffPick[]> = {
  [MOCK_PUBLISHERS.onnoprokash.id]: [
    { workId: "d780a71c-90de-45e5-8d77-9f447efe0b10", note: ["Our bestseller this season", "এই মৌসুমের সেরা বিক্রি"] },
    { workId: "2c97929e-e0da-4174-a4a3-fb7ec678bddf", note: ["A 1971 classic", "একাত্তরের ক্লাসিক"] },
    { workId: "13cc4b5f-0cc8-4e35-a0a4-1ffb854219ce" },
    { workId: "4e6cbb02-5ece-4725-86bc-087caf79509f" },
    { workId: "9bd720cf-becf-4336-a6df-2b35af9fc1ae" },
  ],
  [MOCK_PUBLISHERS.prothoma.id]: [
    { workId: "4563f471-2f49-4c1e-b968-3d83e91cf6e3", note: ["Editor's choice", "সম্পাদকের পছন্দ"] },
    { workId: "3be0cccd-b57d-4c5b-abe0-22cf45131b28" },
    { workId: "09c5ae1f-bd22-4f24-b44b-63c961896753" },
    { workId: "6072e721-a8c0-4407-841f-d1bf6bb852c5" },
    { workId: "1faf5097-cdf9-4f71-886f-613fa4e71749" },
  ],
  [MOCK_PUBLISHERS.batighor.id]: [
    { workId: "317f68ee-5bec-4b34-95e8-931e0555998d", note: ["New hardcover edition", "নতুন হার্ডকভার সংস্করণ"] },
    { workId: "1f4cbcef-042b-442b-8688-2132b400960f" },
    { workId: "0d89def3-4b23-4340-b1c0-eff2daebab4b" },
    { workId: "9953f7ca-a7aa-442b-ae19-81ca64b0acc6" },
    { workId: "26b97183-6108-4ce9-a8a1-1dae6a2ef6d0" },
  ],
};

export const picksFor = (publisherId: string) => staffPicks[publisherId] ?? [];
