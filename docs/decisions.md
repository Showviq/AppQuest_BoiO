# Decisions in force

What holds today, and why. It replaces the log of D-001 to D-128 (2026-11-26 to 2027-01-01).
**A rule is for its time.** When its reason is gone, change it here. How things are done is in the linked documents, not here.

- **New decisions** start at D-129 and go under "Since the last review" below: date, rule, reason, and which entry they change.
- **About every 50 decisions** (next: D-178) they are checked against the code, merged into the entries, and added to the index.
- **Proposed** marks what is not settled yet. Everything else is in force.
- Comments in the code name old D-numbers. The index at the end says where each one went.

## Since the last review

**D-129 · Goodreads says which foreign books to look at (2027-01-02, changes C1).** A book with 10,000 ratings at Goodreads is read for the import whoever wrote it, with 2,000 when we hold its writer, and with 500 when it is a history book.
Why: Open Library's readers missed books everybody knows (The Red Tent: 452,974 ratings, 76 readers) and most historians. The count says which books to look at, and the shelves its readers use give a genre to a book without one; what the book is comes from Open Library. The set is from 2017, so the older rule stays for newer books.
First list, 6,511 books: 6,261 added, 250 left out or already held. Review when a newer count is found.

**D-130 · Covers from shops and reader sites in small copies, better ones from publishers (2027-01-02, adds to S3).** Where no publisher, Open Library or Rokomari cover exists, a small copy from another book site may fill the gap. When a publisher gives us files itself, we may keep a better size, and the spine, back cover and other facts they send. A photo of a standing book is no front cover.
Review when: the first publisher sends files.

**D-131 · History has two halves (2027-01-02, adds to C8).** Bangladesh and Bengal, from the oldest times to today, and world history with India in it. They are sub-genres of History; a book that does not say which stays in History alone.
Review when: readers look for Indian history by itself.

**D-132 · Books that attack a faith are hidden (2027-01-02, adds to the Discover rule).** A book known as blasphemy, or written to attack or mock a faith, is hidden and not imported; its record stays with the reason. Disputed ones are only kept out of Discover.
Why: most of our readers are Muslims in Bangladesh, and a shelf must not insult them. The line: [taking-in](catalog/taking-in.md).
Review when: a reader or a writer asks for one of them back.

**D-133 · Some books are on their author's page only (2027-01-02, adds to the Discover rule).** Books about gay or lesbian life, erotica and sex technique, satanism and manuals of spells. Search: D-137. Novels with such scenes or such a love story are only out of Discover. Chosen book by book, never by a word. There is no topic for these lives.
Why: the owner's choice for our readers, most of them Muslims in Bangladesh; it is no statement about the law. Words find too much: of 95 books the first list found, about half were about something else.
Review when: readers ask for these books, or the app opens to readers elsewhere.

**D-134 · Islamic books many people bought get a page (2027-01-02, adds to "Backed").** A shop's book on Islam with ten or more buyers' ratings, a named writer and a publisher needs no second source, once a person has read the line. Not in: sets sold together, single volumes, texts of the Quran and hadith (they have their own list), and books written against another Muslim group. Look again when a second Bangladeshi shop is a source.

**D-135 · Controversial books are read in private, and the mark is recorded (2027-01-02, adds to D-121, D-132, D-133).** The books of D-133 have the type `controversial`, those of D-132 `offensive`, each with its reason; readers never see the words. A controversial book is treated like a sacred text, with stars for oneself; notes go into the diary. Neither it nor a sacred text can be attached in groups, threads or posts. Books only out of Discover are talked about as any other, but are not in the lists everyone is shown. Free text has no word filter; reports have two new reasons.
Why: hiding a book in search helps little if "Reading now" names who reads it, and that can hurt the reader. Inferred from two switches, the mark also caught books nobody had judged.
Review when: readers ask for reviews of these books, or reports show that talk needs more than reports.

**D-136 · No cover with sexual imagery (2027-01-02, adds to D-135).** Such a cover is hidden, its file kept, and the book shows the plain cloth one, or another cover of its own. It holds for every book, not only the controversial ones. Bangla books keep a mild drawing, painting or sculpture. People look at the pictures; the line: [covers](catalog/covers.md).
Why: the owner's choice for our readers, and a cover is seen in lists by people who did not look for the book.
Review when: a publisher asks for its own cover back.

**D-137 · A controversial book is found by its exact title, unless the title names the theme (2027-01-02, changes D-133).** *Stonewall* typed in full finds the book; *Queer* finds nothing. Never by a part of the title, and not in lists. The words are one file, and the whole way of working is [filtering](catalog/filtering.md).
Why: who types a whole title knows the book already, and such a title tells others nothing; a word of the theme would bring these books to anybody who tries it.
Review when: a common word typed in search brings one of them up.

## Product and scope

### P1 · Catalog and talk about books come first
Boi-O has four layers: catalog, review and discussion, marketplace, reading in the app. The first two come first; reading features are kept, not deepened. The marketplace is off (its pages answer 404), and there are no direct messages, book exchange or lending.
Why: Boi-O is not mainly an app for reading books, and messages and lending need handling of abuse and disputes.
Review when: the first two layers are done.

### P2 · What is not real says Demo
A page or control that only shows sample data, or saves nothing, carries the shared Demo label; never "coming soon". Invented readers, pages, books and offers say Demo too, stay out of partner data, and can be removed. No invented words, follower counts or ticks stand under a real author's name.
Why: unbuilt features stay in the navigation, so they must say what they are.

### P3 · Nobody can buy a place
Payment, partnership and sales never decide which edition or cover shows, or the order of a list. Editions as complete as each other take turns by day. Paid places are labelled and stand apart. No ads beside sacred texts or study pages.
Why: readers and the completeness of the data decide, and "most read here" would feed itself.

### P4 · No shop links or prices until a shop is a partner
This holds for Rokomari too. Shown are the registry's list price with its year, and prices publishers give us. Partnership is free and open to every publisher, under one rule for all.
Review when: the first shop or publisher becomes a seller.

## Accounts and money

### M1 · One person, one login
Everybody joins with a phone number and a code, then signs in with a password. Author and publisher pages are things a person manages, never a kind of account. We store a keyed hash of the number, not the number. A new password signs out every other device.
Why: a leaked table must not give away phone numbers.

### M2 · Consent comes before the code
Confirming the code also starts the Applink subscription. So the number, the charge and "cancel anytime" are shown first, and every yes and no is kept with its time. The charge we show must match the one set at Applink. Cancelling is in Settings, and counts once Applink confirms it.

### M3 · Free membership, paid extras (Proposed)
Joining is free, and money comes from one-time charges to the mobile balance. Waits for: the final charge, and Applink's answer on a free subscription.
Why: one Applink app has one subscription charge, so free sign-up and paid Pro cannot both be the subscription.

### M4 · Paid means confirmed
Nothing shows as paid or active until our server has a confirmation from Applink; HTTP 200 is not one. A subscription notice only makes us ask Applink. A charge is settled only by the charging notice that carries its secret id. Trying again is a new charge, never the old one sent twice. Anything paid checks for an active membership on the server.
Why: live notices come without our password, so their content cannot be trusted.

### M5 · Author tips (Proposed)
৳2, ৳5 or ৳10 from the author's page, each confirmed by a code; at most 10 started and ৳50 paid a day. Money is held until the author has claimed the page. Built, not working live. Waits for: Applink accepting the charge, its word that tips are allowed, and an agreement with authors on payout and our share (15% proposed).

### M6 · SMS only to readers who asked for it
Offers are off by default; the price (৳2 each, paid by the reader) is shown before they agree. Never send to all subscribers, and send no reminders or alerts. Password reset by SMS has a switch of its own. There is no USSD, and readers cannot text us.
Why: every SMS costs the reader money, and anyone can ask for a reset code for somebody else's number.
Review when: password reset can go by email, or publishers can pay for the SMS.

## Readers and community

### R1 · One status, one review, a diary that writes itself
A book has one status and one review (stars, words or both). Progress is a page number in the reader's own copy, never a percentage. Dates and minutes are never made up. Every change has Undo, and what would lose something asks first. All cases: [app/reading](app/reading.md).
Why: editions differ in length, and about half the books had no page count.

### R2 · Saving needs an account, or this device
Signed out, a reader can keep their own reading on the device, and a new account takes it over. What reaches other people (follows, hearts, comments, posts) always needs an account.
Why: guests saw "saved" and then lost their work.

### R3 · What readers publish
Reviews, highlights, shelves, and their own poems, stories and essays (two a day); free talk belongs in groups. Notes, excerpts and updates need a verified author page, and an excerpt is from the author's own book. One heart per reader, never on your own. Dislikes exist only on authors' posts, and only the writer sees them. Highlights are short (400 characters, 60 words). A review may carry one YouTube video, and YouTube is asked for nothing until play is tapped. No review photos.
Why: a highlight is not a way to copy a book; photos need storage and moderation, and bring scanned pages.

### R4 · Who sees what is decided in one place
The SQL function `social.can_view` decides, for every list and every write. A private account is seen by accepted followers only, and a block works both ways. One switch takes a reader out of book lists and matching, for followers too. Ratings of private accounts count in averages, without a name. A setting that does nothing is removed.

### R5 · Authors and publishers get totals, never readers
Only for their own works, one breakdown at a time (age band or district, never both), and no group under 10 readers. Ratings of how an edition is made show from 5 on. Age and district stay optional.
Why: small crossed groups can point to one reader.
Review when: the first such report is built. Age and district are not collected today.

### R6 · Groups and channels are one thing
The owner decides who may post: everyone (a group) or only the team (a channel, always public). A group reads one book at a time, in weekly parts. Channels start by invitation; groups too, until they are opened by a switch. In polls the counts show only after answering, and who chose what never does.
Why: groups, clubs and channels side by side were three half-empty rooms, and nobody should vote with the crowd.
Review when: groups are opened to everyone.

### R7 · Characters come from the books
Only people a source confirms; no revered religious figures, no real people from history. Our own words without spoilers, and our own drawings of things: no actor's face, nothing after another artist's pictures. No invented quotes, no talking to a character. An id stays for ever.
Why: the pictures belong to others, and made-up speech puts words in an author's mouth.

### R8 · Limits hold on the server
Every limit is a constant in `src/lib/limits.ts`, explained in [app/safety](app/safety.md), and checked on the server, never only on the screen. New accounts can do less. Three reports from accounts at least 7 days old hide a thing until somebody decides.

## Authors and publishers

### A1 · A page is claimed, and staff check the claim
Proof is an ISBN, the book's cover and copyright page, or an official site. Verification is free and cannot be bought. If a claim is taken back, its notes and updates go out of sight, and the writer's pieces return to their own profile. Family may look after a dead author's page, never post as the author.
Why: a phone number shows a real person, not that they are this author.

### A2 · A publisher's page is theirs, its readability is ours
Admins set the look, the whole team sets the rows of books and the updates. Text and buttons are moved until they read on any colour. An offer is words only: no price, link or checkout. When the last owner is removed, the look and rows go too.
Why: Boi-O sells nothing, and the next owner must not inherit an impostor's page.

### A3 · Readers suggest, staff decide
Suggesting an edit or asking for a missing book needs an account; a rights holder's request does not (S4). Approved fixes can be undone. A request becomes a book only from a source.
Review when: the queue is more than staff can handle. Then a librarian role for safe fixes.

## Design

### U1 · One design kit, few words, two languages
Every screen uses the tokens and components of [app/design](app/design.md): Jonaki colours, no pure white, kantha motifs faint and at most one a section. Labels and icons before sentences; secondary things in accordions and sheets. Every string is in Bangla and English. WCAG 2.2 AA in light and dark. Motion follows the reader's setting.
Why: the earlier colours were loud for long reading.

## Catalog: what is listed

The exact rules are in [types](catalog/types.md) and [taking in](catalog/taking-in.md).

### C1 · Bangla first
In this order: Bangla originals, foreign books with a Bangla translation, known English books, known books of other languages in English. Foreign books are chosen by how known the book or its writer is, or by a sign that it matters here; a sign only puts a book before a reader. A foreign book without a Bangla edition says "No Bangla edition found": we found none, not that there is none. Other languages in Latin letters stay out.
Why: reader counts from abroad lean to fiction, so serious books fell through.

### C2 · One type decides everything else
Do people choose to read it, must they study it, or do they look something up in it? The type decides where a book shows and what readers can do. Study books get no stars or reviews. School books, coaching and admission guides, and blank books are left out.
Why: stars on a study book would measure the exam, and age with every edition.
Review when: readers of job tests ask for written reviews.

### C3 · Sacred texts: facts only, and nobody knows who reads them
All faiths alike, from a list of our own, each text with one page. No stars, reviews, highlights or ads. Not in Discover, rankings, feeds or quizzes. Others never see one on a reader's shelf. One switch takes the pages down.
Why: people look for them, and shop records name wrong authors and sell one text under a hundred titles.

### C4 · A second source before a page
A book known from one shop alone is held back with its reason until something else vouches for it: the registry, a library, a second edition, Wikidata, a known translator or publisher. Gaps in series and magazines may be filled with entries of our own (`purok`), each with its evidence; a real record takes over on the same page.
Why: one shop listing is not enough for a catalog entry.

### C5 · One book, one page
A page gathers a work's editions, translations, ebooks and audiobooks, and ratings belong to the book. A book printed in volumes has one page with its volumes inside; volumes that are books of their own keep theirs. A box of separate books is unlisted: out of Discover and lists, found by its exact title or ISBN. A shop's own bundle, and a box of volumes, has no page. An adaptation is a book of its own, and so is a recording hosted by Boi-O. Two readers decide about volumes, never the title.
Why: one novel had three pages, and its readers and ratings were scattered.

### C6 · Series keep order, and each publisher's set stays apart
When two publishers number the same set, each has its own tab, and "next volume" stays with the same publisher. A series gets hearts and written reviews, no stars; its average comes from its books, shown from 5 readers on. A collection of whole books links to them and keeps its own ratings. A magazine has one page with its issues inside.
Why: a second star score would compete with the books'.

### C7 · Books by several writers, and short pieces
A volume of separate works by several writers is on none of their lists; it stands under "Appears in". So is a book about a person: it stands under "About them". Poems and stories are not books: a heart, no ratings. Their text or recording shows only while it is public domain, by the rule in [pieces](catalog/pieces.md) "Pieces".
Why: the number of authors does not tell such a volume from a book written together.

### C8 · Genres and topics are our own short lists
No free tags. A book gets a genre or topic only when something speaks for it. Rules propose topics, and a reader goes through every list before it is written. A topic needs 15 books.
Why: one thing would get ten spellings, and nobody could trust a list.

### C9 · Popular rests on facts until readers give us some
Popularity counts a book's publishers and its Wikidata items; being in the ISBN registry adds nothing. Discover shows only books a second source vouches for, and leaves out erotica, promised cures and disputes. No "readers also enjoyed" yet.
Why: the registry starts in 2020, and ranked new exam guides above the classics.
Review when: there is real reading data.

## Catalog: how it is corrected

### K1 · Corrected, never rebuilt
What exists, what belongs together and what we corrected is permanent. Every change is logged and can be undone; pages are worked out from it. Rules place new records and suggest, they never move what is there. Sources are never edited, people's decisions win, and ids and addresses never change. How: [catalog/overview](catalog/overview.md).
Why: each rebuild could move a page nobody had touched.

### K2 · Better two pages than a wrong join
A name alone never joins two people, a title alone never two books; publishers join only on proof. Readers join, never a score, and what is unclear becomes a question. People who share a name are split with evidence, and a one-word name with "Md." stays apart from the same name without it.
Why: a wrong join puts reviews on the wrong book and is hard to undo.

### K3 · Checked by reading; "verified" is not shown yet
Each book is read once by one reader. Flagged books and the most read writers get two readers who do not see each other, author by author, with the books we lack. What passed changes only by a decision. Facts are kept with who says them (`ref`), and the app never reads that. A mark for readers will mean that the facts, every edition shown and a real cover are checked; a Rokomari copy does not count. Order of work: [catalog/work-plan](catalog/work-plan.md).
Why: a book read alone does not show that its author is somebody else.
Review when: enough books meet the mark.

## Names and titles

### N1 · One title, in both languages
Bangla for a book first written in Bangla, or in Arabic, Urdu, Persian or Sanskrit; the usual English title for every other book that has one. Writers of Bangla are in Bangla letters in the Bangla view and English letters in the English view; other writers in English letters in both. The other spelling is a second line, and search finds it. Sacred texts have a name in each language.

### N2 · A spelling needs a second signal
A Bangla or English spelling is taken when a source has it, a second blind reading agrees, or one sure writer used only words common in the sources' own titles and names (not enough for an English name). A library romanization is converted only when every word is a real word of Bangla titles. Never by translating the meaning. What stays open is a question. A pen name keeps its own page, and the bio tells the connection.
Why: readers know a pen name by its books.

## Sources, texts and covers

### S1 · Every fact in a text has a source
Abouts and bios are in Bangla and English, in our own words, labelled "Boi-O summary"; a second reader checks them. What only one AI reader knows is no source; facts that two blind readers both state may be used for a book's About. No ending is told. An owner's text goes first, then ours, then Wikipedia's with its credit. Living people: public career only, no family, health or religion; if a death is disputed, we claim neither. "First published" shows only a year that can be the first.
Why: no text is better than a wrong one.

### S2 · Shop and publisher texts stay private
Descriptions and author pages serve as sources of facts; they are never shown or closely reworded, and readers' reviews there are not kept. Pages are fetched slowly, and the first refusal (403 or 429) ends it. Sites whose rules refuse AI readers are not read. Libraries of copied books are no source. Wikimedia gets our public repository as contact, never a person. Pages do not name the source of a fact, except where credit is due.

### S3 · Covers are small copies, the publisher's first
Order: the publisher's own, Open Library, Rokomari. A shop's or publisher's cover shows only as a small copy in our storage, never linked from their site. Rokomari allowed us to show its covers without its watermark; any other mark needs its owner's permission. The Rokomari data set is limited to non-commercial research. Author photos come from the author's publisher, or from Wikimedia under a free licence, credited, and then only of people who have died.
Why: the covers are there to help readers find a book.
Review when: before the full public launch (legal check), and when publishers give us originals.

### S4 · A rights holder can have a cover removed
Anyone may ask, without an account; staff confirm who asked through a contact they found themselves. Then every cover of those editions goes and stays away. A cover is never used in an ad or promotion without the publisher's consent.

## Engineering and operations

### E1 · One app, one PostgreSQL
One Next.js app and one database, a schema for each area. No foreign keys into the catalog: a release swaps it, and readers' rows follow merged books. Redis, replicas or a search engine come only at the measured points in [app/database](app/database.md).
Review when: the public launch, which needs a managed database.

### E2 · A list costs the same with a million readers
No request returns all readers. Each screen asks for its rows, a page at a time, by cursor, from an index in that order. `npm run scale` proves it ([app/scaling](app/scaling.md)). Catalog lists have numbered pages in the address.
Why: one snapshot of all readers took 4 seconds at 50,000 readers.

### E3 · Build away from the server
The app is built in a container on the developer's PC and tried out before it is sent. The server only swaps folders, and goes back if the new version does not answer. Never build there; AI and catalog work run on the PC too.
Why: a build there kept the site offline for 8 minutes.

### E4 · A check is better than a comment
What a script can check goes into `scripts/guards/`. Every API write knows its caller or is listed with the reason. A comment says why, and a TODO says what it waits for.
Why: rules in comments and status tables drift.

### E5 · Applink stays on the server, private things out of the repository
All calls go through `src/server/applink/`, with a mock for development, from a server with a fixed address. The repository is public: no credentials, account or server details, and no papers that are not ours.
Why: Applink accepts calls only from addresses it has listed.

## Index of the old numbers

- D-001 P1
- D-002 retired: first release is done
- D-003 E1
- D-004 M3, M6
- D-005 E5, M4
- D-006 U1
- D-007 retired: done
- D-008 retired: dropped in 2026
- D-009 M2
- D-010 retired: replaced by PostgreSQL (E1)
- D-011 retired: phase over (P2)
- D-012 E5
- D-013 A1, M5; the apply step is gone
- D-014 E5, E3; details in the deploy guide
- D-015 P1
- D-016 retired: no post audiences
- D-017 U1
- D-018 R3, R4, U1; its colours are gone
- D-019 R1, R6, P1, U1; its three statuses and clubs are gone
- D-020 M2, M4
- D-021 M1, M6
- D-022 M6
- D-023 C5, K1, K2, S2; its Rokomari price link and ban on covers are gone
- D-024 E1
- D-025 R4, R5, E1
- D-026 R8
- D-027 R1, R3, C5, P2; the rest is screen detail
- D-028 C8, C9; the rest is screen detail
- D-029 S1, S3
- D-030 K2
- D-031 C2; its table was replaced by D-121
- D-032 C7
- D-033 retired: built; [pieces](catalog/pieces.md) "Trivia"
- D-034 P3, P4, R5
- D-035 P1
- D-036 P2, M1, E1, E3, E4
- D-037 R4; its snapshot was replaced (E2)
- D-038 S1
- D-039 R3, R4
- D-040 R3
- D-041 E4, R4
- D-042 M4, M5, M6
- D-043 C9; its rule on names was replaced (N2)
- D-044 N2
- D-045 C4
- D-046 K1, K2
- D-047 U1
- D-048 P1
- D-049 retired: logo is done
- D-050 N2
- D-051 N2, C1
- D-052 N2; what shows is N1
- D-053 N2; search speed-up is done
- D-054 S1
- D-055 S1
- D-056 K2
- D-057 N2
- D-058 retired: built; [types](catalog/types.md) "Translated"
- D-059 retired: screen layout, in the code; clubs are gone, pieces are R3
- D-060 R2
- D-061 S3
- D-062 K3
- D-063 S1
- D-064 K2
- D-065 C5, C6
- D-066 A3
- D-067 C6
- D-068 retired: built; [series](catalog/series.md) "Contents lists"
- D-069 S2
- D-070 C7
- D-071 E2, C5
- D-072 R1
- D-073 C8
- D-074 C4
- D-075 C4
- D-076 C6
- D-077 S2, S3
- D-078 S4
- D-079 R3; the rest is screen detail
- D-080 P2, R3
- D-081 R4
- D-082 R3
- D-083 R6
- D-084 C5
- D-085 C7
- D-086 M1, A1, R3
- D-087 A1, A2, R3
- D-088 A3; its + tabs were replaced by D-092
- D-089 A2
- D-090 A2; its plain page was replaced by D-091
- D-091 A2
- D-092 R1
- D-093 E2
- D-094 E2
- D-095 C1, C2
- D-096 K3
- D-097 S1
- D-098 K3
- D-099 K2
- D-100 S1, S2
- D-101 S1, S2
- D-102 P2
- D-103 E3
- D-104 retired: screen detail, in the code
- D-105 R7
- D-106 R6
- D-107 R7
- D-108 R7
- D-109 R7; its quiz was replaced by D-110
- D-110 R7, U1
- D-111 retired: screen detail, in the code
- D-112 E2
- D-113 K3
- D-114 C1; its limits were widened by D-116
- D-115 C5
- D-116 C1
- D-117 K3
- D-118 N1
- D-119 C6, C2
- D-120 K1
- D-121 C2, C3, C9
- D-122 C5
- D-123 retired: screen detail, in the code
- D-124 retired: screen detail, in the code
- D-125 C8
- D-126 C1
- D-127 C7
- D-128 C6
