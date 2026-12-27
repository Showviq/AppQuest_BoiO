# Project Status

_Updated: 2026-12-27._ Short on purpose: the details live where they are checked.

| Question | Where the answer is |
|---|---|
| What is real and what is a Demo page? | `demoPaths` / `guestDemoPaths` in [routes.ts](src/components/routes.ts): every page listed there carries the Demo label |
| Why is it built this way? | [Decision log](docs/01-decisions.md), newest first |
| Does it work? | `npm run check` (types, lint, guards, rules), `npm run smoke:*` (journeys against a running app), `npm run scale` (lists with 50,000 readers), catalog tests ([catalog/README.md](catalog/README.md)) |
| What is the database? | [db/README.md](db/README.md) and `db/migrations/` |
| Where is everything written down? | [docs/README.md](docs/README.md) |

## Now
- **Real:** sign-up and sign-in (Applink OTP), subscription status, the Bangla catalog; for readers: library, diary, reviews, highlights, shelves, follows, blocks, hearts, comments, Activity, groups and channels, polls, characters, notifications; for authors and publishers: claimed pages, Studio, posts and stories.
- **Built, tested on the Applink mock only:** author tips (CaaS), opt-in offers by SMS (D-042).
- **Demo:** audiobooks, classics, magazine, quiz, achievements, events, Boi Mela, goals and stats; the social pages for signed-out visitors.
- **Off:** the marketplace (D-048).

## Known limitations
- The public site is a demo: it has no real users yet.
- Reader lists are tested with 50,000 readers, one request at a time; not yet with many visitors at once (D-112).
- No CI yet: checks run by hand, and a git hook runs guards and types before each commit.
