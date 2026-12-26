"use client";

import {
  Activity, Award, BadgeCheck, BookHeart, BookOpenText, Building2, CalendarDays, ChartColumn, ChartPie, Compass, Drama, Gamepad2, Headphones,
  Highlighter, Library, MapPin, MessagesSquare, Newspaper, NotebookPen, PenTool, ScanBarcode, Search, Settings, ShieldCheck,
  Feather, PenLine, SlidersHorizontal, Store, Target, UsersRound,
} from "lucide-react";
import Link from "next/link";
import { LangToggle, useT } from "@/components/i18n";
import { useMe } from "@/components/me-store";
import { useMyPublishers } from "@/components/studio/my-publishers";
import { publisherHref } from "@/lib/links";
import { PageTitle } from "@/components/ui";

type Item = { href: string; en: string; bn: string; icon: typeof Search };
type Group = { en: string; bn: string; items: Item[] };

// Grouped as in docs/10-information-architecture.md §4, most used first.
const groups: Group[] = [
  {
    en: "Find",
    bn: "খুঁজুন",
    items: [
      { href: "/discover", en: "Discover", bn: "আবিষ্কার", icon: Compass },
      { href: "/search", en: "Search", bn: "খুঁজুন", icon: Search },
      { href: "/browse", en: "Browse", bn: "ব্রাউজ", icon: SlidersHorizontal },
      { href: "/scan", en: "Scan", bn: "স্ক্যান", icon: ScanBarcode },
      { href: "/authors", en: "Authors", bn: "লেখক", icon: BadgeCheck },
      { href: "/publishers", en: "Publishers", bn: "প্রকাশক", icon: Store },
    ],
  },
  {
    en: "My reading",
    bn: "আমার পড়া",
    items: [
      { href: "/library", en: "Library", bn: "লাইব্রেরি", icon: Library },
      { href: "/diary", en: "Diary", bn: "ডায়েরি", icon: NotebookPen },
      { href: "/shelves", en: "Shelves", bn: "শেলফ", icon: BookHeart },
      { href: "/highlights", en: "Highlights", bn: "হাইলাইট", icon: Highlighter },
      { href: "/goals", en: "Goals", bn: "লক্ষ্য", icon: Target },
      { href: "/stats", en: "Stats", bn: "পরিসংখ্যান", icon: ChartPie },
    ],
  },
  {
    en: "Community",
    bn: "কমিউনিটি",
    items: [
      { href: "/community", en: "Activity", bn: "অ্যাক্টিভিটি", icon: Activity },
      { href: "/reviews", en: "Reviews", bn: "রিভিউ", icon: PenLine },
      { href: "/highlights/browse", en: "Readers' highlights", bn: "পাঠকদের হাইলাইট", icon: Highlighter },
      { href: "/pieces", en: "Pieces", bn: "রচনা", icon: Feather },
      { href: "/community?tab=readers", en: "Readers", bn: "পাঠক", icon: UsersRound },
      { href: "/community?tab=groups", en: "Groups", bn: "গ্রুপ", icon: MessagesSquare },
      { href: "/polls", en: "Polls", bn: "পোল", icon: ChartColumn },
    ],
  },
  {
    en: "Listen & play",
    bn: "শুনুন ও খেলুন",
    items: [
      { href: "/audio", en: "Audiobooks", bn: "অডিওবুক", icon: Headphones },
      { href: "/classics", en: "Illustrated Classics", bn: "চিত্রকথা", icon: BookOpenText },
      { href: "/quiz", en: "Daily quiz", bn: "আজকের কুইজ", icon: Gamepad2 },
      { href: "/characters", en: "Characters", bn: "চরিত্র", icon: Drama },
      { href: "/achievements", en: "Achievements", bn: "অর্জন", icon: Award },
    ],
  },
  {
    en: "Events & reading",
    bn: "ইভেন্ট ও পাঠ",
    items: [
      { href: "/events", en: "Events", bn: "ইভেন্ট", icon: CalendarDays },
      { href: "/boimela", en: "Boi Mela", bn: "বইমেলা", icon: MapPin },
      { href: "/magazine", en: "Magazine", bn: "সাময়িকী", icon: Newspaper },
    ],
  },
  {
    en: "Account",
    bn: "অ্যাকাউন্ট",
    items: [
      { href: "/studio", en: "Studio", bn: "স্টুডিও", icon: PenTool },
      { href: "/settings", en: "Settings", bn: "সেটিংস", icon: Settings },
    ],
  },
];

const staffItem: Item = { href: "/staff", en: "Staff", bn: "স্টাফ", icon: ShieldCheck };

export default function More() {
  const t = useT();
  const staff = useMe()?.staff;
  const mine: Item[] = useMyPublishers().map((p) => ({ href: `${publisherHref(p.slug ?? p.id)}?tab=manage`, en: p.name, bn: p.name, icon: Building2 }));
  const shown = mine.length ? groups.toSpliced(-1, 0, { en: "My publishers", bn: "আমার প্রকাশনী", items: mine }) : groups;
  return (
    <>
      <PageTitle action={<LangToggle />}>{t("More", "আরও")}</PageTitle>
      <div className="flex flex-col gap-8">
        {shown.map((g) => (
          <section key={g.en} aria-labelledby={`more-${g.en}`}>
            <h2 id={`more-${g.en}`} className="mb-3 font-display text-sm font-semibold uppercase tracking-wide text-ink-soft">
              {t(g.en, g.bn)}
            </h2>
            <ul className="stagger grid grid-cols-4 gap-3 sm:grid-cols-6">
              {(staff && g.en === "Account" ? [...g.items, staffItem] : g.items).map(({ href, en, bn, icon: Icon }) => (
                <li key={href}>
                  <Link href={href} className="group flex flex-col items-center gap-1.5 rounded-2xl text-center text-xs">
                    <span className="grid size-14 place-items-center rounded-2xl border border-line bg-surface text-forest shadow-xs transition group-hover:-translate-y-0.5 group-hover:border-forest/40 group-hover:shadow-md group-active:translate-y-0">
                      <Icon size={22} aria-hidden />
                    </span>
                    <span className="break-words group-hover:text-forest">{t(en, bn)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
