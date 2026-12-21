import "server-only";
import { notFound, permanentRedirect } from "next/navigation";
import { type EntityType, resolveKey, seriesOfSet } from "@/server/catalog/db";

const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/**
 * One URL per book / author / publisher / series: /<base>/<slug>. Takes the URL key (slug, UUID, or an
 * old demo id listed in `legacy`), redirects permanently to the canonical slug URL when the key
 * is anything else, 404s when unknown, and returns the entity id. Catalog slugs win over demo
 * ids. Throws the DB error when the catalog is unavailable (pages show <CatalogBusy/>).
 */
export async function canonicalId(
  type: EntityType,
  base: "/book" | "/author" | "/publisher" | "/series",
  rawKey: string,
  legacy: Record<string, { slug: string }>,
  query = "",
): Promise<string> {
  const key = decode(rawKey);
  const r = await resolveKey(type, key);
  if (!r) {
    const old = Object.hasOwn(legacy, key) ? legacy[key] : undefined;
    if (old) permanentRedirect(`${base}/${encodeURIComponent(old.slug)}${query}`);
    // Volumes sold together have no page of their own: their series lists them one by one.
    const set = type === "work" ? await seriesOfSet(key) : null;
    if (set) permanentRedirect(`/series/${encodeURIComponent(set.slug ?? set.id)}`);
    notFound();
  }
  if (r.slug && r.slug !== key) permanentRedirect(`${base}/${encodeURIComponent(r.slug)}${query}`);
  return r.id;
}
