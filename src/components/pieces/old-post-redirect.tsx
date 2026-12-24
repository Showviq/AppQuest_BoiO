"use client";

// Readers' posts were replaced by logs and reviews (D-018). An old /post/<id> link that is not an author's
// post goes to the matching review, or home.

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useT } from "@/components/i18n";
import { useLibrary } from "@/components/library-store";
import { useSocial } from "@/components/social/social-store";
import { SkeletonList } from "@/components/ui";
import { findLog, useReaders } from "@/components/social/readers-store";

export function OldPostRedirect({ id }: { id: string }) {
  const router = useRouter();
  const t = useT();
  const { ready } = useSocial();
  const { logs } = useLibrary();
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
