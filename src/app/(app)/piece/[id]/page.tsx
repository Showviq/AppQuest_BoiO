import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { CatalogBusy } from "@/components/catalog/catalog-busy";
import { PieceView } from "@/components/catalog/piece-ui";
import { PieceText, safePieceHtml } from "@/components/catalog/piece-text";
import { bookHref, pieceHref } from "@/lib/links";
import { getPiece, isCatalogUnavailable } from "@/server/catalog/db";
import { catalogMeta } from "@/server/catalog/page-meta";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  return catalogMeta("piece", (await params).id);
}

const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/**
 * A famous poem / story / essay: /piece/<slug> (docs/catalog/pieces.md "Pieces"). An id or old key goes to
 * the slug; a piece that has since become a catalog book of its own goes to that book for good.
 * A public-domain text is read right here (server-rendered, from catalog.piece_text).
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
  const { text, ...piece } = found.piece;
  // the text goes to the page as server-rendered HTML only, not again as a client prop
  const html = text && safePieceHtml(text.html);
  return (
    <PieceView piece={{ ...piece, text: html ? { html: "", source_url: text.source_url, chars: text.chars } : null }}>
      {html ? <PieceText html={html} /> : null}
    </PieceView>
  );
}
