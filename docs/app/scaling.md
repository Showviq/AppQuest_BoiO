# How Boi-O stays fast

Read this before you add or change a list of readers, reviews or shelves. In plain words, for anyone new to databases.
Every query and its index, and when to add bigger tools: [database](database.md).

## The problem

With a few readers anything is fast. With 50,000 readers, one answer that holds *everyone's* reviews takes seconds, and so does sorting all reviews
on each visit. So each screen gets only its own rows, already in order. Not tested yet: many visitors in the same second.

## The ideas

Think of the database as a big library, and of a query as a question to the librarian.

### 1. Ask only for what you show
A screen shows about 20 reviews, so it asks for 20. The rest is asked for when the reader scrolls.
*In the code:* each list has its own address, such as `/api/readers/<handle>/items?list=reviews`.

### 2. Keep a sorted list ready: an index
To find the 20 most loved reviews, the librarian used to read every review and sort them. An **index** is a list the database keeps in order
all the time. Now it reads the first 20 lines and stops, whether there are a thousand reviews or a hundred million.

The price: every save also updates the lists, and they take disk space. So we make one only for a list people really open, and leave out what
no list shows (deleted or hidden reviews). That last kind is a **partial index**.
*In the code:* `db/migrations/0026_reader_lists.sql`.

### 3. Use a bookmark, not a page count: a cursor
"Skip 10,000 reviews and give me 20" makes the librarian count past 10,000. "Continue after *this* one" is instant, so page 500 costs what page 1
costs. It also never shows a review twice when somebody posts while you scroll.
*In the code:* `src/server/reader/paging.ts`. A guard (`listsPageByCursor`) refuses the slow way (`OFFSET`).

### 4. Merge small sorted piles
Popular counts hearts four times for the first 30 days. That changes by itself every day, so no single sorted list can hold it. But inside one week
the order by hearts is steady. We keep one sorted pile per week and one of everything, take the best few from the top of each, and merge those.
Activity works the same way: the newest few of each person you follow, merged.
*In the code:* `candidates()` in `src/server/reader/browse.ts`, and `src/server/reader/feed.ts`.

### 5. Count as things happen
Counting a famous book's reviews on every visit is slow. Each book keeps a number that goes up or down when a review is saved or removed (a **trigger**).
Where we do count, we stop at 1,000 and show "1000+": nobody needs to know it is 48,213.

### 6. Fetch together, not one by one
Twenty reviews need twenty names. Asking twenty times is the **N+1 problem**: one query for the list, then N more. We ask once: "the names of these twenty".

### 7. Remember an answer many people share: a cache
Home's popular lists are the same for everyone, so the server keeps them for 60 seconds, and a thousand visitors cause one query.
What differs per person is never shared: who may see each item is checked every time, so a block works at once.
The price: a deleted review can stay in those lists for up to a minute.
*In the code:* `src/server/reader/popular.ts`.

### 8. Help the database guess right
Before it answers, PostgreSQL *guesses* how many rows each way of searching will touch, and takes the cheapest (the **query planner**). A wrong guess can
make a query a hundred times slower. It guesses badly for "whichever books are in this list" and well for "this book", so we write the books and weeks out one by one.

### 9. Privacy is part of the query
Whether you may see something (private accounts, blocks) is decided in the database for the rows about to be shown, not on the screen afterwards.
What must not be seen never leaves the server.

## How we know it works

`npm run scale` fills a throwaway database and checks two things:

- **Work, not time.** Time depends on how busy the computer is. So we count the 8 KB **blocks** the database reads, and each list has a limit.
- **Fast *and* right.** The main lists are compared, item by item, with a slow and simple version of the same question. A fast wrong list is worse than a slow right one.

Two lessons from building it:

- **Test from an empty database.** The list of video reviews passed on a database that had been in use, and timed out on a fresh one: it was reading every video review.
- **Read your own code again.** A direct link could have shown a book someone was still reading. No speed test finds that; a second look did, and it has a test now.

## Before you add a list

1. Which index has it in the right order? If none, add one in a new migration.
2. Does it stop after one page, and continue with a cursor?
3. Is privacy checked in the query (`social.can_view`)?
4. Add it to `scripts/db/scale.mts` with a limit, and run `npm run scale` (a few minutes, a throwaway database).

## Words to look up

**index**, **`EXPLAIN ANALYZE`** (shows how a query really ran), **query planner**, **cursor (keyset) pagination**, **N+1 queries**, **cache**, **trigger**,
and for later: **read replica**, **Redis**, **partitioning**, **fan-out on write**.
