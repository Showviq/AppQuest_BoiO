"use client";

// A reader asks for a book the catalog lacks (D-088). Authors and publishers ask on their own pages.

import { BookPlus } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { BookRequestForm, RequestList } from "@/components/catalog/book-request";
import { useT } from "@/components/i18n";
import { useMe } from "@/components/me-store";
import { BackButton, EmptyState, PageTitle, SectionHead, SkeletonList, buttonClass } from "@/components/ui";
import type { OwnerRequest } from "@/server/catalog/review";

export default function RequestBookPage() {
  return (
    <Suspense>
      <RequestBook />
    </Suspense>
  );
}

function RequestBook() {
  const t = useT();
  const me = useMe();
  const title = useSearchParams().get("title") ?? "";
  const [sent, setSent] = useState(0);
  const [requests, setRequests] = useState<OwnerRequest[]>([]);
  const load = useCallback(async () => {
    const r = await fetch("/api/catalog/book-request", { cache: "no-store" }).catch(() => null);
    if (r?.ok) setRequests(((await r.json()) as { requests: OwnerRequest[] }).requests);
  }, []);
  useEffect(() => {
    if (me) void load();
  }, [me, load, sent]);
  return (
    <>
      <BackButton href="/search" />
      <PageTitle>{t("Request a book", "বই যোগের অনুরোধ")}</PageTitle>
      {me === undefined ? (
        <SkeletonList rows={3} />
      ) : me === null ? (
        <EmptyState
          icon={BookPlus}
          title={t("Sign in to request a book", "অনুরোধ করতে সাইন ইন করুন")}
          action={
            <Link href="/login" className={buttonClass("primary", "sm")}>
              {t("Sign in", "সাইন ইন")}
            </Link>
          }
        />
      ) : (
        <>
          <BookRequestForm key={sent} title={sent ? "" : title} onSent={() => setSent((n) => n + 1)} />
          {requests.length > 0 && (
            <section className="mt-10">
              <SectionHead title={t("Your requests", "আপনার অনুরোধ")} />
              <RequestList requests={requests} />
            </section>
          )}
        </>
      )}
    </>
  );
}
