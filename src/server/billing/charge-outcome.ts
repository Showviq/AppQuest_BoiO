import "server-only";

/** Money as integer paisa from Applink's decimal strings ("5.00", "5", "0"); null if unreadable. */
const paisa = (s: string) => (/^\d+(\.\d{1,2})?$/.test(s.trim()) ? Math.round(Number(s.trim()) * 100) : null);

export type ChargeOutcome = { state: "charged" | "partial" | "failed" | "unknown"; paid: number | null; due: number | null };

/**
 * What one charging notification says about a tip of `amount` BDT (paid and due in paisa). Charged only when the
 * paid amount covers it and nothing is due; less is "partial". An amount we can't read is never guessed: the tip
 * is "unknown", which a later notification or a person can still settle.
 */
export function chargeOutcome(n: Record<string, string>, amount: number): ChargeOutcome {
  const code = n.statusCode ?? "";
  const paid = paisa(n.paidAmount ?? "");
  const due = n.balanceDue === undefined ? 0 : paisa(n.balanceDue);
  const state = () => {
    if (code.startsWith("E") || paid === 0) return "failed";
    if (paid === null) return code === "S1000" ? "unknown" : "failed";
    if (code !== "S1000" || paid < Math.round(amount * 100)) return "partial";
    return due === null ? "unknown" : due === 0 ? "charged" : "partial";
  };
  return { state: state(), paid, due };
}
