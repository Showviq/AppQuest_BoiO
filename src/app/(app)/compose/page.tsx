"use client";

// Free-form posting is gone (D-018). /compose (old bookmarks, Activity) opens the review form.

import { useRouter } from "next/navigation";
import { ReviewSheet } from "@/components/log/review-form";

export default function Compose() {
  const router = useRouter();
  return <ReviewSheet open onClose={() => router.replace("/")} />;
}
