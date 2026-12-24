"use client";

// A writer's pieces in order (D-087), on their author page or profile: the pinned piece, stories in parts
// (going on first), then everything, to search and filter.

import { Pin } from "lucide-react";
import { useEffect, useState } from "react";
import { useT } from "@/components/i18n";
import { useMe } from "@/components/me-store";
import { AuthorPostCard } from "@/components/social/author-posts";
import { PieceList } from "@/components/social/piece-library";
import { usePostsVersion } from "@/components/social/posts-store";
import { StoryRows } from "@/components/social/story-parts";
import { SectionHead, SkeletonList } from "@/components/ui";
import type { AuthorPost, Writing } from "@/lib/reader-data";

/** `by`: an author page's id, or a reader's handle. */
export function WriterPieces({ by, empty, edit }: { by: string; empty?: React.ReactNode; edit?: (p: AuthorPost) => string }) {
  const t = useT();
  const me = useMe();
  const version = usePostsVersion();
  const [data, setData] = useState<Writing | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`/api/posts/writing?by=${encodeURIComponent(by)}`, { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<Writing>) : null))
      .catch(() => null)
      .then((w) => live && setData(w ?? { pinned: null, stories: [] }));
    return () => {
      live = false;
    };
  }, [by, me?.id, version]);
  if (!data) return <SkeletonList rows={3} />;
  return (
    <div className="flex flex-col gap-8">
      {data.pinned && (
        <section aria-label={t("Pinned", "পিন করা")}>
          <p className="mb-2 flex items-center gap-1.5 text-sm font-medium text-ink-soft">
            <Pin size={14} aria-hidden /> {t("Pinned", "পিন করা")}
          </p>
          <AuthorPostCard post={data.pinned} showAuthor={false} />
        </section>
      )}
      {data.stories.length > 0 && (
        <section>
          <SectionHead title={t("In parts", "পর্বে পর্বে")} />
          <StoryRows stories={data.stories} />
        </section>
      )}
      <PieceList by={by} pieces empty={empty} edit={edit} />
    </div>
  );
}
