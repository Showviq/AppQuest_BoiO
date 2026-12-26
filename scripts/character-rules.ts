// The characters hang together and stay light: names (src/lib/characters.ts), texts and ties
// (src/server/characters/cast.ts), drawings (public/characters), and the quiz. No database, no app.
//
//   npm run rules

import { readFileSync, readdirSync, statSync } from "node:fs";
import { QUESTIONS } from "@/lib/character-quiz";
import { CHARACTERS, TRAITS, WORLDS } from "@/lib/characters";
import { CAST, TIES } from "@/server/characters/cast";
import { rank } from "@/server/characters/match";

const wrong: string[] = [];
const need = (ok: boolean, what: string) => ok || wrong.push(what);

const ids = CHARACTERS.map((c) => c.id as string);
need(new Set(ids).size === ids.length, "an id is used twice");
for (const c of CHARACTERS) {
  const x = CAST[c.id];
  const world = WORLDS.find((w) => w.id === c.world);
  need(!!world, `${c.id}: no world "${c.world}"`);
  need(!!(c.by ?? world?.by), `${c.id}: no writer`);
  need(x.traits.length === 8 && new Set(x.traits).size === 8, `${c.id}: needs eight different traits`);
  need(!!(x.series || x.works?.length) && x.sources.length > 0, `${c.id}: needs books and a source`);
  need(!!x.series || !!x.works?.includes(x.start), `${c.id}: the first book is not one of theirs`);
  need(x.line[0].length <= 70 && x.line[1].length <= 70, `${c.id}: the line is over 70 characters`);
  need(x.about[0].length <= 420 && x.about[1].length <= 420, `${c.id}: the text is over 420 characters`);
}
for (const w of WORLDS) need(CHARACTERS.some((c) => c.world === w.id), `world ${w.id} is empty`);
const pairs = TIES.map((x) => [x.a, x.b].sort().join("+"));
need(new Set(pairs).size === pairs.length && TIES.every((x) => x.a !== x.b), "a tie is there twice, or to oneself");
for (const id of ids) need(TIES.filter((x) => x.a === id || x.b === id).length <= 5, `${id}: more than five ties do not fit the map`);

// Light: lists load names everywhere and drawings one by one.
const KB = 1024;
const files = readdirSync("public/characters");
need(files.length === ids.length && ids.every((id) => files.includes(`${id}.svg`)), "drawings and characters differ");
for (const f of files) need(statSync(`public/characters/${f}`).size <= 4 * KB, `${f}: over 4 KB`);
for (const f of files) need(!/<script|href=|<image|<foreignObject/i.test(readFileSync(`public/characters/${f}`, "utf8")), `${f}: only shapes and text`);
need(statSync("src/lib/characters.ts").size <= 24 * KB, "src/lib/characters.ts is over 24 KB: it is on every page that lists a character");

// The quiz: everyone can come up, nobody all the time. A fixed walk through the answers, the same every run.
const RUNS = 60_000;
const came = new Map<number, number>();
let seed = 7;
for (let i = 0; i < RUNS; i++) {
  const answers = QUESTIONS.map((q) => (seed = (seed * 48271) % 2147483647) % q.options.length).join("");
  const at = rank(answers)![0].at;
  came.set(at, (came.get(at) ?? 0) + 1);
}
const share = (i: number) => (100 * (came.get(i) ?? 0)) / RUNS;
CHARACTERS.forEach((c, i) => need(share(i) >= 0.15 && share(i) <= 6, `quiz: ${c.id} comes up ${share(i).toFixed(2)}% of the time`));
const used = new Set(QUESTIONS.flatMap((q) => q.options.flatMap((o) => o.to)));
for (const x of Object.keys(TRAITS)) need(used.has(x as keyof typeof TRAITS), `quiz: nothing leads to ${x}`);

if (wrong.length) {
  console.log(wrong.map((x) => `✗ ${x}`).join("\n"));
  process.exit(1);
}
console.log(`characters: ${ids.length} agree, the quiz reaches everyone`);
