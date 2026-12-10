// Phonetic key of a Latin-script query, the same as catalog/boio_catalog/text.py title_phon_keys()
// gives for Latin text (main key only): consonant skeleton, spelling variants folded
// (bh/v→b, sh→s, z→j, ph/f→p, aspirate h, y and w dropped, doubles collapsed, d=t, vowels dropped
// except a word-initial one). Series store the keys of every spelling of their name
// (catalog.series.phon), so "mishir ali" and "tin goenda" find মিসির আলি and তিন গোয়েন্দা.
// Bangla queries are matched by catalog.series_fold instead (no romanizer here).

const STOP = new Set(["the", "a", "an", "of", "and", "in", "on", "to", "for", "at", "by"]);
const ROMAN: Record<string, string> = Object.fromEntries(
  "i ii iii iv v vi vii viii ix x xi xii xiii xiv xv".split(" ").map((r, i) => [r, String(i + 1)]),
);
const VOWELS = new Set(["a", "e", "i", "o", "u"]);

/** text.py _fold_word for a Latin word (ch read as চ). */
function foldWord(w: string): string {
  w = w.replaceAll("x", "ks").replaceAll("q", "k").replaceAll("ck", "k").replaceAll("z", "j");
  w = w.replace(/c(?!h)(?=[eiy])/g, "s").replace(/c(?!h)/g, "k");
  w = w.replaceAll("ph", "f").replaceAll("f", "p").replaceAll("v", "b").replaceAll("w", "").replaceAll("y", "");
  w = w.replaceAll("sh", "s").replaceAll("chh", "c").replaceAll("ch", "c");
  w = w.replace(/ng(?=[kg])/g, "n");
  if (w.length > 1 && w.endsWith("h")) w = w.slice(0, -1);
  const k: string[] = [];
  for (let j = 0; j < w.length; j++) {
    const c = w[j];
    if (VOWELS.has(c)) {
      if (j === 0) k.push("a");
    } else if (c === "h" && j && !VOWELS.has(w[j - 1])) {
      continue;
    } else if (!k.length || k[k.length - 1] !== c) {
      k.push(c);
    }
  }
  return k.join("");
}

/** The phonetic key of a Latin query, or null (Bangla text, or a skeleton shorter than minLen). */
export function latinPhonKey(q: string, minLen = 4): string | null {
  const s = q.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
  if (/[^\x00-\x7f]/.test(s)) return null;
  const parts: string[] = [];
  for (const w of s.match(/[a-z0-9_]+/g) ?? []) {
    if (STOP.has(w)) continue;
    for (let tok of w.match(/[a-z]+|[0-9]+/g) ?? []) {
      if (ROMAN[tok]) tok = ROMAN[tok];
      if (/^\d+$/.test(tok)) {
        parts.push(tok);
        continue;
      }
      tok = tok.replaceAll("tion", "shan").replace(/(?<=.)gh/g, "").replace(/^kn/, "n");
      parts.push(foldWord(tok).replaceAll("d", "t"));
    }
  }
  const key = parts.join("").replace(/(.)\1+/g, "$1");
  return key.length >= minLen ? key : null;
}
