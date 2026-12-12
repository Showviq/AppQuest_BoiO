import { planDisclosure } from "@/server/applink/config";
import { getSessionUserId } from "@/server/auth/session";
import { findById } from "@/server/store/users";
import { JoinFlow } from "./join-flow";

export const dynamic = "force-dynamic";

export default async function JoinPage({ searchParams }: { searchParams: Promise<{ reset?: string }> }) {
  const plan = planDisclosure();
  const mock = process.env.APPLINK_DEV_MOCK === "1" && process.env.NODE_ENV !== "production";
  // Verified earlier but left before choosing a password: resume there, no second OTP.
  const uid = await getSessionUserId();
  const user = uid ? await findById(uid) : undefined;
  const resume = Boolean(user && !(user.name && user.passwordHash));
  return <JoinFlow plan={plan} mock={mock} resume={resume} reset={(await searchParams).reset === "1"} />;
}
