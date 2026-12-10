import { notFound } from "next/navigation";
import { AdminNav } from "@/components/catalog/curation-admin";
import { getStaff } from "@/server/auth/roles";

export const metadata = { robots: { index: false } };

/** /admin/catalog/*: catalog staff only (src/middleware.ts gives everyone else a 404 first). */
export default async function CatalogAdminLayout({ children }: { children: React.ReactNode }) {
  if (!(await getStaff())) notFound();
  return (
    <>
      <AdminNav />
      {children}
    </>
  );
}
