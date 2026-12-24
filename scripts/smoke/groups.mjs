#!/usr/bin/env node
// Groups and channels (D-083) against a running app with the Applink mock: who may join, write, read,
// moderate; reading together; suggestions; reports; the owner leaving.
//
//   node scripts/smoke/groups.mjs [base URL]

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


const id = () => crypto.randomUUID();
const day = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const [O, M, X, guest] = [reader(), reader(), reader(), reader()];
const [o, m, x] = [await join(O, "Group Smoke O"), await join(M, "Group Smoke M"), await join(X, "Group Smoke X")];
expect("three accounts", o && m && x);
const books = (await guest("/api/catalog/suggest?q=" + encodeURIComponent("হুমায়ূন"))).json.hits.map((h) => h.workId ?? h.work_id);
expect("books to talk about", books.length >= 3 && books.every(Boolean), books);

const G = id(), T1 = id();
const page = async (call, g = G) => (await call(`/api/groups/${g}`)).json;
const put = (call, g, body) => call(`/api/me/groups/${g}`, body, { method: "PUT" });
const go = (call, part, body, g = G) => call(`/api/me/groups/${g}/${part}`, body);
const thread = (call, t, body) => call(`/api/me/threads/${t}`, body, { method: "PUT" });
const patch = (call, t, body) => call(`/api/me/threads/${t}`, body, { method: "PATCH" });
const del = (call, path) => call(path, undefined, { method: "DELETE" });
const comment = (call, t, text, parentId, cid = id()) => call("/api/me/talk/comments", { type: "thread", targetId: t, id: cid, text, parentId });
const notes = async (call) => (await call("/api/me/notifications")).json;
const threads = async (call, g = G) => (await call(`/api/groups/${g}/threads`)).json?.threads ?? [];

// ── start, read, join ──
let r = await put(guest, G, { name: "Nope" });
expect("signed out: can't start one", r.status === 401, r);
r = await put(O, G, { name: "ab", first: { id: T1, title: "x" } });
expect("a name needs 3 characters", r.status === 400, r);
r = await put(O, G, { name: "Smoke readers", about: "For the test" });
expect("no first thread: no group", r.status === 400 && (await guest(`/api/groups/${G}`)).status === 404, r);
r = await put(O, G, { name: "Smoke readers", about: "For the test", first: { id: T1, title: "Your favourite?", body: "Mine is Himu.", bookIds: [books[0]] } });
expect("started with a first thread", r.status === 200, r);
r = await put(O, G, { name: "Evil" }, { method: "PUT" }) && await O(`/api/me/groups/${G}`, { name: "Evil name" }, { method: "PUT", origin: "https://evil.example" });
expect("other sites are refused", r.status === 403, r);
await put(O, G, { name: "Smoke readers", about: "For the test" });
let p = await page(guest);
expect("a visitor reads a public group", p?.open && p.members === 1 && p.me === "none" && (await threads(guest)).length === 1, p);
r = await comment(M, T1, "hello");
expect("not in it: can't reply", r.status === 403, r);
r = await thread(M, id(), { groupId: G, title: "hi" });
expect("not in it: can't write", r.status === 403, r);
r = await go(M, "membership", {});
expect("join", r.json?.me === "member", r);
await go(M, "membership", {});
p = await page(M);
expect("twice is once", p.members === 2 && p.me === "member", p);

// ── threads ──
const T2 = id(), C1 = id();
await thread(M, T2, { groupId: G, title: "Second", body: "বাংলা লেখা", spoiler: true });
await thread(M, T2, { groupId: G, title: "Second" });
let l = await threads(guest);
expect("a retry is one thread, newest first", l.length === 2 && l[0].id === T2 && l[0].spoiler && l[0].body === "বাংলা লেখা", l);
r = await comment(M, T1, "I like it", undefined, C1);
await comment(O, T1, "Me too", C1);
l = await threads(guest);
expect("a reply brings it to the top", l[0].id === T1 && l[0].comments === 2, l[0]);
r = (await guest(`/api/talk/thread/${T1}`)).json;
expect("replies are two levels", r?.comments.length === 1 && r.comments[0].replies.length === 1, r);
expect("the writer and the one replied to are told", (await notes(O)).some((n) => n.kind === "thread_comment" && n.objectId === T1) && (await notes(M)).some((n) => n.kind === "thread_reply"));
r = await M("/api/me/talk/hearts", { type: "thread", id: T1, on: true });
expect("heart", r.json?.hearts === 1 && (await M(`/api/threads/${T1}`)).json.hearted, r);
expect("not your own", (await O("/api/me/talk/hearts", { type: "thread", id: T1, on: true })).status === 400);
r = await patch(M, T1, { title: "Taken over" });
expect("only the writer edits", r.status === 403, r);
r = await patch(O, T1, { title: "Your favourite book?", body: "Mine is Himu.", bookIds: [books[0]] });
expect("the writer edits", r.status === 200 && (await guest(`/api/threads/${T1}`)).json.title === "Your favourite book?", r);
expect("a member can't pin", (await patch(M, T2, { pin: true })).status === 403);
await patch(O, T2, { pin: true });
await patch(O, T1, { pin: true });
const T3 = id();
await thread(O, T3, { groupId: G, title: "Third" });
expect("two pins at most", (await patch(O, T3, { pin: true })).status === 409);
expect("pinned first", (await threads(guest)).at(-1).id === T3);
await patch(X, T3, { follow: true });
await comment(M, T3, "news");
expect("a follower is told", (await notes(X)).some((n) => n.kind === "thread_comment" && n.objectId === T3));

// ── books and reading together ──
expect("a visitor can't suggest", (await go(X, "suggestions", { action: "suggest", workId: books[1] })).status === 403);
await go(M, "suggestions", { action: "suggest", workId: books[1] });
await go(O, "suggestions", { action: "vote", workId: books[1] });
await go(O, "suggestions", { action: "vote", workId: books[1] });
let b = (await M(`/api/groups/${G}/books`)).json;
expect("suggested, one vote each", b?.suggested[0]?.votes === 2 && b.suggested[0].voted && b.suggested[0].mine, b);
const parts = [{ label: "1–80", due: day(6) }, { label: "81–160", due: day(13) }];
expect("a member can't start a reading", (await go(M, "reading", { action: "start", workId: books[1], starts: day(0), parts })).status === 403);
expect("dates must go forward", (await go(O, "reading", { action: "start", workId: books[1], starts: day(0), parts: [parts[1], parts[0]] })).status === 400);
r = await go(O, "reading", { action: "start", workId: books[1], starts: day(0), parts });
p = await page(M);
expect("reading together starts", r.status === 200 && p.read?.parts.length === 2 && p.read.book.id === books[1] && p.bookId === books[1], [r, p]);
expect("members are told; it left the suggestions", (await notes(M)).some((n) => n.kind === "group_read") && !(await M(`/api/groups/${G}/books`)).json.suggested.length);
const onBook = async (who, book) => (await who(`/api/books/${book}/groups`)).json.readings.find((z) => z.group.id === G);
r = await onBook(guest, books[1]);
expect("on the book's page, to join", r?.group.me === "none" && r.parts.length === 2 && r.starts === day(0), r);
expect("a post about a book is not", !(await onBook(guest, books[0])));
expect("one book at a time", (await go(O, "reading", { action: "start", workId: books[2], starts: day(0), parts })).status === 409);
await go(M, "reading", { action: "done", partId: p.read.parts[1].id });
let q = (await page(M)).read;
expect("done with part 2 is done with 1", q.parts.every((x) => x.done && x.doneBy === 1), q);
expect("only for me", (await page(O)).read.parts.every((x) => !x.done));
await go(M, "reading", { action: "done", partId: q.parts[1].id, on: false });
q = (await page(M)).read;
expect("undo the last", q.parts[0].done && !q.parts[1].done, q);
r = await onBook(M, books[1]);
expect("my own part on the book's page", r?.group.me === "member" && r.parts[0].done && !r.parts[1].done, r);
await go(O, "reading", { action: "edit", parts: [{ label: "Chapters 1–5", due: day(7) }, parts[1]] });
expect("parts can be renamed, with their thread", (await guest(`/api/threads/${q.parts[0].threadId}`)).json.title === "Chapters 1–5");
r = await comment(M, q.parts[0].threadId, "What a start");
expect("talk in a weekly thread, kept out of the list", r.status === 200 && !(await threads(M)).some((t) => t.part), r);
expect("a weekly thread can't be deleted", (await del(O, `/api/me/threads/${q.parts[0].threadId}`)).status === 400);
await go(O, "reading", { action: "finish" });
expect("finished: off the book's page", !(await onBook(guest, books[1])) && !(await onBook(M, books[1])));
b = (await M(`/api/groups/${G}/books`)).json;
expect("finished: among past books, its talk in the list", !b.now && b.past.length === 1 && (await threads(M)).some((t) => t.part), b);

// ── moderation ──
expect("a member can't appoint", (await go(M, "members", { action: "mod", handle: m.handle })).status === 403);
await go(O, "members", { action: "mod", handle: m.handle });
expect("moderator", (await page(M)).me === "mod" && (await notes(M)).some((n) => n.kind === "group_role"));
await go(X, "membership", {});
expect("a moderator can't touch the owner", (await go(M, "members", { action: "ban", handle: o.handle })).status === 403);
await go(M, "members", { action: "mute", handle: x.handle });
expect("muted: can't write", (await comment(X, T1, "psst")).status === 403 && (await page(X)).mutedUntil > Date.now());
await go(M, "members", { action: "unmute", handle: x.handle });
const C2 = id(), T4 = id();
await comment(X, T1, "buy my stuff", undefined, C2);
await thread(X, T4, { groupId: G, title: "Buy my stuff" });
await M("/api/me/reports", { type: "comment", id: C2, reason: "spam" });
await M("/api/me/reports", { type: "thread", id: T4, reason: "spam", note: "ads" });
expect("reports are only for those who run it", (await X(`/api/me/groups/${G}`)).status === 403);
let d = (await O(`/api/me/groups/${G}`)).json;
expect("reported things wait for a decision", d?.reports.length === 2 && d.reports.some((z) => z.notes.includes("ads")) && (await page(O)).waiting === 2, d);
await go(M, "reports", { targetId: T4, keep: false });
await go(M, "reports", { targetId: C2, keep: true });
expect("removed and kept", (await guest(`/api/threads/${T4}`)).status === 404 && (await guest(`/api/talk/thread/${T1}`)).json.comments.some((c) => c.id === C2) && (await page(O)).waiting === 0);
await X("/api/me/reports", { type: "thread", id: T1, reason: "other" });
expect("a report on the owner's own thread is not theirs to judge", (await O(`/api/me/groups/${G}`)).json.reports.length === 0);
r = await del(M, `/api/me/talk/comments/${C2}`);
expect("a moderator deletes a comment", r.status === 200, r);
await go(M, "members", { action: "ban", handle: x.handle });
expect("banned: can't come back or write", (await go(X, "membership", {})).status === 403 && (await go(X, "membership", { join: false })).status === 403 && (await comment(X, T1, "hey")).status === 403);
await go(O, "members", { action: "unban", handle: x.handle });

// ── private ──
await put(O, G, { name: "Smoke readers", about: "For the test", private: true });
expect("private: closed to visitors", !(await page(guest)).open && (await guest(`/api/groups/${G}/threads`)).status === 403 && (await guest(`/api/threads/${T1}`)).status === 404 && (await guest(`/api/talk/thread/${T1}`)).status === 404);
await go(O, "reading", { action: "start", workId: books[2], starts: day(3), parts: [{ label: "", due: day(9) }] });
expect("private: on the book's page for members only", !(await onBook(guest, books[2])) && !(await onBook(X, books[2])) && (await onBook(M, books[2]))?.group.me === "mod");
await go(O, "reading", { action: "finish" });
r = await go(X, "membership", {});
expect("asks to join; nothing opens yet", r.json?.me === "pending" && !(await page(X)).open && (await notes(O)).some((n) => n.kind === "group_request"), r);
d = (await O(`/api/me/groups/${G}`)).json;
expect("the request waits", d.requests.some((z) => z.handle === x.handle), d);
await go(M, "members", { action: "approve", handle: x.handle });
expect("approved", (await page(X)).open && (await notes(X)).some((n) => n.kind === "group_approved"));
await go(M, "members", { action: "remove", handle: x.handle });
expect("removed: closed again", !(await page(X)).open);

// ── the owner leaves ──
expect("the owner can't just leave", (await go(O, "membership", { join: false })).status === 409);
await go(O, "members", { action: "transfer", handle: m.handle });
expect("handed over", (await page(M)).me === "owner" && (await page(O)).me === "mod");
expect("then leaves", (await go(O, "membership", { join: false })).status === 200 && (await page(O)).me === "none");

// ── channel ──
const Ch = id(), P1 = id();
r = await put(O, Ch, { name: "Smoke channel", channel: true, private: true, first: { id: P1, title: "Hello", bookIds: [books[2]] } });
p = await page(guest, Ch);
expect("a channel is public", r.status === 200 && p.channel && !p.private, [r, p]);
await go(M, "membership", {}, Ch);
expect("followers can't post", (await thread(M, id(), { groupId: Ch, title: "me too", bookIds: [books[2]] })).status === 403);
expect("followers reply", (await comment(M, P1, "welcome")).status === 200);
const S = id();
await O(`/api/me/shelves/${S}`, { name: "Not yours", isPublic: true, bookIds: [books[0]] }, { method: "PUT" });
const P2 = id(), P3 = id();
await thread(O, P2, { groupId: Ch, title: "Live on Friday" });
await thread(O, P3, { groupId: Ch, title: "Three for winter", bookIds: [books[2], books[0], books[2], books[1]] });
r = (await guest(`/api/threads/${P3}`)).json;
expect("a post can name no book, or several, each once and in order", (await guest(`/api/threads/${P2}`)).json.books.length === 0 && r.books.map((x) => x.id).join() === [books[2], books[0], books[1]].join(), r);
r = await thread(O, id(), { groupId: Ch, title: "Six", bookIds: Array(6).fill(books[0]) });
expect("five books at most", r.status === 400, r);
await patch(O, P3, { title: "Two for winter", bookIds: [books[0], books[2]] });
expect("its books can be changed", (await guest(`/api/threads/${P3}`)).json.books.length === 2);
expect("sharing my own shelf", (await thread(O, id(), { groupId: Ch, title: "My shelf", shelfId: S })).status === 200);
expect("not a new account's video", (await thread(O, id(), { groupId: Ch, title: "Watch", videoId: "dQw4w9WgXcQ" })).status === 403);
r = (await M("/api/threads?scope=channels")).json;
expect("in followers' activity", r?.threads.some((t) => t.id === P1), r);
expect("not in others'", !(await X("/api/threads?scope=channels")).json.threads.length);
r = (await guest("/api/groups?q=" + encodeURIComponent("Smoke channel"))).json;
expect("found by name", r?.others.some((g) => g.id === Ch), r);

// ── close ──
await del(M, `/api/me/groups/${G}`);
await del(O, `/api/me/groups/${Ch}`);
expect("closed: read-only, out of the list", (await comment(M, P1, "still?")).status === 403 && !(await guest("/api/groups?q=" + encodeURIComponent("Smoke channel"))).json.others.some((g) => g.id === Ch));

console.log(failures ? `\n${failures} failed` : "\nall passed");
process.exit(failures ? 1 : 0);
