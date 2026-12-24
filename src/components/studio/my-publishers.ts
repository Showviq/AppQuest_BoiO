"use client";

import { useEffect, useState } from "react";
import { useMe } from "@/components/me-store";
import type { MyPage } from "@/lib/reader-data";

/** The publishers I am on the team of; empty for nearly everyone. */
export function useMyPublishers(): MyPage[] {
  const id = useMe()?.id;
  const [list, setList] = useState<MyPage[]>([]);
  useEffect(() => {
    if (!id) return setList([]);
    let live = true;
    fetch("/api/me/publishers", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<{ publishers: MyPage[] }>) : { publishers: [] }))
      .catch(() => ({ publishers: [] as MyPage[] }))
      .then((r) => live && setList(r.publishers));
    return () => {
      live = false;
    };
  }, [id]);
  return list;
}
