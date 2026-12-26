"use client";

import { rememberShown } from "@/components/social/readers-store";
import { useRead } from "@/components/social/use-read";
import type { ActivityItem, ActivityPage } from "@/lib/activity";
import { rememberBooks } from "@/lib/mock-data";

const NONE: ActivityItem[] = [];
const remember = (page: ActivityPage) => {
  rememberBooks(page.books);
  rememberShown(page);
};

/** A short list that isn't paged (a rail, a book's first reviews, one item): its names and books are known before it is drawn. */
export function useItems(url: string | null) {
  const { data, failed, retry } = useRead<ActivityPage>(url, remember);
  return { items: data?.items ?? NONE, total: data?.total, next: data?.next ?? null, ready: !!data, failed, retry };
}

/** The items of one kind, as the cards want them. */
export const logsOf = (items: ActivityItem[]) => items.flatMap((i) => (i.kind === "log" ? [i.log] : []));
export const highlightsOf = (items: ActivityItem[]) => items.flatMap((i) => (i.kind === "highlight" ? [i.highlight] : []));
export const shelvesOf = (items: ActivityItem[]) => items.flatMap((i) => (i.kind === "shelf" ? [i.shelf] : []));
