"use client";

import Link from "next/link";
import { useEffect } from "react";
import { useT } from "@/components/i18n";
import { ErrorState, buttonClass } from "@/components/ui";

// Catches render errors on any app page, with retry and a way home.
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useT();
  useEffect(() => {
    console.error(error);
  }, [error]);

  const offline = typeof navigator !== "undefined" && !navigator.onLine;
  return (
    <div className="pt-10">
      <ErrorState
        title={offline ? t("You’re offline", "আপনি অফলাইনে আছেন") : t("This page didn’t load", "পেজটি লোড হয়নি")}
        body={
          offline
            ? t("Check your connection, then try again.", "সংযোগ দেখে আবার চেষ্টা করুন।")
            : t("Try again, or head back home.", "আবার চেষ্টা করুন, বা হোমে ফিরে যান।")
        }
        onRetry={reset}
        action={
          <Link href="/" className={buttonClass("outline", "sm")}>
            {t("Go home", "হোমে যান")}
          </Link>
        }
      />
    </div>
  );
}
