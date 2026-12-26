"use client";

// Share a shelf (D-079): a picture (shelf-image.ts), or the link, whose preview picture comes from
// /api/shelves/[id]/preview.

import { useT } from "@/components/i18n";
import { PictureShare } from "@/components/picture-share";
import type { CoverShelf } from "./shelf-cover";
import { makeShelfImage } from "./shelf-image";

export function ShelfShare({ shelf, open, onClose }: { shelf: CoverShelf & { id: string; owner: string; isPublic: boolean }; open: boolean; onClose: () => void }) {
  const t = useT();
  return (
    <PictureShare
      open={open}
      onClose={onClose}
      title={t("Share shelves", "শেলফ শেয়ার")}
      alt={t(`Picture of the shelf ${shelf.name}`, `${shelf.name} শেলফের ছবি`)}
      file="boi-o-shelf"
      draw={(format, lang) => makeShelfImage(shelf, format, lang)}
      link={shelf.isPublic ? { path: `/shelf/${shelf.id}`, text: shelf.name } : undefined}
    />
  );
}
