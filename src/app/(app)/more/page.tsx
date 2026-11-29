"use client";

import {
  Activity, Award, BadgeCheck, BookHeart, BookOpenText, CalendarDays, ChartPie, Compass, Drama, Gamepad2, Headphones,
  BookOpenCheck, Library, MapPin, MessagesSquare, Newspaper, NotebookPen, Quote, ScanBarcode, Search, Settings, ShoppingBag, SlidersHorizontal,
  Sparkles, Store, Target, Trophy, UsersRound,
} from "lucide-react";
import Link from "next/link";
import { LangToggle, useT } from "@/components/i18n";
import { PageTitle } from "@/components/ui";

type Item = { href: string; en: string; bn: string; icon: typeof Search };
type Group = { en: string; bn: string; items: Item[] };

const groups: Group[] = [
  {
    en: "Find",
    bn: "খুঁজুন",
    items: [
      { href: "/discover", en: "Discover", bn: "আবিষ্কার", icon: Compass },
      { href: "/search", en: "Search", bn: "খুঁজুন", icon: Search },
      { href: "/browse", en: "Browse", bn: "ব্রাউজ", icon: SlidersHorizontal },
      { href: "/moods", en: "Moods", bn: "মুড", icon: Sparkles },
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
      { href: "/goals", en: "Goals", bn: "লক্ষ্য", icon: Target },
      { href: "/stats", en: "Stats", bn: "পরিসংখ্যান", icon: ChartPie },
      { href: "/quote", en: "Quote card", bn: "উদ্ধৃতি কার্ড", icon: Quote },
      { href: "/activity", en: "Activity", bn: "অ্যাক্টিভিটি", icon: Activity },
    ],
  },
  {
    en: "Community",
    bn: "কমিউনিটি",
    items: [
      { href: "/community#readers", en: "Readers", bn: "পাঠক", icon: UsersRound },
      { href: "/community#groups", en: "Groups", bn: "গ্রুপ", icon: MessagesSquare },
      { href: "/community#clubs", en: "Book clubs", bn: "বুক ক্লাব", icon: BookOpenCheck },
    ],
  },
  {
    en: "Marketplace",
    bn: "মার্কেটপ্লেস",
    items: [{ href: "/market", en: "Buy & sell", bn: "কেনাবেচা", icon: ShoppingBag }],
  },
  {
    en: "Listen & play",
    bn: "শুনুন ও খেলুন",
    items: [
      { href: "/audio", en: "Audiobooks", bn: "অডিওবুক", icon: Headphones },
      { href: "/story/himu", en: "Stories", bn: "গল্প", icon: BookOpenText },
      { href: "/characters", en: "Characters", bn: "চরিত্র", icon: Drama },
      { href: "/quiz", en: "Quizzes", bn: "কুইজ", icon: Gamepad2 },
      { href: "/achievements", en: "Achievements", bn: "অর্জন", icon: Award },
      { href: "/leaderboard", en: "Leaderboard", bn: "লিডারবোর্ড", icon: Trophy },
    ],
  },
  {
    en: "Events & more",
    bn: "ইভেন্ট ও আরও",
    items: [
      { href: "/events", en: "Events", bn: "ইভেন্ট", icon: CalendarDays },
      { href: "/boimela", en: "Boi Mela", bn: "বইমেলা", icon: MapPin },
      { href: "/magazine", en: "Magazine", bn: "ম্যাগাজিন", icon: Newspaper },
      { href: "/settings", en: "Settings", bn: "সেটিংস", icon: Settings },
    ],
  },
];

export default function More() {
  const t = useT();
  return (
    <>
      <PageTitle action={<LangToggle />}>{t("More", "আরও")}</PageTitle>
      <div className="flex flex-col gap-8">
        {groups.map((g) => (
          <section key={g.en} aria-labelledby={`more-${g.en}`}>
            <h2 id={`more-${g.en}`} className="mb-3 font-display text-sm font-semibold uppercase tracking-wide text-ink-soft">
              {t(g.en, g.bn)}
            </h2>
            <ul className="stagger grid grid-cols-4 gap-3 sm:grid-cols-6">
              {g.items.map(({ href, en, bn, icon: Icon }) => (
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
