#!/usr/bin/env node
// Readers (D-081) against a running app with the Applink mock: matching, who read a book, taste on a
// profile, search; and who must not be there (private, blocked, switched off in Settings, signed out).
// Needs the demo readers: npm run db:seed-demo -- --readers
//
//   node scripts/smoke/readers.mjs [base URL]

const BASE = process.argv[2] ?? "http://localhost:3000";
const ORIGIN = new URL(BASE).origin;
let failures = 0;

function reader() {
  const cookies = {};
  return async function call(path, body, { method = body === undefined ? "GET" : "POST", origin = ORIGIN } = {}) {
    const headers = { Cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join("; "), Origin: origin };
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
function expect(name, ok, detail = "") {
  console.log(`${ok ? "✓" : "✗"} ${name}${ok ? "" : `  ${JSON.stringify(detail)?.slice(0, 400)}`}`);
  if (!ok) failures++;
}
async function join(call, name) {
  await call("/api/auth/otp/request", { phone: `019${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`, consent: true });
  await call("/api/auth/otp/verify", { otp: "123456" });
  return (await call("/api/auth/profile", { name, password: "smoke-pass-1" })).json?.user;
}

const [A, B, guest] = [reader(), reader(), reader()];
const a = await join(A, "Reader Smoke A");
const b = await join(B, "Reader Smoke B");
expect("two accounts, shown to readers by default", a?.showInReaders === true && b?.showInReaders === true, a);

// Demo readers with a profile, from what everyone may see; what they have read is on their "Books read".
const shown = (await guest("/api/browse?kind=reviews&sort=recent&limit=100")).json;
const demo = (shown?.people ?? []).filter((p) => p.demo);
const shelfOf = async (handle) => {
  const dated = (await guest(`/api/readers/${handle}/items?list=diary&limit=100`)).json?.items.map((i) => i.log.bookId) ?? [];
  const rest = (await guest(`/api/readers/${handle}/undated`)).json?.books.map((b) => b.bookId) ?? [];
  return [...new Set([...dated, ...rest])];
};
const people = await Promise.all(demo.slice(0, 20).map(async (p) => ({ ...p, shelf: await shelfOf(p.handle) })));
const model = people.find((p) => p.shelf.length > 12);
expect("demo readers are there (npm run db:seed-demo -- --readers)", model && demo.length > 15);
const books = model.shelf.slice(0, 8);
const put = (call, work, patch) => call(`/api/me/library/${work}`, { entry: { page: 0, ...patch } }, { method: "PUT" });
const handles = (list) => (list ?? []).map((r) => r.handle);
const act = (call, action, handle) => call("/api/me/follows", { action, handle });
const matches = async (call) => (await call("/api/readers/match")).json;
const faces = async (call, work) => (await call(`/api/books/${work}/readers`)).json;
/** Every page of a book's list. */
async function all(call, work, status) {
  const out = [];
  for (let page = 0; page < 20; page++) {
    const r = (await call(`/api/books/${work}/readers?status=${status}&page=${page}`)).json;
    out.push(...(r?.readers ?? []));
    if (!r?.more) break;
  }
  return out;
}

// Signed out and new.
let r = await matches(guest);
expect("signed out: popular reviewers only", r?.popular.length >= 3 && !r.similar.length && !r.reading.length && !r.favourites.length, r);
r = await matches(A);
expect("no books yet: no made-up matches", !r.similar.length && !r.reading.length && !r.favourites.length, r);

// The same books as a demo reader.
const puts = [];
for (const [i, w] of books.entries()) puts.push(await put(A, w, { shelf: "read", rating: 4.5, favourite: i < 4 }));
expect("their books go on my shelf", puts.every((x) => x.status === 200), puts.find((x) => x.status !== 200));
r = await matches(A);
expect("similar taste finds them", handles(r.similar).includes(model.handle), handles(r.similar));
expect("says how many books", r.similar.find((x) => x.handle === model.handle)?.common === 8, r.similar[0]);
expect("each section has 3 or more, or nobody", [r.similar, r.reading, r.favourites, r.popular].every((l) => !l.length || l.length >= 3));
expect("favourites: which ones", r.favourites.length >= 3 && r.favourites.every((x) => x.bookIds.length && x.bookIds.every((id) => books.slice(0, 4).includes(id))), r.favourites[0]);
expect("nobody is matched with themselves", ![r.similar, r.reading, r.favourites, r.popular].some((l) => handles(l).includes(a.handle)));
const listed = [...new Set([r.similar, r.reading, r.favourites, r.popular].flatMap(handles))];
const marks = (await A(`/api/readers/names?h=${listed.slice(0, 100).join()}`)).json?.people ?? [];
expect("no private reader in any section", marks.length === Math.min(100, listed.length) && !marks.some((p) => p.private), marks.filter((p) => p.private));

// Reading the same book now.
let shared = null;
for (const p of new Set(people.flatMap((p) => p.shelf).filter((id) => !books.includes(id))))
  if ((await all(guest, p, "reading")).length >= 3) {
    shared = p;
    break;
  }
expect("a book several people are reading", shared);
await put(A, shared, { shelf: "reading", page: 12, progressAt: Date.now() });
r = await matches(A);
expect("reading the same book, and which", r.reading.length >= 3 && r.reading.every((x) => x.bookId === shared), r.reading);

// The book page.
const work = books[7];
await put(B, work, { shelf: "read", rating: 4 });
r = await faces(guest, work);
expect("faces: at most 5", r?.read.readers.length > 0 && r.read.readers.length <= 5, r);
r = await all(guest, work, "read");
expect("the full list has A and B with ratings", handles(r).includes(a.handle) && r.find((x) => x.handle === b.handle)?.rating === 4, r.slice(0, 3));
expect("each reader once", new Set(handles(r)).size === r.length);
expect("not me on my own list", !handles(await all(A, work, "read")).includes(a.handle));
await act(A, "follow", model.handle);
expect("people I follow come first", (await faces(A, work)).read.readers[0].handle === model.handle);
expect("not a book id: refused", (await guest("/api/books/x/readers")).status === 404);

// Their profile.
r = (await A(`/api/readers/${model.handle}/taste`)).json;
expect("both read, with both ratings", r?.both.length === 8 && r.both.every((x) => x.mine === 4.5) && r.both.some((x) => x.theirs), r);
expect("loved: 4 or more, or a favourite, none I've read", r.loved.length > 0 && r.loved.every((x) => !books.includes(x.bookId)), r.loved);
r = (await guest(`/api/readers/${model.handle}/taste`)).json;
expect("signed out: nothing to compare", r && !r.both.length && !r.loved.length, r);

// Search.
expect("search by name", handles((await guest(`/api/readers/find?q=${encodeURIComponent(model.name.slice(0, 5))}`)).json?.readers).includes(model.handle));
expect("one letter finds nobody", (await guest("/api/readers/find?q=a")).json?.readers.length === 0);
expect("% is not a wildcard", (await guest("/api/readers/find?q=%25%25")).json?.readers.length === 0);

// B shares A's books, then switches off, goes private, and is blocked.
for (const w of books) await put(B, w, { shelf: "read", rating: 4.5 });
const seesB = async (call) => ({
  match: handles((await matches(call)).similar).includes(b.handle),
  book: handles(await all(call, work, "read")).includes(b.handle),
  taste: ((await call(`/api/readers/${b.handle}/taste`)).json?.both.length ?? 0) > 0,
});
const none = (x) => !x.match && !x.book && !x.taste;
r = await seesB(A);
expect("B is there: match, book, profile", r.match && r.book && r.taste, r);
await act(A, "follow", b.handle);
expect("the switch works", (await B("/api/auth/profile", { showInReaders: false }, { method: "PATCH" })).json?.user.showInReaders === false);
expect("switched off: gone for a follower and for guests", none(await seesB(A)) && !handles(await all(guest, work, "read")).includes(b.handle), await seesB(A));
expect("switched off: B still sees others", handles((await matches(B)).similar).includes(a.handle));
expect("switch: not from another site", (await B("/api/auth/profile", { showInReaders: true }, { method: "PATCH", origin: "https://evil.example" })).status === 403);
await act(A, "unfollow", b.handle);
await B("/api/auth/profile", { showInReaders: true, isPrivate: true }, { method: "PATCH" });
expect("private: gone for others", none(await seesB(A)) && !handles(await all(guest, work, "read")).includes(b.handle));
await act(A, "follow", b.handle);
expect("private: a request is not enough", none(await seesB(A)));
r = (await A(`/api/readers/find?q=${b.handle}`)).json?.readers[0];
expect("private: found by name, library closed", r?.handle === b.handle && r.private && r.books === undefined, r);
await act(B, "accept", a.handle);
r = await seesB(A);
expect("private: an accepted follower sees them", r.match && r.book && r.taste, r);
await B("/api/auth/profile", { isPrivate: false }, { method: "PATCH" });
await act(B, "block", a.handle);
expect("blocked: gone for A", none(await seesB(A)) && !(await A(`/api/readers/find?q=${b.handle}`)).json?.readers.length);
r = await matches(B);
expect("blocked: A is gone for B too", !handles(r.similar).includes(a.handle) && !handles(await all(B, work, "read")).includes(a.handle));

// Leave the shared lists as they were.
for (const w of [...books, shared]) {
  await A(`/api/me/library/${w}`, { entry: null }, { method: "PUT" });
  await B(`/api/me/library/${w}`, { entry: null }, { method: "PUT" });
}
expect("cleaned up", !handles(await all(guest, work, "read")).includes(a.handle));

console.log(failures ? `\n${failures} failed` : "\nall passed");
process.exit(failures ? 1 : 0);
