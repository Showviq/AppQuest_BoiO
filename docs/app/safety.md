# Limits, reports and privacy

For anybody who adds something people can write, send, or see of each other. Reasons: [decisions](../decisions.md) R3 to R8.

**All numbers live in `src/lib/limits.ts`,** one constant each. This page says what they are for.

| Layer | What it does |
|---|---|
| Screen | counters, switched-off buttons, friendly words |
| Server | the real check, before any write |
| Database | the last line: `CHECK` for lengths and ranges |

**A limit that only the screen knows is no limit.** When one is reached the action is refused with a short message and how long to wait; nothing is dropped silently. Counts by time are in `identity.ephemeral`.

## Lengths and amounts

- **Highlights** are short, by characters and by words, with a limit a book: never a way to copy a book.
- **An excerpt** is from the author's own book and has a limit in words. **A piece** is a whole poem, story or essay, with a limit by form: never a book in parts. A story in parts has its own limit.
- **Pictures** are cropped and made small on the device; the server checks that it is an image of that kind and its size (`cleanPicture`).
- A thread names a few books; more than that is a shelf.
- Other lengths: names, handles, bio, review, notes, shelves, groups, polls, comments, updates, reports.

## How often

Codes by number and by IP; signing in by number and by IP; reviews, highlights, comments, threads, posts, follows, groups, reports, shelves, requests for a book, started tips. A publisher's updates count for the whole team together.
Codes: 3 a number and 10 an IP, each in 15 minutes. On a development server with the mock the IP limit is off.
Public pages that cost the server work (catalog search and suggestions, preview pictures, cover colours): a light limit by address, in memory (`src/server/light-limit.ts`), high because many phones share one address. Lists without a search end at a last page (`src/lib/catalog-params.ts`).

## New accounts

Until an account is 7 days old **and** has 3 books in its library (`NEW_ACCOUNT`), it cannot add a video, and cannot open a group once groups are open to all.

## Content

- **Video:** one YouTube video on a review with text. Only its id is kept. YouTube is asked for nothing until play is tapped, through its no-cookie address. A spoiler hides the video too.
- **Scanning a page** for a highlight reads the text on the device. The picture is never uploaded or kept; only the lines the reader picks are saved.
- **Spoilers:** a switch on reviews, threads and highlights.
- **Copied books:** no links to, or offers of, scans or PDFs of books in copyright.

**Planned, not built:** links as plain text and half the rates for new accounts; at most two links a post, no link shorteners; the same text three times in ten minutes refused; at most five `@handles`; a list of slurs kept by staff outside the repository; steps from a warning to a ban with a log and an appeal.

## Reports

- Anybody signed in can report what people publish: spam, harassment, offensive to religion, sexual content, copied books, spoiler, other.
- **Three reports from accounts at least 7 days old hide it** until somebody decides.
- **Who decides:** in a group its owner and moderators, who can also mute for 7 days, remove or ban. Staff for what owners and moderators wrote, for groups, and for everything else.

## Who sees whom

- `social.can_view` decides, in the query, for every list and every write. Never on the screen afterwards.
- **Private account:** reviews and shelves only for accepted followers; its stars count without a name. Search finds it by name, so that others can ask to follow.
- **A block** works both ways and ends following both ways.
- **"Show me to other readers" off:** the reader is not named on book pages ("Reading now", "Read by") or among similar readers, for followers too. What they posted stays.
- A section that names fewer than 3 readers is not shown.
- **Books read in private** (`shared` off in `src/lib/book-types.ts`): sacred texts and controversial books ([types](../catalog/types.md)). Only the reader sees that they have, read or rated one; on a public shelf
  only its owner sees it. No reviews or highlights: thoughts go into the private diary notes. Refused in groups, threads and posts (`workId` in `groups.ts`, `posts.ts`).
- **A book the catalog hides** can't be added. Who had it keeps it, alone, and can remove it (`keptHidden`); the live site has no record of it, so there it has no title.
- **Out of Discover (`quiet`)** is also out of the lists everyone is shown (popular reviews and highlights): `isForAll`. Followers and the book's page have them.
- **Free text is not searched for words:** a filter would stop honest talk about religion. Reports answer it.

## What authors and publishers get

Totals for their own works only: stars, reads over time, later age band and district. **One of them at a time, never crossed**, because small groups point to one person. Fewer than 10 readers show as "fewer than 10". Never a list of names. Age and district are not collected today; they stay optional when they are.

## Marketplace (off)

For when it comes back: used paper copies only; the phone number shows only to the other side after a deal is accepted, and is never stored in the deal; each side rates once; a seller with a low average is hidden until staff look. Open: for adults only?
