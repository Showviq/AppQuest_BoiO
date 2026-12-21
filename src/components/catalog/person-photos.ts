"use client";

// Photos for lists that know an author only by id (the demo authors on Discover and in search):
// one request per page for all of them, remembered for the visit.

import { useEffect, useState } from "react";

const known = new Map<string, string | null>();

/** Person id → stored photo key, filled in after the page loads (letters until then). */
export function usePersonPhotos(ids: string[]): Record<string, string> {
  const key = ids.join(",");
  const [, setTick] = useState(0);
  useEffect(() => {
    const want = key.split(",").filter((id) => id && !known.has(id));
    if (!want.length) return;
    want.forEach((id) => known.set(id, null));
    let live = true;
    fetch(`/api/catalog/photos?ids=${want.join(",")}`)
      .then((r): Promise<Record<string, string>> | Record<string, string> => (r.ok ? r.json() : {}))
      .then((got) => {
        for (const [id, photo] of Object.entries(got)) known.set(id, photo);
        if (live) setTick((n) => n + 1);
      })
      .catch(() => want.forEach((id) => known.delete(id)));
    return () => {
      live = false;
    };
  }, [key]);
  const out: Record<string, string> = {};
  for (const id of ids) {
    const p = known.get(id);
    if (p) out[id] = p;
  }
  return out;
}
