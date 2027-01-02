"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { CatalogCover } from "@/components/catalog/catalog-cover";
import type { CoverOf } from "@/components/catalog/cover-sides";
import { useT } from "@/components/i18n";
import { OnceOpened } from "@/components/once-opened";

const popup = () => import("@/components/catalog/cover-popup");
const LazyPopup = dynamic(() => import("@/components/catalog/cover-popup").then((m) => m.CoverPopup), { ssr: false });

/** The cover at the head of a book page: a tap shows it larger, with its back and in 3D. */
export function CoverButton({ cover, name, size }: { cover: CoverOf; /** The book's title, over the popup. */ name: string; size: "md" | "lg" }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const ready = () => void popup().catch(() => {});
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={t("See the cover", "প্রচ্ছদ দেখুন")}
        onPointerEnter={ready}
        onFocus={ready}
        onClick={() => setOpen(true)}
        className="block shrink-0 rounded-md text-left transition hover:brightness-105 motion-safe:active:scale-[.97]"
      >
        <CatalogCover id={cover.id} title={cover.title} author={cover.author} url={cover.url} size={size} />
      </button>
      <OnceOpened open={open}>
        <LazyPopup open={open} onClose={() => setOpen(false)} name={name} cover={cover} />
      </OnceOpened>
    </>
  );
}
