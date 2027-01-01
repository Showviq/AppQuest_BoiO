"use client";

import { type ReactNode, useState } from "react";

/** Draws a sheet from the first time it is open: with a `dynamic()` child, its code is fetched only then. It stays after, to close with its animation. */
export function OnceOpened({ open, children }: { open: boolean; children: ReactNode }) {
  const [used, setUsed] = useState(open);
  if (open && !used) setUsed(true);
  return used || open ? children : null;
}
