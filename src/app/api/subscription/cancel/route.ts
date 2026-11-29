import { NextResponse } from "next/server";
import { ApplinkError, unregister } from "@/server/applink/client";
import { membershipOf } from "@/server/applink/status";
import { getSessionUserId } from "@/server/auth/session";
import { findById, publicUser, setSubscriptionStatus } from "@/server/store/users";

/** Opt out of the Applink subscription. Safe to repeat: the wanted state is UNREGISTERED. */
export async function POST() {
  const uid = await getSessionUserId();
  const user = uid ? findById(uid) : undefined;
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });

  if (membershipOf(user.subscriptionStatus) === "inactive") {
    return NextResponse.json({ ok: true, user: publicUser(user) });
  }
  try {
    const status = await unregister(user.subscriberId);
    if (!status.startsWith("UNREGISTERED")) {
      // Never claim a cancellation Applink didn't confirm.
      console.error("[applink/cancel] not confirmed:", status || "no status");
      return NextResponse.json({ error: "Not confirmed. Try again." }, { status: 502 });
    }
    const updated = setSubscriptionStatus(user.id, "UNREGISTERED", "cancel");
    return NextResponse.json({ ok: true, user: publicUser(updated ?? user) });
  } catch (e) {
    console.error("[applink/cancel]", e instanceof ApplinkError ? e.code : (e as Error).message);
    return NextResponse.json({ error: "Unavailable right now. Try again." }, { status: 503 });
  }
}
