"use client";

import { Check, ExternalLink, Inbox, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { roleLabel, usePartner } from "@/components/partner-store";
import { Sheet } from "@/components/sheet";
import { useToast } from "@/components/toast";
import { BackButton, Badge, Button, Card, EmptyState, Field, PageTitle, Skeleton, buttonClass, textareaField } from "@/components/ui";

// DEMO ONLY: no admin auth. The real admin panel needs an admin role + audit log.
export default function AdminVerify() {
  const p = usePartner();
  const toast = useToast();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");

  if (!p.ready)
    return (
      <div role="status" aria-label="Loading">
        <Skeleton className="mt-16 h-9 w-1/2" />
        <Skeleton className="mt-6 h-40 rounded-2xl" />
      </div>
    );

  const pending = p.app?.status === "pending" ? p.app : null;

  return (
    <>
      <BackButton href="/partner" />
      <PageTitle action={<Badge>Demo admin</Badge>}>Verification</PageTitle>

      {!pending ? (
        <EmptyState
          icon={Inbox}
          title="No pending applications"
          action={
            <Link href="/partner" className={buttonClass("outline", "sm")}>
              Partner page
            </Link>
          }
        />
      ) : (
        <Card className="p-5">
          <Badge tone="gold">{roleLabel[pending.role]}</Badge>
          <p className="mt-2 break-words text-xl font-semibold">{pending.name}</p>
          <dl className="mt-3 grid gap-2 text-sm">
            <div className="flex min-w-0 gap-2">
              <dt className="w-12 shrink-0 text-ink-soft">Link</dt>
              <dd className="min-w-0">
                <a
                  href={pending.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 break-all text-forest underline-offset-4 hover:underline"
                >
                  {pending.link} <ExternalLink size={12} className="shrink-0" aria-hidden />
                  <span className="sr-only">(opens in new tab)</span>
                </a>
              </dd>
            </div>
            <div className="flex min-w-0 gap-2">
              <dt className="w-12 shrink-0 text-ink-soft">Proof</dt>
              <dd className="min-w-0 break-words">{pending.proof}</dd>
            </div>
          </dl>
          <div className="mt-6 grid grid-cols-2 gap-3">
            <Button
              onClick={() => {
                p.decide("approved");
                toast("Approved", "success");
              }}
            >
              <Check size={18} aria-hidden /> Approve
            </Button>
            <Button variant="outline" onClick={() => setRejecting(true)}>
              <X size={18} aria-hidden /> Reject
            </Button>
          </div>
        </Card>
      )}

      <Sheet open={rejecting} onClose={() => setRejecting(false)} title="Reason">
        <Field
          label="Rejection reason"
          hint={reason.trim().length < 5 ? "At least 5 characters" : undefined}
        >
          {(a) => (
            <textarea {...a} value={reason} onChange={(e) => setReason(e.target.value)} rows={3} className={textareaField} />
          )}
        </Field>
        <Button
          variant="danger"
          size="lg"
          className="mt-4 w-full"
          disabled={reason.trim().length < 5}
          onClick={() => {
            p.decide("rejected", reason.trim());
            setRejecting(false);
            setReason("");
            toast("Rejected", "error");
          }}
        >
          Reject
        </Button>
      </Sheet>
    </>
  );
}
