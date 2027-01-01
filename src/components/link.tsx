"use client";

import NextLink from "next/link";
import { type ComponentProps, useState } from "react";

/**
 * next/link for books, authors, publishers, series and pieces. Next prefetches every link that comes into view, and for
 * these pages that reads the catalog, once per book in a list. Here it waits until a pointer or the keyboard reaches
 * the link, so only what may be opened is asked for. Every other link: next/link.
 */
export default function Link({ onPointerEnter, onFocus, ...props }: Omit<ComponentProps<typeof NextLink>, "prefetch">) {
  const [near, setNear] = useState(false);
  return (
    <NextLink
      {...props}
      prefetch={near ? null : false}
      onPointerEnter={(e) => {
        setNear(true);
        onPointerEnter?.(e);
      }}
      onFocus={(e) => {
        setNear(true);
        onFocus?.(e);
      }}
    />
  );
}
