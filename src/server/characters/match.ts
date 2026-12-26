import { QUESTIONS, type Match } from "@/lib/character-quiz";
import { type CharacterId, IN_QUIZ, TRAITS, type TraitId, getCharacter } from "@/lib/characters";
import { CAST } from "./cast";
import { YOU } from "./you";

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

const dot = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i], 0);
const raw = (id: CharacterId) => ALL.map((x) => WEIGHT[CAST[id].traits.indexOf(x)] ?? 0);
const middle = mean(IN_QUIZ.map((c) => raw(c.id)));
const towards = (id: CharacterId) => unit(minus(raw(id), middle));
const people = IN_QUIZ.map((c) => towards(c.id));
const answer = QUESTIONS.map((q) => q.options.map((o) => ALL.map((x): number => (o.to.includes(x) ? 1 : 0))));
const usual = ALL.map((_, i) => answer.reduce((s, os) => s + mean(os)[i], 0));

/** One digit per question; `at` counts in IN_QUIZ. Null: not a full set of answers. */
export function rank(answers: string): { at: number; score: number }[] | null {
  const picked = QUESTIONS.map((q, i) => (/^[0-9]$/.test(answers[i] ?? "") && q.options[+answers[i]] ? answer[i][+answers[i]] : null));
  if (answers.length !== QUESTIONS.length || picked.includes(null)) return null;
  const me = unit(minus(ALL.map((_, i) => picked.reduce((s, v) => s + v![i], 0)), usual));
  return people.map((v, at) => ({ at, score: dot(v, me) })).sort((a, b) => b.score - a.score || a.at - b.at);
}

/** The card of a character: from the quiz just now, or kept from last time. Null: there is no such card any more. */
export function cardOf(name: string, shared: string[]): Match | null {
  const id = getCharacter(name)?.id;
  const you = id && YOU[id];
  if (!you) return null;
  const me = towards(id);
  const others = IN_QUIZ.map((c, i) => ({ id: c.id, score: dot(people[i], me) })).filter((x) => x.id !== id).sort((a, b) => b.score - a.score);
  return { id, line: CAST[id].line, you, shared: shared.filter((x): x is TraitId => x in TRAITS), also: others.slice(0, 2).map((x) => x.id), opposite: others.at(-1)!.id };
}

export function match(answers: string): Match | null {
  const first = rank(answers)?.[0];
  if (!first) return null;
  const { id } = IN_QUIZ[first.at];
  const given = [...answers].flatMap((d, i) => QUESTIONS[i].options[+d].to);
  return cardOf(id, CAST[id].traits.filter((x) => given.includes(x)).slice(0, 3));
}
