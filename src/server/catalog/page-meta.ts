import "server-only";
import type { Metadata } from "next";
import { getPerson, getPiece, getPublisher, getSeries, getWork, resolveKey } from "@/server/catalog/db";

const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/** Descriptions that need no source link beside them: a Boi-O summary, or text people wrote here. */
const OWN_TEXT = new Set(["boio", "author", "publisher", "librarian"]);

/** Names in the page's own script first; the second one only when it says something else. */
const both = (a?: string | null, b?: string | null) => [...new Set([a?.trim(), b?.trim()].filter(Boolean))].join(" · ");

/** A search result or shared link shows about this much; cut at a word, never inside one. */
const short = (t?: string | null) => {
  const s = t?.replace(/\s+/g, " ").trim();
  if (!s) return undefined;
  return s.length <= 200 ? s : `${s.slice(0, 199).replace(/\s+\S*$/, "")}…`;
};

const meta = (title: string, description?: string, type: "book" | "profile" | "article" | "website" = "website"): Metadata =>
  title ? { title: `${title} | Boi-O`, description, openGraph: { title, description, type, siteName: "Boi-O" } } : {};

/**
 * Browser title and link preview of a catalog page, from the same cached rows the page reads.
 * Never throws and never decides a 404 or redirect: the page does that. Wikipedia's text is left out of the
 * description: it may only be shown with its source link (docs/catalog/abouts.md "Author profiles and AI summaries").
 */
export async function catalogMeta(type: "work" | "person" | "publisher" | "series" | "piece", rawKey: string): Promise<Metadata> {
  const key = decode(rawKey);
  try {
    if (type === "piece") {
      const p = (await getPiece(key))?.piece;
      return p ? meta(both(p.title, p.author.name), undefined, "article") : {};
    }
    const id = (await resolveKey(type, key))?.id;
    if (!id) return {};
    if (type === "person") {
      const p = await getPerson(id);
      return p ? meta(both(p.name_bn, p.name_rom), short(p.bio_bn ?? p.bio_en), "profile") : {};
    }
    if (type === "publisher") {
      const p = await getPublisher(id);
      return p ? meta(both(p.name_bn, p.name_en)) : {};
    }
    if (type === "series") {
      const s = await getSeries(id);
      return s ? meta(both(s.title, s.title_rom)) : {};
    }
    const w = await getWork(id);
    if (!w) return {};
    const writers = w.authors.filter((a) => a.role === (w.anthology ? "editor" : "author")).slice(0, 2);
    const own = OWN_TEXT.has(w.description_source ?? "") ? w.description : null;
    return meta(both(w.title, writers.map((a) => a.name).join(", ")), short(own), "book");
  } catch {
    return {};
  }
}
