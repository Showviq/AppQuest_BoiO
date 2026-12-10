"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { useT } from "@/components/i18n";
import { ErrorState } from "@/components/ui";

/** Shown while the catalog is being rebuilt or is unreachable (see isCatalogUnavailable). */
export function CatalogBusy() {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div className="pt-10">
      <ErrorState
        title={t("The catalog is being updated", "ক্যাটালগ হালনাগাদ হচ্ছে")}
        body={t("This usually takes a few minutes. Try again shortly.", "সাধারণত কয়েক মিনিট লাগে। একটু পরে আবার চেষ্টা করুন।")}
        onRetry={pending ? undefined : () => start(() => router.refresh())}
      />
    </div>
  );
}
