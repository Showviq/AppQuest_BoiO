"use client";

import { ExternalLink, Store, Truck } from "lucide-react";
import Link from "next/link";
import { useNum, useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { Badge, Card } from "@/components/ui";
import type { Edition, Offer } from "@/server/catalog/db";

type Row = { o: Offer; ed: Edition; other: boolean };

/**
 * "Where to buy": partner publishers selling their own editions (D-034), and the demo partner
 * publishers while DEMO_OFFERS is on (server/catalog/demo-offers.ts). The edition on show first;
 * when it has none, partner offers for the work's other editions, each with a link to that edition.
 * Nothing when no edition has one. A demo offer is labelled Demo and its Buy button only says so.
 */
export function WhereToBuy({ editions, current, editionHref }: { editions: Edition[]; current: string; editionHref: (e: Edition) => string }) {
  const t = useT();
  const num = useNum();
  const toast = useToast();
  const priced = (e: Edition) => e.offers.filter((o) => o.price_bdt);
  const cur = editions.find((e) => e.id === current);
  const own: Row[] = cur ? priced(cur).map((o) => ({ o, ed: cur, other: false })) : [];
  const rows: Row[] = own.length
    ? own
    : editions.filter((e) => e.id !== current).flatMap((e) => priced(e).map((o) => ({ o, ed: e, other: true }))).slice(0, 3);
  if (!rows.length) return null;
  rows.sort((a, b) => Number(a.o.price_bdt) - Number(b.o.price_bdt));
  const taka = (p: string | number) => `৳${num(Number(p).toFixed(0))}`;
  const inStock = rows.filter((r) => r.o.in_stock !== false).map((r) => Number(r.o.price_bdt));
  const best = inStock.length ? Math.min(...inStock) : null;
  const btn = "inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full bg-forest px-4 text-sm font-semibold text-on-forest transition-colors hover:bg-forest/90 disabled:opacity-50";

  return (
    <section aria-labelledby="w-buy" className="mt-6">
      <h2 id="w-buy" className="mb-3 font-display text-lg font-semibold tracking-tight">
        {t("Where to buy", "কোথায় কিনবেন")}
        <span className="ml-2 text-sm font-normal text-ink-soft">
          {own.length ? t("this edition", "এই সংস্করণ") : t("other editions", "অন্য সংস্করণ")}
        </span>
      </h2>
      <Card className="divide-y divide-line p-0">
        {rows.map(({ o, ed, other }) => {
          const name = o.seller_name ? t(...o.seller_name) : o.seller;
          const price = Number(o.price_bdt);
          const was = o.list_bdt ? Number(o.list_bdt) : null;
          const off = was && was > price ? Math.round(((was - price) / was) * 100) : 0;
          const out = o.in_stock === false;
          const internal = o.url?.startsWith("/");
          return (
            <div key={`${ed.id}:${o.seller}`} className="flex items-center gap-3 px-4 py-3">
              <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-xl bg-forest-soft text-forest">
                <Store size={18} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-1.5 font-medium">
                  {internal ? (
                    <Link href={o.url!} className="truncate underline-offset-4 hover:underline">
                      {name}
                    </Link>
                  ) : (
                    <span className="truncate">{name}</span>
                  )}
                  {o.demo && <Badge>{t("Demo", "ডেমো")}</Badge>}
                  {!out && best !== null && price === best && rows.length > 1 && <Badge tone="forest">{t("Best price", "সেরা দাম")}</Badge>}
                </p>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-soft">
                  {out ? (
                    <span>{t("Out of stock", "স্টকে নেই")}</span>
                  ) : o.delivery_days ? (
                    <span className="inline-flex items-center gap-1">
                      <Truck size={12} aria-hidden />
                      {t(`Delivery in ${num(o.delivery_days)} days`, `${num(o.delivery_days)} দিনে ডেলিভারি`)}
                    </span>
                  ) : null}
                  {other && (
                    <Link href={editionHref(ed)} scroll={false} className="text-forest underline-offset-4 hover:underline">
                      {ed.pub_year ? t(`See the ${num(ed.pub_year)} edition`, `${num(ed.pub_year)} সালের সংস্করণ দেখুন`) : t("See this edition", "সংস্করণটি দেখুন")}
                    </Link>
                  )}
                </p>
              </div>
              <div className="text-right">
                <p className="font-semibold tabular-nums">{taka(price)}</p>
                {off > 0 && (
                  <p className="text-xs text-ink-soft">
                    <s className="tabular-nums">{taka(was!)}</s> <span className="text-forest">−{num(off)}%</span>
                  </p>
                )}
              </div>
              {o.url && !o.demo && !internal ? (
                <a href={o.url} target="_blank" rel="noopener noreferrer sponsored" className={btn}>
                  {t("Buy", "কিনুন")}
                  <ExternalLink size={14} aria-hidden />
                </a>
              ) : (
                <button
                  type="button"
                  disabled={out}
                  onClick={() => toast(t("Demo partner: ordering isn’t live yet", "ডেমো পার্টনার: অর্ডার এখনো চালু হয়নি"), "info")}
                  className={btn}
                >
                  {t("Buy", "কিনুন")}
                </button>
              )}
            </div>
          );
        })}
      </Card>
      {rows.some((r) => r.o.demo) && (
        <p className="mt-2 text-xs text-ink-soft">
          {t("Demo partner prices, for showing the feature only.", "ডেমো পার্টনারের দাম, শুধু ফিচারটি দেখানোর জন্য।")}
        </p>
      )}
    </section>
  );
}
