# Screens: where things are

For anybody who adds a page, moves one, or changes Home. The lists live in code; this says the rules behind them. Looks: [design](design.md).

| What | Where |
|---|---|
| Every section, its name, its parent, the Demo label | `src/components/routes.ts` |
| The places in the bars | `src/components/nav.tsx` |
| The More page, in groups | `src/app/(app)/more/page.tsx` |
| Home's sections and their order | `src/components/home/home-layout.ts` |
| Old addresses | `next.config.ts` |

## Rules

- **Four places and a plus.** Home, Discover, Community and Me, and a **+** in the middle for what readers do most: Update, Review, Highlight. On a desktop the side bar also has Library and More.
- **Everything has one parent** in `routes.ts`, so back, breadcrumbs and the lit place agree. A new page gets its line there, and a place on More if readers look for it.
- **Mine and me.** The Library is what I read (Books, Diary, Shelves, Highlights). The Profile is how I appear.
- Icons with labels. Secondary things in accordions, short tasks in sheets.
- **Old links keep working** by permanent redirects.
- A page with sample data stands in `demoPaths` and carries the label. Take it out in the change that makes it real.
- **Filters and sorting live in the address:** `/browse?genre=novel,poetry&lang=bn&period=classic`. Long lists load more at the end, or have numbered pages in the catalog.
- Detail pages that open from many places (a highlight, a review) use the browser's back first.

## Home

Worth opening each day: varied, personal, new. Not a wall of covers, and no endless feed.

- **Fixed on top:** Today (greeting, streak, the quiz, one reader's highlight that stays all day), Year in Books in December and January, and Continue with the books in Reading.
- **Then sections in a personal order.** Taps move a section up; "Show less" sends it to the end. Both are kept on the device.
- **Rhythm:** two rows of covers never stand next to each other.
- A new reader starts with new and popular books.
- Fair and season show only in their time.

A new section: an id, a kind and a place in both orders in `home-layout.ts`; it shows nothing when it has nothing to show.

## Discover

Search, genres, topics, rows of books, popular shelves, authors by genre. Genres are our own list (`src/lib/genres.ts`, [types](../catalog/types.md)). Classic is up to 1960, New the last two years. There is no sorting by stars yet: too few.
Only books a second source vouches for show here; what stays out: [decisions](../decisions.md) C3 and C9.

## The book page

A tap on the cover opens it larger: Front, Back or 3D, a closed book to turn. We hold pictures of fronts only, so back and spine are drawn in the cover's colours and a line says so; what each side shows is decided in `src/components/catalog/cover-sides.tsx`. A sacred text shows its front only and is not turned.

"What readers say" is one area: Reviews or Highlights, Popular or Recent, five first, then ten at a time, then the full list. The choice is kept on the device.

- **A review card** leads with the reader: picture, name, how much they write, the date, Follow. A spoiler is covered. The review page holds the comments, two levels deep; the writer can turn them off or delete the review.
- **A highlight card:** the passage, then author and book, then small who marked it.
- **Hearts** are one a reader, never on your own, where only the count shows.

## Highlights

Each is public (at first) or private; the form remembers the last choice. A private one shows a lock to its owner and is not found by anybody else: not in Activity, in lists, on the book page or the profile, and it has no hearts.
"Readers' highlights" shows everyone's or those of people I follow, popular (hearts of the last 30 days) or recent. Mine, in the Library, can be sorted by book and page.
