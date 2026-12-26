"use client";

// My profile, the "Me" tab (D-018, Letterboxd model): identity, stats,
// badges, Favourite 10, then Diary · Reviews · Highlights · Shelves · Pieces.
// Goals, Stats and the Library are one tap away (D-027).

import { Building2, ChartPie, ChevronRight, Crown, Eye, Flame, LayoutGrid, Library, Lock, PenLine, Pencil, Settings, ShieldCheck, Target } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useNum, useT } from "@/components/i18n";
import { Lotus } from "@/components/kantha/motifs";
import { useMe } from "@/components/me-store";
import { isFinish } from "@/lib/reading";
import { readingStreak, isRead, useLibrary } from "@/components/library-store";
import { BadgeRow } from "@/components/profile/badge-row";
import { OwnedSection } from "@/components/profile/bookshelf";
import { MetCharacters, TheirCharacters } from "@/components/characters/rows";
import { FavouriteTen } from "@/components/profile/favourite-ten";
import { type ProfileTab, ProfileTabs, readAt } from "@/components/profile/profile-tabs";
import { Sheet } from "@/components/sheet";
import { useMyPublishers } from "@/components/studio/my-publishers";
import { publisherHref } from "@/lib/links";
import { useSocial } from "@/components/social/social-store";
import { Accordion, Avatar, Badge, Button, DemoBadge, Skeleton, buttonClass } from "@/components/ui";
import { getPerson, useReaders } from "@/components/social/readers-store";

export default function Profile() {
  const t = useT();
  const num = useNum();
  const router = useRouter();
  const me = useMe();
  const [tab, setTab] = useState<ProfileTab>("diary");
  const [people, setPeople] = useState<"followers" | "following" | null>(null);
  const [proOpen, setProOpen] = useState(false);
  const { library, logs } = useLibrary();
  const publishers = useMyPublishers();
  const social = useSocial();

  useReaders(); // names in the followers / following lists
  const year = new Date().getFullYear();
  const read = Object.entries(library).filter(([, e]) => isRead(e));
  const thisYear = read.filter(([id, e]) => {
    const log = logs.find((l) => l.bookId === id && isFinish(l));
    return new Date(readAt(e, log)).getFullYear() === year;
  }).length;
  const following = Object.entries(social.follows)
    .filter(([, s]) => s === "following")
    .map(([h]) => h);
  const streak = readingStreak(library);
  const owned = Object.entries(library)
    .filter(([, e]) => e.owned)
    .sort(([, a], [, b]) => b.updated - a.updated)
    .map(([id]) => id);

  const stats = [
    { n: read.length, label: t("Read", "পড়েছি"), onClick: () => router.push("/library?tab=read") },
    { n: thisYear, label: t("This year", "এই বছর"), onClick: () => setTab("diary") },
    { n: social.followers.length, label: t("Followers", "ফলোয়ার"), onClick: () => setPeople("followers") },
    { n: following.length, label: t("Following", "ফলো করছি"), onClick: () => setPeople("following") },
  ];
  const peopleList = people === "followers" ? social.followers : following;

  if (me === undefined) {
    return (
      <div role="status" aria-label={t("Loading", "লোড হচ্ছে")} className="flex flex-col items-center gap-3 pt-14">
        <Skeleton className="size-26 rounded-full" />
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-4 w-24" />
        <Skeleton className="mt-4 h-16 w-full rounded-2xl" />
      </div>
    );
  }

  const name = me?.name ?? t("Reader", "পাঠক");

  return (
    <div className="relative isolate">
      <Lotus className="pointer-events-none absolute left-1/2 top-[-4.5rem] -z-10 size-72 -translate-x-1/2 text-forest opacity-10" />

      <div className="-mr-2 flex justify-end pt-2">
        <Link
          href="/u/me"
          aria-label={t("View public profile", "পাবলিক প্রোফাইল দেখুন")}
          title={t("View public profile", "পাবলিক প্রোফাইল দেখুন")}
          className="grid size-11 place-items-center rounded-full transition-colors hover:bg-surface-2"
        >
          <Eye size={22} aria-hidden />
        </Link>
        <Link
          href="/settings"
          aria-label={t("Settings", "সেটিংস")}
          title={t("Settings", "সেটিংস")}
          className="grid size-11 place-items-center rounded-full transition-colors hover:bg-surface-2"
        >
          <Settings size={22} aria-hidden />
        </Link>
        {/* More left the phone tab bar for Discover (D-059). */}
        <Link
          href="/more"
          aria-label={t("More", "আরও")}
          title={t("More", "আরও")}
          className="grid size-11 place-items-center rounded-full transition-colors hover:bg-surface-2 lg:hidden"
        >
          <LayoutGrid size={22} aria-hidden />
        </Link>
      </div>

      {me ? (
        <header className="flex flex-col items-center gap-2 text-center">
          <span className="grid size-26 place-items-center rounded-full border-2 border-dashed border-forest">
            {me.avatar ? (
              // eslint-disable-next-line @next/next/no-img-element -- small, resized on upload
              <img src={me.avatar} alt="" aria-hidden className="size-[5.6rem] rounded-full object-cover" />
            ) : (
              <span
                aria-hidden
                className="grid size-[5.6rem] place-items-center rounded-full bg-lime font-display text-4xl font-extrabold text-on-lime"
              >
                {name.charAt(0).toUpperCase()}
              </span>
            )}
          </span>
          <h1 className="break-words font-display text-2xl font-extrabold tracking-tight">{name}</h1>
          <p className="flex items-center gap-2 text-sm text-ink-soft">
            @{me.handle}
            {social.isPrivate && (
              <Badge className="h-5 px-2 font-medium text-ink">
                <Lock size={11} strokeWidth={2.6} aria-hidden /> {t("Private", "প্রাইভেট")}
              </Badge>
            )}
          </p>
          {!me.profileComplete && (
            <Link href="/join" className={buttonClass("primary", "sm")}>
              {t("Finish sign-up", "সাইন আপ শেষ করুন")}
            </Link>
          )}
          {me.bio && <p className="max-w-sm whitespace-pre-line break-words text-ink-soft">{me.bio}</p>}
          <Link href="/settings/profile" className={buttonClass("outline", "sm", "mt-1")}>
            <Pencil size={14} aria-hidden /> {t("Edit profile", "প্রোফাইল সম্পাদনা")}
          </Link>
        </header>
      ) : me === undefined ? (
        <div role="status" aria-label={t("Loading", "লোড হচ্ছে")} className="flex flex-col items-center gap-3">
          <Skeleton className="size-26 rounded-full" />
          <Skeleton className="h-7 w-40" />
          <Skeleton className="h-4 w-24" />
        </div>
      ) : (
        <div className="stitch rounded-2xl bg-forest p-6 text-on-forest shadow-sm">
          <h1 className="font-display text-2xl font-bold">{t("Save your reading", "আপনার পড়া সংরক্ষণ করুন")}</h1>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link
              href="/join"
              className="inline-flex min-h-11 items-center rounded-full bg-on-forest px-5 font-semibold text-forest shadow-sm transition hover:brightness-95"
            >
              {t("Join", "যোগ দিন")}
            </Link>
            <Link
              href="/login"
              className="inline-flex min-h-11 items-center rounded-full border border-on-forest/40 px-5 font-semibold transition-colors hover:border-on-forest hover:bg-on-forest/10"
            >
              {t("Sign in", "সাইন ইন")}
            </Link>
          </div>
        </div>
      )}

      <ul className="mt-6 grid grid-cols-4 rounded-2xl bg-surface px-1 py-3 shadow-xs">
        {stats.map((s) => (
          <li key={s.label} className="min-w-0">
            <button
              type="button"
              onClick={s.onClick}
              className="flex w-full flex-col items-center gap-0.5 rounded-xl py-1 transition-colors hover:bg-surface-2"
            >
              <span className="font-display text-xl font-extrabold tabular-nums">{num(s.n)}</span>
              <span className="max-w-full truncate text-xs text-ink-soft">{s.label}</span>
            </button>
          </li>
        ))}
      </ul>

      {/* Secondary: streak and reading tools, kept small. */}
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-sm">
        {streak > 0 && (
          <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-gold-soft px-3 font-medium text-gold">
            <Flame size={14} aria-hidden /> {num(streak)} {t("day streak", "দিনের ধারা")}
          </span>
        )}
        <Link href="/goals" className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink">
          <Target size={14} aria-hidden /> {t("Goals", "লক্ষ্য")}
        </Link>
        <Link href="/stats" className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink">
          <ChartPie size={14} aria-hidden /> {t("Stats", "পরিসংখ্যান")}
        </Link>
        <Link href="/library" className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink">
          <Library size={14} aria-hidden /> {t("Library", "লাইব্রেরি")}
        </Link>
      </div>

      <BadgeRow />

      <FavouriteTen />
      {me && <TheirCharacters handle={me.handle} />}
      <MetCharacters />

      <OwnedSection mine
        ids={owned}
        href="/library?tab=owned"
        empty={
          <p className="rounded-2xl border-[1.5px] border-dashed border-line-strong/50 px-4 py-5 text-center text-sm text-ink-soft">
            {t("Books you own show up here. Tap “I own a copy” on a book.", "আপনার কেনা বই এখানে থাকবে। বইয়ের পাতায় “আমার কপি আছে” চাপুন।")}
          </p>
        }
      />

      <ProfileTabs tab={tab} onTab={setTab} />

      <div className="mt-10 rounded-2xl border border-line bg-surface px-4 shadow-xs">
        <Accordion title={t("Boi-O Pro", "বই-ও প্রো")} meta={<Crown size={16} className="text-gold" aria-hidden />}>
          <ul className="list-disc pl-5">
            <li>{t("Reading stats", "পড়ার পরিসংখ্যান")}</li>
            <li>{t("Boi Mela wishlist & budget", "বইমেলা উইশলিস্ট ও বাজেট")}</li>
          </ul>
          <Button className="mt-4" onClick={() => setProOpen(true)}>
            {t("See plan", "প্ল্যান দেখুন")}
          </Button>
        </Accordion>
        <Link href="/studio" className="flex min-h-12 items-center gap-2 py-3 font-medium hover:text-forest">
          <PenLine size={18} className="text-ink-soft" aria-hidden />
          <span className="flex-1">{t("Write", "লিখুন")}</span>
          <ChevronRight size={18} className="text-ink-soft" aria-hidden />
        </Link>
        {me?.staff && (
          <Link href="/staff" className="flex min-h-12 items-center gap-2 border-t border-line py-3 font-medium hover:text-forest">
            <ShieldCheck size={18} className="text-ink-soft" aria-hidden />
            <span className="flex-1">{t("Staff", "স্টাফ")}</span>
            <ChevronRight size={18} className="text-ink-soft" aria-hidden />
          </Link>
        )}
        {publishers.map((p) => (
          <Link key={p.id} href={`${publisherHref(p.slug ?? p.id)}?tab=manage`} className="flex min-h-12 items-center gap-2 border-t border-line py-3 font-medium hover:text-forest">
            <Building2 size={18} className="text-ink-soft" aria-hidden />
            <span className="min-w-0 flex-1 truncate">{p.name}</span>
            <span className="text-xs font-normal text-ink-soft">{t("Publisher", "প্রকাশক")}</span>
            <ChevronRight size={18} className="text-ink-soft" aria-hidden />
          </Link>
        ))}
      </div>

      <Sheet
        open={people !== null}
        onClose={() => setPeople(null)}
        title={people === "followers" ? t("Followers", "ফলোয়ার") : t("Following", "ফলো করছি")}
      >
        {peopleList.length === 0 ? (
          <p className="py-4 text-center text-ink-soft">{t("No one yet", "এখনো কেউ নেই")}</p>
        ) : (
          <ul className="divide-y divide-line">
            {peopleList.map((h) => {
              const p = getPerson(h);
              return (
                <li key={h}>
                  <Link
                    href={`/u/${h}`}
                    onClick={() => setPeople(null)}
                    className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-surface-2"
                  >
                    <Avatar name={p?.name ?? h} />
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{p?.name ?? h}</span>
                      <span className="block truncate text-sm text-ink-soft">@{h}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Sheet>

      <Sheet open={proOpen} onClose={() => setProOpen(false)} title={t("Boi-O Pro", "বই-ও প্রো")}>
        <p className="text-3xl font-semibold">
          ৳{num(30)} <span className="text-base font-normal text-ink-soft">/ {t("month", "মাস")}</span>
        </p>
        <p className="mt-1 text-sm text-ink-soft">{t("From your mobile balance. Cancel anytime.", "মোবাইল ব্যালেন্স থেকে। যেকোনো সময় বাতিল করুন।")}</p>
        <Button className="mt-5 w-full" disabled>
          {t("Join Pro", "প্রো নিন")}
        </Button>
        <p className="mt-3 flex justify-center">
          <DemoBadge />
        </p>
      </Sheet>
    </div>
  );
}
