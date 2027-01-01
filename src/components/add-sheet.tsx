"use client";

// The + button's opener, in every page's first load; the sheet itself (add-sheet-body.tsx) is fetched
// when a pointer or the keyboard reaches the + button, or for a signed-in reader once the page is idle. Anywhere can open it with openAdd(tab, bookId).

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { guestMay } from "@/components/guest-gate";
import { useLibrary } from "@/components/library-store";
import { useMe } from "@/components/me-store";

export type AddTab = "update" | "review" | "highlight";
const isTab = (v: string | null): v is AddTab => v === "update" || v === "review" || v === "highlight";
export const ADD_TAB_KEY = "boio-add-tab";
const EVENT = "boio:add";
const load = () => import("@/components/add-sheet-body");
const Body = dynamic(() => load().then((m) => m.AddSheetBody), { ssr: false });

/** Fetch the sheet ahead of a likely tap. */
export const readyAdd = () => void load().catch(() => {});

/** Open the + sheet from anywhere (e.g. Home's Continue card). */
export function openAdd(tab?: AddTab, bookId?: string) {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { tab, bookId } }));
}

/** Mounted once (in the nav). */
export function AddSheet() {
  const { library } = useLibrary();
  const signedIn = !!useMe();
  const [open, setOpen] = useState(false);
  const [asked, setAsked] = useState<{ tab: AddTab; bookId?: string; session: number } | null>(null);

  useEffect(() => {
    // A guest is asked to sign in before the sheet opens, so most never need it; nor on a data saver.
    if (!signedIn || (navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
    const id = setTimeout(readyAdd, 4000);
    return () => clearTimeout(id);
  }, [signedIn]);
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ tab?: AddTab; bookId?: string }>).detail ?? {};
      // Signed out: ask before the sheet opens, so nothing typed is lost (D-060).
      if (!guestMay("mine", () => openAdd(d.tab, d.bookId))) return;
      let next = d.tab;
      if (!next) {
        try {
          const last = localStorage.getItem(ADD_TAB_KEY);
          if (isTab(last)) next = last;
        } catch {}
      }
      next ??= Object.values(library).some((x) => x.shelf === "reading") ? "update" : "review";
      setAsked((a) => ({ tab: next, bookId: d.bookId, session: (a?.session ?? 0) + 1 }));
      setOpen(true);
    };
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, [library]);

  return asked && <Body open={open} start={asked} onClose={() => setOpen(false)} />;
}
