"use client";

// "Staff picks": the first section of a publisher page (D-027). Seeded per publisher; a pick
// list saved from Studio (this device) replaces the seed.

import { Award } from "lucide-react";
import { useEffect, useState } from "react";
import { WorkTile } from "@/components/catalog/parts";
import { useT } from "@/components/i18n";
import { Rail } from "@/components/ui";
import { type PickedWork, STAFF_PICKS_KEY } from "@/lib/mock/staff-picks";
import type { WorkHit } from "@/server/catalog/db";

export type PickHit = WorkHit & { note?: [string, string] };

const asHit = (p: PickedWork): PickHit => ({
  work_id: p.work_id,
  title: p.title,
  title_rom: null,
  authors: p.authors,
  year: null,
  lang: null,
  publisher_bn: null,
  publisher_en: null,
  edition_count: 1,
  cover_url: p.cover_url,
  slug: p.slug,
});

export function StaffPicks({ publisherId, seed }: { publisherId: string; seed: PickHit[] }) {
  const t = useT();
  const [picks, setPicks] = useState(seed);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STAFF_PICKS_KEY) ?? "{}")[publisherId] as PickedWork[] | undefined;
      if (saved) setPicks(saved.map(asHit));
    } catch {}
  }, [publisherId]);
  if (picks.length === 0) return null;
  return (
    <section aria-labelledby="h-picks" className="mt-6">
      <h2 id="h-picks" className="mb-3 flex items-center gap-2 font-display text-lg font-bold">
        <Award size={18} className="text-gold" aria-hidden /> {t("Staff picks", "প্রকাশকের বাছাই")}
      </h2>
      <Rail className="gap-4 pb-2 pt-1" label={t("Staff picks", "প্রকাশকের বাছাই")}>
        {picks.map((h) => (
          <li key={h.work_id} className="w-28 shrink-0">
            <WorkTile h={h} />
            {h.note && <p className="mt-1 line-clamp-2 text-2xs font-medium text-forest">{t(...h.note)}</p>}
          </li>
        ))}
      </Rail>
    </section>
  );
}
