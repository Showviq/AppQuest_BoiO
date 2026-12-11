import { notFound } from "next/navigation";
import { CatalogBusy } from "@/components/catalog/catalog-busy";
import { PieceListView } from "@/components/catalog/piece-ui";
import { authorPieceList, isCatalogUnavailable, type PieceKind } from "@/server/catalog/db";

export const dynamic = "force-dynamic";

const KINDS: PieceKind[] = ["poem", "story", "novella", "essay"];
const SIZE = 100;

/**
 * /piece?by=<person id>&kind=poem&q=…&page=2: all of an author's pieces with a page, in reading order
 * (year, then Bangla title), 100 a page; `q` searches their titles. The author page shows the most
 * famous 100 and links here.
 */
export default async function PieceListPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const by = one(sp.by) ?? "";
  const k = one(sp.kind);
  const kind = KINDS.includes(k as PieceKind) ? (k as PieceKind) : null;
  const page = Math.min(1000, Math.max(1, Number.parseInt(one(sp.page) ?? "1", 10) || 1));
  const q = (one(sp.q) ?? "").trim().slice(0, 120);
  let found;
  try {
    found = await authorPieceList(by, kind, page, SIZE, q);
  } catch (e) {
    if (isCatalogUnavailable(e)) return <CatalogBusy />;
    throw e;
  }
  if (!found || (found.pieces.length === 0 && !q)) notFound();
  return <PieceListView {...found} kind={kind} page={page} size={SIZE} q={q} />;
}
