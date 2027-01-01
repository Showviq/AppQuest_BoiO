// Sacred texts (D-121): one page for each text of our own list (sacred-texts.json; its rules: docs/catalog/types.md "Scripture").
// This part is for the browser: what the list says is read on the server (server/catalog/sacred.ts).

/** Its cover is one of ours, without letters: the name is set on it in the reader's language. */
export const isSacredCover = (url: string | null | undefined): url is string => Boolean(url?.startsWith("/sacred/"));
export const isPlainCover = (url: string) => url.startsWith("/sacred/plain/");
