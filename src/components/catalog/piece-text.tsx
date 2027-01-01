// The text of a public-domain piece, read on the site (catalog.piece_text; docs/catalog/pieces.md "Pieces").
// A server component: no client JS. The fragment was sanitized when it was fetched
// (catalog/boio_catalog/piece_text.py); here every tag is checked again against the same closed
// vocabulary, and a fragment with anything else is not rendered at all.

/** The only tags a stored text may hold: paragraphs (p.v verse stanza, p.c centred, p.r right), h3, br, em, strong, span.i1–i8 (indent). */
const TAG_OK = /^<(?:\/?(?:p|h3|em|strong|span)|p class="[vcr]"|span class="i[1-8]"|br)>$/;

/** The fragment when every tag is allowed and no text holds a raw angle bracket; else null. */
export function safePieceHtml(html: string): string | null {
  for (const part of html.split(/(<[^>]*>)/)) {
    if (part.startsWith("<") ? !TAG_OK.test(part) : part.includes(">") || part.includes("<")) return null;
  }
  return html;
}

// Reading typography: serif Bangla, generous leading, a comfortable measure. Poems keep their
// line breaks, stanza gaps and indents (half the Wikisource indent, so lines fit on a phone).
const READING = [
  "mx-auto max-w-[34rem] font-serif text-[1.075rem] leading-[1.95] text-ink",
  "[&_p]:mb-5 [&_p]:[text-wrap:pretty]",
  "[&_p.v]:mb-7 [&_p.c]:text-center [&_p.r]:text-right",
  "[&_h3]:mb-3 [&_h3]:mt-8 [&_h3]:text-center [&_h3]:text-xl [&_h3]:font-semibold",
  "[&_span[class^=i]]:inline-block",
  "[&_.i1]:ps-[0.5em] [&_.i2]:ps-[1em] [&_.i3]:ps-[1.5em] [&_.i4]:ps-[2em] [&_.i5]:ps-[2.5em] [&_.i6]:ps-[3em] [&_.i7]:ps-[3.5em] [&_.i8]:ps-[4em]",
].join(" ");

export function PieceText({ html, lang = "bn" }: { html: string; lang?: string }) {
  const safe = safePieceHtml(html);
  if (!safe) return null;
  return <div lang={lang} className={READING} dangerouslySetInnerHTML={{ __html: safe }} />;
}
