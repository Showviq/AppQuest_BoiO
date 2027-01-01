// A reader's browser failed to load an outside resource (docs/catalog/pieces.md "External links"): tell the server once per
// URL per visit. No user data: the URL, what it was and where it was shown.
export type LinkKind = "cover" | "photo" | "audio" | "text" | "link";

export function reportBrokenLink(url: string, kind: LinkKind, entity?: { type: string; id: string }) {
  if (typeof window === "undefined" || !url) return;
  const key = `boio:link:${url}`;
  try {
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
  } catch {}
  const body = JSON.stringify({ url, kind, entity_type: entity?.type, entity_id: entity?.id });
  const sent = navigator.sendBeacon?.("/api/catalog/link-issue", new Blob([body], { type: "application/json" }));
  if (!sent) fetch("/api/catalog/link-issue", { method: "POST", body, headers: { "content-type": "application/json" }, keepalive: true }).catch(() => {});
}
