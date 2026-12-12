"use client";

// Posts were replaced by logs and reviews (D-018). Old /post/<id> links go to
// the matching review, or home.

import { useParams, useRouter } from "next/navigation";
import { useEffect } from "react";
import { useT } from "@/components/i18n";
import { useSocial } from "@/components/social/social-store";
import { SkeletonList } from "@/components/ui";
import { findLog, useReaders } from "@/components/social/readers-store";

export default function PostRedirect() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const t = useT();
  const { logs, ready } = useSocial();
  const readers = useReaders();

  useEffect(() => {
    if (!ready || !readers.ready) return;
    const isLog = !!findLog(id) || logs.some((l) => l.id === id);
    router.replace(isLog ? `/review/${id}` : "/");
  }, [id, logs, ready, readers.ready, router]);

  return (
    <div role="status" aria-label={t("Loading", "লোড হচ্ছে")} className="mt-14">
      <SkeletonList rows={1} />
    </div>
  );
}
