#!/usr/bin/env node
// Author tips (D-042) and offer opt-in against a running app with the Applink mock (CaaS URLs set):
// start → wrong code → right code → charging notification → charged; a repeat notification and a
// forged one change nothing; no balance (number ending 999); refusals; the daily cap; offers.
//
//   node scripts/smoke/tips.mjs [base URL]

import { randomUUID } from "node:crypto";

const BASE = process.argv[2] ?? "http://localhost:3000";
const ORIGIN = new URL(BASE).origin;
const HUMAYUN = "52b82b64-be07-4f38-a0d0-1697507e5810";
let failures = 0;

function reader() {
  const cookies = {};
  return async function call(path, body, { method = body === undefined ? "GET" : "POST", origin = ORIGIN } = {}) {
    const headers = { Cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join("; ") };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (origin) headers.Origin = origin;
    const res = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
    for (const c of res.headers.getSetCookie?.() ?? []) {
      const [k, v] = c.split(";")[0].split("=");
      if (v) cookies[k] = v;
      else delete cookies[k];
    }
    return { status: res.status, json: await res.json().catch(() => null) };
  };
}

function expect(name, ok, detail = "") {
  console.log(`${ok ? "✓" : "✗"} ${name}${ok ? "" : `  ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`);
  if (!ok) failures++;
}

async function join(call, name, ending = "") {
  const rest = String(Math.floor(Math.random() * 1e8)).padStart(8, "0");
  const phone = `019${rest.slice(0, 8 - ending.length)}${ending}`;
  await call("/api/auth/otp/request", { phone, consent: true });
  await call("/api/auth/otp/verify", { otp: "123456" });
  return (await call("/api/auth/profile", { name, password: "smoke-pass-1" })).json?.user;
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const A = reader();
const Poor = reader();
const guest = reader();
expect("reader joined", Boolean(await join(A, "Tipper")));
expect("reader with no balance joined", Boolean(await join(Poor, "No balance", "999")));

let r = await guest("/api/tips", { personId: HUMAYUN, amount: 5 });
expect("signed out refused", r.status === 401, r);
r = await A("/api/tips", { personId: HUMAYUN, amount: 5 }, { origin: "https://evil.example" });
expect("cross-site refused", r.status === 403, r);
r = await A("/api/tips", { personId: HUMAYUN, amount: 3 });
expect("amount not on the list refused", r.status === 400, r);
r = await A("/api/tips", { personId: randomUUID(), amount: 5 });
expect("unknown author refused", r.status === 404, r);

r = await A("/api/tips", { personId: HUMAYUN, amount: 5 });
const tip = r.json;
expect("tip started: code sent, nothing charged", r.status === 200 && tip?.state === "otp_sent" && tip.amount === 5, r);
expect("no Applink ids reach the browser", !JSON.stringify(tip).match(/externalTrx|requestCorrelator|internalTrx/), tip);
r = await guest(`/api/tips/${tip.id}`);
expect("someone else can't read it", r.status === 401, r);
r = await Poor(`/api/tips/${tip.id}`);
expect("another reader can't read it", r.status === 404, r);
r = await Poor(`/api/tips/${tip.id}/verify`, { otp: "123456" });
expect("another reader can't pay it", r.status === 404, r);

r = await A(`/api/tips/${tip.id}/verify`, { otp: "000000" });
expect("wrong code: same charge, one try used", r.json?.state === "otp_sent" && r.json?.triesLeft === 4 && Boolean(r.json?.error), r);
r = await A(`/api/tips/${tip.id}/verify`, { otp: "123456" });
expect("right code: waiting for the notification", r.json?.state === "verified", r);
let state = "verified";
for (let i = 0; i < 10 && state === "verified"; i++) {
  await wait(700);
  state = (await A(`/api/tips/${tip.id}`)).json?.state;
}
expect("charging notification settles it: charged", state === "charged", state);
r = await A(`/api/tips/${tip.id}/verify`, { otp: "123456" });
expect("paying again does nothing", r.json?.state === "charged", r);

r = await guest("/api/applink/caas/charging-notification", { externalTrxId: randomUUID(), statusCode: "S1000", paidAmount: "5.00", balanceDue: "0" }, { origin: null });
expect("forged notification for an unknown charge: acknowledged, matches nothing", r.status === 200 && r.json?.statusCode === "S1000", r);
r = await guest("/api/applink/caas/charging-notification", { externalTrxId: randomUUID(), statusCode: "S1000", password: "guess" }, { origin: null });
expect("notification with a wrong password: acknowledged, ignored", r.status === 200, r);

r = await Poor("/api/tips", { personId: HUMAYUN, amount: 2 });
r = await Poor(`/api/tips/${r.json?.id}/verify`, { otp: "123456" });
expect("no balance: not charged, told why", r.json?.state === "failed" && /balance/i.test(r.json?.error ?? ""), r);

const started = [];
for (const amount of [10, 10, 10, 10]) started.push((await A("/api/tips", { personId: HUMAYUN, amount })).status);
r = await A("/api/tips", { personId: HUMAYUN, amount: 10 });
expect("daily cap (৳50) holds", started.every((s) => s === 200) && r.status === 429, { started, r });

r = await A("/api/me/offers");
expect("offers off by default, price shown", r.json?.on === false && r.json?.price === 2, r);
r = await A("/api/me/offers", { on: true });
expect("offers on", (await A("/api/me/offers")).json?.on === true, r);
r = await A("/api/me/offers", { on: false });
expect("offers off again", (await A("/api/me/offers")).json?.on === false, r);
r = await A("/api/admin/offers", { message: "hello" });
expect("a reader can't send offers", r.status === 404, r);

console.log(failures ? `\n${failures} failed` : "\nall passed");
process.exit(failures ? 1 : 0);
