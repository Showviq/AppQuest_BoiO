"use client";

// Free-form posting is gone (D-018): readers publish logs and reviews only.
// /compose (linked from nav and old bookmarks) now just opens the log flow.

import { useRouter } from "next/navigation";
import { LogSheet } from "@/components/log/log-sheet";

export default function Compose() {
  const router = useRouter();
  return <LogSheet open onClose={() => router.replace("/")} />;
}
