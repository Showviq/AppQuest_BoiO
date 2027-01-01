# The reading model

For anybody who touches status, diary, stars or reviews. How Boi-O keeps what a reader reads, and what every tap does. The rules are one file,
[src/lib/reading.ts](../../src/lib/reading.ts); every scenario below is a test of the same number in
[scripts/reading-rules.ts](../../scripts/reading-rules.ts) (`npm run rules`, part of `npm run check`).
Change one, change the other.

## The model in one minute

| | The question | Who sees it |
|---|---|---|
| **Status** | Where is this book? | People who may see your profile |
| **Diary** | What happened, and when? | Only you. Others see a finished book and its day |
| **Review** | What do I think? Stars, words, or both | Everyone who may see your profile |

- A book has **one status**: Reading list, Reading, Read or Not finished.
- A book has **one review**. Stars are part of it: they are the shortest review. The stars on the book page and
  in the review form are the same stars.
- The diary **writes itself**: started, pages, notes, finished. The reader never "makes a log".
- A **highlight** is the book's words. A **note** is the reader's own, and private.
- Owning a copy, shelves and favourites are separate. They never change the status, except that a favourite
  you never added counts as Read.

The reader does two things: **Update** (page, note, or Finished) and **Review**. The + button has
Update · Review · Highlight.

## Is re-reading a status?

No. A re-read is Reading, on a book that was read before. The button then says **Re-reading**. Nobody has to
choose it: tapping Reading on a Read book is enough. While it lasts, the book stays in Read, counts once, and
keeps its stars, review and dates. Each time it is finished adds a day to "When I read it".

A fifth status would ask the reader to pick between two words for the same thing, and would take the book out
of Read while they read it.

## Made for slips

1. **Every change says what it did, with Undo.** Undo puts the whole book back: status, page, stars, dates, review.
   If the book was changed again meanwhile, Undo leaves it alone and says so.
2. **A second tap takes a stray tap back.** If there is something to lose (pages, stars, dates, a review), a short
   sheet asks what was meant.
3. **Nothing is made up.** No guessed minutes, no "today" on a book read years ago.
4. **Nothing private is asked twice.** The date, minutes, edition and spoiler are optional and out of the way.
5. **Every line can be put right.** Tap a diary line to change or delete it.
6. **A review being typed is kept** on the device until it is saved or discarded.

## Scenarios

### A. An ordinary reading

| | The reader | What happens |
|---|---|---|
| A1 | taps Reading list | Status: Reading list |
| A2 | taps Reading | Status: Reading. Diary: Started, today |
| A3 | updates the page, more than once a day | One line a day with the pages added up. Minutes only if given |
| A4 | writes a page and a note together | Two lines, one save. The note keeps its page |
| A5 | reaches the last page | Read, finished today. The review form opens |
| A6 | taps Read while Reading | The same; the pages left count today |
| A7 | has a copy with no page count | Only the Finished button finishes it, never a number |
| A8 | gives stars to a Read book | One rating, the same on the review |

### B. Read long ago

| | The reader | What happens |
|---|---|---|
| B1 | taps Read on a book they weren't reading | Read, with no date. "Add date" is offered |
| B2 | adds a date | The diary gets that day |
| B3 | adds a second date | Two readings; the later one is a re-read |
| B4 | takes a date off | Still Read |
| B5 | gives stars to a book they never added | Read, with no date |
| B6 | gives stars to a book on the Reading list | Read, with no date |

### C. Reviews

| | The reader | What happens |
|---|---|---|
| C1 | reviews a book they never added | Read, with the review |
| C2 | opens Review again | Their review, ready to edit. Hearts and comments stay |
| C3 | changes the stars on the book page | The review's stars change too |
| C4 | reviews while reading | Still Reading. Others see "Still reading" on it |
| C5 | then finishes the book | The same review, without that mark |
| C6 | reviews a book they didn't finish | Stays Not finished. Others see "Not finished · p. 80". The stars count |
| C7 | deletes the review | Its hearts and comments go. Stars, dates and Read stay |
| C8 | empties the words and saves | The same as deleting it |
| C9 | gives a finish date in the review form | That reading gets the day |

A review from before "one review per book" is kept as an **Earlier review**, with its own stars, hearts and
comments. It can be deleted, not edited.

### D. Reading again

| | The reader | What happens |
|---|---|---|
| D1 | taps Reading on a Read book | Re-reading, from page 0 |
| D2 | looks at the book meanwhile | Stars, review and dates are still there; it is still in Read |
| D3 | finishes again | A second day, still one review |
| D4 | reviews again | Edits the review they have |
| D5 | stops half way | Back to Read. The diary says Not finished, p. 50 |
| D6 | tapped Reading by mistake | A second tap, or Undo: Read, nothing lost |
| D7 | puts a Read book on the Reading list | On the list, and still read |
| D8 | takes it off the list | Read |
| D9 | starts it from the list | A re-read |
| D10 | adds an older date while reading | The book was read before: this is a re-read |

### E. Putting a book aside

| | The reader | What happens |
|---|---|---|
| E1 | taps Not finished | The page is kept |
| E2 | resumes | Same reading, same page, same start |
| E3 | adds nothing for 60 days | Moved to Not finished, dated by the last page, with Undo, which starts the 60 days again; several at once make one message. At 30 days Boi-O asks "Still reading?" |
| E4 | puts it back on the Reading list | The page is kept for when they start again |
| E5 | taps Read on it later | Read, with no date |
| E6 | answers "Keep reading" | The 60 days start again |
| E7 | updates the page | Reading again |

### F. Slips

| | The reader | What happens |
|---|---|---|
| F1 | taps Reading twice | Nothing is left behind |
| F2 | taps Reading, meant Reading list | On the list, with no reading in the diary |
| F3 | taps Reading again with pages saved | Asked: Finished, Not finished, later, or not reading |
| F4 | types page 180 for 38, then puts it right | Today's pages follow the page number |
| F5 | goes back some pages another day | The page moves; other days keep theirs |
| F6 | taps Read again | Taken off. Asked first if stars, dates or a review would go |
| F7 | goes on with it | Stars, dates and review go. Pages and notes stay. Undo brings all back |
| F8 | types a page past the end | The form says so and won't save. The quick +10 stops at the last page |
| F9 | saves with nothing changed | Can't: Save is off |
| F10 | writes a note on any book | Only a note. The status doesn't move |
| F11 | taps Read quickly, twice | One Read |
| F12 | wants a day's pages changed or gone | Taps the line |
| F13 | wants a note changed or gone | Taps the line |
| F14 | taps Undo | The difference is taken back, on the server too |

Two devices: each save carries only what changed, so a note from the phone is not lost by a tab left open on the
computer. Status, page and stars are the last ones saved. A second review written on another device is refused, and
the screen reloads with the first.

Signed out: the same rules, saved on this device, and moved into the account on joining.

## Where it is kept

| Table | What |
|---|---|
| `library.entry` | One row per reader and book: status, page, stars, `read_before` (read at least once before what the status says now), copy, owned, favourite |
| `library.log` | One row per reading: `state` (reading, finished, stopped), `started_on`, `finished_on` (the day it ended), and the review if it has one. At most one review per reader and book that is not `is_earlier` |
| `library.reading_session` | Pages and minutes of one day |
| `library.note` | Private notes |

The browser runs the rule and sends the difference to `PUT /api/me/library/<book>`; the server checks it
(`saveBook` in [src/server/reader/library.ts](../../src/server/reader/library.ts)). `npm run smoke:reading` runs the
rules against a running app and compares what comes back.

A Read book with no row in `library.log` was read on an unknown day. That is normal, and no row is invented for it. On a profile, "Books read" ends with these books under "Date not known",
for the reader and for visitors alike.
