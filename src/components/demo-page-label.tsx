"use client";

import { usePathname } from "next/navigation";
import { isDemoPath } from "@/components/routes";
import { DemoBadge } from "@/components/ui";

/** Top-right Demo label on pages that are only a UI (list in components/routes.ts). */
export function DemoPageLabel() {
  const path = usePathname();
  if (!isDemoPath(path)) return null;
  return (
    <div className="-mb-2 flex justify-end">
      <DemoBadge />
    </div>
  );
}
