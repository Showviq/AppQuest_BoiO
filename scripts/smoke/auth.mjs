#!/usr/bin/env node
// End-to-end account journey against a running app with the built-in Applink mock (APPLINK_DEV_MOCK=1):
// join by OTP, set profile, sign out and in, edit details, change password, cancel membership, plus the
// security checks (cross-site write refused, rate limit, wrong code). Uses a fresh random 019 number.
//
//   node scripts/smoke/auth.mjs [base URL, default http://localhost:3000]
//
// Never point it at production: it needs the mock, which production refuses.

const BASE = process.argv[2] ?? "http://localhost:3000";
const ORIGIN = new URL(BASE).origin;
const phone = `019${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
let cookies = {};
let failures = 0;

async function call(path, body, { method = "POST", origin = ORIGIN } = {}) {
  const headers = { "Content-Type": "application/json", Cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join("; ") };
  if (origin) headers.Origin = origin;
  const res = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
  for (const c of res.headers.getSetCookie?.() ?? []) {
    const [pair] = c.split(";");
    const [k, v] = pair.split("=");
    if (v) cookies[k] = v;
    else delete cookies[k];
  }
  let json = null;
  try {
    json = await res.json();
  } catch {}
  return { status: res.status, json };
}

function expect(name, ok, detail = "") {
  console.log(`${ok ? "✓" : "✗"} ${name}${ok ? "" : `  ${detail}`}`);
  if (!ok) failures++;
}

const r1 = await call("/api/auth/otp/request", { phone, consent: true });
expect("OTP request", r1.status === 200, JSON.stringify(r1));
const r2 = await call("/api/auth/otp/verify", { otp: "000000" });
expect("wrong code refused", r2.status === 400, JSON.stringify(r2));
const r3 = await call("/api/auth/otp/verify", { otp: "123456" });
expect("right code joins", r3.status === 200 && r3.json?.user?.membership === "active", JSON.stringify(r3));
const early = await call("/api/auth/login", { phone, password: "timing-equaliser" });
expect("no password set yet: no login, not even with the old stand-in", early.status === 401, JSON.stringify(early));
const r4 = await call("/api/auth/profile", { name: "Smoke Test", password: "smoke-pass-1" });
expect("profile step", r4.status === 200 && r4.json?.user?.profileComplete, JSON.stringify(r4));
const me = await call("/api/auth/me", undefined, { method: "GET" });
expect("/me after join", me.json?.user?.name === "Smoke Test", JSON.stringify(me));

const x = await call("/api/auth/logout", undefined, { origin: "https://evil.example" });
expect("cross-site logout refused", x.status === 403, JSON.stringify(x));
await call("/api/auth/logout");
const gone = await call("/api/auth/me", undefined, { method: "GET" });
expect("signed out", !gone.json?.user, JSON.stringify(gone));

const bad = await call("/api/auth/login", { phone, password: "wrong-pass" });
expect("wrong password refused", bad.status === 401, JSON.stringify(bad));
const ok = await call("/api/auth/login", { phone, password: "smoke-pass-1" });
expect("sign in", ok.status === 200, JSON.stringify(ok));

const ed = await call("/api/auth/profile", { bio: "Reads everything." }, { method: "PATCH" });
expect("edit bio", ed.status === 200 && ed.json?.user?.bio === "Reads everything.", JSON.stringify(ed));
const pw = await call("/api/auth/password", { current: "smoke-pass-1", next: "smoke-pass-2" });
expect("change password", pw.status === 200, JSON.stringify(pw));
const old = await call("/api/auth/login", { phone, password: "smoke-pass-1" });
expect("old password refused", old.status === 401, JSON.stringify(old));
const neu = await call("/api/auth/login", { phone, password: "smoke-pass-2" });
expect("new password works", neu.status === 200, JSON.stringify(neu));

const cancel = await call("/api/subscription/cancel");
expect("cancel membership", cancel.status === 200 && cancel.json?.user?.membership === "inactive", JSON.stringify(cancel));

let limitedAt = 0;
for (let i = 1; i <= 12 && !limitedAt; i++) if ((await call("/api/auth/login", { phone, password: "nope-nope" })).status === 429) limitedAt = i;
expect("login rate limit", limitedAt > 0 && limitedAt <= 11, `429 after ${limitedAt || "never"}`);

console.log(failures ? `\n${failures} failed` : "\nall passed");
process.exit(failures ? 1 : 0);
