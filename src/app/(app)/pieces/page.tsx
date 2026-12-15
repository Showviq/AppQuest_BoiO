"use client";

// Community › Pieces (D-059): poems, stories and essays authors post themselves, newest first,
// from every author or only the ones I follow, by form; ?by=<author> shows one author's (their page
// links here). Sample data until author posts reach the database (the page carries the Demo label).
// Catalog pieces of popular authors (famous poems and stories) stay on their author and book pages.

import { Feather, PenLine } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { buttonClass } from "@/components/button-class";
import { useQueryState } from "@/components/highlights/highlight-lists";
import { useT } from "@/components/i18n";
import { AuthorPostCard, pieceFormLabel, useAuthorPosts } from "@/components/social/author-posts";
import { CommunityHeader } from "@/components/social/community-nav";
import { WhoToggle } from "@/components/social/who-toggle";
import { Chip, EmptyState, Rail } from "@/components/ui";
import { PIECE_MAX_WORDS, type PieceForm } from "@/lib/limits";
import { getAuthor } from "@/lib/mock/pro";

const FORMS = Object.keys(PIECE_MAX_WORDS) as PieceForm[];

export default function PiecesPage() {
  return (
    <Suspense>
      <Pieces />
    </Suspense>
  );
}

function Pieces() {
  const t = useT();
  const q = useQueryState();
  const { all, following } = useAuthorPosts();
  const who = q.get("who") === "following" ? "following" : "everyone";
  const f = q.get("form");
  const form = FORMS.includes(f as PieceForm) ? (f as PieceForm) : null;
  const by = q.get("by");
  const author = by ? getAuthor(by) : undefined;

  const list = all.filter(
    (p) =>
      p.kind === "piece" &&
      p.author !== "me" &&
      (!form || p.form === form) &&
      (by ? p.author === by : who === "everyone" || following.includes(p.author)),
  );

  return (
    <>
      <CommunityHeader
        tab="pieces"
        action={
          <Link href="/studio" className={buttonClass("outline", "sm", "min-h-10")}>
            <PenLine size={16} aria-hidden /> {t("Post", "পোস্ট")}
          </Link>
        }
      />

      <div className="mb-4 flex flex-col items-start gap-3">
        {author ? (
          <Chip active onClick={() => q.set({ by: null })}>
            {t(author.nameAlt, author.name)} ✕
          </Chip>
        ) : (
          <WhoToggle value={who} onChange={(v) => q.set({ who: v === "everyone" ? null : v })} />
        )}
        <Rail as="div" className="gap-2" role="group" label={t("Form", "রূপ")}>
          <Chip active={!form} onClick={() => q.set({ form: null })}>
            {t("All", "সব")}
          </Chip>
          {FORMS.map((x) => (
            <Chip key={x} active={form === x} onClick={() => q.set({ form: x })}>
              {t(...pieceFormLabel[x])}
            </Chip>
          ))}
        </Rail>
      </div>

      {list.length === 0 ? (
        <EmptyState
          icon={Feather}
          title={who === "following" && !by ? t("No pieces from authors you follow yet", "যাঁদের ফলো করেন, তাঁদের কোনো রচনা এখনো নেই") : t("No pieces yet", "এখনো কোনো রচনা নেই")}
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {list.map((p) => (
            <li key={p.id}>
              <AuthorPostCard post={p} showAuthor={!by} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
