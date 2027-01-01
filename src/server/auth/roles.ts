import "server-only";
import { getSession } from "@/server/auth/session";
import type { User } from "@/server/store/users";

/**
 * Catalog staff: librarians work the review queue (docs/catalog/overview.md "Who may correct what"); admins too.
 * A role comes from the user record (`role` in the user store) or, for local work, from
 * CATALOG_STAFF_USER_IDS (comma-separated user ids → librarian). Signed-out users never qualify.
 */
export type StaffRole = "librarian" | "admin";

export function staffRole(u: User): StaffRole | null {
  if (u.role === "admin" || u.role === "librarian") return u.role;
  const allow = (process.env.CATALOG_STAFF_USER_IDS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return allow.includes(u.id) ? "librarian" : null;
}

export async function getStaff(): Promise<{ user: User; role: StaffRole } | null> {
  const s = await getSession();
  if (!s) return null;
  const role = staffRole(s.user);
  return role ? { user: s.user, role } : null;
}
