/**
 * Demo partner offers (for demos only). "Where to buy" lists partner publishers selling their own
 * editions (D-034); before any publisher partners, the demo partner publishers (lib/mock/catalog-map
 * MOCK_PUBLISHERS: অন্যপ্রকাশ, প্রথমা, বাতিঘর, already shown as claimed storefronts) sell theirs here.
 *
 * - Only an edition published by a demo partner gets an offer, from that publisher. Always labelled Demo.
 *   EXTRA adds a few publishers of the demo's flagship books (ময়ূরাক্ষী, পথের পাঁচালী, দেবী) as
 *   offer-only demo partners: no storefront, their link is their ordinary publisher page.
 * - Price: the edition's list price (registry), else a stored seller price used only as a reference,
 *   minus the publisher's demo discount. No base price → no offer.
 * - Deterministic per edition (delivery time and stock never change between visits).
 * - Its link is the publisher's Boi-O page (a storefront for the three claimed ones); buying is not live.
 * - One switch: DEMO_OFFERS=off removes them everywhere. Real partner offers come first.
 */
import { MOCK_PUBLISHERS } from "@/lib/mock/catalog-map";
import type { Offer } from "@/server/catalog/db";

export const demoOffersOn = () => (process.env.DEMO_OFFERS ?? "on").toLowerCase() !== "off";

/** Demo terms per demo partner (keys of MOCK_PUBLISHERS). */
const TERMS: Record<string, { discount: number; days: [number, number] }> = {
  onnoprokash: { discount: 25, days: [2, 4] },
  prothoma: { discount: 15, days: [1, 3] },
  batighor: { discount: 20, days: [2, 5] },
};
const EXTRA: { id: string; slug: string; discount: number; days: [number, number] }[] = [
  { id: "4f50dc63-9253-438c-88d0-6db09f599fb5", slug: "ananya", discount: 25, days: [2, 4] }, // অনন্যা
  { id: "3883c608-615f-4a36-92a9-6b34701a5e45", slug: "abosar-prokashana-sangstha", discount: 20, days: [2, 5] }, // অবসর
  { id: "cdf4ec0a-dfce-47ca-a379-49713c68c688", slug: "mitra-o-ghosh-publishers-pvt-ltd-india", discount: 10, days: [5, 9] }, // মিত্র ও ঘোষ
  { id: "45e356d9-1899-408c-afce-6f3d0c2b7ca0", slug: "bishwo-shahitto-kendro", discount: 15, days: [1, 3] }, // বিশ্বসাহিত্য কেন্দ্র
];
const PARTNERS = new Map([
  ...Object.entries(MOCK_PUBLISHERS).map(([k, v]) => [v.id, { ...v, ...TERMS[k] }] as const),
  ...EXTRA.map((x) => [x.id, x] as const),
]);

/** FNV-1a: a small stable hash, so an edition always gets the same delivery time and stock. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h;
}

/** True when this publisher is a demo partner (its editions may get a demo offer). */
export const isDemoPartner = (publisherId: string | null) => Boolean(publisherId && PARTNERS.has(publisherId));

/** The demo offer for one edition, if its publisher is a demo partner; `base` is its price in taka. */
export function demoOffer(
  e: { id: string; publisher_id: string | null; publisher: string | null },
  base: number | null,
): Offer | null {
  const p = e.publisher_id ? PARTNERS.get(e.publisher_id) : undefined;
  if (!p || !base || !Number.isFinite(base) || base < 30) return null;
  const h = hash(e.id);
  const price = Math.max(10, Math.round((base * (100 - (p.discount ?? 0))) / 100 / 5) * 5);
  const [lo, hi] = p.days ?? [2, 4];
  const name = e.publisher ?? p.slug;
  return {
    seller: `demo:${p.slug}`,
    seller_name: [name, name],
    url: `/publisher/${p.slug}`,
    price_bdt: String(price),
    list_bdt: String(Math.round(base)),
    delivery_days: lo + (h % (hi - lo + 1)),
    in_stock: (h >>> 5) % 9 !== 0,
    seen_at: null,
    demo: true,
  };
}
