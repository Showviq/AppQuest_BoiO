// Every scenario of docs/14-reading-model.md against the rules (src/lib/reading.ts). No database, no app.
// The names here are the document's scenario numbers: change one, change the other.
//
//   npm run rules

import { addDays, dayKey } from "@/lib/dates";
import { missingVolumes, moreAfter, nextVolume, volumeOrder } from "@/lib/editions";
import {
  type BookState, type Step, addDate, clear, difference, editNote, editSession, finish, hasProgress, hasRead, isRereading, keep, myReview,
  rate, readLoses, removeReview, review, setDate, start, stop, update, wantIt,
} from "@/lib/reading";

let failures = 0;
let ids = 0;
const NOW = Date.parse("2026-12-24T06:00:00Z");
const TODAY = dayKey(NOW);
const DAY = 86_400_000;
const c = (day = 0, total = 200): Step => ({ bookId: "b", now: NOW + day * DAY, newId: () => `n${++ids}`, total });
const none: BookState = { logs: [] };
const at = (s: BookState) => s.entry?.shelf ?? "none";
const pages = (s: BookState) => (s.entry?.sessions ?? []).reduce((n, x) => n + x.pages, 0);
function is(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) {
    failures++;
    console.log(`✗ ${name}\n    got  ${JSON.stringify(got)}\n    want ${JSON.stringify(want)}`);
  }
}

// A. An ordinary reading
let s = wantIt(none, c());
is("A1 Reading list", at(s), "want");
s = start(s, c());
is("A2 Reading: started today", [at(s), s.logs.length, s.logs[0].state, s.logs[0].startedOn], ["reading", 1, "reading", TODAY]);
s = update(s, c(), { page: 40 });
is("A3 update the page", [s.entry?.page, pages(s), s.entry?.sessions?.[0].minutes], [40, 40, 0]);
s = update(s, c(), { page: 60, minutes: 15 });
is("A3 one line a day", [s.entry?.sessions?.length, pages(s), s.entry?.sessions?.[0].minutes], [1, 60, 15]);
s = update(s, c(1), { page: 80, note: " ভালো " });
is("A4 page and note together", [s.entry?.sessions?.length, s.entry?.notes?.[0].text, s.entry?.notes?.[0].page], [2, "ভালো", 80]);
const mid = s;
s = update(s, c(2), { page: 200 });
is("A5 last page finishes it", [at(s), s.logs.length, s.logs[0].state, s.logs[0].date, pages(s)], ["read", 1, undefined, addDays(TODAY, 2), 200]);
is("A6 tapping Read while reading is the same", [at(finish(mid, c(2))), pages(finish(mid, c(2)))], ["read", 200]);
is("A7 page count not known: Finished", [at(update(start(none, c(0, 0)), c(0, 0), { page: 55, finished: true })), at(update(start(none, c(0, 0)), c(0, 0), { page: 555 }))], ["read", "reading"]);
const done = rate(s, c(2), 4);
is("A8 stars on a Read book", [done.entry?.rating, done.logs[0].rating], [4, 4]);

// B. Read long ago
s = finish(none, c());
is("B1 Read, not from Reading: no date made up", [at(s), s.logs.length, s.entry?.sessions], ["read", 0, undefined]);
s = addDate(s, c(), "2019-05-01");
is("B2 add a date", [s.logs.length, s.logs[0].date], [1, "2019-05-01"]);
s = addDate(s, c(), "2024-01-01");
is("B3 a second date is a re-read", s.logs.map((l) => [l.date, !!l.reread]), [["2024-01-01", true], ["2019-05-01", false]]);
s = setDate(s, c(), s.logs[0].id, "");
is("B4 take a date off: still Read", [at(s), s.logs.length], ["read", 1]);
is("B5 stars on a new book: Read, no date", [at(rate(none, c(), 5)), rate(none, c(), 5).logs.length], ["read", 0]);
is("B6 stars on the Reading list: Read", at(rate(wantIt(none, c()), c(), 5)), "read");

// C. Reviews
s = review(none, c(), { text: "দারুণ", rating: 4.5 });
is("C1 review a new book: Read", [at(s), myReview(s.logs)?.review, s.logs[0].rating], ["read", "দারুণ", 4.5]);
const first = s.logs[0].id;
s = review(s, c(), { text: "আরও দারুণ", rating: 5 });
is("C2 a second save edits the one review", [s.logs.length, s.logs[0].id === first, s.logs[0].review, s.logs[0].rating], [1, true, "আরও দারুণ", 5]);
is("C3 stars on the book change the review's stars", rate(s, c(), 2).logs[0].rating, 2);
s = review(mid, c(1), { text: "মাঝপথে", rating: 3 });
is("C4 review while reading: still Reading", [at(s), s.logs.length, s.logs[0].state, s.logs[0].review], ["reading", 1, "reading", "মাঝপথে"]);
s = finish(s, c(3));
is("C5 then finishing keeps it, on the same reading", [at(s), s.logs.length, s.logs[0].state, s.logs[0].review], ["read", 1, undefined, "মাঝপথে"]);
s = review(stop(mid, c(2)), c(2), { text: "ভালো লাগেনি", rating: 1.5 });
is("C6 review of a book not finished", [at(s), s.logs[0].state, s.logs[0].stoppedPage, s.entry?.rating], ["dnf", "stopped", 80, 1.5]);
s = review(done, c(3), { text: "ভালো", rating: 4 });
s = removeReview(s, c(3));
is("C7 delete the review: date and stars stay", [at(s), s.logs.length, s.logs[0].review, s.logs[0].date, s.entry?.rating], ["read", 1, undefined, addDays(TODAY, 2), 4]);
is("C8 clearing the text deletes it", myReview(review(review(done, c(3), { text: "x", rating: 4 }), c(3), { text: " ", rating: 4 }).logs), undefined);
s = review(none, c(), { text: "পুরোনো", date: "2020-02-02" });
is("C9 a date with the review", [s.logs.length, s.logs[0].date, s.logs[0].review], [1, "2020-02-02", "পুরোনো"]);

// D. Reading again
const reviewed = review(done, c(3), { text: "প্রথমবার", rating: 4 });
s = start(reviewed, c(100));
is("D1 Reading on a Read book: a re-read from page 0", [at(s), isRereading(s.entry), hasRead(s.entry), s.entry?.page, s.logs.length], ["reading", true, true, 0, 2]);
is("D2 stars and review stay", [s.entry?.rating, myReview(s.logs)?.review], [4, "প্রথমবার"]);
const again = update(s, c(101), { page: 50 });
s = finish(again, c(110));
is("D3 finished again: two dates, one review", [at(s), s.logs.length, !!s.logs[0].reread, s.logs.filter((l) => l.review).length], ["read", 2, true, 1]);
s = review(s, c(110), { text: "দ্বিতীয়বার আরও ভালো", rating: 5 });
is("D4 updating the review edits the old one", [s.logs.length, s.logs[1].review, s.logs.map((l) => l.rating)], [2, "দ্বিতীয়বার আরও ভালো", [5, 5]]);
s = stop(again, c(105));
is("D5 a re-read that stops: still Read", [at(s), s.logs[0].state, s.logs[0].stoppedPage], ["read", "stopped", 50]);
s = clear(start(reviewed, c(100)), c(100));
is("D6 tapped Reading by mistake on a Read book", [at(s), s.logs.length, s.entry?.rating], ["read", 1, 4]);
s = wantIt(reviewed, c(50));
is("D7 a Read book on the Reading list is still read", [at(s), hasRead(s.entry), s.entry?.rating, s.logs.length], ["want", true, 4, 1]);
is("D8 … and off the list again: Read", at(clear(s, c(51))), "read");
is("D9 … started from the list: a re-read", isRereading(start(s, c(52)).entry), true);
is("D10 an earlier time, added while reading", hasRead(addDate(mid, c(1), "2015-01-01").entry), true);

// E. Putting aside
s = stop(mid, c(5));
is("E1 Not finished keeps the page", [at(s), s.entry?.page, s.logs[0].stoppedPage, s.logs[0].date], ["dnf", 80, 80, addDays(TODAY, 5)]);
s = start(s, c(9));
is("E2 resume: same reading, same page", [at(s), s.entry?.page, s.logs.length, s.logs[0].startedOn], ["reading", 80, 1, TODAY]);
s = stop(mid, c(70), true);
is("E3 idle 60 days: moved, dated by the last progress", [at(s), !!s.entry?.autoNotFinishedAt, s.logs[0].date], ["dnf", true, addDays(TODAY, 1)]);
s = wantIt(mid, c(2));
is("E4 Reading list from Reading: the page is kept", [at(s), s.entry?.page, start(s, c(3)).entry?.page, start(s, c(3)).logs.length], ["want", 80, 80, 1]);
is("E5 Read on a book not finished: no date made up", [at(finish(stop(mid, c(5)), c(9))), finish(stop(mid, c(5)), c(9)).logs[0].date], ["read", ""]);
is("E6 still reading: the clock restarts", keep(mid, c(35)).entry?.progressAt, NOW + 35 * DAY);
is("E7 an update resumes it", at(update(stop(mid, c(5)), c(6), { page: 90 })), "reading");

// F. Slips
s = clear(start(none, c()), c());
is("F1 Reading tapped twice: nothing left", [s.entry, s.logs.length], [undefined, 0]);
is("F2 Reading then Reading list: no reading left behind", [at(wantIt(start(none, c()), c())), wantIt(start(none, c()), c()).logs.length], ["want", 0]);
is("F3 with progress a second tap asks first", [hasProgress(start(none, c())), hasProgress(mid)], [false, true]);
s = update(update(start(none, c()), c(), { page: 30 }), c(), { page: 180 });
s = update(s, c(), { page: 38 });
is("F4 a page mistyped, then put right: the pages follow", [s.entry?.page, pages(s), s.entry?.sessions?.length], [38, 38, 1]);
s = update(mid, c(5), { page: 70 });
is("F5 going back a few pages later leaves other days alone", [s.entry?.page, pages(s)], [70, 80]);
is("F6 Read off asks when stars, dates or a review would go", [readLoses(finish(none, c())), readLoses(done), readLoses(reviewed)], [false, true, true]);
s = clear(reviewed, c(4));
is("F7 Read off: stars, dates and review go; pages and notes stay", [at(s), s.logs.length, s.entry?.rating, pages(s), s.entry?.notes?.length], ["none", 0, undefined, 200, 1]);
is("F8 a page past the end is the end", at(update(mid, c(), { page: 999 })), "read");
is("F9 an empty update changes nothing", difference(mid, update(mid, c(1), {})), null);
is("F10 a note on any book leaves its status", [at(update(none, c(), { note: "x" })), at(update(done, c(3), { note: "x" })), at(update(wantIt(none, c()), c(), { note: "x" }))], ["none", "read", "want"]);
is("F11 Read tapped twice is one Read", finish(done, c(9)) === done, true);
const line = mid.entry!.sessions![0].id;
is("F12 change or delete a day's line", [pages(editSession(mid, c(1), line, { pages: 10, minutes: 0 })), pages(editSession(mid, c(1), line, { pages: 0, minutes: 0 }))], [30, 20]);
is("F13 change or delete a note", [editNote(mid, c(1), mid.entry!.notes![0].id, "নতুন").entry?.notes?.[0].text, editNote(mid, c(1), mid.entry!.notes![0].id, "").entry?.notes?.length], ["নতুন", 0]);
// Undo is the difference back.
const there = difference(reviewed, clear(reviewed, c(4)))!;
const back = difference(clear(reviewed, c(4)), reviewed)!;
is("F14 Undo of Read off brings the review and dates back", [there.gone.logs.length, back.logs[0].review, back.entry?.rating], [1, "প্রথমবার", 4]);

// G. One volume of a book (D-122): the form passes no page total, so the volume's last page does not end the book
s = update(start(none, c()), c(0, 0), { page: 480 });
is("G1 the last page of a volume: still reading", [at(s), s.entry?.page, pages(s)], ["reading", 480, 480]);
s = update({ ...s, entry: { ...s.entry!, page: 0 } }, c(1, 0), { page: 20 });
is("G2 the next volume starts at its own page 1, the pages add up", [at(s), pages(s)], ["reading", 500]);
is("G3 Finished ends the book", at(update(s, c(2, 776), { page: 776, finished: true })), "read");

const vol = (volume: string | null, publisher = "A", volumes = 4) => ({ id: `${publisher}${volume}`, title: "", publisher, year: null, format: null, translators: null, pages: null, cover: null, volume, volumes });
is("G4 the last volume we hold is not the last of the book", moreAfter("3", [vol("1"), vol("3")]), true);
is("G5 the last volume ends it", moreAfter("4", [vol("1"), vol("4")]), false);
is("G6 a part of a volume: more of that volume follows", [moreAfter("2/1", [vol("2/1", "A", 2), vol("2/2", "A", 2)]), moreAfter("2/2", [vol("2/2", "A", 2)])], [true, false]);
is("G7 the next volume: the same publisher's, else another's", [nextVolume(vol("1"), [vol("2", "B"), vol("2")])?.id, nextVolume(vol("1"), [vol("2", "B")])?.id], ["A2", "B2"]);
is("G8 the next volume is not held: none is offered", nextVolume(vol("1"), [vol("1"), vol("3")]), undefined);
is("G9 empty places", [missingVolumes(["1", "3"], 4), missingVolumes(["1", "10"], 10), missingVolumes(["1-2", "3/1"], 3), missingVolumes([null, "2"], 2)], [["2", "4"], ["2-9"], [], ["1"]]);
is("G10 volumes in order, parts by number", ["1/10", "2", "1/2", "10", null].sort((a, b) => volumeOrder(a) - volumeOrder(b)), [null, "1/2", "1/10", "2", "10"]);

console.log(failures ? `\n${failures} failed` : "reading rules: every scenario passed");
process.exit(failures ? 1 : 0);
