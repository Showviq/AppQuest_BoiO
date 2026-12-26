"use client";

import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";

/** Share a link: the phone's share sheet, else copy it. */
export function useShareLink() {
  const t = useT();
  const toast = useToast();
  return async (path: string, title: string) => {
    const url = `${location.origin}${path}`;
    try {
      if (navigator.share) return await navigator.share({ title, url });
      await navigator.clipboard.writeText(url);
      toast(t("Link copied", "লিংক কপি হয়েছে"), "success");
    } catch (e) {
      if ((e as Error).name !== "AbortError") toast(url);
    }
  };
}
