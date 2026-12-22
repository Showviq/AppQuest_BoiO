#!/usr/bin/env node
// Series journey (D-066, D-067) against a running app with the Applink mock: hearts, one review per
// reader, hearts and comments on it, suggestions, and the refusals. Cleans up its hearts and review.
//
//   node scripts/smoke/series.mjs <base URL> <series id> <work id in it>

import { randomUUID } from "node:crypto";

const [BASE, SERIES, WORK] = process.argv.slice(2);
if (!WORK) throw new Error("usage: series.mjs <base URL> <series id> <work id in it>");
const ORIGIN = new URL(BASE).origin;
let failures = 0;

function reader() {
  const cookies = {};
  return async function call(path, body, { method = body === undefined ? "GET" : "POST" } = {}) {
    const headers = { Cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join("; "), Origin: ORIGIN };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const res = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
    for (const c of res.headers.getSetCookie?.() ?? []) {
      const [k, v] = c.split(";")[0].split("=");
      if (v) cookies[k] = v;
      else delete cookies[k];
    }
    return { status: res.status, json: await res.json().catch(() => null) };
  };
}
function expect(name, ok, detail) {
  console.log(`${ok ? "✓" : "✗"} ${name}${ok ? "" : `  ${JSON.stringify(detail)}`}`);
  if (!ok) failures++;
}
async function join(call, name) {
  const phone = `019${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
  await call("/api/auth/otp/request", { phone, consent: true });
  await call("/api/auth/otp/verify", { otp: "123456" });
  return (await call("/api/auth/profile", { name, password: "smoke-pass-1" })).json?.user;
}

const [A, B, guest] = [reader(), reader(), reader()];
const [a, b] = [await join(A, "Series A"), await join(B, "Series B")];
expect("two readers joined", !!a && !!b, { a, b });
const social = async (call) => (await call(`/api/series/${SERIES}/social`)).json;
const before = await social(guest);
expect("a guest reads the social data", Array.isArray(before?.reviews), before);

let r = await guest("/api/me/series-hearts", { seriesId: SERIES, on: true });
expect("guest can't heart", r.status === 401, r);
r = await A("/api/me/series-hearts", { seriesId: SERIES, on: true });
r = await A("/api/me/series-hearts", { seriesId: SERIES, on: true });
expect("two hearts from one reader count once", r.json?.hearts === before.hearts + 1, r);
r = await A("/api/me/series-hearts", { seriesId: randomUUID(), on: true });
expect("unknown series refused", r.status === 404, r);

const first = (await A("/api/me/series-reviews", { id: randomUUID(), seriesId: SERIES, review: "প্রথম লেখা", spoiler: true })).json?.id;
r = await A("/api/me/series-reviews", { id: randomUUID(), seriesId: SERIES, review: "বদলানো লেখা" });
expect("writing again edits the one review", !!first && r.json?.id === first, { first, r });
r = await A("/api/me/series-reviews", { id: randomUUID(), seriesId: SERIES, review: "  " });
expect("empty review refused", r.status === 400, r);
r = await A("/api/me/hearts", { logId: first, on: true });
expect("can't heart my own review", r.status === 400, r);
r = await B("/api/me/hearts", { logId: first, on: true });
expect("B hearts it", r.json?.hearts === 1, r);
r = await B("/api/me/comments", { id: randomUUID(), logId: first, parentId: null, text: "একমত" });
expect("B comments", r.status === 200, r);
r = await guest(`/api/reviews/${first}/comments`);
expect("a guest reads the comment", r.json?.comments?.[0]?.text === "একমত", r);
const mine = (await social(B)).reviews.find((x) => x.id === first);
expect("counts and text shown", mine?.hearts === 1 && mine.comments === 1 && mine.text === "বদলানো লেখা" && !mine.spoiler && !mine.mine, mine);
r = await A("/api/me/notifications");
const notes = r.json?.notifications ?? r.json;
expect("A is told, with the series", Array.isArray(notes) && notes.filter((n) => n.series?.id === SERIES).length === 2, notes);
r = await B(`/api/me/series-reviews/${first}`, undefined, { method: "DELETE" });
expect("B can't delete A's review", r.status === 404, r);

const report = (call, body) => call("/api/catalog/report", { type: "series", id: SERIES, ...body });
r = await report(guest, { reason: "wrong_name", value: "x" });
expect("guest can't suggest", r.status === 401, r);
r = await report(A, { reason: "wrong_number", target: WORK });
expect("wrong number needs the number", r.status === 400, r);
r = await report(A, { reason: "wrong_number", target: WORK, pos: "৭", note: "smoke" });
expect("wrong number sent", r.status === 200, r);
r = await report(A, { reason: "wrong_kind", value: "nonsense" });
expect("unknown kind refused", r.status === 400, r);

r = await A(`/api/me/series-reviews/${first}`, undefined, { method: "DELETE" });
await A("/api/me/series-hearts", { seriesId: SERIES, on: false });
const after = await social(guest);
expect("deleted and unhearted", r.status === 200 && after.hearts === before.hearts && !after.reviews.some((x) => x.id === first), after);
console.log(failures ? `${failures} failed` : "all passed");
process.exit(failures ? 1 : 0);
