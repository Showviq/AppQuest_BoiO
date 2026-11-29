/** Applink subscription states and what Boi-O does about them. */

export type Membership = "active" | "pending" | "blocked" | "inactive";

/** Published samples vary in case and carry a trailing dot ("UNREGISTERED."). */
export const normalizeStatus = (s: string) => s.trim().replace(/\.+$/, "").toUpperCase();

/** Only REGISTERED and TRIAL may use the service. Anything unrecognised is inactive. */
export function membershipOf(status: string): Membership {
  switch (normalizeStatus(status)) {
    case "REGISTERED":
    case "TRIAL":
      return "active";
    case "REG_PENDING":
    case "INITIAL CHARGING PENDING": // live wording (2026-11-30), about 30 s after joining
      return "pending"; // charge not completed yet; the notification settles it
    case "TEMPORARY_BLOCKED":
      return "blocked"; // a recurring charge failed
    default:
      return "inactive";
  }
}
