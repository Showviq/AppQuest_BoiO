import { notFound } from "next/navigation";
import { AdminNav, StaffBar } from "@/components/catalog/curation-admin";
import { getStaff } from "@/server/auth/roles";

export const metadata = { robots: { index: false } };

/** /staff/*: its own area, without the readers' menus (D-086); staff only (src/middleware.ts gives everyone else a 404 first). */
export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const staff = await getStaff();
  if (!staff) notFound();
  return (
    <>
      <StaffBar name={staff.user.name ?? staff.user.handle} role={staff.role} />
      <main id="main" className="mx-auto min-h-dvh max-w-5xl px-4 pb-12 pt-4">
        <AdminNav admin={staff.role === "admin"} />
        {children}
      </main>
    </>
  );
}
