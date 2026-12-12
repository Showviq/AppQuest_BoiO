"use client";

import { usePathname } from "next/navigation";
import { useMe } from "@/components/me-store";
import { isDemoPath } from "@/components/routes";
import { DemoBadge } from "@/components/ui";

/** Top-right Demo label on pages that are only a UI, or show sample data when signed out (components/routes.ts). */
export function DemoPageLabel() {
  const path = usePathname();
  const me = useMe();
  if (!isDemoPath(path, me !== null)) return null;
  return (
    <div className="-mb-2 flex justify-end">
      <DemoBadge />
    </div>
  );
}
