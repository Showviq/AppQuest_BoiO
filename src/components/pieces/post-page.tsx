"use client";

import { Feather } from "lucide-react";
import Link from "next/link";
import { buttonClass } from "@/components/button-class";
import { useT } from "@/components/i18n";
import { PostDetail } from "@/components/social/author-posts";
import { BackButton, EmptyState } from "@/components/ui";
import type { AuthorPost, Story } from "@/lib/reader-data";

/** A posted piece or post on its own page; null = gone, private or never there. */
export function PostPage({ post, story }: { post: AuthorPost | null; story?: Story | null }) {
  const t = useT();
  return (
    <>
      <BackButton />
      {post ? (
        <PostDetail key={post.id} post={post} story={story} />
      ) : (
        <EmptyState
          icon={Feather}
          title={t("Piece not found", "রচনাটি পাওয়া যায়নি")}
          action={
            <Link href="/pieces" className={buttonClass("secondary", "sm")}>
              {t("All pieces", "সব রচনা")}
            </Link>
          }
        />
      )}
    </>
  );
}
