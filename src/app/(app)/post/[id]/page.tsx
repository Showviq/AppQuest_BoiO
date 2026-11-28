"use client";

// Posts were replaced by logs and reviews (D-018). Old /post/<id> links go to
// the matching review, or home.

import { useParams, useRouter } from "next/navigation";
import { useEffect } from "react";
import { useSocial } from "@/components/social/social-store";
import { SkeletonList } from "@/components/ui";
import { friendLogs, popularReviews } from "@/lib/mock/logs";

export default function PostRedirect() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { logs, ready } = useSocial();

  useEffect(() => {
    if (!ready) return;
    const isLog = [...friendLogs, ...popularReviews, ...logs].some((l) => l.id === id);
    router.replace(isLog ? `/review/${id}` : "/");
  }, [id, logs, ready, router]);

  return (
    <div role="status" aria-label="Loading" className="mt-14">
      <SkeletonList rows={1} />
    </div>
  );
}
