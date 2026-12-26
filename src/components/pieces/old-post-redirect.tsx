"use client";

// Readers' posts were replaced by logs and reviews (D-018). An old /post/<id> link that is not an author's
// post goes to the matching review, or home.

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useT } from "@/components/i18n";
import { useFindLog } from "@/components/log/review-card";
import { SkeletonList } from "@/components/ui";

export function OldPostRedirect({ id }: { id: string }) {
  const router = useRouter();
  const t = useT();
  const { log, ready } = useFindLog(id);
  const found = !!log;

  useEffect(() => {
    if (found || ready) router.replace(found ? `/review/${id}` : "/");
  }, [id, found, ready, router]);

  return (
    <div role="status" aria-label={t("Loading", "লোড হচ্ছে")} className="mt-14">
      <SkeletonList rows={1} />
    </div>
  );
}
