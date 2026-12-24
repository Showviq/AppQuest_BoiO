import { notFound } from "next/navigation";
import { OfferSend } from "@/components/offer-send";
import { getStaff } from "@/server/auth/roles";

export const metadata = { robots: { index: false } };

/** /staff/offers: admins send one offer SMS to opted-in members (D-042). */
export default async function AdminOffers() {
  if ((await getStaff())?.role !== "admin") notFound();
  return <OfferSend />;
}
