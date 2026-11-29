"use client";

import { ArrowLeft } from "lucide-react";
import { Logo } from "@/components/logo";
import { useNum, useT } from "@/components/i18n";

/**
 * Shared frame for sign-in, join and reset: back button, wordmark, and a
 * centred card on larger screens (full-bleed on phones).
 */
export function AuthShell({
  onBack,
  progress,
  children,
}: {
  onBack?: () => void;
  progress?: { step: number; of: number };
  children: React.ReactNode;
}) {
  const t = useT();
  const num = useNum();
  return (
    <div className="min-h-dvh sm:grid sm:place-items-center sm:px-6 sm:py-10">
      <main
        id="main"
        className="mx-auto flex min-h-dvh w-full max-w-sm flex-col px-5 pb-10 pt-4 sm:min-h-[640px] sm:max-w-md sm:rounded-3xl sm:border sm:border-line sm:bg-surface sm:px-10 sm:pb-10 sm:pt-6 sm:shadow-lg"
      >
        <div className="flex min-h-11 items-center">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label={t("Back", "ফিরে যান")}
              className="-ml-2 grid size-11 place-items-center rounded-full hover:bg-surface-2"
            >
              <ArrowLeft size={22} />
            </button>
          )}
        </div>
        <Logo className="mt-6 h-20" />
        {progress && (
          <ol className="mt-6 flex gap-2" aria-label={t(`Step ${progress.step} of ${progress.of}`, `ধাপ ${num(progress.step)}/${num(progress.of)}`)}>
            {Array.from({ length: progress.of }, (_, n) => (
              <li
                key={n}
                aria-hidden
                className={`h-1 flex-1 rounded-full transition-colors duration-300 ${n < progress.step ? "bg-forest" : "bg-line"}`}
              />
            ))}
          </ol>
        )}
        {children}
      </main>
    </div>
  );
}
