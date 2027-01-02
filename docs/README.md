# Documents

Find your task, read exactly what its line names, and nothing else. Why things are so: [decisions](decisions.md).

| Doing | Read |
|---|---|
| First day | [product/brief](product/brief.md), [product/status](product/status.md) |
| Prices, partners, paid features | [product/business](product/business.md) |
| **The app** | |
| A screen, a menu, Home | [app/screens](app/screens.md), [app/design](app/design.md) |
| Status, diary, stars, reviews | [app/reading](app/reading.md), then `npm run rules` |
| A list of readers, reviews or shelves | [app/scaling](app/scaling.md), then `npm run scale` |
| A table, a query or a migration | [db/README](../db/README.md), [app/database](app/database.md) |
| A limit, a report, who sees what | [app/safety](app/safety.md) |
| Phone codes, subscription, SMS, charging | [app/applink](app/applink.md) |
| **The catalog:** first [catalog/overview](catalog/overview.md), then one line | |
| What comes next, go on with a round | [catalog/work-plan](catalog/work-plan.md) |
| One book or two? Editions, ISBNs | [catalog/matching](catalog/matching.md) |
| A person; two people under one name; who made it | [catalog/people](catalog/people.md) |
| A publisher | [catalog/publishers](catalog/publishers.md) |
| Volumes, series, sets, contents | [catalog/series](catalog/series.md) |
| A title or a name looks wrong | [catalog/names](catalog/names.md) |
| Type, visibility, genre, topic, sacred text, anthology, search | [catalog/types](catalog/types.md) |
| About, bio, facts box | [catalog/abouts](catalog/abouts.md) |
| Keep a book or a cover out of sight (controversial, offensive) | [catalog/filtering](catalog/filtering.md) |
| Year, format, which edition shows, a publisher's shop | [catalog/editions](catalog/editions.md) |
| A cover or photo; a shop's mark | [catalog/covers](catalog/covers.md); [catalog/cover-marks](catalog/cover-marks.md) |
| Poems and stories, trivia, broken links | [catalog/pieces](catalog/pieces.md) |
| Is it a book for us? Missing books | [catalog/taking-in](catalog/taking-in.md) |
| Load or judge a source | [catalog/sources](catalog/sources.md) |
| Foreign books, ebooks in bulk | [catalog/imports](catalog/imports.md) |
| The original of a translation | [catalog/translations](catalog/translations.md) |
| Check whole authors; join spellings | [catalog/authors](catalog/authors.md), `catalog/briefs/author-round.md` |
| Facts and who says them (`ref`) | [catalog/reference](catalog/reference.md) |
| **Running it** | |
| Release the app / the catalog | [operations/release-app](operations/release-app.md) / [operations/release-catalog](operations/release-catalog.md) |
| The server, backups | [operations/server](operations/server.md) |

## Writing here

- One fact in one place; link to it. Numbers that change live in code or in a check. History lives in git.
- The first lines say who reads it and when. At most 12 KB a file; plain words.
- When a rule changes, change it where it stands. A new decision goes into [decisions](decisions.md) under "Since the last review".
- Code names a document and a heading in quotes. Checks (`npm run guard`) look for broken links, headings, commands and sizes.

## Old names

Migrations cannot be edited and still say: docs/08 is now [app/database](app/database.md), docs/09 [app/safety](app/safety.md), docs/14 [app/reading](app/reading.md). The draft schema they name is gone; git has it.
Old decision numbers: the index at the end of [decisions](decisions.md).
