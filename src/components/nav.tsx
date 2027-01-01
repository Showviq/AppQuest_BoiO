"use client";

import {
  BookMarked,
  CalendarDays,
  Compass,
  House,
  LayoutGrid,
  MapPin,
  MessagesSquare,
  Plus,
  Search,
  Settings,
  UserRound,
  UsersRound,
  WifiOff,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LangToggle, useT } from "@/components/i18n";
import { StitchLine } from "@/components/kantha/motifs";
import { Logo } from "@/components/logo";
import { AddSheet, openAdd, readyAdd } from "@/components/add-sheet";
import { RailAd, RailShortcuts } from "@/components/home/home-rail";
import { YearInBooksCard } from "@/components/home/year-card";
import { useMyAvatar } from "@/components/me-store";
import { SuggestedReaders } from "@/components/social/suggested-readers";
import { useRailShown } from "@/components/use-rail-shown";
import type { Fair } from "@/lib/mock/events";

type Tab = { href: string; en: string; bn: string; icon: typeof House };

/** The Me / Profile tab shows my picture once I have one. */
function TabIcon({ href, icon: Icon, size, active, src }: { href: string; icon: typeof House; size: number; active: boolean; src?: string }) {
  if (href === "/profile" && src)
    return (
      // eslint-disable-next-line @next/next/no-img-element -- small, resized on upload
      <img src={src} alt="" aria-hidden className={`rounded-full object-cover ${active ? "ring-2 ring-forest" : ""}`} style={{ width: size + 2, height: size + 2 }} />
    );
  return <Icon size={size} strokeWidth={active ? 2.25 : 1.75} className={active && size > 20 ? "pop" : ""} key={String(active)} aria-hidden />;
}

// Mobile: Home · Discover · (+ Add) · Community · Me (D-059). The FAB sits in the middle; More is
// the grid button on Home's header and a row on Me.
const mobileLeft: Tab[] = [
  { href: "/", en: "Home", bn: "হোম", icon: House },
  { href: "/discover", en: "Discover", bn: "আবিষ্কার", icon: Compass },
];
const mobileRight: Tab[] = [
  { href: "/community", en: "Community", bn: "কমিউনিটি", icon: UsersRound },
  { href: "/profile", en: "Me", bn: "আমি", icon: UserRound },
];
const mobileTabs = [...mobileLeft, ...mobileRight];

const sideTabs: Tab[] = [
  { href: "/", en: "Home", bn: "হোম", icon: House },
  { href: "/discover", en: "Discover", bn: "আবিষ্কার", icon: Compass },
  { href: "/community", en: "Community", bn: "কমিউনিটি", icon: UsersRound },
  { href: "/library", en: "Library", bn: "লাইব্রেরি", icon: BookMarked },
  { href: "/profile", en: "Profile", bn: "প্রোফাইল", icon: UserRound },
  { href: "/more", en: "More", bn: "আরও", icon: LayoutGrid },
];

// Sub-sections highlight the tab they belong to (e.g. /diary → Me on mobile, Library on desktop; /goals → Profile).
const discovery = ["/search", "/discover", "/browse", "/scan", "/book", "/topic", "/author", "/authors", "/publisher", "/publishers", "/shelf"];
const social = ["/activity", "/u", "/thread", "/reviews", "/review", "/pieces", "/community-highlights"];
const mine = ["/library", "/diary", "/shelves", "/stats", "/goals", "/highlights"];

const mobileOwner: Record<string, string> = Object.fromEntries([
  ...discovery.map((r) => [r, "/discover"]),
  ...social.map((r) => [r, "/community"]),
  ...mine.map((r) => [r, "/profile"]),
]);
const sideOwner: Record<string, string> = Object.fromEntries([
  ...discovery.map((r) => [r, "/discover"]),
  ...social.map((r) => [r, "/community"]),
  ...mine.map((r) => [r, r === "/goals" || r === "/stats" ? "/profile" : "/library"]),
]);

function activeTab(path: string, list: { href: string }[], owner: Record<string, string>) {
  if (path === "/") return "/";
  // Readers' highlights and a highlight's page are Community; only /highlights (mine) and the card are Library.
  // Everyone's shelves are Discover, mine are Library.
  const root = /^\/highlights\/(?!card$)/.test(path) ? "/community-highlights" : path === "/shelves/explore" ? "/shelf" : `/${path.split("/")[1]}`;
  const own = list.find((t) => t.href !== "/" && root === t.href);
  if (own) return own.href;
  const mapped = owner[root];
  if (mapped && list.some((t) => t.href === mapped)) return mapped;
  if (root === "/settings") return list === mobileTabs ? "/profile" : "";
  // Everything else lives under More.
  return "/more";
}

export function BottomNav() {
  const t = useT();
  const path = usePathname();
  const current = activeTab(path, mobileTabs, mobileOwner);
  const avatar = useMyAvatar();

  const item = ({ href, en, bn, icon }: Tab) => {
    const active = current === href;
    return (
      <li key={href}>
        <Link
          href={href}
          aria-current={active ? "page" : undefined}
          className={`flex h-16 flex-col items-center justify-center gap-1 text-2xs ${
            active ? "font-semibold text-forest" : "text-ink-soft hover:text-ink"
          }`}
        >
          <span className={`grid h-8 w-14 place-items-center rounded-full transition-colors duration-200 ${active ? "bg-forest-soft" : ""}`}>
            <TabIcon href={href} icon={icon} size={22} active={active} src={avatar} />
          </span>
          {t(en, bn)}
        </Link>
      </li>
    );
  };

  return (
    <>
      <nav
        aria-label={t("Main", "প্রধান")}
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md backdrop-saturate-150 lg:hidden"
      >
        <StitchLine className="absolute inset-x-0 top-0 text-forest opacity-35" />
        <ul className="mx-auto grid max-w-lg grid-cols-5">
          {mobileLeft.map(item)}
          <li className="flex justify-center">
            <button
              type="button"
              onPointerEnter={readyAdd}
              onFocus={readyAdd}
              onClick={() => openAdd()}
              aria-label={t("Add update, review or highlight", "আপডেট, রিভিউ বা হাইলাইট যোগ")}
              title={t("Add", "যোগ করুন")}
              className="-mt-6 grid size-14 place-items-center rounded-full bg-lime text-on-lime shadow-lg ring-[5px] ring-bg transition hover:brightness-105 active:scale-95"
            >
              <Plus size={26} strokeWidth={2.6} aria-hidden />
            </button>
          </li>
          {mobileRight.map(item)}
        </ul>
      </nav>
      <AddSheet />
    </>
  );
}

export function SideNav() {
  const t = useT();
  const path = usePathname();
  const current = activeTab(path, sideTabs, sideOwner);
  const avatar = useMyAvatar();
  const link = (active: boolean) =>
    `flex h-11 items-center gap-3 rounded-full px-4 transition-colors ${
      active ? "bg-forest-soft font-semibold text-forest" : "text-ink-soft hover:bg-surface-2 hover:text-ink"
    }`;
  return (
    <nav aria-label={t("Main", "প্রধান")} className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col gap-1 px-4 py-6 lg:flex">
      <Link href="/" className="mb-4 rounded-xl px-3" aria-label={t("Boi-O home", "বই-ও হোম")}>
        <Logo className="h-14" />
      </Link>
      {sideTabs.map(({ href, en, bn, icon }) => {
        const active = current === href;
        return (
          <Link key={href} href={href} aria-current={active ? "page" : undefined} className={link(active)}>
            <TabIcon href={href} icon={icon} size={20} active={active} src={avatar} />
            {t(en, bn)}
          </Link>
        );
      })}
      <button
        type="button"
        onPointerEnter={readyAdd}
        onFocus={readyAdd}
        onClick={() => openAdd()}
        className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-lime font-semibold text-on-lime shadow-sm transition hover:brightness-105 active:scale-[.98]"
      >
        <Plus size={18} strokeWidth={2.6} aria-hidden /> {t("Add", "যোগ করুন")}
      </button>
      {/* Special features (D-059): Year in Books while it runs (December and January). */}
      <div className="mt-6 empty:hidden">
        <YearInBooksCard compact />
      </div>
      <div className="mt-auto flex flex-col gap-3">
        <Link href="/settings" aria-current={path.startsWith("/settings") ? "page" : undefined} className={link(path.startsWith("/settings"))}>
          <Settings size={20} strokeWidth={1.75} aria-hidden />
          {t("Settings", "সেটিংস")}
        </Link>
        <LangToggle className="ml-4 self-start" />
      </div>
    </nav>
  );
}

/** Explore: the places Home's middle column only summarises (also ExploreRow on phones). */
export const exploreLinks = [
  { href: "/community?tab=groups", en: "Groups", bn: "গ্রুপ", icon: MessagesSquare },
  { href: "/events", en: "Events", bn: "ইভেন্ট", icon: CalendarDays },
];

/** Wide screens only, on every page: search, Explore, my groups, the ad slot (D-059) and readers to follow (D-111). */
export function RightRail() {
  const t = useT();
  const router = useRouter();
  const path = usePathname();
  const [q, setQ] = useState("");
  const shown = useRailShown();
  const [fair, setFair] = useState<Fair>();
  useEffect(() => {
    if (shown) void import("@/lib/mock/events").then((m) => setFair(m.fairsNow(14)[0]), () => {});
  }, [shown]);
  return (
    <aside aria-label={t("Shortcuts", "শর্টকাট")} className="no-scrollbar sticky top-0 hidden h-dvh w-72 shrink-0 flex-col gap-6 overflow-y-auto px-6 py-6 xl:flex">
      {path !== "/search" && (
        <form
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            router.push(q.trim() ? `/search?q=${encodeURIComponent(q.trim())}` : "/search");
          }}
        >
          <label htmlFor="rail-search" className="sr-only">
            {t("Search books, authors, shelves and readers", "বই, লেখক, শেলফ ও পাঠক খুঁজুন")}
          </label>
          <div className="relative">
            <Search size={18} aria-hidden className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft" />
            <input
              id="rail-search"
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t("Search Boi-O", "বই-ও তে খুঁজুন")}
              className="h-11 w-full rounded-full border border-line bg-surface pl-11 pr-4 text-sm shadow-xs outline-none placeholder:text-ink-soft hover:border-line-strong"
            />
          </div>
        </form>
      )}
      <section aria-labelledby="rail-explore" className="rounded-2xl border border-line bg-surface p-2 shadow-xs">
        <h2 id="rail-explore" className="px-3 pb-1 pt-2 font-display text-xs font-semibold uppercase tracking-wider text-ink-soft">
          {t("Explore", "ঘুরে দেখুন")}
        </h2>
        <ul>
          {/* A fair only while one runs or starts within 14 days (D-027). */}
          {/* A fair without its own page links to its sheet on /events; keys and highlight
              use the item's own id, so it never clashes with the Events shortcut. */}
          {[
            ...(fair ? [{ id: `fair:${fair.id}`, href: fair.href ?? `/events#fair-${encodeURIComponent(fair.id)}`, en: fair.name, bn: fair.nameBn, icon: MapPin }] : []),
            ...exploreLinks.map((s) => ({ ...s, id: s.href })),
          ].map(({ id, href, en, bn, icon: Icon }) => (
            <li key={id}>
              <Link
                href={href}
                aria-current={!href.includes("#") && !href.includes("?") && path.startsWith(href) ? "page" : undefined}
                className="flex h-11 items-center gap-3 rounded-xl px-3 text-sm hover:bg-surface-2 aria-[current=page]:font-semibold aria-[current=page]:text-forest"
              >
                <span className="grid size-8 place-items-center rounded-lg bg-forest-soft text-forest">
                  <Icon size={16} aria-hidden />
                </span>
                {t(en, bn)}
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <RailShortcuts />
      <RailAd />
      <SuggestedReaders />
      <p className="px-3 text-xs text-ink-soft">{t("Boi-O · Bangla & English books", "বই-ও · বাংলা ও ইংরেজি বই")}</p>
    </aside>
  );
}

/** Thin banner while the browser reports no connection. */
export function OfflineBanner() {
  const t = useT();
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  if (!offline) return null;
  return (
    <div role="status" className="sticky top-0 z-50 flex items-center justify-center gap-2 bg-ink px-4 py-2 text-sm text-bg">
      <WifiOff size={16} aria-hidden /> {t("You’re offline. Changes save on this device.", "আপনি অফলাইনে। পরিবর্তন এই ডিভাইসে সংরক্ষিত হবে।")}
    </div>
  );
}
