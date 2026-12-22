"use client";

// "About the author" on a book page (D-028): picture or initial, name in both scripts, life
// years, a short bio when known, book and follower counts, Follow, and More by this author.
// Bio: the person's own (owner / librarian) or a Boi-O summary written from facts, else the demo
// profile's; awards in one line (author-profile.tsx). Follower counts come from the verified (demo)
// author profiles. Several authors: a small switch between them.

import { Award, Check, ChevronRight, UserPlus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { AuthorPhoto, useAwardLine, useBio, useLifeYears } from "@/components/catalog/author-profile";
import { WorkTile } from "@/components/catalog/parts";
import { useNum, useT } from "@/components/i18n";
import { useAuthorPosts } from "@/components/social/author-posts";
import { useToast } from "@/components/toast";
import { Avatar, Button, Card, Rail } from "@/components/ui";
import { authorHref } from "@/lib/links";
import { mockAuthorFor } from "@/lib/mock/catalog-map";
import { getAuthorEntry } from "@/lib/search";
import { groupNum } from "@/lib/dates";
import type { AuthorAbout as About } from "@/server/catalog/db";

/** `editors`: an anthology's page introduces its editors instead (catalog/RULES.md "Anthologies"). */
export function AboutAuthor({ authors, editors = false }: { authors: About[]; editors?: boolean }) {
  const t = useT();
  const [i, setI] = useState(0);
  if (authors.length === 0) return null;
  const a = authors[Math.min(i, authors.length - 1)];
  return (
    <section aria-labelledby="w-author" className="mt-8">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="w-author" className="font-display text-lg font-semibold tracking-tight">
          {editors
            ? t(authors.length > 1 ? "About the editors" : "About the editor", "সম্পাদক পরিচিতি")
            : authors.length > 1
              ? t("About the authors", "লেখক পরিচিতি")
              : t("About the author", "লেখক পরিচিতি")}
        </h2>
        {authors.length > 1 && (
          <div role="tablist" aria-label={t("Authors", "লেখক")} className="flex gap-1 rounded-full bg-surface-2 p-1 text-xs">
            {authors.map((x, j) => (
              <button
                key={x.id}
                type="button"
                role="tab"
                aria-selected={j === i}
                onClick={() => setI(j)}
                className={`h-8 max-w-36 truncate rounded-full px-3 transition-colors ${j === i ? "bg-surface font-semibold text-ink shadow-sm" : "text-ink-soft hover:text-ink"}`}
              >
                {x.name_bn ?? x.name_rom}
              </button>
            ))}
          </div>
        )}
      </div>
      <AuthorCard key={a.id} a={a} />
    </section>
  );
}

function AuthorCard({ a }: { a: About }) {
  const t = useT();
  const num = useNum();
  const toast = useToast();
  const ap = useAuthorPosts();
  const name = a.name_bn ?? a.name_rom ?? "";
  const alt = a.name_bn && a.name_rom && a.name_rom !== a.name_bn ? a.name_rom : null;
  const mock = mockAuthorFor(a.id);
  const profile = mock ? getAuthorEntry(mock)?.profile : undefined;
  // Follows live with author posts (keyed by the demo id when there is one, else the person id).
  const key = mock ?? a.id;
  const following = ap.following.includes(key);
  const followers = (profile?.followers ?? 0) + (following ? 1 : 0);
  const years = useLifeYears(a);
  const bio = useBio(a);
  const awards = useAwardLine(a);
  const href = authorHref(a.slug ?? a.id);
  const stats = [
    t(`${num(groupNum(a.works))} ${a.works === 1 ? "book" : "books"} on Boi-O`, `বই-ও-তে ${num(groupNum(a.works))}টি বই`),
    profile ? t(`${num(groupNum(followers))} followers`, `${num(groupNum(followers))} ফলোয়ার`) : null,
  ].filter(Boolean);

  return (
    <Card className="p-4">
      <div className="flex items-start gap-3">
        <div className="shrink-0">
          {a.profile?.photo ? (
            <AuthorPhoto person={a} size={64} href={href} />
          ) : (
            <Link href={href} className="block rounded-full" tabIndex={-1} aria-hidden>
              <Avatar name={alt ?? name} size="lg" />
            </Link>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <Link href={href} className="font-serif text-xl leading-tight underline-offset-4 hover:underline">
            {name}
          </Link>
          {(alt || years) && <p className="text-sm text-ink-soft">{[alt, years].filter(Boolean).join(" · ")}</p>}
          <p className="mt-0.5 text-xs text-ink-soft">{stats.join(" · ")}</p>
        </div>
        <Button
          size="sm"
          variant={following ? "outline" : "primary"}
          aria-pressed={following}
          className="shrink-0 px-3"
          onClick={() => {
            ap.toggleFollow(key);
            toast(following ? t("Unfollowed", "আনফলো করা হলো") : t(`Following ${a.name_rom ?? name}`, `${name}-কে ফলো করছেন`), following ? "info" : "success");
          }}
        >
          {following ? <Check size={15} aria-hidden /> : <UserPlus size={15} aria-hidden />}
          {following ? t("Following", "ফলো করছেন") : t("Follow", "ফলো")}
        </Button>
      </div>
      {awards && (
        <p className="mt-3 flex items-start gap-1.5 text-xs text-ink-soft">
          <Award size={14} className="mt-px shrink-0 text-gold" aria-label={t("Awards", "পুরস্কার")} />
          <span>{awards}</span>
        </p>
      )}
      <p className="mt-3 text-sm leading-relaxed text-ink">{bio?.text ?? profile?.bio ?? t("No biography yet.", "এখনো পরিচিতি যোগ হয়নি।")}</p>
      {bio?.label && <p className="mt-1 text-2xs text-ink-soft">{bio.label}</p>}
      <Link href={href} className="mt-2 inline-flex min-h-9 items-center gap-0.5 text-sm font-semibold text-forest underline-offset-4 hover:underline">
        {t("Author page", "লেখকের পাতা")} <ChevronRight size={16} aria-hidden />
      </Link>

      {a.more.length > 0 && (
        <div className="mt-3 border-t border-line pt-3">
          <h3 className="mb-2 text-sm font-semibold">{t(`More by ${a.name_rom ?? name}`, `${name}-এর আরও বই`)}</h3>
          <Rail bleed={false} className="gap-3 pb-1">
            {a.more.map((h) => (
              <li key={h.work_id}>
                <WorkTile h={h} />
              </li>
            ))}
          </Rail>
        </div>
      )}
    </Card>
  );
}
