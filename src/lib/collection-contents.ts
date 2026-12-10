// Which books a collection holds (catalog work_content, linked items only), remembered on the
// client when its book page renders, so the log sheet can offer "Also mark the N books inside as
// read?" (docs/07-catalog-plan.md part B: reading goals count তিন গোয়েন্দা ভলিউম ১ as three books).
// Ratings are never copied into the books inside.

import type { Book } from "@/lib/mock-data";

const inside = new Map<string, Book[]>();

/** Called by the book page of a collection with the works it holds (as Books). */
export function rememberContents(collectionId: string, books: Book[]) {
  if (books.length) inside.set(collectionId, books);
  else inside.delete(collectionId);
}

/** The linked books inside a collection, if its page was opened in this session. */
export function contentsOf(collectionId: string): Book[] {
  return inside.get(collectionId) ?? [];
}
