// A YouTube video on a review (D-079): the reader pastes a link, we keep only the 11-character id and
// build the player's address ourselves. No link a reader typed is ever stored or shown.

const HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtube-nocookie.com", "www.youtube-nocookie.com"]);
/** Words of 11 letters that stand where an id would in an embed link of a playlist or a channel. */
const NOT_IDS = new Set(["videoseries", "live_stream"]);

export const isVideoId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{11}$/.test(v) && !NOT_IDS.has(v);

/** The video id in a YouTube link (watch, youtu.be, shorts, live, embed), or null. Share text around the link is fine. */
export function youtubeId(text: string): string | null {
  const word = text.trim().split(/\s+/).find((w) => /youtu/i.test(w));
  if (!word) return null;
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(word) ? word : `https://${word}`);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const path = url.pathname.split("/").filter(Boolean);
  let id: string | null | undefined;
  if (url.hostname === "youtu.be") id = path[0];
  else if (HOSTS.has(url.hostname)) id = path[0] === "watch" ? url.searchParams.get("v") : /^(shorts|live|embed|v)$/.test(path[0] ?? "") ? path[1] : null;
  return isVideoId(id) ? id : null;
}

/** The player, loaded only after the reader taps play (so it may start at once). */
export const playerSrc = (id: string) => `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0`;
