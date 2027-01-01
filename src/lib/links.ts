// URLs of the one page per book / author / publisher (catalog + Boi-O layers).
// The key is the readable slug; a work id or an old demo id also works (the page redirects).

import { MOCK_PEOPLE, MOCK_PUBLISHERS } from "@/lib/mock/catalog-map";
import { getBook } from "@/lib/mock-data";

const enc = (k: string) => encodeURIComponent(k);

/** /book/<slug>. Takes a work id, slug or old demo id. */
export const bookHref = (key: string) => `/book/${enc(getBook(key)?.slug ?? key)}`;
/** An audiobook page (a recording hosted by us is its own title, D-115): /audio/<audiobook id>. */
export const audioHref = (audioId: string) => `/audio/${enc(audioId)}`;
/** /author/<slug or person id>. */
export const authorHref = (key: string) => `/author/${enc(key)}`;
/** /publisher/<slug or publisher id>. */
export const publisherHref = (key: string) => `/publisher/${enc(key)}`;

/** /series/<slug or series id>. */
export const seriesHref = (key: string) => `/series/${enc(key)}`;

/** A famous poem / story / essay page (catalog.piece, docs/catalog/pieces.md "Pieces"): /piece/<slug>. */
export const pieceHref = (key: string) => `/piece/${enc(key)}`;
/** A piece a reader posted themselves (D-086): /pieces/<id>. Catalog pieces of popular authors use pieceHref. */
export const postedPieceHref = (id: string) => `/pieces/${enc(id)}`;

/** Author link for a demo author entry (lib/search): their catalog slug when mapped. */
export const mockAuthorHref = (mockId: string) => authorHref(MOCK_PEOPLE[mockId]?.slug ?? mockId);
/** Publisher link for a demo publisher (lib/mock/market): their catalog slug when mapped. */
export const mockPublisherHref = (mockId: string) => publisherHref(MOCK_PUBLISHERS[mockId]?.slug ?? mockId);
