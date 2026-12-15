"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { useMe } from "@/components/me-store";
import { isDemoPath } from "@/components/routes";
import { DemoBadge } from "@/components/ui";

/** Top-right Demo label on pages that are only a UI, or show sample data when signed out (components/routes.ts). */
export function DemoPageLabel() {
  return (
    <Suspense>
      <Label />
    </Suspense>
  );
}

function Label() {
  const path = usePathname();
  const tab = useSearchParams().get("tab");
  const me = useMe();
  if (!isDemoPath(path, me !== null, tab)) return null;
  return (
    <div className="-mb-2 flex justify-end">
      <DemoBadge />
    </div>
  );
}
