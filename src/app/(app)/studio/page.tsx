"use client";

// Studio (D-027, D-086, D-087): what I write. Everyone has their own writing; a verified author page
// (catalog.owner) brings its own tools. A publisher's tools are on its own page, for its team. The page
// switcher shows only when there is more than one to choose from.

import { BadgeCheck, Crown, ExternalLink, Feather } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { useQueryState } from "@/components/highlights/highlight-lists";
import { useNum, useT } from "@/components/i18n";
import { useMe } from "@/components/me-store";
import { Analytics } from "@/components/studio/dashboard";
import { useMyPosts } from "@/components/studio/my-posts";
import { StudioPosts } from "@/components/studio/studio-posts";
import { StudioWorks } from "@/components/studio/studio-works";
import { Avatar, BackButton, Badge, EmptyState, PageTitle, Rail, Skeleton, Tabs, buttonClass } from "@/components/ui";
import type { MyPage } from "@/lib/reader-data";

type StudioTab = "posts" | "works" | "insights";
const ME = "me";

export default function StudioPage() {
  return (
    <Suspense>
      <Studio />
    </Suspense>
  );
}

/** Tools of each kind of page, the first one opens. A dead author's page has no posts: nobody writes as them. */
function toolsOf(page: MyPage | null): StudioTab[] {
  if (!page) return ["posts", "insights"];
  return page.dead ? ["works"] : ["posts", "works", "insights"];
}

function Studio() {
  const t = useT();
  const n = useNum();
  const q = useQueryState();
  const me = useMe();
  const mine = useMyPosts();
  // The URL only, without asking the server: tabs switch at once (useSearchParams follows).
  const open = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(patch)) if (v === null) next.delete(k); else next.set(k, v);
    window.history.replaceState(null, "", next.size ? `?${next}` : window.location.pathname);
  };

  if (me === null)
    return (
      <>
        <BackButton href="/more" />
        <PageTitle>{t("Studio", "স্টুডিও")}</PageTitle>
        <EmptyState
          icon={Feather}
          title={t("Sign in to write", "লিখতে সাইন ইন করুন")}
          action={
            <Link href="/login" className={buttonClass("primary", "sm")}>
              {t("Sign in", "সাইন ইন")}
            </Link>
          }
        />
      </>
    );
  if (!me || !mine.data)
    return (
      <div role="status" aria-label={t("Loading", "লোড হচ্ছে")}>
        <Skeleton className="mt-16 h-9 w-1/3" />
        <Skeleton className="mt-6 h-24 rounded-2xl" />
      </div>
    );

  const { posts, own: ownPieces } = mine.data;
  const pages = mine.data.pages.filter((p) => p.type === "person");
  const asked = q.get("page");
  // An author writes on the author page. Their own profile is offered too only when it is in use.
  const own = pages.length === 0 || asked === ME || ownPieces > 0;
  const choices: (MyPage | null)[] = [...pages, ...(own ? [null] : [])];
  const editing = posts.find((p) => p.id === q.get("edit"));
  const wanted = editing ? (editing.author.personId ?? ME) : asked;
  // By place: my own writing is null, which find() can't tell from "not there".
  const page = choices[Math.max(0, choices.findIndex((p) => (p?.id ?? ME) === wanted))];
  const tools = toolsOf(page);
  const tab = tools.find((x) => x === q.get("tab")) ?? tools[0];
  const myName = me.name ?? `@${me.handle}`;

  const label: Record<StudioTab, string> = {
    posts: page ? t("Posts", "পোস্ট") : t("Writing", "লেখা"),
    works: t("Books", "বই"),
    insights: t("Insights", "বিশ্লেষণ"),
  };
  const kind = !page
    ? t("My writing", "আমার লেখা")
    : page.dead
      ? t("Author · managed by family", "লেখক · পরিবারের তত্ত্বাবধানে")
      : t("Author", "লেখক");
  const href = !page ? "/profile" : `/author/${page.slug ?? page.id}`;

  return (
    <>
      <BackButton href="/more" />
      <PageTitle>{t("Studio", "স্টুডিও")}</PageTitle>

      {choices.length > 1 && (
        <Rail as="div" className="mb-5 gap-2" role="group" label={t("Page", "পাতা")}>
          {choices.map((p) => {
            const on = p === page;
            const Icon = p ? BadgeCheck : Feather;
            return (
              <button
                key={p?.id ?? ME}
                type="button"
                aria-pressed={on}
                onClick={() => open({ page: p?.id ?? ME, tab: null, edit: null })}
                className={`inline-flex h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-sm transition-colors ${
                  on ? "border-forest bg-forest font-medium text-on-forest" : "border-line bg-surface hover:border-line-strong"
                }`}
              >
                <Icon size={16} aria-hidden /> {p?.name ?? myName}
              </button>
            );
          })}
        </Rail>
      )}

      <Link href={href} className="flex items-center gap-4 rounded-2xl hover:text-forest">
        <Avatar name={page?.name ?? myName} size="lg" />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1 text-xl font-semibold">
            <span className="min-w-0 break-words">{page?.name ?? myName}</span>
            {page && !page.dead && <BadgeCheck size={18} className="shrink-0 text-forest" role="img" aria-label={t("Verified", "যাচাইকৃত")} />}
          </span>
          <span className="block text-sm text-ink-soft">
            {kind}
            {page?.followers !== undefined && ` · ${n(page.followers)} ${t(page.followers === 1 ? "follower" : "followers", "ফলোয়ার")}`}
          </span>
        </span>
        <ExternalLink size={16} className="shrink-0 text-ink-soft" aria-hidden />
      </Link>

      {tools.length > 1 && (
        <div className="mt-6">
          <Tabs label={t("Studio", "স্টুডিও")} value={tab} onChange={(x) => open({ tab: x, edit: null })} tabs={tools.map((id) => ({ id, label: label[id] }))} />
        </div>
      )}
      <div className="mt-4">
        {tab === "posts" && <StudioPosts mine={mine} page={page} />}
        {tab === "works" && page && <StudioWorks key={page.id} page={page.id} />}
        {tab === "insights" && (
          <>
            <Badge tone="gold" className="mb-4">
              <Crown size={12} aria-hidden /> {t("Boi-O Pro", "বই-ও প্রো")}
            </Badge>
            <Analytics />
          </>
        )}
      </div>
    </>
  );
}
