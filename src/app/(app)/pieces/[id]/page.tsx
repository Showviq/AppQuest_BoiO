"use client";

// A piece an author posted (D-059): its own page, like a famous piece's (/piece/<slug>). Sample data
// until author posts reach the database (Demo label from routes.ts); my own pieces live on this device,
// so "not found" waits until they are loaded.

import { Feather } from "lucide-react";
import Link from "next/link";
import { use } from "react";
import { buttonClass } from "@/components/button-class";
import { useT } from "@/components/i18n";
import { PieceDetail, useAuthorPosts } from "@/components/social/author-posts";
import { BackButton, EmptyState, SkeletonList } from "@/components/ui";

export default function PostedPiecePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useT();
  const { all, ready } = useAuthorPosts();
  const post = all.find((p) => p.id === decodeURIComponent(id) && p.kind === "piece");

  return (
    <>
      <BackButton />
      {post ? (
        <PieceDetail post={post} />
      ) : !ready ? (
        <div role="status" aria-label={t("Loading", "লোড হচ্ছে")}>
          <SkeletonList rows={3} />
        </div>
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
