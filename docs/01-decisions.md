# Decision Log

New decisions go at the top. Status: **Accepted** · **Proposed** (waiting for the team) · **Superseded**.

| # | Date | Decision | Status |
|---|---|---|---|
| D-128 | 2027-01-01 | Volumes that several publishers number each for themselves are separate sets everywhere, also the collected volumes of a story series (কাকাবাবু সমগ্র: আনন্দ, অর্ঘ্য): a tab per publisher, and "next volume" stays with the same publisher. | Accepted |
| D-127 | 2027-01-01 | One volume that binds separate works of different writers (সী উলফ, কালো তীর, প্রাইড অ্যান্ড প্রেজুডিস) is nobody's own book: it stands under "Appears in" on their pages, also when they are only two or three. A reader marks it (`together`); the number of authors alone does not tell it from a book written together. A translator or editor keeps it in their own list | Accepted |
| D-126 | 2027-01-01 | Books from abroad get two more signs beside readers: the writer has a Bangla Wikipedia page, or the book has a Wikipedia article of its own; a book about South Asia or Islam needs 15 readers or three publishers. A sign puts the book before a reader, it does not bring it in (adds to D-116) | Accepted |
| D-125 | 2026-12-31 | Topics: what a book is set in or about, finer than a genre. A short list of our own (periods, events, places), each book marked in the catalog after its list was read; no free tags. 136 topics in ten groups, each with at least 15 books | Accepted |
| D-124 | 2026-12-31 | Discover is easier to search: a search box inside every genre, authors shown by what they write (everyone on a page of their own), and a page to find readers' shelves by name, genre, most saved or newest. Boi-O starts it with 20 shelves of its own | Accepted |
| D-123 | 2026-12-31 | Quick actions on covers, as on Letterboxd: under a mouse a bar on the cover (Read, Reading, Reading list, ⋯), on a phone a sheet when the cover is held. A tap still opens the book | Accepted |
| D-122 | 2026-12-30 | One book printed in volumes has one page (প্রথম আলো); its volumes are shown on it as editions, so shelves, ratings and reviews do not scatter. Books of their own (Dune) and sets of separate pieces (রচনাবলী) keep a page each. A box set has no page beside its volumes. Two blind readers decide, never the title (changes part of D-065) | Accepted |
| D-121 | 2026-12-29 | A book has one type, chosen by why people open it, and everything else follows: book, scripture (new), study, reference, report or magazine issue. School books, admission and coaching guides, colouring books and registers leave the catalog. No stars or reviews on study books; scripture keeps a plain page without author, stars, reviews or highlights. Genre is the topic, apart from the type (changes D-031) | Accepted |
| D-120 | 2026-12-29 | The catalog is corrected, not rebuilt: a small permanent core (what exists, what belongs together, what we corrected), every change logged and undoable, pages worked out from it; rules only place new records and suggest | Accepted |
| D-119 | 2026-12-28 | Trilogies and series are shown as a series, in order, and a collection of whole books is linked to those books: its page lists them, theirs says where they are also collected. Named by one reader and agreed by a second. The collection keeps its own ratings. An anthology of single stories or poems gets no such links. Colouring books, planners, reports and other things that are no books leave the catalog | Accepted |
| D-118 | 2026-12-28 | A book has one shown title, the same in both languages: Bangla for a book first written in Bangla, the usual English title for every other book that has one (The Alchemist, not দ্য আলকেমিস্ট), Bangla where none is known. Arabic, Urdu, Persian and Sanskrit books keep their Bangla titles. Writers of Bangla are shown in Bangla letters in the Bangla view and English letters in the English view; other writers in English letters in both. The other spelling is a second line in search results and on the book's page, and always found by search. Changes what D-051 and D-052 show, not what they store | Accepted |
| D-117 | 2026-12-28 | Every listed book is read once by one reader (exceptions only, planted books), most read first, in an order and without dates; only what is flagged and the most read writers get two blind readers. "Read once" is internal and never shown as verified. What is done is counted from registers by `boio_catalog.progress` (catalog/WORKPLAN.md) | Proposed |
| D-116 | 2026-12-28 | Books from abroad are chosen by how known their writer is (Bangla editions, Bangla shops, Wikipedia languages and page views, Open Library readers), no longer by a number of editions or readers alone (changes D-114). A popular or known writer's book comes in when its record is vouched for by publishers, ISBNs or a library, and a reader confirms it. Read by 2026-12-31: every such book with a reader at Open Library; of those with none, only the ones that lasted (printed over ten years, by three houses, or before 1950) | Accepted |
| D-115 | 2026-12-28 | Ebooks and audiobooks are editions of their book, beside paperback and hardcover: ratings and reviews stay with the book. Who reads an audiobook is its narrator, a credit of that edition, never an author of the book. A recording hosted by Boi-O stays a title of its own (D-027), linked to the book | Accepted |
| D-114 | 2026-12-27 | A foreign book without a Bangla edition comes in when it is popular (100+ readers at Open Library, or two signs of D-095) or when its writer has a popular one (then with 3+ editions and 5+ readers); no limit per author. The original language of a book may rest on two readers who do not see each other and agree; an original title also needs a record at Open Library, Wikidata or a held copy | Accepted |
| D-113 | 2026-12-27 | The database is kept by verifying, not by rules: one author at a time, with their books and the ones we lack, by two readers who do not see each other. What passed may only change by a decision; joining rules place new records and suggest the rest. "One source" stays internal | Proposed |
| D-112 | 2026-12-27 | No request returns "all readers" any more. The shared snapshot (up to 300 readers, 600 logs) is gone: each screen asks for the rows it shows, in pages by cursor, from an index that already holds them in order. `npm run scale` fills a throwaway database with 50,000 made-up readers and fails when a list reads too much, or returns another list than the plain definition | Accepted |
| D-111 | 2026-12-26 | The right rail suggests three readers to follow, below the ad slot: one from each reason of Community › Readers in turn (D-081), leaving out those already followed; signed out, popular reviewers. Wide screens only, like the rest of the rail | Accepted |
| D-110 | 2026-12-26 | "Which character are you?": 15 plainer questions, 36 characters, a short description in the result, and the latest result kept on the profile beside the characters a reader loves. Animations can be turned on where the system turned them off | Accepted |
| D-109 | 2026-12-26 | Characters with a page: 90 (27 more, judged by how widely they are known and read). "Which character are you?" gets ten new questions, and a card to share as a picture or a link; the 11 best known through someone else or in pairs have a page but are never its answer | Accepted |
| D-108 | 2026-12-26 | More characters: everyone else worth remembering in a well-known book or series, with a name, one line and a heart; no drawing, no page, not in the quiz. On their book's or series' page and in search. `/characters/all` lists everyone, these and those with a page (D-105), book by book. Only people a source confirms; not revered religious figures or real people from history. No limit on how many; hearts help decide who gets a page | Accepted |
| D-107 | 2026-12-26 | The trial of ten characters (D-105) becomes 63 people of Bangla books, chosen so that many kinds of personality are covered; heavy stories keep a quiet, grave tone. "Which character are you?" is worked out from traits | Accepted |
| D-106 | 2026-12-26 | Polls: one system for groups (a thread with 2 to 6 options, its title the question) and for Boi-O (asked by staff in both languages, when there is something worth asking; no weekly slot). One answer, changeable; the split shows only after answering; who chose what is never shown | Accepted |
| D-105 | 2026-12-26 | Characters are people you meet through your reading: books marked read fill "Characters I've met"; hearts, and up to three traits per reader; most hearted on Home. Trial of ten on real data | Accepted (trial) |
| D-104 | 2026-12-26 | A publisher's page is lit by its own two colours (a glow above and below, its pattern as a faint texture) over a deep base in the dark theme, instead of one flat colour; every text colour is still worked out to read on all of it. Its books can be searched from its Home and Books tabs, whatever their number. An author's page shows a larger portrait in a rounded rectangle. Pieces are gold, not pink | Accepted |
| D-103 | 2026-12-26 | Deploys build on the developer's PC, in a Linux container, not on the server: its 1 GB is shared with PostgreSQL and a build there kept the site offline for about 8 minutes. The finished build is tried out before it is sent; the server swaps folders and restarts, and puts the old version back if the new one does not answer. Docker Desktop must be running | Accepted |
| D-102 | 2026-12-26 | On the live demo site the test accounts manage invented pages (Demo Author, Demo Poet, Demo Publisher, Demo Book House, with seven invented books), never a real writer's or publisher's (D-080). Names, bios and titles say Demo; the books stay out of Discover. `npm run db:demo-pages` on the server puts them back after each catalog load | Accepted |
| D-101 | 2026-12-26 | Rokomari's book pages as a private source of facts for a book's About. Most popular books without one first (1,000 to begin with), a page every 5 seconds, the first 429 or 403 ends it. Facts only, in our own words; the shop's text is never shown or closely reworded, readers' reviews are not kept. The pages' texts are kept privately (`raw.record`), so a claim can be checked again and no page is fetched twice. First 115 texts: planted wrong texts all caught, 0 wrong facts in a random 30; the user then said to go on and cover as many works as possible. Why: 92% of listed books have no About, and no open source describes them | Accepted |
| D-100 | 2026-12-25 | A publisher's author page may be the fact source for an author's Boi-O summary, without a Wikidata link: facts only, in our own words, for one author we hold exactly once at that publisher. Public career facts only, no present posts, no link to the page. Why: most living Bangla writers have no Wikidata item, so their pages stayed empty; their own publisher states who they are. The page may be old, so nothing it calls current is repeated. | Accepted |
| D-099 | 2026-12-25 | Near-misspelt names of people get a score made of readable signals, learnt from our own decisions and from random pairs two blind readers label. A name alone never joins; contradictions and past "not the same" decisions always win; a name held by three or more people goes to a reader. Joins come only from readers, never from the score: two blind ones, a third who must name a link besides the name (measured on decoys), and a random 100 checked with the web; they go in as decisions under one curation run (498, 2026-12-25) | Accepted |
| D-098 | 2026-12-25 | A "Verified" mark on a book waits: it will mean the facts, every edition we show and a real cover (the publisher's, never a Rokomari copy) are all checked. Until enough books meet it, verification stays internal | Accepted |
| D-097 | 2026-12-25 | "First published" is shown only when the year can be the first: not the year of a Bangla translation, and not a printing long after the writer's death, unless a source states it (narrows D-063) | Proposed |
| D-096 | 2026-12-25 | Our own book database starts in the reference registry: books two independent source groups hold, every fact with who says it, verified by two readers who do not see each other | Proposed |
| D-095 | 2026-12-25 | What the catalog takes in, Bangla first: Bangla originals, foreign books with a Bangla translation, popular English originals, popular books in English translation; a book with no Bangla edition says so; how-to books are listed, study material is not; a new writer enters with their books | Accepted |
| D-094 | 2026-12-25 | Community › Reviews and Highlights come from the server in pages too (`GET /api/browse`), ordered and filtered there, and load more on scroll; the book filter asks for its books when it opens. Every public review and highlight is reachable (the shared readers request is capped and left some out). Signed out, Highlights shows real public highlights instead of invented ones | Accepted |
| D-093 | 2026-12-24 | Activity › Following is one list made by the server (`GET /api/activity`), 20 items at a time with the names and books their cards show, and loads more as the reader scrolls. The browser no longer builds it from five requests, so it is drawn once and reaches back to the first item. A book finished earlier and noted today sits on the day it was finished. A real review or highlight always shows its real heart count, signed in or not | Accepted |
| D-092 | 2026-12-24 | One reading model: a book has one status, a diary that writes itself, and one review (stars, words or both). The reader only updates and reviews; "log" and "session" leave the screens, and + is Update · Review · Highlight. A re-read is Reading on a book read before, not a status. A review can be written while reading or on a book left unfinished, and says so. Every change has Undo; what would lose something asks first; dates and minutes are never made up. Older second reviews stay as "Earlier review". Replaces "a review is a log with text" (D-018) and the four + tabs (D-088). Rules, every scenario and their tests: [14-reading-model.md](14-reading-model.md) | Accepted |
| D-091 | 2026-12-24 | A publisher may set its page's background too (tints of its pair, a deep shade, or any colour). The choice is theirs; reading is ours: text, cards, lines and buttons are worked out from the background, and a mid tone where neither black nor white reads is moved until one does. In the dark theme a light background becomes a dark one of the same hue. Colours are tried beside the publisher's own covers. Replaces "the page behind stays Boi-O's" in D-090 | Accepted |
| D-090 | 2026-12-24 | A publisher's colours are seen: a band in the main colour behind its name, the second colour on section titles, the offer label and an optional kantha pattern; the page behind stays Boi-O's, so covers look right. Colours are tried on the page before they are saved. In Activity and wherever posts are listed, all pieces share one colour (rose) and an author's notes, excerpts and updates a quieter card with a teal edge, with a mark and label for the kind; reviews stay plain, highlights keep their page look, and a publisher's update wears the publisher's own colours and logo, everywhere they are listed | Accepted |
| D-089 | 2026-12-24 | A verified publisher makes its page its own: a cover, a logo, two colours, and up to eight rows of up to twenty books each (Staff picks, New books, "25% off" or any title), which open the page as Home. Admins set the look, the whole team the rows. A book request from an author or publisher may say the book has no ISBN (changes D-088). The + sheet asks before it throws away what was started | Accepted |
| D-088 | 2026-12-24 | Anyone signed in can ask for a book the catalog lacks, on one form: title, author, publisher, and a reader may leave out ISBN and cover; an author or publisher must give both, and their own name is filled in. Everything a writer posted is one searchable list (words, type, year, month), in Studio, on the author page and on the profile. The + sheet also logs a reading session or a note, and links to Studio and to my publisher pages | Accepted |
| D-087 | 2026-12-24 | Stories and essays can come in numbered parts, and a reader can follow one that is still going; a piece or excerpt links only the author's own books; a writer's pieces are shown in order, with one pinned; pieces move to a new author page only when the writer says so, and return to the profile if staff remove the owner. A publisher's page has a team, Admins and Editors, whose tools are on the page itself; it posts short updates, and following it is real (changes D-086: Studio is only for writing) | Accepted |
| D-086 | 2026-12-24 | One login per person; author and publisher pages are things a person manages, never a kind of account (replaces the apply step of D-013). Anyone can post poems, stories and essays on their own profile, two a day (changes D-080); an author page needs a staff check, an ISBN is not required; a dead author's page can be looked after by family, who never post as the author; one Studio, with a page switcher only for two or more pages; staff work under /staff | Accepted |
| D-085 | 2026-12-24 | A book about an author by others (a memorial volume) is not listed as their own work: it credits its editors and shows under "About them" on the author's page, with an "About X" line on the book | Accepted |
| D-084 | 2026-12-24 | Box sets of separate books ("Jane Austen Boxset 1", "Set of 5 Books", বক্স সেট) are unlisted: out of Discover, author and genre lists, still found by exact title or ISBN; one work sold in volumes stays listed (D-065). The store's blank blue "no cover" picture is recognised by its look and never shown | Accepted |
| D-083 | 2026-12-23 | Groups and book clubs become one thing: a group, where the owner decides who can post. Everyone = a discussion group (Join); only the owner and moderators = a channel (Follow, always public). A post names up to five books, or none. A group reads one book at a time in weekly parts, which replaces clubs, meetings and check-ins. Starting a group or channel is by invitation at launch (changes D-019, D-059; channel posts are an exception to D-018's "no free posts") | Accepted |
| D-082 | 2026-12-23 | A review with text can carry one YouTube video; nothing is asked of YouTube until the reader taps play; new accounts can add one after 7 days and 3 books; no review photos for now | Accepted |
| D-081 | 2026-12-23 | Community › Readers gives reasons to follow someone (similar taste, same book now, reads my favourites, popular reviewers) instead of a plain list; book pages name who reads and has read a book, in place of "Friends who read it"; profiles show the books both have read; one switch in Settings takes a reader out of book lists and matching | Accepted |
| D-080 | 2026-12-23 | Author posts and pieces are real (extends D-027, D-059): only the verified owner of an author page posts; readers follow a catalog author, and a new post reaches their Activity and notifications; no invented words, follower counts or ticks under a real author's name; Pieces is filled by public-domain classics, marked Classic, and three invented demo writers, marked Demo | Accepted |
| D-079 | 2026-12-23 | Shelves to share: three views (covers alone, spines in piles on boards, list), a popup per book with its note, optional numbers, drag to order; spines in two colours taken from the book's cover; nine covers made from the books, or the reader's own photo; at most 200 books, and always "shelves" in English; a picture for stories and posts, and a link preview; hearts, comments and reports on shelves; a new public shelf shows in followers' Activity (extends D-018: hearts now exist beside saves) | Accepted |
| D-078 | 2026-12-23 | Covers may show anywhere they identify a book (Home, shelves, lists, series, publisher pages), never in ads or promotions without the publisher's consent; other sources before Rokomari's; "Report the cover" on the book page takes a rights holder's removal request without an account, and staff confirm who asked before the cover goes | Accepted |
| D-077 | 2026-12-23 | Publishers' own sites are a source: facts of every book in their shops (through `purok`) and their covers in low resolution, ahead of Rokomari's, which are the fallback; until partnerships, while the app is small; a cover goes on request (`covers takedown`) and stays away; descriptions are not taken | Accepted |
| D-076 | 2026-12-22 | A popular magazine has one page with its issues inside, from a list people keep with sources; from the shops' records only with 6 or more issues, with no minimum for issues we add ourselves or for a magazine the list marks popular; heart and written reviews on the magazine, no stars; issues stay out of search lists and Discover | Accepted |
| D-075 | 2026-12-22 | Missing volumes, magazine issues and books get entries from our own raw source, `purok` (পূরক), with its evidence on every record and the lowest priority; a real record takes over on the same page. Temporary, until one raw database of our own with publishers' covers | Accepted |
| D-074 | 2026-12-22 | A one-shop book is listed when a known translator or a known publisher (200+ otherwise vouched-for works) stands behind it and its credits read right; exam guides, textbooks and magazine issues stay out (narrows D-045) | Accepted |
| D-073 | 2026-12-22 | Five more genres (Philosophy, Politics & society, Business & economics, Health & food, Arts & music); a book can get a genre from its library class number, a word in its title or its author's other books, and loses one only a stray edition gives; each row has its reason and can be revoked | Accepted |
| D-072 | 2026-12-22 | Progress is a page number in the reader's own copy: the edition on screen becomes the copy on Reading, changeable from the book page, My library and the + sheet, with a page count the reader can add or correct; no percentages | Accepted |
| D-071 | 2026-12-22 | Long lists of books, authors and publishers have numbered pages in the URL (`?page=`) instead of Load more; a book's editions are grouped by language only, the translator is named on the edition's row (changes D-023's grouping by language and translator) | Accepted |
| D-070 | 2026-12-22 | Poem and story pages (D-032) and trivia (D-033) go live: catalog snapshots carry them, live rows only, texts and recordings only while the piece is public domain | Accepted |
| D-069 | 2026-12-22 | Requests to Wikimedia name the public GitHub repository as contact (default in code, `WIKIMEDIA_CONTACT` overrides); never a personal address | Accepted |
| D-068 | 2026-12-22 | Contents lists: the stories, poems or plays a book holds, from library cataloguers' contents notes, converted from library romanization to Bangla; a list is used whole or not at all | Accepted |
| D-067 | 2026-12-22 | Series hearts and written reviews without stars, one review per reader; a series shows the average its books earned, each reader counted once, after 5 readers; progress, next book, Want all and "I own this volume" on the series page; Loved series in Discover | Accepted |
| D-066 | 2026-12-22 | Suggest an edit needs an account, on every catalog page; series pages get their own reasons (missing book, doesn't belong, wrong number, wrong name, duplicate, wrong kind); staff approve, a fix shows at once, is re-applied at every build and can be undone; a librarian role comes later | Accepted |
| D-065 | 2026-12-22 | A complete set of volumes is listed only while its volumes are not; a part of a set never is; series have a kind (story, set, parts, list); each publisher's set is kept apart; stars stay on books and volumes, a series gets hearts and written reviews | Accepted |
| D-064 | 2026-12-21 | "Md." before a one-word name stays in the person's name-node key: "Md. Zainuddin" and "Zainuddin" are joined only by book evidence, never by the name | Proposed |
| D-063 | 2026-12-21 | A person with a death from any source is never shown as living (Wikidata author record for BCE dates, a Wikipedia lead for deaths Wikidata lacks; a disputed death stays 'uncertain'); a work's First published is Wikidata's publication year when earlier than every edition held, never moved later | Proposed |
| D-062 | 2026-12-21 | Boi-O reference registry (`ref.*`, internal): what sources say about people, works and awards, one claim per row with its source and its own words; facts are corroborated (two origins), confirmed (two source groups) or disputed; `ref verify` compares the catalog with it and never writes the catalog | Proposed |
| D-061 | 2026-12-21 | Covers for discovery: Rokomari and Open Library covers shown as small WebP copies in Boi-O's own storage (never hotlinked; a Rokomari cover only through our copy), named by checksum and cached for a year; placeholders and odd shapes dropped; Rokomari covers shown without the watermark under Rokomari's permission; publishers' own sites give author photos and covers; author photos stored the same way | Accepted |
| D-060 | 2026-12-16 | Saving needs an account, or this device for your own reading: signed out, saving my books, progress, shelves, highlights or logs offers Sign in, Join or Save on this device (a real device copy, empty to start, no Demo label); follows, hearts, comments, groups and posts always need an account; guests no longer get sample books or follows; a new account takes the device copy | Accepted |
| D-059 | 2026-12-16 | Community is one hub: Activity · Reviews · Highlights · Pieces · Readers · Groups · Clubs under one tab bar (Readers' highlights leave Discover, Activity leaves the side nav); authors post pieces (poem, story, essay with date and place, word caps, 3 a week); Home's middle column has every feature, the right rail (every page) holds Explore, my groups and clubs and the ad slot, Year in Books moves to the side nav; phone tabs are Home · Discover · + · Community · Me; the + sheet searches the catalog | Accepted |
| D-058 | 2026-12-15 | Translated means a Bangla edition of a book first written in another language: original language, an into-Bangla category, or a translated author's translator credit; Bangla originals and English-language books leave the genre | Accepted |
| D-057 | 2026-12-15 | Pen names are told in the bio, not joined to the person (Wikidata P742, or a credited name the sources put in brackets after the person's); a person's shown name is their most used spelling without a bracketed part | Accepted |
| D-056 | 2026-12-15 | Two people under one name are split at the clean layer: a `tag` patch on each source record of the second person's books makes those credits a person of their own, kept apart from the same spelling by every rule; a tagged person gets a Wikidata item only by decision. `curate person-groups` gathers the evidence from raw, clean and catalog | Accepted |
| D-055 | 2026-12-15 | Load gates for AI texts: a text a checker cut to one sentence or a fragment, or with library spelling or Bangla script in its English, is held at load; a person whose death date is only disputed is 'living or dead: uncertain' (living privacy rules, no tense claims); people whose record mixes namesakes get no box or bio until split | Accepted |
| D-054 | 2026-12-15 | Summaries for popular books with no outside source: two blind AI readers write what they know as internal notes (never shown); a Boi-O summary may state only facts both notes give, then the usual independent check | Accepted |
| D-053 | 2026-12-15 | Spellings the AI passes could not settle go to the review queue (up to 1,500 per field, most popular first) with the readings as choices; search finds typo matches through a dictionary of title and author words instead of scanning the whole search text (~2.5x faster overall, typo queries 5–20x, repeats from memory) | Accepted |
| D-052 | 2026-12-15 | English-letter titles for Bangla books: the usual spelling (Pather Panchali) or the known English title (The Alchemist), never a translation of meaning; accepted when a source gives the same title or two blind readings agree; 34.2k of the first 53.6k | Accepted |
| D-051 | 2026-12-15 | Bangla names for 26k people known only in Latin letters and English spellings for 3.8k known only in Bangla (Wikidata, or an AI reading confirmed by a second reading or common name words), stored by spelling and revocable; books in neither Bangla nor English (Sanskrit, Manipuri, Assamese …) are dropped from the catalog (supersedes D-043's "romanized author names not guessed") | Accepted |
| D-050 | 2026-12-15 | Bangla titles for 15.8k Bangla books shown only in Latin letters: an AI pass, accepted only when a second signal agrees, written as revocable source patches; NANL's English titles are not trusted alone | Accepted |
| D-049 | 2026-12-14 | New firefly: book-page wings, a smiling face and short rays of light; it is the app icon on its own and replaces the firefly in the logo | Accepted |
| D-048 | 2026-12-14 | Marketplace off for now: removed from navigation and More, its pages answer 404; code and sample data kept for later | Accepted |
| D-047 | 2026-12-14 | Jonaki look: night blue with a firefly glow replaces indigo × lime, off-white surfaces in light mode, logo and app icon recoloured to match | Accepted |
| D-046 | 2026-12-13 | Three data layers with fixed jobs; fetchers choose candidates from clean records, never the published catalog; author spellings matched to Wikidata with evidence (`clean.author_match`) | Accepted |
| D-045 | 2026-12-13 | Works without a second source are excluded from the catalog, with the people and publishers left with no book; raw records and ids kept, so they return once backed (supersedes part of D-043) | Accepted |
| D-044 | 2026-12-13 | Library-romanized titles shown in Bangla when every converted word is a real title word (14.5k works); LC and VIAF not imported | Accepted |
| D-043 | 2026-12-13 | Discover shows backed works only (a second source vouches for them, any language); popularity from publishers and Wikidata, no registry bonus; magazine issues found by title; romanized author names not guessed; a verified-works registry will back works later | Accepted |
| D-042 | 2026-12-12 | Author tips by CaaS (two-step OTP, settled only by the charging notification) and offers by SMS (opt-in with the ৳2 price, admin send); password reset keeps its own switch | Proposed |
| D-041 | 2026-12-12 | Checks over comments, round 2: every API write knows its caller, TODOs name what they wait for, a pre-commit hook; dead settings switches removed, status page cut to pointers | Accepted |
| D-040 | 2026-12-12 | Highlights on the database: public or private, the app's limits enforced by the server and the table, hearts with a notification | Accepted |
| D-039 | 2026-12-12 | Review talk on the database: hearts, two-level comments the reviewer can turn off, saved shelves, notifications in Incoming, Block from a profile | Accepted |
| D-038 | 2026-12-12 | Book descriptions: a person's text, then the Boi-O summary, then Wikipedia only where there is no summary; summaries for the books Wikipedia described | Accepted |
| D-037 | 2026-12-12 | Review and discussion on the database: handles, real ratings, privacy and blocks in SQL, one reader snapshot sized for the demo, Demo label for guests, merged books follow the catalog | Accepted |
| D-036 | 2026-12-12 | Engineering review: database built in chunks (identity, library, social, ops first), no localStorage import, keyed phone hash from day one, app built off the server, unbuilt features labelled Demo in place, CaaS demo = author tips | Accepted |
| D-035 | 2026-12-12 | Boi-O has four layers (catalog, marketplace, reading, review and discussion); catalog and review + discussion come first | Accepted |
| D-034 | 2026-12-12 | Editions and sellers: the reader's own edition, else a daily rotation among the most complete editions; no store links until stores are partners; publishers partner for free | Accepted |
| D-033 | 2026-12-11 | Trivia ("জানেন কি?"): facts made only from data, and only interesting ones shown | Accepted |
| D-032 | 2026-12-11 | Anthologies (4+ authors) and pieces (poems, stories, essays) with their own pages, read in Boi-O when public domain; hearts on pieces | Accepted |
| D-031 | 2026-12-11 | Book types: book, academic, reference, report, periodical; one capability map decides listing and reader actions; reports and magazines can only be shelved | Accepted |
| D-030 | 2026-12-11 | Publisher identity and profile: merges only on proof, names split into fields, kind and country, self-published status per edition with evidence | Accepted |
| D-029 | 2026-12-11 | Author profiles and Boi-O summaries, tier by tier: AI-written from facts, then open data, credited sources only after a credit line is approved | Accepted |
| D-028 | 2026-12-11 | Goodreads-inspired round: review comments and reviewer follow, editions rail, Boi-O genres and genre pages, better Discover, About the author, +1 progress, highlights led by author and book, Home review rail, editable profile and group pictures, Year in Books | Accepted |
| D-027 | 2026-12-11 | Product adjustments: Highlights, + Progress/Review/Highlight, Not finished, daily quiz, Illustrated Classics, Magazine (সাময়িকী), author posts, Studio works, no moods, home and navigation | Accepted |
| D-026 | 2026-12-11 | Trust and safety: one registry of limits and anti-spam rules, enforced on client, server and database | Accepted |
| D-025 | 2026-12-11 | Open data questions answered: private ratings count, age band + district for partner aggregates, managed DB at launch | Accepted |
| D-024 | 2026-12-10 | Data architecture: one PostgreSQL, a schema per domain, no FKs into the swapped catalog, stored counters; demo first, scale by measured triggers | Accepted (scope: D-036) |
| D-023 | 2026-12-09 | Own book catalog: NANL first, Open Library, Wikipedia; Rokomari secondary; one page per book, author, publisher | Proposed |
| D-022 | 2026-11-30 | SMS is receive-only and opt-in (৳2 each); USSD not available | Accepted |
| D-021 | 2026-11-29 | Accounts: change and reset password, temporary store hardened | Accepted |
| D-020 | 2026-11-29 | Membership state: cancel in app, login separate from entitlement | Accepted |
| D-019 | 2026-11-29 | Reading model, Owned shelf, marketplace flow, groups vs book clubs, full Bangla | Accepted |
| D-018 | 2026-11-29 | Mela Kantha redesign + Letterboxd-style social model, EN/BN navigation | Accepted |
| D-017 | 2026-11-28 | HCI pass: one design system, WCAG 2.2 AA, all states designed | Accepted |
| D-016 | 2026-11-27 | Post visibility: Everyone / Followers / Community | Superseded by D-018 |
| D-015 | 2026-11-27 | Cut: direct messages, book exchange, lending | Accepted |
| D-014 | 2026-11-27 | Minimal deploy for real OTP: AWS EC2 Mumbai, fixed IP | Accepted |
| D-013 | 2026-11-27 | Authors & publishers: same phone login, role by verification (mockup) | Accepted |
| D-012 | 2026-11-26 | Competition source files kept out of the public repo | Accepted |
| D-011 | 2026-11-26 | Phase now: real OTP, everything else UI mockup | Accepted |
| D-010 | 2026-11-26 | Temporary storage: JSON file + in-memory until the backend phase | Accepted |
| D-009 | 2026-11-26 | Applink OTP = sign-up **and** subscription opt-in; consent first | Accepted |
| D-008 | 2026-11-26 | Theme/category for AppQuest | Dropped (handled by team) |
| D-007 | 2026-11-26 | Documentation lives in `/docs` in the repo | Accepted |
| D-006 | 2026-11-26 | UI principles: minimal text, accordions/modals, mobile-first | Accepted |
| D-005 | 2026-11-26 | Applink behind an adapter: mock → sandbox → live | Accepted |
| D-004 | 2026-11-26 | Applink API roles (revised, see below) | Proposed |
| D-003 | 2026-11-26 | Stack: Next.js + TypeScript (+ PostgreSQL later) | Accepted |
| D-002 | 2026-11-26 | Competition MVP = one hero journey, not the full vision | Accepted |
| D-001 | 2026-11-26 | Product is **Boi-O**, an independent product | Accepted |

---

### D-128 · Each publisher's volumes are a set of their own (2027-01-01, Accepted)
- **Why**: /series/kakababu listed two "volume 1"s in one row, and আনন্দ's volume 1 led to অর্ঘ্য's. The split by publisher existed only for pure sets (রবীন্দ্র-রচনাবলি), and only when two publishers held two volumes each.
- **Rule**: once two publishers have the same number in one series, every volume says whose set it is in (`sets.fill_sets`, worked out each time the series are written, so later volumes follow). In a story series this is about its collections only; the books themselves stay one list. A set that only changed publisher on the way stays one set.
- **Effect**: 21 series, 158 volumes on 2027-01-01.

### D-127 · A volume of several writers' books is nobody's own book (2027-01-01, Accepted)
- **Asked by the owner:** a Sheba volume of *Sea Wolf*, *The Black Arrow* and *Pride and Prejudice* stood among Stevenson's own books. "Appears in" was there,
  but took only books with four or more main authors.
- **Not a lower limit:** 8,595 books have two or three main authors, nearly all of them written together.
- **How:** `catalog.work.together`, set by a correction; `serving.book_search.anthology` = marked, or four or more. The book page names all of three or fewer.
  `python -m boio_catalog.together` lists new volumes with a sign (writers who never met, several titles in one, a collection word, সেবা) that nobody has read.
- **Read:** the 1,258 books with a sign, 300 others by chance (6 of them were such volumes), then every other Bangla title.
- **Not read:** about 4,700 English titles of two or three writers without a sign; by the sample about 1 in 100 is such a volume.
- **Left as they are:** Marx and Engels, তারানাথ তান্ত্রিক (father and son, one series), তিন গোয়েন্দা.

### D-126 · How a serious book nobody counted comes in (2027-01-01, Accepted)
- **Why:** Mala Sen (*India's Bandit Queen*) and Susan Brownmiller (*Against Our Will*) were missing. Nobody had left them out: no reader ever saw them.
  Open Library has five of their nine books, but D-116 looks at a writer only from 100 readers in all, or with a Bangla edition we hold. They have 16 and 94.
  Its readers lean to fiction, so books on rights, history and politics fall below the line; and even asked, both would have scored "other".
- **Not lower limits:** 289,859 books by 149,850 writers were never looked at. A random look at those with 50+ readers gives textbooks and series romance.
- **The signs, on those books:**

  | Sign | Books |
  |---|---|
  | The writer has a Bangla Wikipedia page, tied by the Open Library number at Wikidata | 3,715 |
  | … tied by name and birth year | 365 |
  | … tied by name alone (a reader must first say it is the same person) | 1,017 |
  | The book has its own English Wikipedia article | 7,236 |
  | About South Asia or Islam, with 15+ readers or three publishers | 1,166 |
  | **Any of them** | **12,817, by 7,931 writers** |

- **A sign only deals the book to a reader** (`briefs/ol-reader.md`); film tie-ins, celebrity books and namesakes are among them. First the 3,875 with two signs or 20+ readers.
- **The list:** `.data/catalog/openlibrary/dump-2026-11-30/similars-20270101.jsonl`; how it was made is in `similars/` beside it. No code or import yet.
- **The second hole, closed the same day:** in author rounds the English books of our own writers were set aside as foreign. All 205 such titles were
  checked: 105 were held, 81 proven missing, 19 not proven. An English book by a writer of ours is a missing book (`briefs/author-round.md`).
- **Limits:** Wikipedia has its own taste; a writer with neither page nor article (and no reader) still needs somebody to name them.

### D-125 · Topics (2026-12-31, extended 2027-01-01, Accepted)
- **Why:** readers look for "books about Partition" or "novels of the Mughal court". A genre is too wide for that, and a word search finds only titles that say it.
- **Not free tags:** the same thing would get ten spellings, and nobody could trust a list. A topic is ours, with a name in both languages.
- **Not the text of the books:** 8% of the catalog has one.
- **How a book gets a topic:** rules propose from titles and library subjects, a reader goes through the whole list, takes out the wrong ones and adds known books whose title says nothing (catalog/RULES.md "Topics"). Of about 37,800 proposed, about 30,000 stayed on 27,787 books, and some 230 known books were added.
- **Where:** `/topic`, `/topic/<slug>` (search, genres, language, years; authors; shelves), a row on Discover, the search box, a chip on the book's page. 1971 is already a genre and is shown among them.
- **"Set in" is not "published in":** the years filter of a list is about publication.
- **How many:** as many as hold at least 15 real books and are something a reader would look for: 136, in ten groups (events, periods, places, people, communities, belief, culture, society, nature, stories). Themes half of all novels share (love, mothers, ghosts) and ones that repeat a genre were left out.
- **Next:** readers' suggestions; author rounds marking topics as they read.

### D-124 · Finding books, authors and shelves (2026-12-31, Accepted)
- **Why:** a genre of 15,000 books could only be scrolled, Authors was one flat list of names, and a shelf was found by luck.
- **Genre page:** its own search box. Results replace the rails; nothing found offers the same search in all books.
- **Authors:** `/authors` has a row for each genre, the genre with most books first; `/authors?genre=` is everyone in one genre; `/authors/all` is the flat list. An author is in a genre from three books in it, ordered by how read those books are. Anthologies don't count.
- **Shelves:** `/shelves/explore`, linked from Discover, Library and the genre pages. The search box suggests shelves, and a book's page shows the shelves it is on.
- **A shelf's genres** are those at least two of its books, and three in ten, share. They are stored when it is saved (`social.shelf.themes`). Sacred texts are neither counted nor told about (D-121).
- **Boi-O's own shelves:** `npm run db:boio-shelves`, by the account "boio", which nobody can sign in to. They carry no made-up saves.
- **After a change of the genre rules:** `npm run db:shelf-themes`.

### D-123 · Quick actions on covers (2026-12-31, Accepted)
- **Why:** marking a book took opening its page first. Readers go through many covers at once, on Discover, a genre or a shelf.
- **PC:** a bar on the cover: Read, Reading, Reading list, ⋯. The status that is on is lit. In list rows the bar stands at the row's end.
- **Phone:** hold the cover for the sheet; a tap opens the book. The phone's own menu for a held link is turned off on covers only.
- **⋯ and the sheet:** the same three, Shelves, stars, review, highlight, "I own a copy", Share. What shows follows the book's type (D-121).
- **Keyboard:** one stop a cover, the ⋯ button; everything is in its sheet.
- **Same rules as the book page:** a second tap takes a status off, asks first when that loses something, and every change has Undo.
- **Not on:** small covers in pickers and forms, and the volumes of a set (their row has its own buttons).
- **How:** `src/components/covers/cover-menu.tsx`, a light wrapper around the link; the sheet is one for the page and loads on first use.

### D-122 · One book in volumes has one page (2026-12-30, Accepted)
- **Our word for it** (user 2027-01-01): a cut of one work is a **segment**, its edition a **segment edition**; "volume" is for books with a page of their own (Dune).
  Internal only: the app keeps saying "Volume" / "খণ্ড". Older text and code names (`volumes.py`, `extra.volume`) still say volume.
- **Why:** প্রথম আলো had three pages (the whole, ১ and ২), so its readers, ratings and reviews were in three places and search showed one novel three times.
- **One page** when the numbers are cuts of one work. **A page each** when every number is a book of its own (Dune 1 to 6, Henry IV) or a selection of separate pieces (collected works, গল্পগুচ্ছ, আবোল তাবোল).
- **On the page:** a Volumes block with the complete book and each volume. Each edition says which volume it is, in the picker, "Your copy" and the labels. The complete edition is shown first; pages are those of the whole.
- **Reading:** the last page of a volume does not finish the book, except the last volume; choosing the next volume starts its pages again.
- **Old addresses** of a volume open the book at that volume; a series that was only the volumes leads to the book.
- **Who decides:** two blind readers with planted series among the cards; joined only when both name the same pages and volumes. Each join is one `desk` line and can be undone.
- **Box sets** (user 2026-12-30: "should these exist?"): volumes sold together have no page when the book or its volumes have one. The old address and the
  ISBN lead there; title, ISBNs and records are kept, so box sets of partner publishers can become an entity of their own later. A set that is our only
  record of a work stays, as the page of that work.
- **Publishers cut a long book differently** (volume 4 of one is not volume 4 of another): the Volumes block shows one publisher's volumes at a time.
- **A volume we do not hold** has an empty place in the block, so nobody takes three volumes for the whole book. The count of volumes comes from the
  records; for one publisher's set, up to its last volume held. The page opens on a complete edition, else on the earliest volume held.
- **Reading past what we hold:** the last volume held does not finish the book when more are known; the next one can be entered as "Another edition".
  "Read" without having started counts the whole book's pages, never one volume's.
- **Read 2026-12-30/31:** all 1,500 groups that needed a reader, in three batches; none of the 76 planted series was joined. 455 books in volumes on one page.
- **Known limits:** a review written on a volume's page without a chosen edition does not say which volume it was about; who had read only volume 1 now has the book as read.
- **Changed:** in D-065 a volume of one continuous work had a page of its own. That stays only where readers could not agree.

### D-121 · What we list, and what readers can do with it (2026-12-29, Accepted)

User: set rules for which books to list, hide, or list without ratings.

- **Found:** 9,529 books unlisted, 2,512 of them by hand and without a type, so the app would let a blank register be rated; about 2,000 listed books come
  from textbook houses or carry a course category; `RULES.md` said manuals are unlisted, the readers' brief said they stay.
- **One choice:** a reader picks the type. Levels of visibility were tried first and dropped: they mixed what a book is with where it shows.
- **Technology** for general readers is a book, with a genre of its own; a course textbook is study.
- **Study:** no stars or reviews. They would measure the exam, skew the matching of readers, draw coaching centres and go stale with each edition.
  Written reviews for job tests may come later. Found by part of a title, author or publisher in a second, closed group under the search results.
- **Left out:** what is made for a school class or board exam, admission and coaching books, and what nobody reads. One page for a job guide, its yearly
  versions are editions.
- **Scripture**, all faiths alike: facts only, private reading log, not in Discover, rankings, quizzes, feeds or share images, no ads, never under other
  books on a drawn shelf. The pages are built from a list of our own (2026-12-30), not from shop records: 89 texts of eight faiths (75 at first, 14 more on 2026-12-31), each with one page, a checked
  About, our own cover (a main text its own, the others a plain one), and a credit only where the tradition names one person (a hadith's compiler, Vyasa). Records of a text are filed under it; their
  translators, publishers and years are kept and shown nowhere, so a page of editions stays possible. Sorting and cleaning the shop records was tried
  first: they name the wrong author, sell one text under a hundred titles, and never make a whole list. Islam comes first. On a public shelf only the owner
  sees a sacred text: the page promises that nobody else knows who reads one.
  Leaving scripture out was considered: safer, but people look for it. One switch takes the pages down.
- **Pilot:** two readers who did not see each other gave 100 mixed books the same type 96 times, and all 73 times both were sure. Both put a BCS medical
  book under coaching: job tests are now named there. A shop's "Department of …" was right for 4 books of 8.
- **A name tells too:** the first test showed that a list with the card taken out still sent the book along, so who read a sacred text could be
  seen in the answer. `scripts/smoke/types.mjs` asks every list other readers can open.
- **Sorted (2026-12-30):** 8,098 books read, the listed ones by two readers who did not see each other (95 to 98% the same). 2,454 left out (1,652 school,
  405 coaching, 397 blank books), 2,525 are study. No reader had one of them. The first net missed the numbered handwriting and rhyme series of school
  publishers; they leave, every volume alike. Hiding a book without a type or a reason is refused.
- **Erotica (2026-12-30):** the first look went by words in the title and missed Fifty Shades. Then all 11,233 foreign writers were read by name and 867 books
  judged by two readers (851 the same): 84 more are out of Discover. The 516 explicit romances (all foreign works) left it the same day, on the user's word.
- **Nothing is erased:** records and ids stay. A left-out book on a reader's shelf keeps its page until decided.
- **Order:** rules and a blind pilot, app, pipeline, data in undoable batches; the app is deployed before the snapshot. Rules: `catalog/RULES.md`
  "What we take in", "Book types"; readers: `catalog/briefs/type-reader.md`.

### D-120 · The catalog is corrected, not rebuilt (2026-12-29, Accepted)

User: why build by rules every time when every book has been read once; keep a permanent layer, with merging, splitting and undoing made easy.

- **Why:** each build grouped 400,000 records anew and laid 22,000 decisions over the result, so a corrected record could move a page nobody touched.
- **What:** `core` holds things, links and fixed values; `desk` the log, readings, compared pairs and tasks; `catalog.*` and `serving.*` are worked out
  from them. How: [16-catalog-core.md](16-catalog-core.md).
- **When:** all books at once, before the deep checking, since books share authors and publishers. Switched on the local catalog on 2026-12-29; the live
  site gets it with the next snapshot.
- **Proven on real data:** random corrections, each with its own small remake, give the same 1.5 million rows as one full remake; undone in random order,
  everything is as it was. Readers' shelves, reviews and follows move with a merge and come back with its undo (migration 0027).
- **New records** go to a book only on evidence that names it: of 27,627 records of confirmed books, hidden and placed again, 0.18% (50) went to another
  page, and most of those pages are doubles we have not joined yet; 4.8% became a question, 7% a second page.
- Replaces "no separate master layer for now" of D-113: that reviewer's condition, many namesakes to separate book by book, is met.

### D-113 · Verified author by author (2026-12-27, Proposed)

User: rules that run over everything at each build are cumbersome; the goal is to verify works, authors and publishers with facts, once.

- **Why by author:** a book read alone can confirm a name and miss that it is another person. In the trial (20 authors, 1,344 books) 58 books
  marked verified before did not pass once their author's whole page was read.
- **In the same run:** the author's books we lack, from Wikipedia, Wikidata, Wikisource or a publisher, each checked by a second reader.
- **Levels:** verified · checked, one source (internal, user's choice) · unchecked.
- **Before results are locked:** the person-hint bug behind রফিকুল ইসলাম, a build that stops when something moves without a decision, and
  stored groupings (`catalog.key_map`) treated as binding. No separate master layer for now.
- **Done 2026-12-27:** the hint bug and the gate (`catalog/boio_catalog/gate.py`): a build stops, nothing written, when people or works move that
  nobody decided. First use: it listed the 379 selections separated on purpose and three persons split off as a side effect.
- **A third reader** for every book the two judge differently: two against one counts, one alone never.
- **Run without the owner checking each step:** what is decided alone and what is asked: catalog/CATALOGING.md 4b.
- **Selections** ("best", "selected") by different publishers are separate entries unless known to be the same (user).
- **How good it is:** 80 corrections and 70 passed books were read again by someone who had not seen the first reading: 52 corrections and 41
  passed books right, no title, person or role proven wrong, the rest not checkable on open pages. First years are the weakest fact
  (one proven wrong, two doubtful). All merges of two batches were read again too: 1 of 303 was taken back as unproven.
- **Pages are opened with one tool** (`verify_get`): asking readers to respect a site's refusal was not enough, the tool does it for them.
- **Scanned title pages** (Digital Library of India at archive.org) are a source since batch 7: they state title, writer and often the first year.
- Copied libraries without rights are not a source: their data repeats what we have, so it proves nothing, and partners would mind.
- Process and trial: catalog/CATALOGING.md 4a.

### D-112 · Lists that cost the same with a million readers (2026-12-27)

User: is the database ready for massive scale? Make it so. Until now every visitor downloaded one snapshot of all readers (D-037), and Popular (D-094)
sorted every review on each request. At 50,000 readers the snapshot took 4 seconds and 3.5 MB, a page of popular reviews 2.3 seconds, and readers past the 300th did not show.

- **Ask for what is shown.** `/api/readers` is removed. A profile is its top (`/api/readers/<handle>`) and one tab at a time (`/items`, `/people`); the book page,
  author page and search page have their own pages of results. Names come in batches of up to 100 (`/api/readers/names`).
- **An index in the order of the list** (migration 0026). The database reads the first 20 and stops. Following reads the newest few of each person followed and merges them.
- **Popular** keeps its rule (hearts, ×4 in the first 30 days). It is merged from ranges that are already in heart order: one for each recent week, one for everything older.
  The weeks, and the books of an author, are written out one by one in the query, so that the planner knows how many rows each holds.
- **Pages by cursor**, never `OFFSET` (guard `listsPageByCursor`, with the short lists it doesn't matter for).
- **Counts stop at 1,000** ("1000+"). The numbers behind "Which book" are kept as counters (`library.work_stats`) and counted exactly up to 20, where being off by a blocked reader's review would show.
- **Shared for 60 seconds:** only the popular rails on Home and Discover, in the memory of the server. Who may see each one is still checked for each visitor, so a block works at once.
- **Private accounts** show no numbers to people they have not accepted.
- **Checked by work, not time.** `npm run scale` counts the 8 KB blocks each list reads, which is the same on every computer, and compares each list with a slow, obviously right version of it.
- **Not done:** copying activity to each follower's inbox, a separate search engine, a shared cache (Redis), read replicas. [Data architecture](08-data-architecture.md) §12 says at which measured number each is worth it.
- **In plain words:** [How Boi-O stays fast](15-scaling.md).

### D-110 · A plainer quiz, kept on the profile (2026-12-26)

User: the questions read robotic and are hard to follow, make them 15; fewer, more popular characters; a description instead of "what gave you away"; the profile shows loved characters and the quiz result; animations must be possible on Windows.

- **36 in the quiz** (`QUIZ` in `src/lib/characters.ts`), replacing the 79 of D-109: the best known, each unlike the others. The rest keep their pages.
  `npm run rules` checks that each comes up between 0.8% and 7% of the time.
- **Wording:** whole sentences understood at first reading, the same meaning in Bangla and English. The rules check their length.
- **Description:** two sentences to the reader about what someone like them is like (`src/server/characters/you.ts`), about character, never the plot.
- **Kept:** `library.which_character`, one row per reader, the latest replaces the last. The server works it out from the answers and does not keep them.
  Signed out, the card stays in the browser tab, and is saved when they sign in there.
- **Profile:** the character and the loved ones, for whoever may see the profile (`social.can_view`).
- **Animations:** Windows tells the browser "reduce motion" for everyone who turned its animation effects off. We still follow it, with soft fades,
  but Settings has System / On / Off, and the quiz offers "Turn on animations". CSS and code read `<html data-motion>`, never the media query.
- **Demo readers:** 19 have loved characters, 16 of them a quiz result (`scripts/db/seed-demo-characters.ts`). Their hearts count like their other
  hearts (D-036), and go when the demo readers are removed.

### D-109 · 27 more pages, and a livelier quiz (2026-12-26)

User: promote those worth it, the close ones too by popularity, but those may stay out of the quiz; make the questions fun and the result a card to share.

- **In the quiz (16):** Kiriti, Mitin Mashi, Colonel, Rijuda, Bonhur, Bantul, Keltuda, Nandini, Amal, Phatik, Haimanti, Gafur, Achala, Behula, Chand Sadagar, Mahua.
- **A page, not in the quiz (11, `aside`):** Eken Babu, Shontu, Sohana, Kuasha, Indir Thakrun, Bimala, Anandamoyi, Rupai, Saju, Nonte and Fonte, Lalkamal and Neelkamal.
  The last two pairs are one entry each: nobody names one without the other.
- **Questions:** ten everyday scenes (load-shedding, the last piece of roast, a book never returned) instead of a personality test. The check still holds:
  every one of the 79 comes up, none more than 6% of the time.
- **The card:** drawing, name, line, the traits in common, then which answers gave it away, two close by and the opposite. It turns over after a short
  shuffle; with reduced motion it just appears. No confetti: some of these are sad people.
- **Sharing:** a picture (story or post) drawn on the reader's device, or a link whose preview shows the drawing and asks the friend the same question.
  The link names a character, never the reader or their answers. Nothing is stored with us.
- **Comics:** the drawings show objects, never Narayan Debnath's figures (his art is in copyright).

### D-108 · More characters (2026-12-26)

(Migration 0024 calls this D-107: applied migrations are not edited.)

User: also the recurring people of popular series and the main casts of famous books, anyone perhaps a lakh readers have met; no icons needed; growing, no limit.

- **Two levels.** Characters (90, D-109) have a drawing, a page and traits, and most a place in the quiz. More characters have a name, a line and a heart.
- **Who:** people a reader would know by name, from books taught in school or college, filmed, long in print, or in a long series.
  Left out: revered religious figures and real historical people. Lines are ours, short, without spoilers, and quiet where the story is.
- **Only the confirmed.** Each has a source that names them; a name no source confirms waits. A series' people belong to the series, never to each of its books.
- **Data:** `db/characters/*.tsv`, reviewed like code, checked by `npm run rules`, loaded by `npm run db:characters` (every deploy runs it).
  An id is for ever once it is live, because hearts hang on it: someone who gets a page later keeps the same id.
  (The 27 of D-109 got short ones, before any of this was live.)
- **Light at any number:** a page asks for its own few. Measured with 10,000 rows: one book 1 ms, a name search 1 to 3 ms.
- **Also fixed:** since migration 0021 a catalog merge moved only what belongs to books; series hearts, posts, groups and publisher pages stayed on the old id. 0024 restores the whole chain.

### D-106 · Polls (2026-12-26)

User: not a weekly face-off; polls by Boi-O, not necessarily weekly; groups should have polls too.

- **In a group** a poll belongs to a thread, so comments, pins, reports, moderation and privacy are the thread's. Members vote. Its writer
  or a moderator can end it early. Options never change once posted: a vote always means what the voter read.
- **By Boi-O:** posted, ended and deleted at `/staff/polls`. Home shows the newest open one ("Boi-O asks"); `/polls` keeps all of them with results.
- **Rules:** one answer per reader, changeable until the poll closes. Counts are held back on the server until the reader has answered or
  the poll is closed, so nobody votes with the crowd. Only counts are sent, never names.

### D-105 · Characters (2026-12-26, trial of ten)

- **The idea:** not an encyclopedia. A book marked read means its people are met; a character page says in how many of their books and which is next.
- **Hearts** rank characters on Home, shown once four have any (our popularity score is about books and puts Himu's near the bottom).
- **Traits:** eight per character to choose from, up to three each; the split shows after choosing.
- **Text** is editorial and lives in `src/lib/characters.ts`: short, no spoilers, from the books and never the films, each with its sources.
  Books come from the catalog: a whole series, or works named one by one when a character is only in some.
- **Pictures** are our own drawings of a thing they are known by. No actor's likeness, nothing after Satyajit Ray's illustrations (rights).
- **Left out:** invented quotes (the Demo pages had some), talking to a character (it would put words in an author's mouth), fan art, points.
- **Next:** about sixty, chosen against a grid of personality traits so that "Which character are you?" has a fair spread; then "Guess who".

### D-098 · What "Verified" will mean to readers (2026-12-25, Accepted)

User: no mark yet; it should cover the covers and perhaps all editions; a cover has to be the real one, not Rokomari's distorted copy.

- **A book is Verified when** its title and author are verified (D-096), it shows a real cover, and every edition on its page has two
  sources, a year and a publisher. A Rokomari cover never counts.
- **All editions, not all editions' covers.** An old edition often has no cover anywhere; asking for one would shut out the classics:
  of the 6,211 books that meet that stricter rule, only 16 have more than one edition. An edition without a real cover shows without one.
- **Measured 2026-12-25:** 28,089 books have verified facts; 8,666 of them have a real cover; 6,246 also have every edition checked.
- **To get there:** publishers' own covers for verified books first, most read first.

### D-096 · Our own book database: verified book by book (2026-12-25, Proposed)

User: long term, our own database where everything is clean, every entry checked by AI, and very rich.

- **Where:** `ref.book`, `ref.book_fact`, `ref.book_check` beside the catalog (docs/13 "Books"). It reads the catalog and the clean layer
  and writes neither; the app does not read it yet.
- **Verified** needs both: title and authors named by two independent source groups, and two AI readers who each find nothing
  wrong (or one staff check). Sources agreeing is not enough, since shops copy a wrong author from each other.
- **Next:** reading on by popularity; sources for first year, original title and original language, which mostly have none
  recorded; then a "verified" mark in the app, if wanted.

### D-095 · What the catalog takes in, Bangla first (2026-12-25, Accepted; tiers 3 and 4 widened by D-114)

User: Bangla first, English books in addition; keep track of books that have no Bangla edition; proper rules for what
to include (cooking, health, self-help). The rules: catalog/RULES.md "What we take in".

- **Order of work:** 1. Bangla originals, 2. foreign books that have a Bangla translation, 3. popular English
  originals, 4. popular books of other languages that have an English translation. A lower tier never waits for the
  one above to be complete, but effort goes to the upper ones first.
- **"No Bangla edition found" (বাংলা সংস্করণ পাওয়া যায়নি)** is worked out at each build, never typed in: it means we
  found none, not that none exists. Work page: the line, "Know one?" and "Want it in Bangla". Search: a small
  "English" tag, and Bangla editions first. The count of readers who want one is something to show publishers.
- **Listed or not** goes by one question: do people choose to read it, or must they study it?
- **A writer we cannot match** is checked before their books enter: other spellings first; a writer with several works,
  or a known identity, enters together with those works.
- **Built (user, 2026-12-25):** the line and "Know one?" on the book page, the tag in search and lists. A book is left unmarked
  while its author has a Bangla translation we have not matched to an original.
- **Later:** "Want it in Bangla" (needs a table for readers' wishes) and Bangla editions first in search.

### D-089 · A publisher's own page (2026-12-24)

- **Rows** are chosen by hand, or fill themselves (newest, popular), so a page nobody tends stays fresh. Hand-picked rows hold only the publisher's own books. A row may have a last day: after it readers no longer see the row, the team does.
- **An offer is words only.** Boi-O sells nothing (D-048), so "25% off" is the publisher's own notice; it has no price, link or checkout.
- **Colours** can be anything: text and buttons are moved toward black or white until they read (WCAG AA) in light and dark. Only the page is recoloured, never the app's navigation.
- **Two people editing:** a save on top of someone's newer one is refused, not merged.
- **Removing the last owner** deletes the look and the rows: the next owner never inherits an impostor's.
- **Pictures** are in `.data/publisher-pictures` on the server.
- **Speed:** lists every visitor shares are computed before a visitor asks (`src/instrumentation.ts`) and the old answer is given while a new one is made; genre counts are one pass, not one per genre; a repeated search is answered from memory.

### D-088 · Book requests and a searchable list of writing (2026-12-24)

- **Requests** are `catalog.suggestion` rows (`add_work` from a reader, `owner_add_work` from an author or publisher) with the fields in `data`. A reader's has no page yet, so its `entity_id` is a new id that is no work. Staff approving one only closes it: the book comes with a catalog build, from a source.
- **An ISBN the catalog has** sends the asker to that book instead. The form shows near titles while typing.
- **Covers sent** stay in `.data/request-covers` on the server that took the request, seen by staff and the sender only. They are for checking, never shown on a book page.
- **The date** of a piece in the list is when it was written, else when it was posted.
- **An author's pieces** are on the author page, so their own profile's Pieces tab links there.

### D-087 · Stories in parts, moving pieces, publisher teams (2026-12-24)

- **Parts:** each part is a piece with its own page and comments, and counts to the two a day. Poems have no parts. A finished story takes no new parts or followers until its writer goes on with it.
- **Notifications:** someone who follows both the story and its writer is told once.
- **Books on pieces:** a note or an update may name any book; a piece or an excerpt says "from my book", so it must be theirs. A writer without books is not offered it.
- **Moving pieces:** asked once, never done unasked, because it can tie a pen name to a profile. Never to a dead author's page.
- **Removing an owner:** staff do it on the page, with a reason for the log; the person is told. Pieces and stories go back to their profile. Notes, excerpts and updates spoke for the author, so they stay hidden.
- **Dead authors:** the claim asks who the claimant is to the author, and staff see a warning that the author has died.
- **Publisher teams:** admins are the page's verified owners (`catalog.owner`); staff check the first, admins invite the rest by handle, and the invited person accepts. Editors post and handle books. A page keeps at least one admin; if staff remove the last one, the team ends and its updates go out of sight.
- **Publisher updates:** at most 280 characters and three a day for the whole team, naming only the publisher's own books. Readers see the publisher's name, not who typed it.
- **Later:** staff approval of a team's changes to books, parts scheduled ahead, writers' earnings.

### D-086 · Readers, writers, authors, publishers, staff (2026-12-24)

- **Writing:** every account has a phone verified by OTP, so any reader can post pieces. Notes, excerpts and updates speak for an author and stay with verified author pages. Three reports hide a piece, as elsewhere.
- **Author page:** a phone number shows that someone is a real person, not that they are this author, so a claim is still checked by staff, never by the claimant. Proof can be an ISBN, a cover and copyright page, or an official site or page.
- **Studio:** posts and books for an author, books for a publisher, writing for everyone. Events, Promotions and Insights are Demo; Insights is planned as part of Boi-O Pro.
- **Gone:** the demo partner application and its demo approval page. Claiming a page is the only way in.
- **Later:** a link between a profile and an author page that its owner can hide, writers' earnings.

### D-083 · Groups and channels (2026-12-23)

- **One entity:** groups, clubs and channels side by side were three half-empty rooms. The setting "Who can post" makes the difference; old `/clubs` links go to Groups. Community has six tabs: Activity, Reviews, Highlights, Pieces, Readers, Groups.
- **Talk:** a thread has its own page and link, one level of replies, a heart on the thread, an optional book and a spoiler switch. At most two are pinned. Only the writer, the one replied to and those who asked ("Notify me") are told.
- **Books in a post:** none to five, linking to each book. A channel first had to name a book, but owners also ask, plan and announce, and a book added only to satisfy a form helps nobody. More than five is a shelf. A video needs no book; its poster is plain then.
- **On a book's page:** the public groups reading it together, with Join, from the day a reading is set until its last part is due; a member also sees their own groups there, private ones too. Group posts are not shown: they pile up on popular books and seldom help someone choose or start one. Author posts follow the same idea (narrows D-080): a book's page shows only those by its own author, translator or other credited person.
- **Channel posts** can also carry the writer's own shelf or review; the writer's name stands under the channel's. New posts show in followers' Activity, without a notification.
- **Reading together:** a book, a start day, 2, 3, 4 or 6 weeks; pages are split evenly and the parts can be renamed. Each part has a thread that stays shut until the reader marks the part done; "Show anyway" is always there. Finished books and members' suggestions with votes are under Books.
- **Running it:** one owner, moderators the owner picks. An owner hands over or closes before leaving; if the account goes, the longest-serving moderator takes over, else the group is read-only. Reports on what the owner or a moderator wrote go to staff, not to them.
- **Not empty:** a group starts with its first thread; one quiet for 60 days is no longer suggested. Five demo groups, run by labelled demo readers, go with `npm run db:seed-demo -- --remove`.
- **Who may start one:** on the live site accounts with `identity.app_user.may_host`; `BOIO_GROUPS_OPEN=1` opens discussion groups to every account past the new-account limits. Channels stay by invitation.
- **Left out:** live chat, meetings and RSVP, folders, group events, file uploads.

### D-082 · A video on a review (2026-12-23)

- **Stored:** only the 11-character id; we build the player's address ourselves.
- **Privacy:** the poster is the book's cover, and the player is youtube-nocookie.com, the only site our pages may frame. A spoiler review hides its video behind the same tap.
- **Photos:** left out for now: storage, moderation and scanned pages.

### D-081 · Readers who read what I read (2026-12-23)

- **Matching:** SQL on the server, bounded: my top 150 books, the newest 300 readers of each, visibility checked on the best 200. Rare shared books and agreeing ratings count more. A section with fewer than 3 readers is hidden.
- **Private:** private readers are named to accepted followers only, blocked readers never. The switch hides a reader from everyone else, followers included. Search still finds a private reader by name, so others can ask to follow.
- **Demo readers:** 42 more invented readers, labelled, without sign-in, removed by `npm run db:seed-demo -- --remove`.

### D-080 · Author posts and pieces (2026-12-23)

- **Who:** `catalog.owner` decides, on the server. A revoked claim takes its posts out of sight. Private accounts and blocks apply as everywhere.
- **Readers:** likes are public, dislikes go to the writer only. The author's comments carry a badge, and one comment can be pinned.
- **Limits:** a deleted post still counts towards the day's and week's limit. One post notifies at most 5,000 followers; the rest see it in Activity.

### D-079 · Shelves to share (2026-12-23)

- **Looks:** the owner picks the default view; a visitor's switch lasts for the visit. Nine covers are made from the books (wall, spotlight, bookshop, arches, shelves, stack, fan, colours, name), or the reader's own photo, cropped to 16:9 on the device. A photo needs an account.
- **Spines:** books lie flat, so Bangla titles stay level. The more books, the narrower the piles and thinner the spines; past 40 the author's name goes. Two colours and a readable letter colour are worked out once per cover and kept (`ops.cover_colour`); thickness is the page count. Size, trim and order are plain data (`shelf/spine.ts`), so another view can draw the same books.
- **One drawing:** a cover style is one list of shapes (`shelf/cover-art.ts`); the page, the shared picture and the link preview all draw that list.
- **Sharing:** the picture to post (story 1080 × 1920, post 1080 × 1350) is drawn in the reader's browser, which shapes Bangla; the link preview (1200 × 630) is made on the server without words, because chat apps print the shelf's name beside it. A reader sharing their own shelf is identifying the books, not a promotion by us (D-078).
- **Talk:** hearts and comments work as on reviews; the shelf's owner may delete any comment on it. Saves stay a bookmark, listed under Shelves › Saved.
- **Reports:** first use of `ops.report`. Three from accounts at least 7 days old hide the shelf from everyone but its owner, who sees why. TODO(staff reports page): staff decide in the database until then.
- **Private:** a private shelf, or a private reader's, gives a link visitor nothing: no name, picture or comments.

### D-078 · Where covers show, and taking one down (2026-12-23)

- **Where:** any page that identifies the book. A paid or promotional placement (Book Boost, Boi Mela Spotlight, social posts, merchandise) uses a cover only with the publisher's consent.
- **Sources for the first release:** publishers' own sites and Open Library first, Rokomari as the fallback, all as small copies (D-061). Publisher partnerships replace them with originals later. No source was found that clearly allows or forbids this in Bangladesh; a lawyer's check is still planned before the full public launch (D-061).
- **Asking:** "Report the cover" on a book page: a wrong cover (needs an account, D-066) or "I hold the rights: remove it" (no account: name, official email or phone, note).
- **Who may:** anyone can ask; asking changes nothing. Staff see whether the sender is signed in as the verified owner of the publisher's or author's page. Otherwise they confirm through a contact found independently (the publisher's own site, or printed in the book), not only the one typed in the form. An author's page is not proof for a cover the publisher owns.
- **Taking it down:** approval blocks every stored cover of the editions showing it, so another shop's picture of the same cover does not take its place. It leaves every page at once (within a minute on other servers), stays out at every build, and Undo brings it back. The files go at the next `covers push`.
- **Private:** the name and contact are for staff only; the AI curator never gets these requests.

### D-073 · More genres, and genres checked per book (2026-12-22)

- **Why:** 60% of listed books had no genre: most have no category at all, and whole subjects (philosophy, politics, business,
  health, art) had no genre to go to. Famous books had wrong ones: one edition of 60 on a wrong shelf put পথের পাঁচালী in Poetry.
- **New genres:** Philosophy · Politics & society · Business & economics · Health & food · Arts & music. Fiction shelves
  ("Political Novel") and university departments stay out of them.
- **Mixed shelves:** "Mystery, Detective, Horror, Thriller …" is Thriller & mystery, no longer also Horror; books about poets are
  Biography, not Poetry; "Hindustani music" is not Religion.
- **Per book:** catalog/RULES.md "Genres". A book none of the signals speaks for keeps no genre: we do not guess from a title
  like "নীল আকাশ".
- **Popular books without a genre:** read in batches by two AI readers who do not see each other's answers; only what both say,
  or a second look confirms, is used.

### D-072 · Progress in your own copy (2026-12-22)

- Progress used the largest page count of any edition, and a book with no count had no progress at all (about half the listed books).
- `library.entry.copy_pages` holds the count of the reader's copy: the edition's when picked, or typed. It is private and never changes the catalog.
- Changing to another edition keeps the page number. If it is past the end of the new copy, the form asks for the page again.
- My own lists show the cover of my copy; an edition with no cover gets the generated one, as on the book page.
- Unknown page count: the page is still kept, there is no bar, and Finished is a button.

### D-071 · Numbered pages; editions by language (2026-12-22)

- Load more lost your place on Back and could not be linked to or skipped through. Changing a filter, sort or search starts at page 1. A search is not counted, so it shows pages up to the next one, not the last.
- List order now ends with the work id. Without it, books that tie could repeat on the next page or be missing from both; Load more only hid the repeats.
- One group per translator split a much-translated classic into many groups of one. The translator is still on the row, in the picker's filter and in the book's header.

### D-070 · Pieces and trivia in production (2026-12-22)

- Both were built and accepted on 2026-12-11 but the snapshot never carried their tables, so readers did not see them. The user asked for them live.
- `snapshot.py` ships `piece`, `piece_in`, `piece_text`, `piece_audio` and `trivia` without revoked rows. A text or recording ships only when its piece is marked public domain (the author died before 1955), so a mistake in the app cannot show another.
- After each build: `pieces apply`, `trivia apply`, then the export, so merged books keep their links.

### D-069 · The GitHub repository is the contact for Wikimedia requests (2026-12-22)

- Wikimedia refuses requests whose User-Agent has no way to reach the operator. Boi-O gives
  `https://github.com/Showviq/AppQuest_BoiO`: public, not a person, and already used by the link check.
- It is the default in `sources/wikipedia.py`; `WIKIMEDIA_CONTACT` still overrides it. No personal e-mail or name.

### D-068 · Contents lists (2026-12-22)
- Why: of 5,500 collections about 105 said what they hold. Shop descriptions carry no lists in our copy; library records do, as romanized titles, which convert back to Bangla letter by letter.
- A partial list would mislead, so one unreadable title, a skipped number or a volume name drops the whole list. Titles link to a book only on title and author, as before. Owners' and librarians' own lists still win.
- Not covered: the famous shop collections (গল্পগুচ্ছ, শ্রেষ্ঠ গল্প …), whose library records have no contents note; they need Wikipedia and Wikisource. Lists from there are read since the same day (popular authors first), under the same whole-or-nothing rule.

### D-067 · Hearts, reviews and progress on a series (2026-12-22)
- The previous / next arrows on a volume's page, and its link to the series, stay in its publisher's set.
- Stars stay on books and volumes: a second star score for the whole would compete with them. The series page shows the average of its books' ratings (each reader's own average first, so one reader of 40 volumes counts once), hidden under 5 readers.
- Home shows the catalog's popular books and today's covers, sent with the page; a copy kept in the browser is only a fallback.
- One written review per reader and series (spoiler flag, hearts, comments: the same threads as book reviews through `library.review_ref`). Writing again edits it.
- A merged series passes its hearts and reviews on (`ops.reconcile_catalog_ids`).

### D-066 · Who suggests, who decides (2026-12-22)
- Signed-in readers suggest; staff approve in the review queue. A later librarian role (invited, or earned by approved suggestions) may apply safe fixes; merges, removals and kinds stay with staff.
- Series fixes are `catalog.decision` rows (`series_add`, `series_drop`, `series_name`, `series_kind`, `same_series`): shown at once except a merge, which waits for the next build.
- Missing numbers show as grey rows to everyone, unless fewer than a third of the numbers are known.

### D-065 · Series, sets and volumes (2026-12-22)

- **Why:** "রবীন্দ্র-রচনাবলি (১-৩০খণ্ড)" was a book you could rate, next to its own 30 volumes, 8 smaller bundles and
  another publisher's 32 volumes. Harry Potter lacked books 3-5; "(৩০ খণ্ড)" was read as volume 30.
- **Sets:** volumes sold together are no entry. Page count, price and the listed volumes decide, never the word
  "একত্রে" or an ISBN alone. A complete set stays, as the whole work, when fewer than half its volumes are
  listed; a part of a set (১১-২০) never does.
  Old pages redirect to the series; a scan of the set's ISBN offers its volumes. Rules: RULES.md "Sets of volumes".
- **Kinds:** story, set, parts, list; the series page is laid out by kind.
- **Publishers' sets:** one page per series; a volume says whose set it is in when two publishers number their own.
- **Backing:** a numbered volume is kept when 2+ others of its series are backed (narrows D-045).
- **Ratings (next step):** stars stay on books and volumes; the series shows the average across them. A series gets a
  heart and written reviews without stars: a second star rating would compete with its books'.
- **Edits (next step):** any signed-in reader may suggest an edit on a series page; staff approve. A librarian role
  (safe fixes applied directly, logged, undoable) waits until the queue outgrows staff.

### D-064 · "Md." before a one-word name keeps people apart (2026-12-21, Proposed)

- **Why:** curation run 299 found one catalog person made of two: Zainuddin, the medieval poet (রসুল বিজয়), and
  "Md. Zainuddin", a 2025 author. Name-node keys drop honorifics, so both spellings were one node, and no curation
  decision could split them (`not_same_person` separates name nodes; there was only one).
- **Rule:** when a name is one word once honorifics are removed, a leading Md./মোঃ/মো. stays in the node key
  (`build.node_name_key`, used by `pkey`, the not-a-person check, the Wikidata name map and `series`). Titles (Dr.,
  Prof., ড.) are still dropped: they belong to the same person. Two such nodes join only on the usual evidence
  (RULES.md "Linking people"). Longer names are unchanged ("Md. Habibur Rahman" = "Habibur Rahman").
- **Measured (2026-12-21, before a build):** 1,393 people with one-word names; 32 mixed "Md." and bare credits, and
  none of the 32 had both on the same work, so the next build will split all 32 unless other evidence joins them.
  The split sides keep their books; a wrong split is undone with a `same_person` decision.
- **Check after the build:** the 32 persons (list in `.data/catalog/curation/mononym-md.txt`); spot-check 10.

### D-063 · Dead authors shown as living; First published from a later edition (2026-12-21, Proposed)

- **Living** (`enrich.is_living`, `death_elsewhere`, `intro_death_year`; RULES.md "Living people", "Cross-check"):
  the profile record drops BCE and century-only dates, so Plato, Aristotle, Virgil, Sophocles, Aesop and Sun Tzu had
  no dates and counted as living. The Wikidata author record of the same item keeps the death year; any death there
  now means not living. Deaths Wikidata does not have yet (আমীরুল ইসলাম 2026) come from a Wikipedia lead: the
  first bracket after the name, or 'মৃত্যু' / 'died' with a year in the first sentence. Checked on 1,246 profiled
  people: where Wikidata has a death, the lead rule finds a death for 720 (713 the same year, 7 a year or a
  disputed date apart) and the 15 it marks dead without a Wikidata death were all read: all dead (a term of office '2000–2001' or '(২০০২ - ২০০৭)' is not read as a life).
  আবু ইসহাক was 'uncertain' by a bug: his bn lead's bracket closes before "মৃত্যু: … ২০০৩", read as birth only.
  A disputed death (one lead gives birth only) still leaves 'living or dead: uncertain' (D-055).
- Estimated 2026-12-21 (read-only): 11 of the 439 profiled people shown as living become not living (6 ancients,
  4 recent deaths, আবু ইসহাক); 15 among all 1,246 Wikidata profiles. Stored boxes change only when `enrich facts`
  and `enrich boxes` run again for those people (`--people`).
- **First published** (`build.first_year`, RULES.md): the earliest edition held, or the work item's P577 year
  (raw `wikidata_work_facts`, year precision or finer, Gregorian) when earlier. 227 listed works change (202 with an
  original language other than Bangla; median 79 years earlier: A Midsummer Night's Dream 1998 → 1600, Devdas 1992
  → 1917, গৃহদাহ 1994 → 1920). 6 have a Wikidata year later than an edition held and keep the edition's: হাজার
  চুরাশির মা's 1970 is one Open Library record (Toronto MARC, Karuna Prakashani) against Wikidata's 1974, either can
  be wrong. Only works whose item was fetched for enrich (selected works) have P577 stored; the `pub_year` in
  `wikidata_work` has no precision, so it is not used.

### D-062 · Reference registry: sources of truth for verification (2026-12-21, Proposed)

- **Why:** every check so far asked one source to vouch for another and threw the answer away. The registry keeps
  each fact with its source and quote, so agreement and disagreement build up over time (docs/13-reference-registry.md).
- **Model:** `ref.source` (one document, its origin and group), `ref.entity` (own ids), `ref.external` (QIDs, catalog
  ids relinked after a build), `ref.claim` (prop, value, quote, tag; revoked, never deleted), `ref.claim_status`.
- **State (local only, 2026-12-21):** 68.5k live claims on 5,653 people, 1,139 works, 5 awards.
  - Wikidata: names, life years, works for award winners + catalog authors (246 winners fetched for it).
  - Bangla Wikipedia intros of the 1,200 most popular authors, read in 3 rounds by AI readers: 4,340 claims,
    5 refused by the literal quote check, 48/48 right in two random reads.
  - NANL (library) and Rokomari (trade) spellings from each person's own editions: 2,156 people have a name
    confirmed by two independent groups.
  - Named books ↔ catalog: 690 confirmed credits became registry works with an author claim.
  - Life years: 1,645 values corroborated by two sources, 106 disputed (53 people; mostly one year apart, a few
    are a source's own error: Sudha Murthy "1921" and Jadunath Sarkar d. "1968" in Bangla Wikipedia).
- **Rules:** quotes are checked in the stored text; a year must be Gregorian in its quote (বঙ্গাব্দ refused);
  Wikidata aliases (কবিগুরু) are aliases, never names; BCE years (stored without sign) get no claim.
- **Findings for the catalog (not fixed here):** authors shown as living who died (Plato, Aristotle, Aesop and
  other ancients: no years means "living" in `enrich.is_living`; Abu Ishaque d. 2003; Amirul Islam d. 2026,
  Ratanatanu Ghosh d. 2016, Khandakar Mahmudul Hasan d. 2021 per Bangla Wikipedia); 233 works whose
  "First published" year is a later (often Bangla-edition) year than the original's (A Midsummer Night's Dream
  1998 vs 1600, Devdas 1992 vs 1917); 466 award winners with no catalog page; 68 named books whose only catalog
  work is credited to someone else and 41 possible split persons (`ref review` → .data/catalog/ref/REVIEW.md).
  The living flag and first-published year are fixed in D-063.

### D-061 · Covers for discovery: Rokomari and Open Library covers as small copies in our own storage (2026-12-21)

User: show covers wherever we can, as low-resolution pictures for discovery; legal review before the full public
launch. Cover loading was too slow (Open Library's large images, hotlinked, through a redirect).

- **Sources:** Rokomari product images (from the dataset already loaded; ~59k editions, about 53k listed works)
  and Open Library covers. This supersedes "Rokomari covers are never used" (catalog plan F, sources decision).
  Rokomari covers are stored as `rights = display_low_res`.
- **Never hotlinked:** each cover is fetched once and kept as two WebP thumbnails (128 and 256 px wide, ~16 KB
  together), named by the sha256 of the source image (`clean.cover_file`, `catalog.cover.file`). A Rokomari
  cover shows only through our copy. Names never change, so browsers and the CDN cache them for a year.
- **Checks:** an image that does not decode, is tiny, blank, square or landscape, or is shared by 5+ works
  (a store placeholder) is not a cover. Wrong covers: the existing "wrong cover" report (patch), or
  status `rejected` on the file (revocable, never fetched again). Later: an AI review of the top works' covers
  for wrong, tilted or photographed ones; prefer publisher and Open Library covers over Rokomari.
- **Storage:** `.data/covers` locally, served by the app's `/covers` route; at launch S3 behind CloudFront
  (`covers push`, `NEXT_PUBLIC_COVER_BASE`), as planned in docs/08 and docs/11 §4.
- **Legal review:** the Rokomari dataset card limits use to non-commercial research, and most Rokomari images
  carry a faint rokomari.com watermark. A removal request deletes the files and sets the URL `rejected`.
- **Rokomari's permission (user, 2026-12-21):** Boi-O has Rokomari's permission to show its covers without the
  watermark, so a Rokomari cover is served from its copy in `.data/covers_clean` (watermark removed, same names);
  every other file stays ours, as that folder's process also re-drew other images and damaged some text
  (`covers serve` links the served set into `.data/covers_serve`). Without that permission a watermark is never removed or cropped
  (it names the source). The clean copies took the existing names once, before covers went public (CDN cache
  invalidated); a later change of a file's content gets a new name. Any other cover still beats a Rokomari one,
  per edition and within a work's daily rotation.
- **Publishers' own sites** (user, 2026-12-21; `publishers-site`, one adapter per publisher, first Kathaprokash):
  author photos and book covers, matched strictly (a name on that publisher's editions; a title + author on its
  editions). Their author photos show for living authors too, since the publisher shows them publicly as its
  author (Wikidata photos of living people stay hidden). Their bios are stored, not shown. Publisher and Rokomari
  covers show only as our copies; Open Library ones may show from Open Library until copied.
- **Author photos** use the same storage (`covers mirror`), cut to a square around the face (OpenCV; the top square
  when none is found): Wikidata portraits for the 2,000 most-read authors. Public domain / CC0 shown; CC BY and
  CC BY-SA shown with a small © on the photo linking to its Commons page (photographer and licence in the tooltip;
  CC BY 4.0 §3(a)(2) allows attribution by link), only for people Wikidata records as dead. Lists show the photo
  without the mark; the author page carries it.
- **Other open sources, checked 2026-12-21** (top 1,000 works: 60 with a clean cover, 882 Rokomari only, 58 none):
  Open Library by ISBN finds a third, but mostly the English original's cover, not the Bangla edition (usable
  only with a language check); Google Books needs a key and has little Bangla; Commons and the Internet Archive
  hold only old editions; few Bangladeshi publishers run their own catalogue site. Clean covers will come from
  publishers themselves (verified publishers adding or approving covers).

### D-052 · English titles for Bangla books (2026-12-15)
User: every work in Bangla and in English spelling, not romanization. The Latin titles the sources give are store
slugs in lower case, library romanization with diacritics, the registry's literal English ("Game with Foods"),
typos and placeholders. An AI writer gives the title as written in English letters (or the book's known English
title), accepted when a source already gives that title or a blind second reading agrees; stored by work id in
`clean.work_title_en` (tags `ai:en-titles-1/2`), the source's spelling kept as a search alias. Wave 1 (33.6k: no
Latin title or only library romanization, the top 5,000, translations): 20,657 titled, 65 read, 0 wrong.
- **Wave 2** (the 20,000 most popular of the ~91k with a readable store or registry title): 13,502 more titled
  (`ai:en-titles-3`), 40 read, 0 wrong. 2,337 of them were wave-1 works read again: 97% agreed, the rest only in
  spelling style (Atithi / Otithi); wave 1's title kept.
- **Not done:** the remaining ~71k less popular works keep their store or registry title.

---

### D-060 · Sign in to save (2026-12-16)

- Guests could fill in a review or highlight, see "saved", and lose it: it lived only in that browser, mixed with sample data, and never reached the account (D-036). Now every store's write path asks `guestMay(kind)` (`src/components/guest-gate.tsx`) first.
- **My reading** (library, progress, shelves, highlights, logs): signed out, the first save opens **Save your reading** with Sign in, Join and **Save on this device**. That choice is remembered on the device; the data then lives in this browser only. It is real, not a demo: it starts empty, and Library, Diary, Shelves and Highlights carry no Demo label signed out.
- **Between readers** (follows, hearts, comments, groups and clubs, posts): they reach other people, so they always need an account. Only Sign in and Join.
- Sign in and Join come back to the same page (`?next=`, in-app paths only). The + sheet asks when it opens, so nothing typed is lost. A held action's own success toast is dropped.
- Guests no longer start with sample books, shelves, highlights, follows or logs; the device stores use new keys (`boio-device-*`), so the old sample copies are not read.
- Readers save; they do not post. The wording says "save".
- **A new account takes the device copy** (join, profile step; `src/components/device-copy.ts`): books with their sessions and notes, logs, highlights and shelves, each with a fresh id. Anything the server refuses stays on the device and is counted in a toast. Signing in to an existing account does not merge: that account already has its own reading. This replaces D-036's "no localStorage import", which held while browser data was only samples.

### D-059 · Community hub, author pieces, Home rail, phone tabs (2026-12-16)

- **Community** (`CommunityNav`, `src/components/social/community-nav.tsx`): Activity (`/community`, the default), Reviews (`/reviews`, new: every public review, Everyone / Following, Popular / Recent, by book), Highlights (`/highlights/browse`, moved from Discover), Pieces (`/pieces`), Readers, Groups, Clubs (`/community?tab=…`). Each tab keeps its own URL so filters, Back and deep links work; old `/activity` and `#clubs` links redirect.
- **Pieces**: an author post of kind `piece` with a form (poem, story, essay), the day it was written and the place. Limits (`limits.ts`, docs/09): poem 600 words, story 4,000, essay 3,000, 30,000 characters; 3 pieces a week, inside the 10 posts a day. Each piece is its own entity with its own page, `/pieces/<id>` (like a famous piece's `/piece/<slug>`): form, title, author, date and place, the whole text, reactions and comments. Cards on the author's page (Pieces tab), in Activity, in Community › Pieces and on Home show the opening and open that page. "Famous" is kept for catalog pieces only (notable works of popular authors: "Famous pieces"). Sample data (Demo) until author posts reach the database; the model needs its own planning (TODO(app DB)).
- **Home**: the middle column has every feature, one section each, each linking to its page: Picked for you, New books (the catalog's newest, cached like Discover), New from following (a summary of Activity: readers' reads, reviews and highlights plus followed authors' updates, notes, excerpts and pieces; Activity shows the same author posts, each with the Demo label), Illustrated Classics, readers' highlights and reviews, Popular this week, Book of the week, Pieces, events, season, Magazine, shelves. Groups and clubs live in Explore instead. Readers' highlights and reviews draw 10 of the 30 most hearted at random on each visit, so Home's content changes. The right rail (wide screens, every page) has search, Explore (groups, clubs, events, a running fair), my groups and clubs, and an ad slot (Demo). Year in Books is a special feature in the left side nav (on Home on phones). Phones get Explore as a chip row on Home.
- **Phone tabs**: Home · Discover · + · Community · Me. More moves to a grid button on Home's header and on Me.
- **The + sheet** searches the catalog (`/api/catalog/suggest`) as well as the sample books, for reviews, highlights and progress. In Progress a found book opens its page; the + beside it puts it in Reading. A book without a page count takes progress by page number with its own Finished button.

### D-058 · What counts as Translated (2026-12-15)
- **Why:** the genre was any category containing "translat". Library categories about translations *out of* Bangla
  put Bangla originals in (গীতাঞ্জলি, ঘরে বাইরে), shop categories put English-language books in, and translated
  books without a category were missing. The recorded original language could not be used alone: "Bangla" is
  inferred when Bangla editions credit no translator, so many translations carry it.
- **How:** catalog/RULES.md "Translated". The build adds a derived subject to `serving.book_search`; the app's genre
  is that marker, falling back to the old category rule on a catalog built before it. The original language
  is filled where evidence exists, not guessed: a translation category blocks the inferred "Bangla original", and
  an only author with one non-Bangla writing language on Wikidata gives it. It is not filled in the clean layer:
  that layer holds what each source says, and most sources do not say it.
- **Result:** 2,025 → 4,445 listed books; 108 out, 2,528 in; 29 of 30 random joins right.

### D-057 · Pen names in bios; names without brackets (2026-12-15)
- **Why:** a pen name with its own books (নীললোহিত, কালকূট, Richard Bachman) is how readers find them, so it keeps
  its record; joining it would mix the books' credits. The reader still needs the connection, so the bio says it.
  Sources write a pen name or a descriptor in brackets ("সুনীল গঙ্গোপাধ্যায় (নীললোহিত)", "গোলাম মোস্তফা (বাঙালি
  কবি)"), and 1,070 people were shown that way.
- **How:** Wikidata profiles keep P742 (raw layer). `enrich.pen_names` takes P742 values in Latin or Bangla that are
  not the person's own spellings or placeholders, and a bracketed name in the person's spellings that is credited
  as an author elsewhere; the facts list "Pen names", and bios name at most two. `enrich facts --people FILE`
  redoes chosen people's facts. Build shows the most used spelling with a trailing bracket dropped.
- **Result:** 67 people with a bio have a pen name (Sunil Gangopadhyay: নীললোহিত; Gour Kishore Ghosh: রূপদর্শী;
  Peary Chand Mitra: টেকচাঁদ ঠাকুর; Stephen King: Richard Bachman); their bios are rewritten and checked.
  `bn-names revoke --spelling` / `en-names revoke --spelling` withdraw one stored spelling (the AI row that gave
  'Dr Md Kamrul Huda' the name জুল ভার্ন).

### D-056 · Two people under one name (2026-12-15)
- **Why:** people are joined by spelling, so two people who write their names the same way share one
  record (the poet Golam Mostafa held a librarian's, a management lecturer's and four other namesakes'
  books). A `not_same_person` decision cannot help: both sit on one name node.
- **How:** the curator line `split_person {person, works, label}` writes a clean.patch `tag` on every
  source record of those works that credits the person (from `catalog.credit_source`). The record's data
  is unchanged; build keys that credit as `n:<name>#<label>`, which becomes its own person, with a
  cannot-link to the same spelling untagged, so no name, sound, Wikidata or decision rule joins them back.
  A tagged credit takes no Wikidata item from a spelling match; `person_wikidata` gives one after the build.
  `curate person-groups --person P` lists the person's works with what the source itself wrote about the
  author (raw), publishers, years and subjects (clean) and co-credits (catalog), grouped by shared
  publisher, co-credit or spelling, with a split line to check for each smaller group.
- **Undo:** `curate revoke --run N` or `--action ID` revokes the patches; the next build joins them again.
  Docs: docs/12-clean-sources.md "Two people under one name".

### D-055 · Load gates for AI texts (2026-12-15)
- **Why:** checkers only delete, so a deletion can leave "is professor emeritus…" or a single sentence; a withdrawn death date made a person "living" and bios then stated present roles; writers met records holding a namesake's books (Jeff Keller linked to a Broadway actor, Sufia Khatun with a research report).
- **How:** `enrich load` runs `shape_problem` (two sentences in each language, no fragment, no library romanization or Bangla script in English; Bangla and English abbreviations do not end a sentence) and counts what it holds. A death date withdrawn because a lead gives only a birth date adds the fact "Living or dead: uncertain". Writers skip and report mixed records; their facts boxes, photos and bios are revoked (`ai-enricher:flagged-mixed-or-wrong-qid`) and the records go to curation. `enrich select --new` skips anyone or any book with a live AI text, since a build clears `bio_source` until `enrich apply`. Writers write in their own words, never close to a blurb.
- **Result today:** rounds 3–7 and notes 2–10: bios 446 → 1,166, book summaries 344 → 1,694, facts boxes 1,170; every batch checked independently and read (all or a sample) before loading. Rules: catalog/RULES.md "Shape check at load". Undo: `enrich revoke --tag`.

### D-054 · Knowledge notes for books with no source (2026-12-15)
- **Why:** most of the 1,000 most popular books have no Wikipedia article or Open Library description, so the summary pass gave them nothing (468 of the top 1,000 had no source at all).
- **How:** `notes export` gives two AI readers the same books in a different order, blind to each other; each writes short facts (form, genre, subject, characters, setting, premise, audience) or says it cannot place the book. The notes stay in `catalog.enrichment` (field `notes`, tier 3): internal, never shown, never in the snapshot. A writer may use a notes fact only with a quote from each reader's note (`enrich quotes` checks both), then the independent checker and a sample read run as for every summary.
- **Limits:** no years, awards, publishers, translators or reception from notes; work descriptions only (bios still need a Wikidata link). Rules: catalog/RULES.md "Knowledge notes". Undo: `enrich revoke --tag ai:notes-<n>` and the summary tag.

### D-053 · Unsettled spellings to review; faster search (2026-12-15)
- **Review:** the AI passes leave 16.6k Bangla names, 1.6k English spellings and 17.1k English titles unsettled
  (`clean.spelling_unsure`, with every reading). Build puts the most popular 1,500 of each in the review queue as
  "Spellings" items: the librarian picks one reading or none; the pick is an override, so builds keep it.
- **Search:** user asked for 10x faster queries. The typo branch (`q <% search_text`, a trigram scan of a ~240
  letter text per work) took ~350 ms. Now each query word's close spellings come from `serving.search_word` (the
  words of titles, English titles and author names, ~195k), and works from a GIN index on their word arrays.
  A common word (গল্প, আলী: 300+ substring hits) skips typo candidates already; there the author score cost most:
  it is now exactly 0.9 when the query is a whole word of an author name, and not computed for a book whose
  author names lack it (same order on 23 queries). JIT is off for search (it compiled for ~400 ms). Searches are
  kept in memory (500, keyed by snapshot, edit stamp and day).
  Measured, SQL on 23 real queries: 3.4 s → 1.2 s in all, slowest 470 → 190 ms; মিসির আলি 470 → 23 ms, Sapiens
  110 → 15 ms, rabindranath 155 → 38 ms, গল্প 175 → 85 ms. Through the API (dev server, ~50 ms of its own): 16
  queries 3.3 s → 1.9 s, a repeat 30–55 ms. Top 10 the same for 14 of 15 earlier queries; Sapiens no longer brings
  Mark Twain's books, which matched only on a translator's name. Not 10x on a first search: the rest is scoring a
  few thousand candidates (বাংলাদেশের ইতিহাস ~190 ms).
- **Library spellings replaced:** 7,452 listed people showed library romanization (Acintya Biśvāsa, Yāyābara) as their
  English name; two blind readings gave 6,034 an English spelling (`en-names export --scope library`, `ai:en-names-2`),
  45 read, 0 wrong. যাযাবর = Jajabor by hand (Wikidata gives his legal name; the pen name is what books use).
- **Third reading before the librarian:** the 4,500 queued spellings were read a third time, blind to the earlier
  readings; 3,049 settled where it agreed with one of them (`ai:third-1`; 1,048 Bangla names, 1,173 English
  spellings, 828 English titles), 45 read, 0 wrong. The queue refills with the next most popular.
- **Search by sound:** "jafar ikbal" found nothing (trigrams: jafar ~ zafar 0.33; জাফর is another script). Each
  dictionary word now has its phonetic key (`serving.search_phon`, the series search's key); a Latin query word takes
  the words sharing its key, and works with every query word rank first. "jafar ikbal", "jafor ekbal" and
  "bangladesher itihas" now find জাফর ইকবাল's and the বাংলাদেশের ইতিহাস books; other queries kept their top 3.

### D-051 · Bangla names for Latin-only people; other languages dropped (2026-12-15)
User: every author needs a Bangla and an English spelling, real spellings not romanization; drop the books that are
neither Bangla nor English. 43.5k people on listed works had no Bangla spelling in any source.
- **Names:** Wikidata's Bangla name where the person is matched (unless a writer disagrees), else an AI reading,
  accepted only with a second signal: every word is common in Bangla names the sources credit, or a second blind
  reading writes the same name. 26,013 named, 16,616 left Latin-only, 889 refused (organisations, non-names);
  90 random accepted names read, 0 wrong. Stored in `clean.person_name_bn` **by Latin spelling** (not person id),
  so joins and splits of people keep them; tags `ai:bn-names-1/2`, `bn-names revoke --tag` undoes.
- **Why D-043 changes:** D-043 refused to guess names because a letter-by-letter transliteration is wrong too often.
  A reading that knows Bangla naming (মোঃ, চৌধুরী, library romanization) and is checked by a second reading or by
  real name words met the same 0-wrong bar the titles did (D-050).
- **Other languages:** 236 books the title pass found in Sanskrit, Manipuri, Assamese, Kokborok, Arabic, Hindi …
  (high confidence) are excluded like store bundles (flag 8 on their source records, tag `ai:lang-drop-1`); English
  books stay; Bangla editions of the same texts (মহাভারত, শ্রীমদ্ভাগবত) are their own works and stay.
- **English spellings** for people known only in Bangla, the same way but stricter (two readings always, or
  Wikidata): 3,840 of 5,536 (`clean.person_name_en`, tag `ai:en-names-1`); 60 read, 0 wrong.
- Result after the build: authors on listed works with both a Bangla and an English spelling went from 6.9k to
  about 37k of 56k.
- Next: English titles for Bangla-only works; the unsure names (16.6k Latin, 1.6k Bangla) to Suggest edit and
  author claims.

### D-050 · Bangla titles for Bangla books shown in Latin (2026-12-15)
19.6k listed Bangla books had no Bangla title: library romanizations D-044's word check refused, and Banglish or
English-letter titles from NANL, Open Library and stores. Other sources gave almost nothing (44 had a Bangla title
on the same ISBN, mostly the placeholder "প্রযোজ্য নয়"). An AI pass wrote the Bangla title of each, with its
confidence; it is accepted only when a second signal agrees (the library conversion, the same ISBN, or every word
a real catalog title word), and stored as `clean.patch` rows tagged `ai:bn-titles-1`, so one command undoes it.
13,270 accepted first; a second, blind reading of the 4,779 unsure (accepted when both readings agree) and title words
taken from the sources only (never this pass's own titles) brought it to 15,799, leaving 2,250 in Latin and 1,570
not Bangla; 75 random accepted titles read, 0 wrong (catalog/RULES.md "Bangla titles for Latin-only Bangla books").
- **Why:** the user wants every work and author in Bangla and English (real spellings, not romanization), and found
  NANL is not clean either ("Ami Tofu" for আমি তপু). Next: English spellings, and Bangla names for the 42.8k authors
  known only in Latin.

### D-049 · New firefly (2026-12-14)
User: a firefly drawn as a vector to use as the icon and in the logo, with a book in it, kept distinct and cute.
Chosen after a few rounds: wings that are two book pages (one turning), the round smiling face, the glowing body,
five short rays fanned round the tail (dashes, not spikes, so they read as light and not legs).
- **App icon:** the firefly alone in gold on night blue (`src/app/icon.png`, `apple-icon.png` full-bleed for iOS);
  the favicon is a bolder cut with no glow so it holds at 16–32 px. Replaces "the dark logo on night blue" of D-047.
- **Logo:** the old firefly swapped for the new one, flight trail kept; olive in light, glow gold in dark. The rays
  stay clear of the wordmark.
- **Sources:** `public/brand/firefly.svg`, `firefly-olive.svg`, `app-icon.svg`. The wordmark is still a PNG only.

### D-048 · Marketplace off for now (2026-12-14)
The marketplace (layer 2, D-035) is taken out of the live app until catalog and review + discussion are done.
- Removed from the side rail shortcuts and the More page; `/market` and `/market/[id]` answer 404
  (`src/app/(app)/market/layout.tsx`). Out of the route map and the Demo list.
- Kept: the pages, `components/market/` and `lib/mock/market` (publisher storefronts and search still use the
  sample publishers). To bring it back, delete the layout and restore the three links.

### D-047 · Jonaki colours (2026-12-14)
User: the indigo × lime of D-018 felt loud for long reading; compare calmer palettes, each in light and dark,
with off-white rather than pure white, and recolour the logo to fit. Of eleven compared (design canvas), Jonaki
was chosen: the logo's own story, a firefly (জোনাকি) at night.
- **Light:** night-blue primary `#1f3b4d` on paper `#f4f2ea`, cards `#faf9f3`; no pure white surface or button text.
- **Dark:** glow primary `#dccb68` on night `#0e161d`.
- **Glow** (`--lime`) is a fill with `--on-lime` text, never text on light surfaces; ratings use a deeper gold.
- **Logo:** night-blue wordmark, steel-blue book, olive firefly (light); off-white, light steel and glow (dark).
  App icon and favicon: the dark logo on night blue. High contrast keeps pure black and white, retinted.
- Text pairs re-checked for WCAG AA (4.5:1 text, 3:1 control edges and the logo's parts).

### D-046 · Data layers, and authors matched to Wikidata first (2026-12-13)
User: finish author verification against Wikidata first (the authors are few), so their books come back
through the "main author on Wikidata" rule; decide what each layer holds and what the wiki fetches read.
- **Raw** (`raw.*`): what any source said, verbatim, never edited: registry, stores, Open Library and Wikidata
  items, Wikipedia pages. Written by fetchers only.
- **Clean** (`clean.*`): one tidy record per source record, per-record patches, and matches of a source value
  to an outside authority with their evidence (`clean.author_match`: author spelling ↔ Wikidata person). Keyed
  by source values, not catalog ids, so they survive rebuilds, merges and exclusion.
- **Catalog** (`catalog.*`, `serving.*`): only what is published; written by the build only. Decisions,
  overrides, the id map, redirects and owners stay beside it.
- **Fetchers pick candidates from the clean layer**, never the catalog: the catalog is filtered (D-045), so a
  fetch reading it could never find what would bring a book back.
- **Author pass** (`wd-authors`): every author spelling in clean records is looked up by exact Wikidata label
  or alias (humans only; Bangla, English and multilingual; a library spelling also converted to Bangla), then
  a fuzzy full-text search for unmatched spellings on 2+ titles. A candidate is accepted only with evidence: one
  of its Wikidata works, or its Bangla or English Wikipedia article, names a title credited to that spelling.
  Two candidates with evidence → review. The build ties every matched spelling to the person, which backs
  their books. First run: 5,440 spellings matched (5,027 people, 4,348 new), 30 of 30 sampled correct. A looser
  profile test (unique Bangla label, writer, BD / IN) was 2 of 30 wrong, so its 701 names go to review only.
  A common name (2+ namesakes, 10+ titles here) explained by one title goes to review too (31, e.g. রফিকুল ইসলাম),
  and clusters given the same QID by different sources join (24 people had been split in two).
  Requests: SPARQL by POST, 60 names a query, sequential, ≤ 1 a second, `maxlag`, `Retry-After`.

### D-045 · Unbacked works excluded from the catalog (2026-12-13)
User: the catalog itself should be filtered, not only Discover, and authors and publishers with no books should
leave the database too, kept in a raw source. Supersedes D-043's "unbacked works stay listed".
- The build excludes every work `serving.work_backed` does not hold (one definition: NANL or Open Library
  edition, 2+ editions, Wikidata work or main author, claimed publisher), with its editions and every row about
  them, then people with no credit left, publishers with no edition left and series with no book left.
- **Kept in the raw source:** `raw.*` (NANL, Rokomari, Open Library records) is never edited and `key_map` keeps
  every id, so a book that gets backing (or, later, a verified-registry record) comes back in the next build with
  the same id and URL, its author and publisher with it. Overrides and decisions stay.
- **Kept anyway:** a work with a librarian's visibility override; a claimed person or publisher.
- **The way back must not run through the catalog.** The Wikidata / Wikipedia fetch and enrichment chose their
  candidates from the published catalog (top 3,000 by popularity), so an excluded book could never gain a Wikidata
  link. Kept the decision instead of reversing it: fetchers pick candidates from `clean.record` (every source
  record, published or not) and store author ↔ Wikidata matches there with their evidence; the build turns them
  into backing (D-046). Until then the other ways back work (a registry or Open Library record, a
  second edition), and the build's own Wikidata linking reads raw data before it excludes.
- Chosen over "unlisted" knowing the cost: about half the credited authors (51.8k of 100.4k) and 5.0k publishers
  had no backed book. No reader had logged an unbacked book.

### D-044 · Library titles shown in Bangla (2026-12-13)
27.3k works carried a library (ALA-LC) romanization as their title ("Tistāra pāṛe"), from Open Library and the
Library of Congress records it copies. Our converter (`alalc.py`, rules only) already turned them into Bangla for
search and matching; now the page shows the Bangla title too, under one guard: every word of the conversion must
appear in 3+ Bangla titles in the catalog, because the conversion copies the cataloguer's slips (ষাতের, নাদীর).
14.5k works switch; the library spelling stays as the alternate title. Test pairs: 854 of 961 shown equal the
Bangla title, the rest read as subtitles, store typos or spelling variants; 30 random shown titles: 29 clean, 1
copies a real-word slip from the record (catalog/RULES.md "Library titles shown in Bangla").
- **Sources checked, not imported:** a 40-author sample against the Library of Congress found name records for 12
  and Bangla-script names for 1; its books for those authors were mostly already in the catalog through Open Library.
  VIAF refuses full records. ebanglalibrary.com hosts full texts of in-copyright books: not a source. The Digital
  Library of India (37k pre-1950 Bangla items) and the Indian National Bibliography (Kolkata) are worth a later look.

### D-043 · Backed works in Discover; popularity without the registry bonus (2026-12-13)
A catalog review found 246k of 264k listed works have one edition and 154k come from one store listing alone.
They are mostly real books (the 2010–2019 backlist, before the ISBN registry went online in 2020), so nothing is
unlisted; but one listing is not enough to put a work in front of every visitor.
- **Backed** (`serving.book_search.backed`, catalog/RULES.md "Backed"): an edition in NANL or Open Library, 2+
  editions, a Wikidata item for the work or a main author, or a claimed publisher. Discover, rails, browse,
  "popular" and genre pages show backed works only: 130.7k. Author and publisher pages, search and ISBN scan keep
  every listed work. The whole catalog, not a demo switch.
- **English stays** (user): an English book is backed by the same evidence as a Bangla one; foreign-language
  works are not unlisted for their language.
- **Popularity** (catalog-only until reading data): publishers printing the work + 3 for a Wikidata work + 1 for a
  main author on Wikidata. The +2 for being in the ISBN registry is gone: it ranked 2020-onwards books (exam
  guides among them) above older classics.
- **Magazine issues by title**, from any source: registry journals carry ISBNs, so the Rokomari-category rule
  missed them (রোকেয়া পাঠ ৫ম বর্ষ, ৫ম সংখ্যা was in Newest). A volume and issue number, a festival issue (ঈদ
  সংখ্যা …) or বিশেষ সংখ্যা with a year make a periodical: 53 more works, all 53 right.
- **Romanized author names are not guessed into Bangla.** 66.8k discoverable works (37.6k people) have a main
  author known only by the registry's or a library's Latin spelling. The build already links spellings on
  evidence (a shared ISBN, title or publisher); the rest have no Bangla spelling in any source, and a
  transliteration would be wrong often enough to break precision over recall. The Bangla names come from the
  review queue (`person_link`, `person_dup`), author claims and partner publishers.
  *Superseded by D-051: names are now written, but only accepted with a second signal.*
- **Next:** Boi-O's own verified-works registry (staff and partner publishers checking a record) becomes one more
  way to be backed, and the rule loosens as it grows. Rokomari stays a source, treated as a hint until another
  source or a partner confirms.

### D-042 · Author tips and offers by SMS (2026-12-12, proposed)
- **Tips:** ৳2, ৳5 or ৳10 from the author page (D-013, D-036). Amounts are fixed on the server. The reader sees the amount and "once, confirmed by a code", gets Applink's CaaS code by SMS and types it in. A tip is **paid only when Applink's charging notification says so**; P1003 (code sent) and a good code are not payment.
- **Money rules:** `externalTrxId` is written before the first call and never re-rolled; a retry is a new tip. No answer or a duplicate (E1337) leaves the tip `unknown` for the notification to settle. A repeat notification counts once; a settled tip never moves back. Wrong codes: 5 tries on the same charge.
- **Trust:** charging notifications may come without our password (subscription ones do, D-020). One matches a tip only by its `externalTrxId`, a random id that never leaves the server, and must cover the amount with nothing due to count as charged. A notification with a wrong password is ignored.
- **Limits:** 5 tips started an hour, 10 a day, ৳50 a day per reader.
- **Who gets the money:** Boi-O collects it (CaaS pays the app). Tips are recorded per author and **held until the author claims the page** (D-013); payout and the 15% fee need an author agreement first. Open: confirm with Applink that tips are allowed and the per-transaction limits.
- **Offers by SMS (D-022):** Settings → Offers by SMS, off by default; turning it on shows "৳2 per SMS" first. Every change is a consent row. Admins send one message (70 characters, one Bangla part) to opted-in active members at `/admin/offers`, at most once an hour; the form shows the total readers will pay.
- **Password reset by SMS** now needs `BOIO_SMS_RESET=1` as well as the SMS URL, so turning SMS on for offers doesn't turn reset on (D-021).
- **Switched on live (2026-12-13):** SMS (offers) and password reset by SMS, which stays until reset moves to email. Tips: the URLs are set, but the debit is refused with E1312 for every field variation tried, waiting on Applink support.
- **Live switch-on:** set `APPLINK_CAAS_DEBIT_URL`, `APPLINK_CAAS_VERIFY_URL` (and `APPLINK_SMS_SEND_URL` for offers) on the server. The charging notification URL is already set in the portal. Test with a team number first: each test spends real balance.

### D-041 · Checks over comments, round 2 (2026-12-12)
Review question 4: rules written in comments and status tables drift; checks that run do not.
- Guard `apiWritesKnowTheCaller`: a write route checks the session (readerWrite, getSession, getSessionUserId,
  getStaff) or is listed in `PUBLIC_WRITES` with the reason (sign-in, Applink's callback, rate-limited reports).
  A listed route that is gone or now checks the session fails too, so the list can't go stale.
- Guard `commentsStayTrue`: a TODO names what it waits for; a file that uses the database does not say it waits
  "until the backend".
- `.githooks/pre-commit` runs guard + typecheck (about 5 s); `npm install` turns it on (`prepare`).
- Removed two Settings switches (private reading history, show activity in feed) that saved to the browser
  and were never read: a privacy promise the app did not keep. Private account (real) covers them.
- `PROJECT_STATUS.md` cut to short lines that point at the checked sources (routes.ts, the decision log, the tests).

### D-040 · Highlights on the database (2026-12-12)
Signed-in readers' highlights live in `library.highlight` (migration 0006); signed out they stay sample data in
the browser with the Demo label, as for the library.
- Same limits as `src/lib/limits.ts`: 400 characters and 60 words, a 500-character note, 50 per book, 30 an hour
  (deleted ones still count toward the hour). The table checks length and words too.
- Client-made ids, so a retried save is one highlight; edit is the same PUT on my own id.
- Public ones reach other readers through the reader snapshot, under account privacy and blocks; private ones
  only the owner sees. Hearts only on someone else's public highlight, one `highlight_heart` notification.
- Merged books: `ops.reconcile_catalog_ids()` moves highlights to the surviving work too.

### D-039 · Review talk on the database (2026-12-12)
- **Real when signed in:** hearts on reviews (one per reader, never your own), comments and one level of replies (≤ 1,000 characters; the reviewer can turn them off and delete any comment on their review), saved shelves (a bookmark, counted), notifications for hearts, comments, replies, follows and saves in Activity → Incoming (opening it marks them read), and Block from a reader's profile (⋯ menu; undo in Settings).
- **Privacy:** every read and write checks `social.can_view` and blocks both ways, the same rules as reviews; a blocked reader's comments and notifications are not shown.
- **One notification** per reader per heart or save, however often it is toggled. Comment ids are made by the client, so a retried send is one comment.
- **Still sample data (Demo):** hearts on highlights and famous pieces, comments on threads, clubs and author posts.

### D-038 · Boi-O summaries before Wikipedia (2026-12-12)
- **Order on a book page:** an owner's or librarian's text, then the Boi-O summary (Bangla and English), then Wikipedia's text with its source link only where there is no summary. Revoking a summary brings the Wikipedia text back.
- **Why:** the most-read books had Wikipedia text only, because the summary run skipped any book with a description. Our own short, checked summaries in both languages are the product; Wikipedia remains a fact source.
- **How:** `enrich select --works-only --only-source wikipedia`, then the usual facts → write → quote check (`enrich quotes`, new) → independent check → load → apply, run on the PC, never on the server. Rules: catalog/RULES.md "Precedence".

### D-037 · Review and discussion on the database (2026-12-12)
- **What is real when signed in:** library (shelves, progress, sessions, notes, ratings, Favourite 10, Owned), reviews and logs, follows with requests for private accounts, blocks, custom shelves, Activity, book-page ratings and "reading now". Guests see the sample data with the Demo label on Library, Diary, Shelves, Activity, Compose and Profile.
- **Handles:** every account has one (`reader123456` until changed); unique, lower case, reserved words refused.
- **Privacy in one place:** the SQL function `social.can_view` decides what a viewer sees; blocks hide both readers from each other and end their follows.
- **Reader snapshot:** `/api/readers` returns the readers, reviews and public shelves a viewer may see in one response (up to 300 readers, 600 logs). Replaced by paged lists in D-112.
- **Demo readers** are seeded into the database (`npm run db:seed-demo`, removed with `-- --remove`), marked `is_demo`.
- **Merged books:** writes store the surviving id (`catalog.redirect`); `ops.reconcile_catalog_ids()` moves existing rows and rebuilds the per-book counters after each catalog load.
- **Not yet on the database:** hearts and comments, saved shelves, highlights, notifications screen. These keep the Demo label.

### D-036 · Engineering review (2026-12-12)
- **Database (D-024, now accepted):** built in three chunks. A: migrations, typed queries (Kysely), accounts and sign-up state in PostgreSQL. B: the review-and-discussion data (D-035). C: tests, backups, restore drill. Only the schemas a feature uses are migrated (identity, library, social, ops first); the full draft stays the map.
- **No localStorage import:** only the team holds browser data, and it is sample data. Seeded demo readers fill the demo instead (scripted, labelled Demo, kept out of partner data, removed with one command).
- **Phone numbers** are stored as a keyed hash (HMAC, key in the server environment) from the first migration.
- **Builds** run on the PC or in CI, never on the 1 GB server, which only runs the finished build.
- **Unbuilt features** stay in navigation. Inside, a page or control that is only a UI (sample data, no saving) carries one shared **Demo** label; no "coming soon" wording.
- **CaaS in the demo:** author tips (৳2, 5, 10), one-time charges. Pro stays Demo until features can be gated.
- **Checks over comments:** rules that can be checked run in `npm run check` and in CI.

### D-035 · Four layers (2026-12-12)
- **Decision:** Boi-O is not primarily an app for reading books. It has four layers: **catalog** (every Bangla book, author, publisher), **marketplace** (buying and selling books), **reading** (reading in the app: public-domain texts, audiobooks, progress) and **review and discussion** (ratings, reviews, logs, shelves as lists, comments, follows, Activity, groups and clubs).
- **Priority:** layers 1 and 4 come first; 2 and 3 stay secondary. Data work, polish and the demo journey follow this order. Reading features (sessions, streaks, goals, in-app reading) are kept but not deepened until layers 1 and 4 are real.

### D-034 · Editions and sellers (2026-12-12)
- **Which edition shows** (book page and Discover cover): the reader's own choice (shelved or tagged in a review); otherwise, within the reader's language first (Bangla editions, original or translated, else the original language), a **daily rotation** among the editions at the top data level (A: cover and ISBN; B: one of them; C: neither). The pick comes from the work and the date, so it is the same for everyone that day. Never partner status, payment, sales or "most read on Boi-O" (a feedback loop). Rules: catalog/RULES.md "Editions".
- **Sellers:** no store links for now, Rokomari included; Rokomari prices are not shown. Prices shown: the registry price with its year, and prices publishers give us. Stores and e-book apps are added when they partner, all under one neutral rule.
- **Publishers:** partnership is free and open to all: a claimed page lets the publisher keep its profile, links, covers and edition data (checked by Boi-O) and see basic totals. Boi-O keeps identity, merges, rankings and reader content. Paid extras are labelled and never change order.
- **Edition quality:** a review can name the edition read (optional); ratings and reviews stay with the book; one optional 1–5 rating of how well the edition is made (print, binding, editing) feeds totals for the publisher (5+ ratings, no names).

### D-033 · Trivia (2026-12-11)
- **Decision:** Book pages may show "জানেন কি? / Did you know?": template sentences in Bangla and English made only from Wikidata claims or catalog counts; no free AI text, opinions, quotes or plot facts. Each fact has an interest score; only interesting ones show (adaptations, awards won by the work, a famous character's first appearance, first published in a magazine, best-books lists, influence, translated into 10+ languages). A book with only routine facts shows none. Facts are stored per run and can be revoked. Rules: catalog/RULES.md "Trivia".

### D-032 · Anthologies and pieces (2026-12-11)
- **Anthologies:** a work with 4+ main authors (or a non-series collection whose contents name 2+ authors). It credits its editors, else "X, Y and N others" with a contributors list; writers see it under "Appears in", outside their own books and counts.
- **Pieces:** poems, short stories, novellas and essays are not catalog works: no logs, ratings or reviews; readers can heart them. A notable piece gets a page only when it is not already a book; if it becomes one, its page redirects. "Appears in" links come only from sources that list contents or editions, never from a title alone.
- **Reading:** a public-domain text (author died before 1955) is stored once and read in Boi-O; free recordings may play on the page. Rules: catalog/RULES.md "Anthologies", "Pieces".

### D-031 · Book types (2026-12-11)
- **Decision:** Every catalog work has a type (`work.kind_hint`): book, academic (exam guides, textbooks), reference (dictionaries, encyclopedias, atlases), report (government and NGO reports, census and survey volumes, proceedings) or periodical (magazine issues). One map, `src/lib/book-types.ts`, decides where a type is listed and what readers can do with it. The book page hides what a type does not allow, and the app API refuses those writes.
- **Reports and magazines:** no reader data except shelves: no logs, ratings, reviews or highlights. Unlisted (search, ISBN scan), and reports have their own tab on the publisher's page.
- **Reference works:** ratings, reviews and shelves; no logs or highlights; listed on author and publisher pages, not in Discover.
- **Detection:** a report needs an institution publisher and a report title (weak words such as সমীক্ষা or Survey only with a year). Precision first; staff, publishers and authors can change a work's type. Rules: catalog/RULES.md "Book types".

### D-030 · Publisher identity and profile (2026-12-11)
- **Decision:** Publishers merge only on proof: the same ISBN registrant block, or names alike across scripts or spellings with shared books, never across known different countries. Uncertain pairs go to review; every merge leaves a redirect and can be undone.
- **Profile:** raw publisher strings are split into name, distributor, city and country (the source string is kept). Each publisher has a kind (trade, academic, institution, foreign, self_published, unknown) and a country. The directory lists houses with 5 or more listed works or a verified owner; foreign library-only imprints with no listed work have no page.
- **Self-published:** recorded per edition with its evidence (confirmed, likely, suspect source error, unknown); the label shows only for confirmed or likely. Publisher files, owners and staff correct it. Owner and staff edits override everything. Rules: catalog/RULES.md "Publishers".

### D-029 · Author profiles and Boi-O summaries (2026-12-11)
- **Decision:** Author pages and About the author show a short Bangla and English bio and a compact facts box (life dates, awards, genres); a book with a source may get a short description. Popular and classic authors first.
- **Tier 1:** texts written by AI only from a stored fact list (catalog, Wikidata, exact quotes from Wikipedia and Open Library), never from Rokomari text, labelled "Boi-O summary". An independent second pass checks every sentence; a person reads a sample (0 wrong facts required). Living people: public career facts only.
- **Tier 2:** facts from open data and award lists, cross-checked (disputed years withdrawn); photos only when public domain or CC0 and the person is not living.
- **Tier 3:** Wikipedia text and CC BY photos are stored, not shown, until a credit line is approved.
- Links to Wikidata need name and work evidence; ambiguous ones go to review. Human and owner edits always win; every run is tagged and revocable. Rules: catalog/RULES.md "Author profiles and AI summaries".

### D-028 · Goodreads-inspired round (2026-12-11)
- **Reviews:** comments on reviews, two levels, ≤ 1,000 characters; the reviewer can turn them off; the card shows the count. Each review shows the reviewer's avatar, name, "N reviews · N followers", the review date and a compact **Follow** button (not on your own reviews; "Following" once followed).
- **Editions:** a horizontal rail of edition cards (cover, publisher, year, format, language) that moves one card at a time; the edition being viewed is marked. Replaces the All editions accordion. *(Superseded by D-034: one Edition accordion under the genres, with a picker.)*
- **Genres:** one Boi-O genre list (about 18 genres, some with sub-genres, Bangla and English), mapped from the catalog's raw seller subjects by rules (`content.genre_subject`). Genre chips sit under the book title (top 3, then "+N"), and each opens its genre page. Raw subjects stay in a small details row for curators.
- **Discover:** search first; then **Browse by genre** tiles; then rails. Each genre has a page `/genre/<slug>`: Popular, New, Classics and Highest rated rails, top authors, and a full list with filters. Search results and the full list filter by genre (several), language and period, and sort by relevance, popular, newest or rating; filters live in the URL.
- **Book page:** an **About the author** section (picture or initial, name, years, short bio when known, book and follower counts, Follow, More by this author).
- **Progress:** quick buttons **+1** and **+10** pages.
- **Highlights** lead with the passage, then the **author and book**; the reader who saved it is a small line below.
- **Home:** "From readers' reviews" rail next to "From readers' highlights"; both move one card at a time.
- **Profile:** readers can change their picture (cropped and resized on the device) and their bio.
- **Groups:** a group picture that the owner can change. Covers and themes come later.
- **Year in Books:** a yearly recap on Home in December and January (books, pages, top genre, longest book, favourite author, most-hearted highlight, busiest month), shown as story cards and shareable as an image for social media. Demo data until reading data is stored.
- **Calls made against Goodreads:** keep our follow-only model (no separate friends); keep half stars; keep clubs tied to books rather than open forums; no "Readers also enjoyed" until there is real reading data to base it on; no ads or sponsored cards on book pages.

### D-027 · Product adjustments (2026-12-11)
- **Library and profile:** the Library holds what I read: Reading, Read, Reading list, Not finished, Owned, plus Diary and Shelves, with clear navigation between them. **Goals and Stats belong to the profile**: the profile links to them, and their back links return to the profile. (Corrected 2026-12-11.)
- **Moods removed** everywhere: page, rails, filters, search, data.
- **Publisher page:** opens with **Staff picks** (titles the publisher chooses). More customisation later.
- **Authors and publishers** list pages read the real catalog and have their own search. Discover search returns books, authors and publishers, as its placeholder says.
- **Adaptations and audiobooks:** a book page shows linked adaptations. An **audiobook is its own work**, linked to the original like an adaptation, with its own ratings and reviews. One work can have several audiobooks (for example public-domain titles). Demo: sample audiobooks attached to a few real works.
- **Library:** the Reading now row scrolls sideways.
- **Magazine** keeps its English name; Bangla **সাময়িকী** (a literary periodical); one piece is an article (লেখা). "Journals" was dropped because it clashes with the reader's Diary.
- **Events:** book fairs all year (district and campus boi melas), not only Ekushey Boi Mela. The annual Boi Mela is one fair, featured while it runs. Filters: type, date, district.
- **Author posts:** verified authors post notes, excerpts of their own work and updates. They appear on the author page and in followers' Activity, and readers can comment. Readers can **like or dislike**. Likes show publicly; dislikes are seen only by the author, as private feedback. This is a scoped exception to "no likes" (D-018), which still holds for reader content.
- **Studio:** a Works tab lists the partner's works from the catalog, with **Request to add** and **Request removal**. Staff approve or reject in the catalog review panel. Studio tabs are aligned: Overview · Works · Posts · Events and stall · Promotions · Insights.
- **Stories → Illustrated Classics** (BN চিত্রকথা): illustration and light animation around classic Bangla works. It gets a Home rail.
- **Daily quiz:** one quiz a day, one attempt, with a countdown and a quiz streak. Basic members play today's quiz only; Pro can play past quizzes. The archive stays hidden until Pro launches, so nobody sees a lock they can't open.
- **Profile:** badges row; tabs Diary (dated logs, newest first) · Reviews (newest first) · Highlights · Shelves; one link to the Library. Private reading notes stay private.
- **Quotes → Highlights:** a short passage or quote (limits in D-026) with page, note and spoiler switch, in a page-like design. **Scan a page** with the camera or a photo; text recognition runs on the device (Bangla and English), and the reader selects the lines and can always edit the text before saving. Highlights appear in Activity, on the book page and on the profile; a quote card can be shared from any highlight.
- **Highlights are their own items** with a page each (like reviews); Activity links to that page. Each highlight is **Public** (default; on the profile, the book page, Browse and Activity, still within account privacy and blocks) or **Private** (only the owner sees it; no activity). Readers can browse others' public highlights (Everyone / Following, by book). Library › Highlights lists all of mine (sortable, grouped by book) or one chosen book's in page order; the owner's profile links there. The book's highlight count counts public ones only. (2026-12-11)
- **Hearts** on reviews and highlights: one per reader per item, not on your own; the count is the popularity metric. Book pages show Reviews | Highlights, sorted **Popular** (default, remembered) or **Recent**: the top 5, then **Show more** (10 at a time) and **See all** for the full list, whose URL keeps the sort. (2026-12-11)
- **+ button:** a sheet with **Progress | Review | Highlight**. It remembers the last tab used; on first use it opens on Progress when the reader has a book in Reading, otherwise on Review.
- **Not finished:** a fourth status. After 30 days without progress the reader sees a gentle "Still reading?" prompt (Keep reading / Not finished). After 60 days the book moves to Not finished automatically, with a notification and one-tap undo. Not finished books don't count in "reading now". _(Supersedes "Abandoned dropped" in D-019.)_
- **Community search:** groups and clubs are searchable; clubs can be found by the book they read.
- **Home:** interesting, not a list of cover rails. A daily **Today** card (greeting, streak, today's quiz, and **A reader highlighted**: one public highlight from another reader, changing daily, which opens that highlight; it replaced Line of the day on 2026-12-11). Then **Continue** (reading progress, audiobook resume). Then sections that vary in format so two cover rails never sit together: big editorial cards (Illustrated Classics, Magazine lead, Book of the week), friends' activity as an avatar strip, clubs starting this week, a fair card only when one is near, and one seasonal slot. Sections the reader uses move up, any section can be shown less, and there are about 10 sections at most. Navigation is reviewed as a whole, with icons where they help. Details: [Information architecture](10-information-architecture.md).

### D-026 · Trust and safety rules
- One registry of every limit (`src/lib/limits.ts`), mirrored in [Trust and safety](09-trust-and-safety.md). Limits are enforced on the server and in the database, never only in the UI.
- It covers length limits, rate limits, new-account restrictions (7 days and 3 logs), link and duplicate rules, reports with auto-hide after 3 reports, an enforcement ladder with appeals, and marketplace safety.
- Rules are collected now and enforced as each feature gets its backend.

### D-025 · Data questions answered
- **Private readers' ratings** count in public averages, anonymously.
- **Age band and district** are optional profile fields, covered by the privacy policy accepted at sign-up. Authors and publishers see **totals for their own works only**, one breakdown at a time (never age × district together); groups under 10 readers are hidden (D-026 §7). Readers 13–17 are included in totals.
- **Launch database:** managed PostgreSQL. The scaling plan in [Data architecture](08-data-architecture.md) §12 stays the path for later.
- **Anti-spam:** rules start now (D-026).

### D-024 · Data architecture (proposed)
- **Store:** reader data moves from the JSON file and `localStorage` into the catalog's PostgreSQL, in its own schemas: `identity`, `library`, `social`, `community`, `market`, `partner`, `content`, `play`, `billing`, `ops`. One schema = one server module (modular monolith).
- **Catalog links:** app tables keep catalog work/person/publisher ids without foreign keys, because catalog schemas are swapped on every snapshot load. After a load, `ops.reconcile_catalog_ids()` follows the catalog's redirects.
- **Speed:** stored counters kept by triggers (ratings, histogram, reading now, followers, saves), keyset pagination, partial indexes per list; Activity is fan-out on read first. Targets: ≤ 50 ms DB time per page, ≤ 50 ms writes (p95).
- **Correctness:** rules enforced by constraints (one entry per reader × book, one accepted deal per listing, half-star ratings). `entry.rating` is the rating that counts; each log keeps its own for the diary.
- **Tooling:** SQL migrations in `db/migrations/`, Kysely for typed queries, UUIDv7 ids, transactional outbox for notifications and other side effects.
- **Phases:** demo on the current server (identity, library, logs, shelves, follows, Activity, notifications real; the rest stays seed data), then managed Postgres with point-in-time recovery for launch, then a replica, Redis, partitions and a search engine only when measured triggers are hit.
- Details: [Data architecture](08-data-architecture.md). Draft schema: [`db/schema/app-v0-draft.sql`](../db/schema/app-v0-draft.sql). Supersedes the storage notes in D-010, D-013 and D-018 ("Later: … tables").

### D-023 · Own book catalog (proposed)
- **Sources:** National Library ISBN registry (NANL) is the primary source and the authority for ISBNs. Open Library (open data) for work grouping, authors and covers. Wikipedia/Wikidata for descriptions (CC BY-SA, credited), original language and title. The Rokomari dataset is secondary: factual fields fill gaps, and a Rokomari price with a link to the product is shown, marked as possibly out of date. Its descriptions are stored but not shown (ask Rokomari before publishing them); its covers and ratings are never used. Data sources are never shown publicly, except a description's credit and the Rokomari price link.
- **Structure:** PostgreSQL with three layers. `raw` keeps records as fetched, `catalog` holds cleaned works, editions, people and publishers and is rebuilt from raw at any time, `serving` is a flattened search view. IDs and readable slugs stay stable across rebuilds (key map + redirects); human edits are kept as overrides that always win.
- **Goodreads model:** a work groups all its editions and translations; ratings and reviews belong to the work. Translations are grouped by language and translator on the book page. Adaptations (graphic novel, abridged, young readers) and collections are separate works, linked.
- **Uniqueness:** an edition is keyed by ISBN-13 when one is valid. If two records share an ISBN but not a title, they are split: the registry record keeps the ISBN, otherwise all keep it as "claimed" and a scan offers each. Works merge only on title evidence plus author evidence. Uncertain links go to a review queue.
- **One page per thing:** `/book/<slug>`, `/author/<slug>`, `/publisher/<slug>` show the catalog data plus Boi-O's own layer (ratings, reviews, shelves, clubs). There are no separate catalog pages.
- **Covers:** Open Library covers and generated covers for now; more sources later (see the plan). Never copied from a store without permission.
- **Open:** ask NANL for permission or a bulk export; ask Rokomari about descriptions and covers; who reviews the queue.
- Plan: [Catalog plan](07-catalog-plan.md). Rules: [`catalog/RULES.md`](../catalog/RULES.md). Details: [`catalog/README.md`](../catalog/README.md).

### D-022 · SMS and USSD, realistic scope
- **SMS:** readers only receive, at ৳2 per SMS. So SMS is only for things a reader opts in to, mainly promotional offers. No texts from readers, no nudges, no marketplace alerts (replaces the SMS parts of D-004 and D-015).
- **Password reset by SMS stays off** (D-021: only if free to the reader). Until another method exists, a reader who forgets the password has no self-service reset, except cancelled members through `/join?reset=1`.
- **USSD:** no service available for now; crossed out in the docs.
- Rules and list: [Applink integration](04-applink-integration.md).

### D-021 · Accounts and passwords
- **Change password:** needs the current password (5 tries / 15 min).
- **Forgot password:** Boi-O's own 6-digit code by SMS API (5 minutes, 5 tries, only its hash kept in memory), then a new password within 10 minutes. Cancelled members go through `/join?reset=1` so the charge is shown and consent recorded. Unknown numbers get the same answer and no SMS.
- **Why not Applink OTP:** live test 2026-11-29: an already subscribed number gets `E1351` and no SMS. (Unpublished by Applink; Ideamart documents it as "user already registered".) Join shows "already a member".
- **Off until `APPLINK_SMS_SEND_URL` is set.** Set it only when sent SMS are free to the subscriber: Applink's site lists ৳2 per SMS, and anyone can request a code for someone else's number.
- **Either way:** every other device is signed out (`sessionVersion` in the signed cookie). Sessions from before this change stay valid until the password changes.
- **Sign in with a code:** removed until the SMS API is on (Applink OTP refuses members).
- **Login:** 10 tries per number, 30 per IP, per 15 min.
- **Store (until the backend, D-010):** `.data/users.json`. scrypt-hashed passwords, phone stored as a hash for lookup, atomic writes, and a damaged file stops the app from saving instead of being replaced.

### D-020 · Membership state
- **Cancel:** Settings → Membership calls Applink unregister. Shown as cancelled only when Applink answers `UNREGISTERED`.
- **Login is not entitlement:** any verified number gets a session; `membership` is `active` (REGISTERED, TRIAL), `pending`, `blocked` or `inactive`. Nothing paid is built yet; paid features must check for `active` on the server.
- **Unverified notifications:** live ones carry no password, so they only trigger a status lookup at Applink; their content is never trusted.
- **Notifications:** recorded before matching a user, so one that arrives during `/otp/verify` isn't lost. Duplicates and older events are ignored.
- **Consent:** every opt-in is kept (`consentHistory`).
- **Sign-up resumes** at the profile step if the user left before choosing a password (same session, no second OTP).

### D-019 · Reading model, Owned, marketplace, community
- **Reading status:** only **Reading** (currently reading), **Read** and **Reading list**. Tapping Reading on a book shows progress right there; the last page marks it Read. Dropped: Rereading, On hold, Abandoned, Wishlist (old data is migrated). Each book shows how many readers are reading it now.
- **Owned:** "I own a copy" on any book. The profile shows an **Owned** shelf after Favourite 10; the library has an Owned tab.
- **Marketplace (reader to reader, used books):** seller lists → buyer taps **Buy for ৳X** (asking price) or **Offer a price** (lower price) → seller accepts, declines or counters → on accept the listing is Reserved and both see a phone number (call/SMS; no in-app chat, D-015) → pay cash or bKash on handover → mark sold, rate each other.
- **Community = Readers · Groups · Book clubs.** Groups: ongoing talk around a topic, genre, author or place; no fixed book; public or private. Book clubs: read one book together on a weekly schedule with check-ins, spoiler-gated discussion and meetings, then pick the next book. Any reader can create either (creator is admin/host); clubs run by verified publishers or authors get an Official badge.
- **Language:** every page, filter and setting has English and Bangla; data vocabulary (genres, conditions, areas) is translated through `src/lib/i18n-terms.ts`.
- **Logo:** `public/brand/logo-ink.png` (light theme) and `logo-cream.png` (dark theme), swapped in CSS; app icon and favicon generated from it.

### D-018 · Mela Kantha + Letterboxd model
- **Look:** Twilight Indigo × Bioluminescent Lime, light and dark. Nakshi kantha motifs (lotus, kalka, tara, diamond border, running stitch) as faint background details, at most one per section. Tiro Bangla for titles, Bricolage Grotesque for section heads, Hind Siliguri for UI. Chosen from six directions on the design canvas.
- **Home is discovery-first:** Book of the week, Boi Mela (seasonal, only while the fair runs), Picked for you, Popular this week, New releases, Popular shelves, New from friends. All rails scroll sideways.
- **Social = Letterboxd:** readers publish only **logs** (read, optional rating, date, read-before) and **reviews** (a log with text, spoiler flag). No free posts. **No likes.** Friends' activity is built from logs.
- **Read / Reading list** are one-tap toggles, separate from **Shelves**. Rating a book marks it read and takes it off the reading list.
- **Shelves = Letterboxd lists:** user-made, public or private. Public shelves show on Home and in Search.
- **Following = Instagram:** public account → follow at once; private → Requested until accepted. Private profiles show counts only.
- **Community stays** for group and topic discussion, plus a **Readers** list to find and follow people.
- **Search** covers books, authors, publishers, shelves and readers, each with its own page.
- **Navigation:** Home · Community · + Log · More · Me (Activity via the bell and More). Every nav label, title and heading has English and Bangla; the reader switches with EN | বাং (saved per browser).
- **Profile:** Favourite 10, then Read · Reading list · Reviews · Shelves.
- **Supersedes D-016** (post audiences): there are no free posts any more.
- **Now (mockup):** state in `localStorage` (`src/components/social/social-store.tsx`). **Later:** `Logs`, `Follows` (status pending/accepted), `Shelves` (is_public) tables.

### D-017 · HCI pass (design system + accessibility)
- **Decision:** Every screen uses one component kit and token set (`docs/06-design-system.md`). Visual/UX only: no logic, API or data changes.
- **What changed:** tokens for control borders, elevation, type sizes; Button sizes/variants/loading; Field + password toggle; Badge, Skeleton, EmptyState, ErrorState; toasts with success/error; sheets trap focus and animate out; breadcrumbs from one route map; desktop right rail; route-level loading/error/404; skip link; arrow-key tabs; offline banner.
- **Accessibility:** WCAG 2.2 AA target. Gold darkened in light theme (#866520, 4.6:1); control edges 3:1; reduced-motion honoured (OS + in-app).
- **Why:** jury scores UX; the team's "Better HCI" checklist (10 passes).

### D-016 · Who sees a post
| Audience | Shows in |
|---|---|
| **Everyone** | Followers' *Following* feed, *Latest*, your profile, the book's page (if a book is attached). Can surface in *For You* / *Trending*. |
| **Followers** | Followers' *Following* feed, your profile (followers only). Never on book pages or public feeds. |
| **Community** | That community's page only. |
- The author always sees their own posts first in their feed. Spoilers stay hidden everywhere until tapped. Blocked users see nothing.
- The compose screen shows these places live under the audience picker (`reach` in `src/components/social/my-posts.tsx`).
- **Now (mockup):** posts saved in this browser (`localStorage`). **Later:** `Posts` table with an `audience` column, feed queries filter by follower graph and membership.

### D-015 · Scope cut: messages, exchange, lending
- **Why:** less to build and moderate before the deadline; DMs need abuse handling; exchange and lending need trust and dispute flows.
- **Instead:** marketplace buyers tap **Request**, and the seller gets ~~an **SMS** (Applink)~~ an in-app alert (D-022) with the buyer's request. "Share" keeps Copy link and Quote card.

### D-014 · Minimal deploy (real OTP)
- **Why:** Applink only accepts calls from allow-listed IPs (`E1303`). Home IPs rotate (seen: .31 → .21 in minutes), so calls must come from a fixed IP.
- **Where:** AWS `ap-south-1`, one `t4g.micro` (Ubuntu 24.04, 1 GB RAM + 2 GB swap). Account, instance and access details are kept outside the repo.
- **Fixed IP (Applink allowed host):** an Elastic IP; the address is in our private notes.
- **URL:** https://65-0-242-101.sslip.io (Caddy, automatic HTTPS; no domain needed).
- **Runs as:** systemd `boio` (`next start` on 127.0.0.1:3000) behind Caddy. Env in `/opt/boio/.env.production` (600, live Applink URLs, mock off). Users in `/opt/boio/.data/` (single process, fits D-010).
- **SSH:** key-based only, port 22 restricted to the team's network.
- **Redeploy:** `bash scripts/deploy.sh`. Builds on the PC since D-103.
- **Cost:** free tier if eligible, else ~$9–10/month. Delete the instance + release the Elastic IP when done.

### D-013 · Author & publisher accounts
- **Decision:** No separate login. Authors and publishers sign up with the same phone + OTP account, then **apply** for a role (name, official link, proof: ISBN or trade licence). An admin approves or rejects with a reason. Approval adds the role and unlocks **Studio**.
- **Paying:** authors don't pay; they earn **tips** (CaaS ৳2/5/10, 15% fee). Publishers buy **promotions** (Book Boost ৳1,000 / 7 days, Boi Mela Spotlight ৳5,000 / fair) **by invoice**, since these amounts are too large for carrier billing. Paying never grants verification (master prompt §16.5).
- **Now (mockup, per D-011):** `/partner` (apply), `/admin/verify` (demo admin, no auth), `/studio` (dashboards). State in `localStorage` (`src/components/partner-store.tsx`).
- **Later:** `role` on the user, `VerificationRequests` table, real admin role + audit log, invoices.

### D-012 · Source files stay local
- The booklet PDF, the master prompt `.docx` and the booklet notes are git-ignored. The repo only holds Boi-O's own work.

### D-011 · Real OTP, mocked rest
- **Decision:** Applink OTP is implemented for real (server-side, contract-checked). All other features are working UI mockups (client state in `localStorage`, demo data in `src/lib/mock-data.ts`).
- **Why:** The team's call. Show the full product shape fast; backends come next.

### D-010 · Temporary storage
- Users: `.data/users.json` (git-ignored). Pending OTP flows and rate limits: in-memory.
- **Limit:** single server process only; does not survive serverless deploys. Replace with PostgreSQL (+ Redis or DB rows for OTP flows) before deploying.

### D-009 · OTP is also the subscription opt-in
- **Fact (Applink docs):** a successful `/otp/verify` **activates the app's Applink subscription** and returns the `subscriberId`. The charge is whatever was set when the Applink app was created.
- **Decision:**
  - Show number + charge + "cancel anytime" in a consent sheet **before** the OTP is sent; store the consent (time, channel, amount, frequency).
  - The charge text comes from `BOIO_SUB_CHARGE_BDT` / `BOIO_SUB_FREQUENCY` and **must match** the Applink app's settings.
  - Applink is used once to bind the phone. After that, Boi-O has its own login (phone + password, own session cookie). Nothing on login or page load calls Applink.
- **Open:** final charge for the Applink app. Currently ৳1.00 daily in the portal, for testing only (2026-11-29); not a decision. See D-004 options.

---

### D-001 · Product is Boi-O
- **Decision:** Build **Boi-O** as its own product. The "Ultimate Master Prompt" (written for *BoiBoxd*) is the **long-term vision**, not the build spec for 30 Nov.
- **Why:** We submit it to AppQuest 2.0 and keep growing it afterwards. Same project must be improved if shortlisted (booklet rule).

### D-002 · MVP = one hero journey
- **Decision:** For the 30 Nov submission, build one complete end-to-end journey that shows Applink working (see `04-applink-integration.md`). Everything else goes to the roadmap.
- **Why:** The booklet's scope rule: "one strong end-to-end journey beats five half-built features". 45% of the score is Innovation + Applink integration.

### D-003 · Stack
- **Decision:** One Next.js 15 (App Router, TypeScript) app for both web UI and API routes; Tailwind CSS 4 (pinned 4.1.13: 4.3 breaks on Node 22.2); lucide icons. Later: Prisma + PostgreSQL; a host with a **static egress IP** (Applink whitelists caller IPs) and a public HTTPS URL for callbacks.
- **Code layout:** modular monolith: `src/server/modules/<domain>` (auth, catalog, library, applink, billing).
- **Why:** 4 days left. One codebase, one deploy, typed end to end. The master prompt's NestJS / Flutter / OpenSearch / Redis are deferred until there's a real need (the master prompt allows this).
- **Trade-off:** Long-running jobs (renewal reconciliation) need a cron route or a worker later.

### D-004 · Applink API roles (revised, proposed)
Constraint from the docs: **one Applink app = one subscription charge**, and OTP verify opts the user into it. So "free sign-up" and "paid Pro" can't both be the same subscription. Two options:

**Option A (recommended): free membership, paid extras via CaaS**
| API | Job |
|---|---|
| OTP | Sign-up: verify phone + opt in to the free Boi-O service |
| Subscription | Membership lifecycle: register/unregister, `STOP`, subscriber notifications, base size as a growth metric |
| SMS | ~~Two-way: `LOG 45`, `STREAK`, `QUOTE`, `TRENDING`, `STOP`; return/event reminders~~ Opt-in offers only (D-022) |
| ~~USSD~~ | ~~Boi Mela offline companion: trending, stall finder, my reading, unsubscribe~~ Not available (D-022) |
| CaaS | All revenue, OTP-confirmed one-time charges: **Pro pass** (৳30 / 30 days), **author tips** (৳2/5/10), **Boi Mela pass**, later audiobook purchases and event tickets |

**Option B: the subscription is Pro**
The Applink app charges (e.g. ৳30/month). OTP = "Go Pro" only. Free users sign up without Applink. Recurring revenue, but OTP is no longer the sign-up and free users aren't reachable by SMS/USSD.

- **Why A:** Every reader joins through Applink (OTP + Subscription), gets ~~SMS/USSD access~~ opt-in SMS (D-022), and every API has a distinct job. Revenue still runs on Applink (CaaS). Needs the Applink app set to free / ৳0.
- **Check with Applink:** free subscription allowed? CaaS amounts and limits? Revenue share.

### D-005 · Applink adapter
- **Decision:** All Applink calls go through one interface with `APPLINK_MODE=mock|sandbox|live`. Develop against the official local mock server (Applink-as-a-Skill) until SP + app approval arrives.
- **Rule:** Never show a payment or subscription as successful unless the server got a verified confirmation.

### D-006 · UI principles
- Mobile-first, standard patterns. Minimal copy: labels and icons over sentences.
- Use accordions for secondary detail, modals/bottom sheets for short tasks (OTP, rate, upgrade).
- Palette: forest green, warm cream, charcoal, muted gold. Light and dark themes.
- Bangla + English fonts (e.g. Hind Siliguri / Noto Sans Bengali + Inter).

### D-007 · Docs in the repo
- `/docs` holds decisions, features, business model, Applink integration, roadmap and check-in notes. The jury sees them in the GitHub repo (helps "Technical implementation").

### D-008 · Theme & category
- Dropped from this log: the team handles track/category.
