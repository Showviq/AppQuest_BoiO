# Trust and safety: limits and anti-spam rules

_Started 2026-12-11. Decision: [D-026](01-decisions.md). Living document: every new limit or rule is added here first, then enforced in code._

**Goal:** one list of every limit and rule, so the client, the server and the database enforce the same numbers. Today limits are scattered through components; they move into one file.

## Where rules live

| Layer | What it does | Where |
|---|---|---|
| **Registry** | Every number below, one constant each | `src/lib/limits.ts` (shared by client and server) |
| **Client** | Counters under fields, disabled buttons, friendly messages | Components read the registry |
| **Server** | The real check: length, rate, account age, membership, blocks | API routes, before any write |
| **Database** | Last line: `CHECK` constraints for lengths and ranges | `db/schema/*.sql` |
| **Rate limits** | Sliding windows per user, per phone and per IP | `identity.ephemeral` now, Redis later |

**Rule:** a limit is never only in the UI. If the server doesn't check it, it isn't a limit.

## 1. Length limits (characters unless stated)

| Content | Limit | Why |
|---|---|---|
| Display name | 2–40 | |
| Handle | 3–30, `a-z 0-9 _ .` | URLs, impersonation |
| Bio | 300 | |
| Profile or group picture | 256 × 256 px, WebP or JPEG, at most 200 KB | Cropped and resized on the device; the server checks the file really is an image of that type |
| Review | 5,000 | Letterboxd-like |
| **Highlight** (quote or passage) | **400 characters and 60 words**, at most **50 per reader per book** | Short quotes only: a highlight is never a way to copy a book |
| Highlight note (my thoughts) | 500 | |
| Diary note | 2,000 | Private |
| Shelf name / description | 40 / 200 | |
| Books on one set of shelves | 200 | |
| Shelf: note on a book | 280 | Why it is on the shelf |
| Shelf cover photo | 1200 × 675 px, WebP or JPEG, at most 600 KB | Cropped on the device; can be reported with the shelf |
| Group name / about | 3–60 / 160 | |
| Thread title / body | 120 / 5,000 | Channel posts too |
| Books in a thread | 5 | None is fine; more is a shelf |
| Pinned threads / book suggestions per group | 2 / 30 | |
| Poll question / option | 120 / 60 | 2 to 6 options (D-105) |
| Reading together | 1 book at a time, 1–12 parts, 60 per part name | |
| Comment | 1,000 | |
| **Author post** (informal writing, excerpt) | **10,000**; an excerpt of the author's own book at most **2,000 words** | Engagement without republishing books |
| **Author piece** (a whole poem, story or essay, with date and place) | **30,000**; poem **600 words**, story **4,000**, essay **3,000**; place 60 | Short works for readers, never a book in parts |
| Author or publisher update | 280 | A publisher: 3 a day for the whole team |
| Publisher page (D-089) | 8 rows, 20 books a row (their own only); title 50, note 120; cover 600 KB, logo 200 KB | 120 saves and 30 pictures an hour |
| Listing note | 200; up to 4 photos | |
| Deal message / reply | 300 | |
| Report note | 500 | |
| Partner application proof | 4–500 | |

## 2. Rate limits (per account unless stated)

| Action | Limit |
|---|---|
| Sign-up OTP | 3 per number and 10 per IP, per 15 min (no IP limit on a development server with the mock OTP) |
| Login | 10 per number, 30 per IP, per 15 min (as now) |
| Logs and reviews | 30 per hour |
| Highlights | 30 per hour |
| Comments and thread replies | 20 per 10 min |
| New threads | 5 per hour |
| Author posts | 10 per day |
| Pieces (every reader) | 2 per day (also count as posts) |
| Follows | 60 per hour, 500 per day |
| Follow requests to private accounts | 30 per day |
| Groups created | 3 per day (no limit on a development server) |
| Reports | 20 per day |
| Marketplace: new listings | 10 per day, 20 active at once |
| Marketplace: offers | 10 open at once, 1 open per listing |
| Shelves created | 20 per day |
| Notifications from one author post | 5,000 followers |

When a limit is hit, the action is refused with a short message and the time to wait. It is never silently dropped.

## 3. New accounts (first 7 days)

New accounts are where spam comes from. Until an account is 7 days old **and** has logged at least 3 books:

- no links in reviews, comments, threads, posts or bios (links show as plain text)
- no YouTube video on a review or in a group (enforced; here the 3 books are any in the library, `NEW_ACCOUNT` in `limits.ts`)
- comments, threads and replies at half the rate limits above
- cannot create groups (enforced once groups open to all, D-083) or marketplace listings
- cannot send more than 10 follow requests a day

Verified authors and publishers skip these rules once approved.

## 4. Content rules

- **Links:** at most 2 per post or review. Link shorteners are refused. Links never show in comments from new accounts.
- **Video on a review:** one YouTube video, with review text. Only its id is kept, never the link. Nothing is requested from YouTube until the reader taps play (the poster is the book's cover, the player is youtube-nocookie.com), and a spoiler review hides its video too.
- **Duplicates:** the same text posted 3 times in 10 minutes (any place) is refused.
- **Mentions:** at most 5 `@handles` per item.
- **Spoilers:** reviews, threads and highlights have a spoiler switch; reports for unmarked spoilers ask the author to mark it.
- **Piracy:** no links to or offers of PDFs or scans of in-copyright books. This is a report reason, and listings must be physical copies.
- **Word filter:** a short Bangla/English slur list blocks posting (shown to the writer with a reason). The list is kept by staff, not in the public repo.

## 5. Reports and enforcement

- Anyone signed in can report a review, highlight, comment, thread, post, shelf, listing, profile or group. Reasons: spam, harassment, piracy, spoiler, other.
- **Auto-hide:** 3 reports from different accounts older than 7 days hide the item until a moderator decides. The writer is told it is under review.
- **Who decides:** a group's owner and moderators for content in their group (they can also mute for 7 days, remove or ban); staff for what the owner or a moderator wrote, for groups themselves, for everything else and for appeals.
- **Ladder:** warning → muted 24 hours → suspended 7 days → banned. Every step is written to `ops.audit_log` with the reason, and the reader is told why.
- **Appeal:** one appeal per action, decided by a different staff member.

## 6. Marketplace safety

- Physical used copies only; price ৳1–৳10,000.
- The phone number is shown only to the other party after a deal is accepted (D-019), and is never stored in the deal.
- Both sides can rate once per completed deal. A seller with an average under 2★ over 5 or more deals is hidden from Buy until staff review.
- **Proposed:** marketplace for readers 18 and over only. This needs the age band (D-025).

## 7. Reader data shared with authors and publishers (D-025)

- Partners see **totals only** for their own works: rating histogram, reads over time, age band, district.
- **One breakdown at a time:** age band or district, never both crossed for one book, because crossed small groups can point to one reader.
- A group with fewer than **10 readers** is shown as "fewer than 10". No list of names, handles or single readers, ever.
- Private accounts count in aggregates and in ratings, anonymously.
- Age band and district are optional profile fields. The privacy policy (accepted at sign-up) says how they are used.

### Named to other readers (D-079)

- Book pages ("Reading now", "Read by") and Community > Readers name a reader unless they turn off Settings > "Show me to other readers". Off also hides them from their followers there; reviews and shelves they posted stay.
- Private readers are named to accepted followers only; blocked readers never, either way. Search still finds a private reader by name, so others can ask to follow.
- A section with fewer than 3 readers is not shown.

## 8. Still to decide

- Profanity list owner and review cycle.
- Is the marketplace 18+?
- Do reports from trusted readers (long-standing, no strikes) weigh more?
