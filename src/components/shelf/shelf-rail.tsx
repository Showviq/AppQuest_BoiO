"use client";

import { RailHead, ShelfTile } from "@/components/home/parts";
import { useT } from "@/components/i18n";
import { shelvesOf, useItems } from "@/components/social/use-items";
import { Rail } from "@/components/ui";

/** A titled row of public shelves from one of the shelf lists; nothing at all when there are none. */
export function ShelfRail({ url, id, title, href, className = "" }: { url: string; id: string; title: string; href?: string; className?: string }) {
  const t = useT();
  const shelves = shelvesOf(useItems(url).items);
  if (!shelves.length) return null;
  return (
    <section aria-labelledby={id} className={className}>
      <RailHead id={id} title={title} href={href} more={t("See all", "সব দেখুন")} />
      <Rail className="gap-3 pb-2 pt-1">
        {shelves.map((s) => (
          <li key={s.id} className="w-44 shrink-0">
            <ShelfTile shelf={s} href={`/shelf/${s.id}`} />
          </li>
        ))}
      </Rail>
    </section>
  );
}
