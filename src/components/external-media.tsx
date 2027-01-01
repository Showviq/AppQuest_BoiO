"use client";

import { useState, type ImgHTMLAttributes, type ReactNode } from "react";
import { reportBrokenLink, type LinkKind } from "@/lib/link-report";

/**
 * An outside image (cover, photo) that reports itself when it fails to load and shows `fallback`
 * instead (docs/catalog/pieces.md "External links"): the reader never sees a broken box.
 */
export function ExternalImg({
  src,
  kind,
  entity,
  fallback = null,
  ...img
}: ImgHTMLAttributes<HTMLImageElement> & { src: string; kind: LinkKind; entity?: { type: string; id: string }; fallback?: ReactNode }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <>{fallback}</>;
  return (
    // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- remote files of varying size; alt comes in img
    <img
      {...img}
      src={src}
      onError={() => {
        setFailed(true);
        reportBrokenLink(src, kind, entity);
      }}
    />
  );
}
