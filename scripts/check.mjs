#!/usr/bin/env node
// Every check, side by side: npm run check. Output is printed only for what fails (-v prints all).
// Types and lint each need about 1 GB: with little memory free they take turns instead of swapping.
import { spawn } from "node:child_process";
import { freemem } from "node:os";

const LIGHT = ["guard", "rules:reading", "rules:characters", "rules:security"];
const HEAVY = ["typecheck", "lint"];
const verbose = process.argv.includes("-v");
const began = Date.now();
let failed = 0;

function run(name) {
  const start = Date.now();
  return new Promise((done) => {
    let out = "";
    const child = spawn(`npm run --silent ${name}`, { shell: true });
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("close", (code) => {
      if (code) failed++;
      console.log(`${code ? "FAIL" : "ok  "} ${name} ${((Date.now() - start) / 1000).toFixed(1)}s`);
      if (code || verbose) console.log(out.trimEnd());
      done();
    });
  });
}

const together = freemem() > 3 * 1024 ** 3;
const heavy = together ? Promise.all(HEAVY.map(run)) : HEAVY.reduce((before, name) => before.then(() => run(name)), Promise.resolve());
await Promise.all([heavy, ...LIGHT.map(run)]);
console.log(`${failed ? `${failed} failed` : "all passed"} in ${((Date.now() - began) / 1000).toFixed(1)}s`);
process.exit(failed ? 1 : 0);
