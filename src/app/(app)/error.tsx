"use client";

import Link from "next/link";
import { useEffect } from "react";
import { ErrorState, buttonClass } from "@/components/ui";

// Catches render errors on any app page, with retry and a way home.
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const offline = typeof navigator !== "undefined" && !navigator.onLine;
  return (
    <div className="pt-10">
      <ErrorState
        title={offline ? "You’re offline" : "This page didn’t load"}
        body={offline ? "Check your connection, then try again." : "Try again, or head back home."}
        onRetry={reset}
        action={
          <Link href="/" className={buttonClass("outline", "sm")}>
            Go home
          </Link>
        }
      />
    </div>
  );
}
