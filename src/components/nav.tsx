"use client";

import {
  BookMarked,
  CalendarDays,
  Compass,
  House,
  LayoutGrid,
  MapPin,
  PenLine,
  Search,
  Settings,
  ShoppingBag,
  UserRound,
  UsersRound,
  WifiOff,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { buttonClass } from "@/components/ui";

// Bottom bar (mobile) keeps 5 slots; the side bar (desktop) has room for more.
const tabs = [
  { href: "/", label: "Home", icon: House },
  { href: "/discover", label: "Discover", icon: Compass },
  { href: "/library", label: "Library", icon: BookMarked },
  { href: "/profile", label: "Profile", icon: UserRound },
  { href: "/more", label: "More", icon: LayoutGrid },
];
const sideTabs = [
  ...tabs.slice(0, 3),
  { href: "/community", label: "Community", icon: UsersRound },
  ...tabs.slice(3),
];

// Sub-sections highlight the tab they belong to (e.g. /diary → Library).
const owner: Record<string, string> = {
  "/search": "/discover", "/browse": "/discover", "/moods": "/discover", "/scan": "/discover",
  "/book": "/discover", "/author": "/discover",
  "/diary": "/library", "/goals": "/library", "/stats": "/library", "/shelves": "/library", "/quote": "/library",
  "/clubs": "/community", "/u": "/community",
  "/settings": "/profile",
};

function activeTab(path: string, list: { href: string }[]) {
  if (path === "/") return "/";
  const root = `/${path.split("/")[1]}`;
  const own = list.find((t) => t.href !== "/" && root === t.href);
  if (own) return own.href;
  const mapped = owner[root];
  if (mapped && list.some((t) => t.href === mapped)) return mapped;
  // Everything else lives under More.
  return list.some((t) => t.href === "/more") ? "/more" : "";
}

export function BottomNav() {
  const path = usePathname();
  const current = activeTab(path, tabs);
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md backdrop-saturate-150 lg:hidden"
    >
      <ul className="mx-auto grid max-w-lg grid-cols-5">
        {tabs.map(({ href, label, icon: Icon }) => {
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
                <span
                  className={`grid h-8 w-14 place-items-center rounded-full transition-colors duration-200 ${
                    active ? "bg-forest-soft" : ""
                  }`}
                >
                  <Icon size={22} strokeWidth={active ? 2.25 : 1.75} className={active ? "pop" : ""} key={String(active)} aria-hidden />
                </span>
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function SideNav() {
  const path = usePathname();
  const current = activeTab(path, sideTabs);
  const link = (active: boolean) =>
    `flex h-11 items-center gap-3 rounded-full px-4 transition-colors ${
      active ? "bg-forest-soft font-semibold text-forest" : "text-ink-soft hover:bg-surface-2 hover:text-ink"
    }`;
  return (
    <nav aria-label="Main" className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col gap-1 px-4 py-6 lg:flex">
      <Link href="/" className="mb-6 px-4 font-serif text-3xl tracking-tight text-forest">
        Boi-O
      </Link>
      {sideTabs.map(({ href, label, icon: Icon }) => {
        const active = current === href;
        return (
          <Link key={href} href={href} aria-current={active ? "page" : undefined} className={link(active)}>
            <Icon size={20} strokeWidth={active ? 2.25 : 1.75} aria-hidden />
            {label}
          </Link>
        );
      })}
      <Link href="/compose" className={buttonClass("primary", "lg", "mt-4 w-full")}>
        <PenLine size={18} aria-hidden /> New post
      </Link>
      <div className="mt-auto">
        <Link href="/settings" aria-current={path.startsWith("/settings") ? "page" : undefined} className={link(path.startsWith("/settings"))}>
          <Settings size={20} strokeWidth={1.75} aria-hidden />
          Settings
        </Link>
      </div>
    </nav>
  );
}

const shortcuts = [
  { href: "/boimela", label: "Boi Mela 2027", icon: MapPin },
  { href: "/events", label: "Events", icon: CalendarDays },
  { href: "/clubs", label: "Book clubs", icon: UsersRound },
  { href: "/market", label: "Marketplace", icon: ShoppingBag },
];

/** Wide screens only: search plus shortcuts, so the right side isn't empty. */
export function RightRail() {
  const router = useRouter();
  const path = usePathname();
  const [q, setQ] = useState("");
  return (
    <aside aria-label="Shortcuts" className="sticky top-0 hidden h-dvh w-72 shrink-0 flex-col gap-6 px-6 py-6 xl:flex">
      {path !== "/search" && (
        <form
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            router.push(q.trim() ? `/search?q=${encodeURIComponent(q.trim())}` : "/search");
          }}
        >
          <label htmlFor="rail-search" className="sr-only">
            Search books and authors
          </label>
          <div className="relative">
            <Search size={18} aria-hidden className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft" />
            <input
              id="rail-search"
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search Boi-O"
              className="h-11 w-full rounded-full border border-line bg-surface pl-11 pr-4 text-sm shadow-xs outline-none placeholder:text-ink-soft hover:border-line-strong"
            />
          </div>
        </form>
      )}
      <section aria-labelledby="rail-explore" className="rounded-2xl border border-line bg-surface p-2 shadow-xs">
        <h2 id="rail-explore" className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wider text-ink-soft">
          Explore
        </h2>
        <ul>
          {shortcuts.map(({ href, label, icon: Icon }) => (
            <li key={href}>
              <Link
                href={href}
                aria-current={path.startsWith(href) ? "page" : undefined}
                className="flex h-11 items-center gap-3 rounded-xl px-3 text-sm hover:bg-surface-2 aria-[current=page]:font-semibold aria-[current=page]:text-forest"
              >
                <span className="grid size-8 place-items-center rounded-lg bg-forest-soft text-forest">
                  <Icon size={16} aria-hidden />
                </span>
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <p className="px-3 text-xs text-ink-soft">Boi-O · Bangla &amp; English books</p>
    </aside>
  );
}

/** Thin banner while the browser reports no connection. */
export function OfflineBanner() {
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
      <WifiOff size={16} aria-hidden /> You’re offline. Changes save on this device.
    </div>
  );
}
