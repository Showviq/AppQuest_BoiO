import "server-only";
import { permanentRedirect } from "next/navigation";
import { type EntityType, resolveKey } from "@/server/catalog/db";

/** Old /catalog/... URLs → the one page per entity, straight to its slug when the catalog answers. */
export async function legacyRedirect(type: EntityType, base: "/book" | "/author" | "/publisher", id: string, query = ""): Promise<never> {
  let key = id;
  try {
    key = (await resolveKey(type, id))?.slug ?? id;
  } catch {}
  permanentRedirect(`${base}/${encodeURIComponent(key)}${query}`);
}
