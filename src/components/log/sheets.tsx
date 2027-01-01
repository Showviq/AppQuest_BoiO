"use client";

// The review and progress sheets for pages that show a button to open them: their forms are fetched on the first
// open, or ahead of it with readySheets(). Sheets that are loaded on demand themselves import the forms directly.

import dynamic from "next/dynamic";
import type { ComponentProps } from "react";
import { OnceOpened } from "@/components/once-opened";

const review = () => import("@/components/log/review-form");
const update = () => import("@/components/log/update-form");
const LazyReview = dynamic(() => import("@/components/log/review-form").then((m) => m.ReviewSheet), { ssr: false });
const LazyUpdate = dynamic(() => import("@/components/log/update-form").then((m) => m.UpdateSheet), { ssr: false });

/** A pointer or the keyboard is near the buttons: fetch both forms, so the tap finds them here. */
export const readySheets = () => void Promise.all([review(), update()]).catch(() => {});

export function ReviewSheet(props: ComponentProps<typeof LazyReview>) {
  return (
    <OnceOpened open={props.open}>
      <LazyReview {...props} />
    </OnceOpened>
  );
}

export function UpdateSheet(props: ComponentProps<typeof LazyUpdate>) {
  return (
    <OnceOpened open={props.open}>
      <LazyUpdate {...props} />
    </OnceOpened>
  );
}
