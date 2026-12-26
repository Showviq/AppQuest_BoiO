// The characters hang together and stay light: names (src/lib/characters.ts), texts and ties
// (src/server/characters/cast.ts), drawings (public/characters), the quiz, and more characters (db/characters). No database, no app.
//
//   npm run rules

import { readFileSync, readdirSync, statSync } from "node:fs";
import { QUESTIONS } from "@/lib/character-quiz";
import { CHARACTERS, IN_QUIZ, TRAITS, WORLDS } from "@/lib/characters";
import { CAST, TIES } from "@/server/characters/cast";
import { rank } from "@/server/characters/match";
import { YOU } from "@/server/characters/you";
import { readCast } from "./db/characters.mjs";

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
need(statSync("src/lib/characters.ts").size <= 28 * KB, "src/lib/characters.ts is over 28 KB (9 KB sent): it is on every page that lists a character");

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
IN_QUIZ.forEach((c, i) => need(share(i) >= 0.8 && share(i) <= 7, `quiz: ${c.id} comes up ${share(i).toFixed(2)}% of the time`));
for (const { id } of IN_QUIZ) need(!!YOU[id] && YOU[id].every((x) => x.length <= 170), `${id}: in the quiz, so needs a description of up to 170 characters`);
for (const x of QUESTIONS) need(x.options.length === 4 && x.q.every((s) => s.length <= 80) && x.options.every((o) => o.text.every((s) => s.length <= 60)), `quiz: "${x.q[0]}" needs four answers, and short words`);
const used = new Set(QUESTIONS.flatMap((q) => q.options.flatMap((o) => o.to)));
for (const x of Object.keys(TRAITS)) need(used.has(x as keyof typeof TRAITS), `quiz: nothing leads to ${x}`);

// More characters: rows for the database, so what it would refuse or a page could not show is caught here.
const people: Record<string, string>[] = readCast();
const seen = new Set<string>(ids);
const UUID = "[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}";
for (const p of people) {
  need(/^[a-z0-9-]{2,40}$/.test(p.id) && !seen.has(p.id), `${p.at}: the id "${p.id}" is malformed or taken`);
  seen.add(p.id);
  need(/[\u0980-\u09ff]/.test(p.bn) && /^[ -~]+$/.test(p.en) && p.bn.length <= 60 && p.en.length <= 60, `${p.at}: a name in each language, up to 60 characters`);
  need(p.bn === p.bn.normalize("NFC") && p.aka === p.aka.normalize("NFC"), `${p.at}: the name is not in the form search uses (NFC)`);
  need(/[\u0980-\u09ff]/.test(p.line_bn) && !!p.line_en && p.line_bn.length <= 90 && p.line_en.length <= 100, `${p.at}: a line in each language, up to 90 and 100 characters`);
  need(new RegExp(`^[ws]:${UUID}(,[ws]:${UUID})*$`).test(p.in), `${p.at}: "in" is w:<work id> or s:<series id>, with commas`);
  need(!!p.source, `${p.at}: no source`);
}

if (wrong.length) {
  console.log(wrong.map((x) => `✗ ${x}`).join("\n"));
  process.exit(1);
}
if (process.argv.includes("--shares")) console.log(IN_QUIZ.map((c, i) => `${share(i).toFixed(1)} ${c.id}`).sort((a, b) => parseFloat(a) - parseFloat(b)).join(", "));
console.log(`characters: ${ids.length} agree, the quiz reaches all ${IN_QUIZ.length} it may; ${people.length} more`);
