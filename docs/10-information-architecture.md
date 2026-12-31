# 10 · Information architecture

How Boi-O is organised: where every page lives, how people move between them, and what Home shows.
Decided in D-027 (see [Decisions](01-decisions.md)); design rules in [Design system](06-design-system.md).

## 1. Principles

- **Five places, one action.** Home, Community, Library (mine), Profile (me) and More, plus one
  **+** button for the thing readers do most: record progress, a review or a highlight.
- **Everything has a parent.** Each page has one parent section (`src/components/routes.ts`), so the
  back link and breadcrumbs always agree, on every screen size.
- **Mine vs me.** The **Library** is what I read (books by status, Diary, Shelves, Highlights).
  The **Profile** is how I appear (badges, Diary, Reviews, Highlights, Shelves) plus Goals and Stats.
- **Icons with labels** in navigation; secondary information in accordions; short tasks in sheets.
- **Old links keep working** through permanent redirects (`next.config.ts`).

## 2. Navigation

| Where | Mobile (bottom bar) | Desktop (side bar) |
|---|---|---|
| Tabs | Home · Discover · **+** · Community · Me (D-059; More on Home's header and Me) | Home · Discover · Community · Library · Profile · More, then **+ Add** (Activity is in Community, D-059) |
| Top of Home | Search, Activity (bell) | Search in the right rail |

- **+** opens one sheet with **Progress | Review | Highlight**. It remembers the last tab on the device;
  the first time it opens on Progress if a book is in Reading, otherwise on Review.
- **Library** is reached from Me (profile links), More, and the desktop side bar. Inside it, a segment bar
  with icons switches **Books · Diary · Shelves · Highlights**; Books has tabs Read · Reading list ·
  Not finished · Owned, with Reading now on top.
- Sub-pages light up the tab they belong to (for example /diary → Me on mobile, Library on desktop;
  /goals → Profile).

## 3. Sitemap

| Section (parent) | Pages |
|---|---|
| **Home** `/` | Today, Continue, personalised sections (§5) |
| **Discover** (Home) | `/discover`, `/search`, `/request-book` (from a search), `/browse`, `/genre` (all genres), `/genre/[slug]`, `/topic`, `/topic/[slug]`, `/highlights/browse` (readers' highlights), `/highlights/[id]`, `/scan`, `/authors`, `/publishers`, `/book/[slug]`, `/book/[slug]/reviews`, `/author/[slug]`, `/publisher/[slug]`, `/shelf/[id]` |
| **Library** (Profile) | `/library` (?tab=read, list, dnf, owned), `/diary`, `/shelves`, `/shelves/[id]` (`/shelves/explore` is Discover's), `/highlights` (mine), `/highlights/card` |
| **Profile** (Home) | `/profile`, `/goals`, `/stats`, `/year/[year]` (Year in Books), `/achievements` → `/leaderboard`, `/settings`, `/settings/profile` (edit profile: picture, name, bio; also from the profile's Edit profile button) |
| **Community** (Home) | `/community` (Activity · Readers · Groups), `/community/[id]` (a group or channel), `/thread/[id]`, `/reviews`, `/highlights/browse`, `/pieces`, `/stories/[id]`, `/u/[handle]`, `/review/[id]` |
| **Activity** (Home) | `/activity` (Friends · You · Incoming) |
| **More** (Home) | Listen & play: `/audio`, `/audio/[id]`, `/classics`, `/classics/[id]`, `/characters`, `/characters/[id]`, `/characters/all`, `/quiz`; Community: `/polls`; Events: `/events`, `/boimela`; Read: `/magazine`, `/magazine/[id]`; Buy & sell: `/market`; Account: `/studio`; Staff only: `/staff`; staff: `/admin/…` |

Groups (D-028, D-083): the group's owner can set or change a **group picture** (camera button on the group header;
cropped square on the device, same cropper as profile pictures; shown in group lists and the header).
Covers and themes come later.

Genres (D-028): one Boi-O list (`src/lib/genres.ts`, ~30 genres, a few sub-genres) mapped from the
catalog's raw subjects by rules. **Discover** = search → **Browse by genre** tiles (two rows, then All
genres) → **Topics** (D-125) → rails (Popular, New, Classics, a few genres) → Popular shelves → Authors by genre. A **genre page**
has its own search, sub-genre chips, Popular / New / Classics rails, top authors and the full list. Full lists
(`/browse`, a genre's list) filter by genre (several, in a sheet), language and period (Classic ≤ 1960,
Modern, New = last 2 years) and sort by relevance / popular / newest, all in the URL
(`/browse?genre=novel,poetry&lang=bn&period=classic`). Old `?subject=<group>` and `?era=classic`
links still work. The search box suggests matching genres first. No rating sort yet (no rating data).

Redirects: `/moods` → `/discover`, `/journal` → `/magazine`, `/quote` → `/highlights/card`,
`/story/:id` → `/classics/:id`, old demo ids → slugs.

## 4. More page

Grouped, icon tiles, most used first:

1. **Find**: Discover, Search, Browse, Scan, Authors, Publishers
2. **My reading**: Library, Diary, Shelves, Highlights, Goals, Stats
3. **Community**: Activity, Reviews, Readers' highlights, Pieces, Readers, Groups
4. **Listen & play**: Audiobooks, Illustrated Classics, Daily quiz, Characters, Achievements
5. **Events & reading**: Events, Boi Mela, Magazine
6. **Buy & sell**: Marketplace
7. **Account**: My publishers (only on a team; opens Manage on the publisher's page), Studio (my writing and author pages), Settings, Staff (staff only)

## 5. Home

Home must be worth opening every day: varied, personal, and new on every visit. Not a list of cover rails.

### 5.1 Fixed top

1. **Today** card, changes daily:
   - greeting by time of day (morning, afternoon, evening, night; EN/BN);
   - reading streak;
   - today's quiz: Play, or "done ✓" with the score and a countdown to the next;
   - **A reader highlighted** (পাঠকের হাইলাইট): one public highlight by another reader (no spoilers, respecting
     private accounts), the same all day and new tomorrow (picked by the Bangladesh date), page style with the
     reader and the book; tapping opens the highlight page.
2. **Year in Books** (December and January only, by the Bangladesh date): a card "Your 2026 in books"
   opening `/year/2026`, full-screen story cards (tap or swipe to move, hold to pause, no auto-advance
   under reduced motion) ending in a summary that shares a PNG (`/year/2026/card?format=story|square`).
3. **Continue**: books in Reading with progress bars and the audiobook to resume. Tapping a book opens
   the + sheet on Progress for that book. The gentle "Still reading?" prompt (30 days idle) sits here too.

### 5.2 Sections (personalised, ≤ 10)

| Id | Format | Shows when |
|---|---|---|
| Picked for you | cover rail | always (new readers: popular titles) |
| New from friends | avatar strip (read ★, reviewed, highlighted) | following someone |
| Illustrated Classics | big card, scene art, motion off under reduced motion | always |
| From readers' highlights | rail of highlight cards, one card at a time (most hearted first, start rotates per visit); "All" opens Readers' highlights | always |
| From readers' reviews | rail of review cards, one card at a time: small cover, stars, 3 lines, reviewer, hearts; spoilers left out; opens the review | always |
| Popular this week | numbered cover rail | always |
| Magazine | big card: lead article (image + headline) | always |
| Book of the week | big card | always |
| Fair / This weekend | a fair card only while a fair runs or starts within 14 days (reader's district first); otherwise a compact "This weekend" events row | when there is one |
| Season | one editorial slot with a date window: Boi Mela (Feb), Pohela Boishakh (Apr), Eid lists, Victory Day (Dec), winter reads | inside its window |
| Popular shelves | shelf tiles | always |

Rules:

- **Rhythm:** formats alternate (rail → big card → strip → quote → rail). Two cover rails never sit
  next to each other; the layout moves the next non-rail section up when they would.
- **Personal order:** taps inside a section are counted on the device; sections the reader uses move up.
  Each section has an overflow menu (⋯) with **Show less**, which sends it to the end (stored per device);
  a "Show hidden sections" link at the bottom resets this.
- **Starter order** for a new reader (empty library): Today → Picked for you (popular) → Illustrated
  Classics → Magazine → Popular shelves.
- **Something new every visit:** A reader highlighted (daily), the highlights rail's start (per visit), newest friend
  activity first.
- **Boi Mela** appears as the fair card while it runs (and in the Season slot in February), never all year.

### 5.3 Rationale

- Today + Continue answer "what should I do now?" in one glance; quiz and streak give a daily reason to come back.
- Varied formats keep scanning cheap and avoid the "endless cover wall".
- Personal order and Show less put the reader in control without a settings screen.
- Seasonal and fair content is time-boxed, so Home stays honest about what is happening now.

## 6. Highlights

A highlight is its own item with a page, like a review. Each is **Public** (default) or **Private**
(`library.highlight.visibility`); the + sheet and the edit sheet have a Public / Private toggle
(Globe / Lock) that remembers the last choice on the device.

| Where | Shows |
|---|---|
| `/highlights/[id]` | the passage (page style, spoiler blur), then **— Author, Book** (author first, both linked), then a small "highlighted by reader · date · page" line, note, Share as card; owner: Public / Private, Edit, Delete. Someone else's private highlight is not found. |
| `/highlights/browse` | Readers' highlights: tabs Everyone · Following; sort Popular (most hearts in the last 30 days, default for Everyone) · Recent (default for Following), `?sort=`; filter one book (`?book=`, searchable picker); Show more. Filters live in the URL. |
| `/highlights` (Library) | all of mine: sort Recent · Oldest · Most hearted · By book (grouped, cover + count); book picker → that book's highlights by page; filter All · Public · Private. Private ones carry a lock. |
| Book page | the Highlights side of **What readers say** (§7); count = public only; "Your highlights · N" → Library filtered to the book. |
| Profile | others see my public highlights (a private account: approved followers only); I see all with locks and **Manage in Library**. |
| Activity, Home | public highlights of people I follow; items open the highlight page. |

Every highlight card (lists, Home, the highlight page) uses that order (D-028): passage → author and book →
who highlighted it, small and muted.

Private highlights never appear in Activity, Browse, the book page or others' view of a profile.
Blocks are enforced by the server (`social.can_view`).

## 7. Hearts and "What readers say"

**Hearts** are the popularity measure for reviews and highlights (`heart_count`, one per reader per item,
never on your own item: there the count shows without a button). The heart sits on review cards, the review
page, highlight cards, the highlight page and their Activity items; tapping toggles it at once (a small pop,
off under reduced motion). Private highlights have no hearts.

The **book page** has one area, **What readers say**: a segmented control **Reviews | Highlights** (with
counts) and **Popular | Recent** (default Popular; the last choice is remembered on the device). It shows the
top 5, then **Show more** adds 10 at a time (no page numbers), and **See all** opens the full list:
`/book/[slug]/reviews` or Readers' highlights filtered to the book. Full lists keep the sort in the URL
(`?sort=popular|recent`) and load more with Show more. Profile and Library lists keep their own sorts.

**Review cards** (D-028) lead with the reviewer: avatar, name, "N reviews · N followers", the review date
and a compact Follow / Following (not on your own). Under the text: Open review, the comment count
(opens `/review/[id]#comments`) and the heart. The **review page** has comments in two levels
(≤ 1,000 characters); the reviewer's ⋯ menu turns comments off or on (and deletes the review).

## 8. Breadcrumbs and back

- `BackButton` shows the trail from `crumbsFor(path)`; detail pages (`/x/[id]`) point to their section.
- Exact paths can have their own parent: `/highlights/browse` → Discover, `/highlights/card` → Highlights (Library).
- `/book/[slug]/reviews` goes back to the book page.
- `/highlights/[id]` uses history Back (it can be opened from Activity, Home, a profile, the book page or a list);
  with no history it falls back to Readers' highlights. In the nav it lights Discover; `/highlights` lights Library.
- New sections in this change: `/highlights` (Library), `/classics` (More), `/magazine` (More),
  `/achievements` (Profile), `/goals` and `/stats` (Profile).
