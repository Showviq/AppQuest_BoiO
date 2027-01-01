// How well words match a name: Bangla, English and Banglish spellings, case-insensitive. Pure, no React.

const norm = (s: string) =>
  s
    .normalize("NFC")
    .toLowerCase()
    .replace(/[‌‍]/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/(.)\1+/g, "$1")
    .replace(/\s+/g, " ")
    .trim();

/** Banglish variants collapse to one form: shonar → sanar, humaiun ≈ humayun. */
const fold = (s: string) =>
  norm(s)
    .replace(/sh/g, "s")
    .replace(/oo|ou/g, "u")
    .replace(/ee/g, "i")
    .replace(/w/g, "o")
    .replace(/z/g, "j")
    .replace(/v/g, "b")
    .replace(/ph/g, "f")
    .replace(/y/g, "i")
    .replace(/o/g, "a");

/** 3 exact · 2 prefix (of any word) · 1 contains · 0 none. */
export function matchScore(fields: (string | undefined)[], q: string): number {
  const nq = norm(q);
  const fq = fold(q);
  if (!nq) return 0;
  let best = 0;
  for (const f of fields) {
    if (!f) continue;
    const nf = norm(f);
    const ff = fold(f);
    if (nf === nq || ff === fq) return 3;
    const words = [...nf.split(" "), ...ff.split(" ")];
    if (nf.startsWith(nq) || ff.startsWith(fq) || words.some((w) => w.startsWith(nq) || w.startsWith(fq))) best = Math.max(best, 2);
    else if (nf.includes(nq) || ff.includes(fq)) best = Math.max(best, 1);
  }
  return best;
}
