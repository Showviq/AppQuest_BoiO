import { notFound, permanentRedirect } from "next/navigation";
import { CatalogBusy } from "@/components/catalog/catalog-busy";
import { PieceView } from "@/components/catalog/piece-ui";
import { bookHref, pieceHref } from "@/lib/links";
import { getPiece, isCatalogUnavailable } from "@/server/catalog/db";

export const dynamic = "force-dynamic";

const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/**
 * A famous poem / story / essay: /piece/<slug> (catalog/RULES.md "Pieces"). An id or old key goes to
 * the slug; a piece that has since become a catalog book of its own goes to that book for good.
 */
export default async function PiecePage({ params }: { params: Promise<{ id: string }> }) {
  const key = decode((await params).id);
  let found;
  try {
    found = await getPiece(key);
  } catch (e) {
    if (isCatalogUnavailable(e)) return <CatalogBusy />;
    throw e;
  }
  if (!found) notFound();
  if (found.book) permanentRedirect(bookHref(found.book.slug ?? found.book.id));
  if (found.piece.slug && found.piece.slug !== key) permanentRedirect(pieceHref(found.piece.slug));
  return <PieceView piece={found.piece} />;
}
