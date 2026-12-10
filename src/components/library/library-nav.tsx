"use client";

// Library = Books · Diary · Shelves · Highlights (D-027). One segment bar on each of those
// pages so the reader always sees where they are and can switch in one tap. Goals and
// Stats live under the Profile, not here.

import { BookHeart, BookMarked, Highlighter, NotebookPen } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useT } from "@/components/i18n";
import { cn } from "@/components/ui";

const items = [
  { href: "/library", en: "Books", bn: "বই", icon: BookMarked },
  { href: "/diary", en: "Diary", bn: "ডায়েরি", icon: NotebookPen },
  { href: "/shelves", en: "Shelves", bn: "শেলফ", icon: BookHeart },
  { href: "/highlights", en: "Highlights", bn: "হাইলাইট", icon: Highlighter },
] as const;

export function LibraryNav() {
  const t = useT();
  const path = usePathname();
  return (
    <nav aria-label={t("Library", "লাইব্রেরি")} className="mb-5">
      <ul className="grid grid-cols-4 gap-1 rounded-2xl border border-line bg-surface-2 p-1">
        {items.map(({ href, en, bn, icon: Icon }) => {
          const active = path === href || path.startsWith(`${href}/`);
          return (
            <li key={href} className="min-w-0">
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-12 flex-col items-center justify-center gap-0.5 rounded-xl text-xs font-medium transition-colors sm:h-11 sm:flex-row sm:gap-1.5 sm:text-sm",
                  active ? "bg-surface text-forest shadow-xs" : "text-ink-soft hover:text-ink"
                )}
              >
                <Icon size={17} aria-hidden />
                <span className="max-w-full truncate">{t(en, bn)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
