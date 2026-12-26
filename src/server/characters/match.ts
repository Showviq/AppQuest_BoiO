import { QUESTIONS, type Match } from "@/lib/character-quiz";
import { CHARACTERS, TRAITS, type TraitId } from "@/lib/characters";
import { CAST } from "./cast";

/**
 * Who a set of answers is. Each character is a direction in trait space (their first traits weigh most), measured
 * from the average character, so "brave", which many are, says less than "dreamy". The reader is a direction
 * too, measured from the average answer; the closest one wins. scripts/character-rules.ts checks that everyone can
 * come up and nobody comes up all the time.
 */
const ALL = Object.keys(TRAITS) as TraitId[];
const WEIGHT = [5, 4, 3, 1.5, 1, 0.5, 0.25, 0.25];

const minus = (a: number[], b: number[]) => a.map((x, i) => x - b[i]);
const unit = (a: number[]) => {
  const n = Math.hypot(...a) || 1;
  return a.map((x) => x / n);
};
const mean = (rows: number[][]) => ALL.map((_, i) => rows.reduce((s, r) => s + r[i], 0) / rows.length);

const raw = CHARACTERS.map(({ id }) => ALL.map((x) => WEIGHT[CAST[id].traits.indexOf(x)] ?? 0));
const middle = mean(raw);
const people = raw.map((v) => unit(minus(v, middle)));
const answer = QUESTIONS.map((q) => q.options.map((o) => ALL.map((x): number => (o.to.includes(x) ? 1 : 0))));
const usual = ALL.map((_, i) => answer.reduce((s, os) => s + mean(os)[i], 0));

/** One digit per question. Null: not a full set of answers. */
export function rank(answers: string): { at: number; score: number }[] | null {
  const picked = QUESTIONS.map((q, i) => (/^[0-9]$/.test(answers[i] ?? "") && q.options[+answers[i]] ? answer[i][+answers[i]] : null));
  if (answers.length !== QUESTIONS.length || picked.includes(null)) return null;
  const me = unit(minus(ALL.map((_, i) => picked.reduce((s, v) => s + v![i], 0)), usual));
  return people.map((v, at) => ({ at, score: v.reduce((s, x, i) => s + x * me[i], 0) })).sort((a, b) => b.score - a.score || a.at - b.at);
}

export function match(answers: string): Match | null {
  const ranked = rank(answers);
  if (!ranked) return null;
  const [first, ...rest] = ranked.map((r) => CHARACTERS[r.at].id);
  const given = [...answers].flatMap((d, i) => QUESTIONS[i].options[+d].to);
  const shared = CAST[first].traits.filter((x) => given.includes(x)).slice(0, 3);
  return { id: first, line: CAST[first].line, shared, also: rest.slice(0, 2) };
}
