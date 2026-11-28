"use client";

import { BadgeCheck, Coins, Megaphone, Store, UsersRound } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { publisherPlans, roleLabel, usePartner, type PlanId } from "@/components/partner-store";
import { Sheet } from "@/components/sheet";
import { StudioDashboard } from "@/components/studio/dashboard";
import { useToast } from "@/components/toast";
import { Accordion, BackButton, Badge, Button, Card, Field, PageTitle, Skeleton, buttonClass, field, textareaField } from "@/components/ui";
import { books } from "@/lib/mock-data";

const when = (t: number) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

export default function Studio() {
  const p = usePartner();
  const toast = useToast();
  const [post, setPost] = useState("");
  const [plan, setPlan] = useState<PlanId | null>(null);
  const [bookId, setBookId] = useState(books[0].id);
  const [stall, setStall] = useState<string | null>(null);

  if (!p.ready)
    return (
      <div role="status" aria-label="Loading">
        <Skeleton className="mt-16 h-9 w-1/3" />
        <Skeleton className="mt-6 h-24 rounded-2xl" />
      </div>
    );

  if (p.app?.status !== "approved") {
    return (
      <>
        <BackButton href="/more" />
        <PageTitle>Studio</PageTitle>
        <Card className="p-5">
          <p className="flex items-center gap-2 font-medium">
            <BadgeCheck size={18} className="shrink-0 text-forest" aria-hidden /> For verified authors and publishers
          </p>
          <Link href="/partner" className={buttonClass("primary", "md", "mt-4")}>
            {p.app ? "See application" : "Apply"}
          </Link>
        </Card>
      </>
    );
  }

  const { role, name } = p.app;
  const isPub = role === "publisher";
  const chosen = publisherPlans.find((x) => x.id === plan);

  const stats = isPub
    ? [
        { label: "Followers", value: 0, icon: UsersRound },
        { label: "Promotions", value: p.plans.length, icon: Megaphone },
        { label: "Stall", value: p.stall || "—", icon: Store },
      ]
    : [
        { label: "Followers", value: 0, icon: UsersRound },
        { label: "Posts", value: p.posts.length, icon: Megaphone },
        { label: "Tips", value: "৳0", icon: Coins },
      ];

  return (
    <>
      <BackButton href="/more" />
      <PageTitle>Studio</PageTitle>

      <div className="flex items-center gap-4">
        <div aria-hidden className="grid size-16 shrink-0 place-items-center rounded-full bg-forest font-serif text-2xl text-on-forest">
          {name.charAt(0).toUpperCase()}
        </div>
        <div className="min-w-0">
          <p className="flex items-center gap-1 break-words text-xl font-semibold">
            {name} <BadgeCheck size={18} className="shrink-0 text-forest" aria-hidden />
            <span className="sr-only">(verified)</span>
          </p>
          <p className="text-sm text-ink-soft">{roleLabel[role]}</p>
        </div>
      </div>

      <dl className="mt-6 grid grid-cols-3 divide-x divide-line rounded-2xl border border-line bg-surface py-4 text-center shadow-xs">
        {stats.map((s) => (
          <div key={s.label} className="flex min-w-0 flex-col-reverse px-1">
            <dt className="flex items-center justify-center gap-1 text-xs text-ink-soft">
              <s.icon size={12} aria-hidden /> {s.label}
            </dt>
            <dd className="truncate text-2xl font-semibold tabular-nums">{s.value}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-8 rounded-2xl border border-line bg-surface px-4 shadow-xs">
        <Accordion title="Announcement" defaultOpen>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!post.trim()) return;
              p.addPost(post.trim());
              setPost("");
              toast("Posted to followers", "success");
            }}
          >
            <Field label="Message" aside={<span className="text-xs tabular-nums text-ink-soft">{post.length}/280</span>}>
              {(a) => (
                <textarea
                  {...a}
                  value={post}
                  onChange={(e) => setPost(e.target.value)}
                  maxLength={280}
                  rows={3}
                  placeholder={isPub ? "New release, offer, fair news…" : "Writing update, new book…"}
                  className={textareaField}
                />
              )}
            </Field>
            <Button type="submit" className="mt-3" disabled={!post.trim()}>
              Post
            </Button>
          </form>
          {p.posts.length > 0 && (
            <ul className="mt-4 divide-y divide-line">
              {p.posts.map((x) => (
                <li key={x.at} className="break-words py-2 text-ink">
                  {x.text} <span className="text-xs text-ink-soft">· {when(x.at)}</span>
                </li>
              ))}
            </ul>
          )}
        </Accordion>

        {isPub ? (
          <>
            <Accordion title="Boi Mela stall" meta={p.stall}>
              <form
                className="flex items-end gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!stall?.trim()) return;
                  p.setStall(stall.trim());
                  toast("Stall saved", "success");
                }}
              >
                <Field label="Stall number" className="min-w-0 flex-1">
                  {(a) => (
                    <input
                      {...a}
                      className={field}
                      placeholder="e.g. Stall 214"
                      autoComplete="off"
                      value={stall ?? p.stall ?? ""}
                      onChange={(e) => setStall(e.target.value)}
                    />
                  )}
                </Field>
                <Button type="submit" className="h-12 shrink-0" disabled={!(stall ?? p.stall ?? "").trim()}>
                  Save
                </Button>
              </form>
              <p className="mt-2 text-sm">Shown in the app and the USSD stall finder.</p>
            </Accordion>
            <Accordion title="Promote" meta="Invoice">
              <ul className="grid gap-3">
                {publisherPlans.map((x) => (
                  <li key={x.id} className="rounded-xl border border-line p-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                      <span className="font-semibold text-ink">{x.name}</span>
                      <span className="text-sm tabular-nums">{x.price}</span>
                    </div>
                    <ul className="mt-1 list-disc pl-5 text-sm">
                      {x.perks.map((k) => (
                        <li key={k}>{k}</li>
                      ))}
                    </ul>
                    <Button variant="outline" size="sm" className="mt-3" onClick={() => setPlan(x.id)}>
                      Request
                    </Button>
                  </li>
                ))}
              </ul>
              {p.plans.length > 0 && (
                <ul className="mt-4 divide-y divide-line text-sm">
                  {p.plans.map((r) => (
                    <li key={r.at} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <span className="min-w-0 text-ink">
                        {publisherPlans.find((x) => x.id === r.plan)?.name}
                        {r.bookId && ` · ${books.find((b) => b.id === r.bookId)?.titleAlt}`}
                      </span>
                      <Badge tone="gold">Invoice requested</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </Accordion>
          </>
        ) : (
          <Accordion title="Tips" meta="CaaS">
            <p>Readers tip ৳2 / ৳5 / ৳10 from mobile balance. Boi-O keeps 15%.</p>
            <p className="mt-2 text-sm">Opens when Applink CaaS is live.</p>
          </Accordion>
        )}
      </div>

      <StudioDashboard />

      <Sheet open={plan !== null} onClose={() => setPlan(null)} title={chosen?.name ?? ""}>
        {chosen && (
          <>
            <p className="text-2xl font-semibold">{chosen.price}</p>
            {chosen.id === "boost" && (
              <Field label="Book" className="mt-4">
                {(a) => (
                  <select {...a} className={field} value={bookId} onChange={(e) => setBookId(e.target.value)}>
                    {books.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.titleAlt}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            )}
            <p className="mt-3 text-sm text-ink-soft">We email an invoice. Starts after payment.</p>
            <Button
              size="lg"
              className="mt-6 w-full"
              onClick={() => {
                p.requestPlan(chosen.id, chosen.id === "boost" ? bookId : undefined);
                setPlan(null);
                toast("Invoice requested", "success");
              }}
            >
              Request invoice
            </Button>
          </>
        )}
      </Sheet>
    </>
  );
}
