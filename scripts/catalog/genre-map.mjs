// Which Boi-O genres each raw catalog subject means, by the app's own rules (src/lib/genres.ts), for the catalog's
// genre tool (catalog/boio_catalog/genres.py): the rules stay in one place.
// stdin: JSON array of subjects · stdout: {"subjects": {subject: [slug…]}, "genres": {slug: parent | null}}
import fs from "node:fs";
import ts from "typescript";

const src = fs.readFileSync(new URL("../../src/lib/genres.ts", import.meta.url), "utf8");
const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const mod = { exports: {} };
// its only import is the icons
new Function("require", "module", "exports", js)(() => new Proxy({}, { get: () => null }), mod, mod.exports);
const { GENRES, genreHas } = mod.exports;

const subjects = JSON.parse(fs.readFileSync(0, "utf8"));
process.stdout.write(
  JSON.stringify({
    subjects: Object.fromEntries(subjects.map((s) => [s, GENRES.filter((g) => genreHas(g, s)).map((g) => g.slug)])),
    genres: Object.fromEntries(GENRES.map((g) => [g.slug, g.parent ?? null])),
  }),
);
