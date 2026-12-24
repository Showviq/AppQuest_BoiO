"use client";

// A publisher page's Manage tab: Events & stall and Promotions. Only a UI: publisher-manage.tsx marks them Demo.

import { useState } from "react";
import { useLang, useT } from "@/components/i18n";
import { Sheet } from "@/components/sheet";
import { Campaigns, Releases } from "@/components/studio/dashboard";
import { type PlanId, publisherPlans, usePromoDemo } from "@/components/studio/promo-demo";
import { useToast } from "@/components/toast";
import { Accordion, Badge, Button, Field, field } from "@/components/ui";
import { books } from "@/lib/mock-data";

export function PublisherEvents() {
  const t = useT();
  const toast = useToast();
  const demo = usePromoDemo();
  const [stall, setStall] = useState<string | null>(null);
  const value = stall ?? demo.stall ?? "";
  return (
    <>
      <div className="mb-6 rounded-2xl border border-line bg-surface px-4 shadow-xs">
        <Accordion title={t("Boi Mela stall", "বইমেলার স্টল")} meta={demo.stall}>
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!value.trim()) return;
              demo.setStall(value.trim());
              toast(t("Stall saved", "স্টল সংরক্ষিত"), "success");
            }}
          >
            <Field label={t("Stall number", "স্টল নম্বর")} className="min-w-0 flex-1">
              {(a) => <input {...a} className={field} placeholder="214" autoComplete="off" value={value} onChange={(e) => setStall(e.target.value)} />}
            </Field>
            <Button type="submit" className="h-12 shrink-0" disabled={!value.trim()}>
              {t("Save", "সংরক্ষণ")}
            </Button>
          </form>
        </Accordion>
      </div>
      <h2 className="mb-1 font-semibold">{t("Releases and launches", "প্রকাশ ও উন্মোচন")}</h2>
      <Releases />
    </>
  );
}

export function PublisherPromotions() {
  const t = useT();
  const { lang } = useLang();
  const toast = useToast();
  const demo = usePromoDemo();
  const [plan, setPlan] = useState<PlanId | null>(null);
  const [bookId, setBookId] = useState(books[0].id);
  const chosen = publisherPlans.find((x) => x.id === plan);
  const titleOf = (id: string) => {
    const b = books.find((x) => x.id === id);
    return lang === "bn" ? b?.title : b?.titleAlt;
  };
  return (
    <>
      <div className="mb-6 rounded-2xl border border-line bg-surface px-4 shadow-xs">
        <Accordion title={t("Promote", "প্রচার করুন")} meta={t("Invoice", "ইনভয়েস")}>
          <ul className="grid gap-3">
            {publisherPlans.map((x) => (
              <li key={x.id} className="rounded-xl border border-line p-3">
                <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                  <span className="font-semibold text-ink">{t(...x.name)}</span>
                  <span className="text-sm tabular-nums">{t(...x.price)}</span>
                </div>
                <ul className="mt-1 list-disc pl-5 text-sm">
                  {x.perks.map((k) => (
                    <li key={k[0]}>{t(...k)}</li>
                  ))}
                </ul>
                <Button variant="outline" size="sm" className="mt-3" onClick={() => setPlan(x.id)}>
                  {t("Request", "অনুরোধ")}
                </Button>
              </li>
            ))}
          </ul>
          {demo.plans.length > 0 && (
            <ul className="mt-4 divide-y divide-line text-sm">
              {demo.plans.map((r) => {
                const p = publisherPlans.find((x) => x.id === r.plan);
                return (
                  <li key={r.at} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span className="min-w-0 text-ink">
                      {p && t(...p.name)}
                      {r.bookId && ` · ${titleOf(r.bookId)}`}
                    </span>
                    <Badge tone="gold">{t("Invoice requested", "ইনভয়েস চাওয়া হয়েছে")}</Badge>
                  </li>
                );
              })}
            </ul>
          )}
        </Accordion>
      </div>
      <h2 className="mb-1 font-semibold">{t("Campaigns", "ক্যাম্পেইন")}</h2>
      <Campaigns />

      <Sheet open={plan !== null} onClose={() => setPlan(null)} title={chosen ? t(...chosen.name) : ""}>
        {chosen && (
          <>
            <p className="text-2xl font-semibold">{t(...chosen.price)}</p>
            {chosen.id === "boost" && (
              <Field label={t("Book", "বই")} className="mt-4">
                {(a) => (
                  <select {...a} className={field} value={bookId} onChange={(e) => setBookId(e.target.value)}>
                    {books.map((b) => (
                      <option key={b.id} value={b.id}>
                        {titleOf(b.id)}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            )}
            <Button
              size="lg"
              className="mt-6 w-full"
              onClick={() => {
                demo.requestPlan(chosen.id, chosen.id === "boost" ? bookId : undefined);
                setPlan(null);
                toast(t("Invoice requested", "ইনভয়েস চাওয়া হয়েছে"), "success");
              }}
            >
              {t("Request invoice", "ইনভয়েস চান")}
            </Button>
          </>
        )}
      </Sheet>
    </>
  );
}
