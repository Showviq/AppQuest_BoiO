# What is built

For anybody who wants to know what is real today. The label on a page decides, not this list: `demoPaths` and `guestDemoPaths` in [routes.ts](../../src/components/routes.ts).

| Question | Answer |
|---|---|
| Does it work? | `npm run check`; journeys against a running app: `npm run smoke` and `smoke:*`; lists with 50,000 readers: `npm run scale` |
| Where does the catalog stand? | `/catalog-state` |
| What is going on now? | `internal/active-work.md` (not in the repository) |

## Real

- **Accounts:** sign-up with a phone code and consent, subscription status and cancelling (Applink), private accounts, block, report.
- **Catalog:** books, people, publishers, series, pieces, magazines, sacred texts, study books; search in Bangla, Banglish and with typos; ISBN scan; genres and topics; asking for a missing book; suggesting an edit.
- **Reading:** library, a diary that writes itself, shelves with covers and notes, highlights, Favourite 10.
- **Community:** half-star ratings, reviews with a video, hearts, comments, follows, Activity, notifications, readers with a similar taste, groups and channels, reading together, polls.
- **Characters:** pages, hearts, "Which character are you?".
- **Authors and publishers:** claimed pages, Studio, pieces, stories in parts, updates, a publisher's team, look and rows of books.

## Built, tried only on the Applink mock

Author tips, offers by SMS to readers who asked for them.

## Demo pages

Goals, stats, Year in Books, achievements, audiobooks, illustrated classics, magazine, daily quiz, events, Boi Mela, insights for publishers, promotions. Signed out, the community pages show sample readers.

## Off or dropped

The marketplace is off. Dropped: direct messages, progress by SMS, USSD.

## Known limits

- The public site is a demo and has no real users yet.
- Reader lists are tested with 50,000 readers, one request at a time, not with many visitors at once.
- No CI: checks run by hand, and a git hook runs guards and types before each commit.

## Next

Tips and offers on live Applink · a load test with many visitors · CI · for the public launch: a managed database, a legal check of covers and data, export and deletion of an account.
Themes for 2027: campus launch and communities, Boi Mela in February, authors and publishers in spring, then the marketplace, later audiobooks and a mobile app.
