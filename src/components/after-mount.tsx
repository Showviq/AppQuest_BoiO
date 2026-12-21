"use client";

import { useEffect, useState, type ReactNode } from "react";

/** `fallback` in the server's HTML and the first client render, `children` once mounted: for things only
 * this device knows (localStorage), so hydration matches. */
export function AfterMount({ children, fallback }: { children: ReactNode; fallback: ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return <>{mounted ? children : fallback}</>;
}
