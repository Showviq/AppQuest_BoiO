"use client";

// Community › Pieces (D-059): poems, stories and essays authors post themselves, newest first, from
// everyone or only the authors I follow, by form; ?by=<person id | demo writer> shows everything one
// writer posted. Under them, famous public-domain pieces of the catalog, marked Classic.

import { Feather, PenLine } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { buttonClass } from "@/components/button-class";
import { useQueryState } from "@/components/highlights/highlight-lists";
import { useT } from "@/components/i18n";
import { ClassicCard, useClassics } from "@/components/pieces/classics";
import { PostCards, pieceFormLabel } from "@/components/social/author-posts";
import { CommunityHeader } from "@/components/social/community-nav";
import { usePosts } from "@/components/social/posts-store";
import { WhoToggle } from "@/components/social/who-toggle";
import { Chip, EmptyState, Rail, SectionHead, SkeletonList } from "@/components/ui";
import { PIECE_MAX_WORDS, type PieceForm } from "@/lib/limits";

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
  const who = q.get("who") === "following" ? "following" : "everyone";
  const f = q.get("form");
  const form = FORMS.includes(f as PieceForm) ? (f as PieceForm) : null;
  const by = q.get("by");
  const query = new URLSearchParams({ ...(by ? { by } : { kind: "piece", ...(who === "following" ? { who } : {}) }), ...(form ? { form } : {}) }).toString();
  const { posts, more, ready, busy, loadMore } = usePosts(query);
  const classics = (useClassics() ?? []).filter((p) => !form || p.form === form).slice(0, form ? 8 : 9);

  return (
    <>
      <CommunityHeader
        tab="pieces"
        action={
          <Link href="/studio?tab=posts" className={buttonClass("outline", "sm", "min-h-10")}>
            <PenLine size={16} aria-hidden /> {t("Post", "পোস্ট")}
          </Link>
        }
      />

      <div className="mb-4 flex flex-col items-start gap-3">
        {by ? (
          <Chip active onClick={() => q.set({ by: null })}>
            {posts[0] ? t(posts[0].author.nameEn, posts[0].author.name) : t("One writer", "একজন লেখক")} ✕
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

      {!ready ? (
        <div role="status" aria-label={t("Loading", "লোড হচ্ছে")}>
          <SkeletonList rows={3} />
        </div>
      ) : posts.length === 0 ? (
        // The classics below are enough when authors have posted nothing; a filter of mine says why it is empty.
        (who === "following" || by || classics.length === 0) && (
          <EmptyState
            compact
            icon={Feather}
            title={who === "following" && !by ? t("No pieces from authors you follow yet", "যাঁদের ফলো করেন, তাঁদের কোনো রচনা এখনো নেই") : t("No pieces yet", "এখনো কোনো রচনা নেই")}
          />
        )
      ) : (
        <PostCards posts={posts} more={more} busy={busy} onMore={loadMore} />
      )}

      {!by && ready && classics.length > 0 && (
        <section className={posts.length || who === "following" ? "mt-8" : ""}>
          <SectionHead title={t("Famous pieces", "বিখ্যাত রচনা")} />
          <ul className="grid gap-3 sm:grid-cols-2">
            {classics.map((p) => (
              <li key={p.id}>
                <ClassicCard piece={p} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
