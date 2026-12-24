"use client";

import { useCallback, useEffect, useState } from "react";
import { useMe } from "@/components/me-store";
import { usePostsVersion } from "@/components/social/posts-store";
import type { MyPosts } from "@/lib/reader-data";

const NONE: MyPosts = { pages: [], posts: [], stories: [], own: 0, more: false };

/** The author pages I own and what I posted (GET /api/me/posts). null while loading; no pages = I can't post. */
export function useMyPosts() {
  const me = useMe();
  const version = usePostsVersion();
  const [data, setData] = useState<MyPosts | null>(null);
  const load = useCallback(async () => {
    const r = await fetch("/api/me/posts", { cache: "no-store" }).catch(() => null);
    setData(r?.ok ? ((await r.json()) as MyPosts) : NONE);
  }, []);
  useEffect(() => {
    if (me) void load();
    else if (me === null) setData(NONE);
  }, [me, load, version]);
  return { data };
}
