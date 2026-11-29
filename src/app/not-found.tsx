"use client";

import { BookX } from "lucide-react";
import Link from "next/link";
import { buttonClass } from "@/components/button-class";
import { useNum, useT } from "@/components/i18n";

export default function NotFound() {
  const t = useT();
  const n = useNum();
  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center gap-4 px-6 text-center">
      <span className="grid size-16 place-items-center rounded-full bg-forest-soft text-forest">
        <BookX size={30} strokeWidth={1.75} aria-hidden />
      </span>
      <p className="font-serif text-5xl text-forest">{n(404)}</p>
      <h1 className="text-xl font-semibold">{t("This page isn’t on our shelves", "এই পেজটি আমাদের শেলফে নেই")}</h1>
      <p className="text-sm text-ink-soft">{t("The link may be old, or the book was moved.", "লিংকটি পুরোনো হতে পারে, বা বইটি সরানো হয়েছে।")}</p>
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        <Link href="/" className={buttonClass("primary")}>
          {t("Go home", "হোমে যান")}
        </Link>
        <Link href="/search" className={buttonClass("outline")}>
          {t("Search", "খুঁজুন")}
        </Link>
      </div>
    </main>
  );
}
