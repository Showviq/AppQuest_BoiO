# What kind of entry is this? (D-121)

You sort entries of a catalog of Bangla books. For each line pick ONE type. The type alone decides where the book is shown and whether readers can
rate it, so nothing else is asked of you.

`cards.txt`, a line a book, tab separated: number · title · people (role) · publisher, year · the shop's or library's categories.
A shop's category only hints: shops file *Zero to One* and *Cosmos* under "Department of …".

Go down this list and stop at the first that fits:

| Code | What |
|---|---|
| `scripture` | The sacred text itself or a plain translation, any faith: Quran (whole, one sura, one para), hadith collections (Bukhari, Muslim, Riyad as-Salihin), Gita, Vedas, Upanishads, Bible, Tripitaka. With short notes: still scripture. Say which text of `src/lib/sacred-texts.json` it is (its slug) |
| `school` | Made for a school class or a board exam: class 1 to 12, SSC, HSC, Dakhil, Alim, kindergarten course books, their guides and test papers; Quran-reading primers for classes (qaida, ampara) |
| `coaching` | Admission guides (university, medical, engineering, JEE); a coaching centre's course books, lecture sheets and question banks (Udvash, BanglaMed, Genesis). Not a job test or IELTS book, whoever publishes it: `study` |
| `form` | Nothing to read: registers, notebooks, diaries, calendars, colouring and sticker books, advertisements, prospectuses |
| `magazine` | One issue of a magazine, journal or monthly bulletin |
| `report` | A report, survey, census, annual report or proceedings of an office or NGO; the bare text of a law, rule or circular |
| `reference` | Looked up, not read: dictionary, encyclopedia, atlas, glossary, directory |
| `study` | Studied for a degree, a job or a test: university textbooks, manuals for doctors, engineers, lawyers, accountants; a law with commentary; homeopathy for practitioners; job tests (BCS, bank, teacher), IELTS |
| `book` | Everything else: whatever a person may choose to read |

- **Between `study` and `book`: `book`.** Would someone who takes no course and has no job in the field pick it up? Then it is a book. Learning to
  code, freelancing, spoken English, grammar for everyone, popular science, family health, home gardening, scholarship on history, literature or society: books.
- **Between `scripture` and `book`: `scripture`**, when the full text is there with little beside it. A full tafsir or commentary, a book about a
  scripture, a chosen theme with explanation, a prayer book, a retelling of the Ramayana or Mahabharata: books.
- A novel, poem or play stays a book in a school edition too. A textbook of literature for a class is `school`.
- A children's primer, alphabet, rhyme, handwriting or drawing book sold to parents is a book; one made for a named class is `school`.
- A commission's or witness's report sold by a trade publisher for the public is a book.
- A tafsir or a Gita: does the title or category say tafsir, commentary, ভাষ্য, ব্যাখ্যা? Then `book`; else `scripture`.
- A law's name as the title: with an author, `study`; without one, `report`. The history or idea of law, or law told to citizens: `book`.
- A numbered course book of a school publisher ("গ্রামার - ৫", "কম্পিউটার - ৩") is `school` though no class is named.
- An office's or NGO's yearly report is a `report` also when a trade publisher sells it.
- Magazine festival numbers (ঈদ সংখ্যা) are `magazine`.
  So are souvenirs (স্মরণিকা).
- A numbered or lettered drawing series of a school publisher ("ড্র অ্যান্ড কালার - ৩, বি") is `school`, every volume alike. A single book that teaches drawing is a book.
- The same goes for numbered or levelled handwriting, rhyme, picture-word, alphabet and general-knowledge series of such a
  publisher (কিন্ডারবুকস, পাঞ্জেরী "ওয়ার্ডস অ্যান্ড পেজেস", Orient, Excel, Explore, Shakara). One without a number or level is a book.
- A qaida (কায়দা, for reading the Quran) that names no class is a book: adults learn from it too.
- A training manual or handbook of an office or NGO is `study`. A workbook a grown-up fills in (self-help) is a book.
- Activity, sticker, puzzle, "read and colour" and pattern books, blank notebooks and planners: `form`.
- Homeopathy: a home guide is a book; materia medica, repertory, case-taking are `study`.
- Programming: for people at work or learning alone, a book; a course text, `study`. A field guide to birds or plants is a book.
- A test for an MBA or a foreign university (GMAT, CAT) is `coaching`, IELTS and job tests are `study`.

| Example | Type |
|---|---|
| Clean Code · Python for beginners in Bangla · The Elegant Universe · Capital | book |
| Database System Concepts · Gray's Anatomy · Manual of Cardiovascular Medicine · Principles of Marketing | study |
| BCS preliminary guide · BanglaMed's BCS medical science · Cambridge IELTS 15 | study |
| দণ্ডবিধি with an advocate's commentary | study |
| দণ্ডবিধি, the bare act | report |
| হামদুর রহমান কমিশন রিপোর্ট (trade publisher) · the Constitution explained to citizens | book |
| কোরআন শরীফ (translation) · বুখারী শরীফ, volume 6 | scripture |
| তাফসীরে ইবনে কাছীর · ৪০ হাদিস with explanation · ছোটদের মহাভারত | book |
| পদ্মানদীর মাঝি, HSC edition | book |
| নবম-দশম শ্রেণির পদার্থবিজ্ঞান | school |
| উদ্ভাস medical question bank | coaching |
| সংসদ বাংলা অভিধান | reference |
| জনশুমারি ২০২২, জেলা রিপোর্ট | report |

Answer EVERY line in `out.tsv` beside the cards (UTF-8, tab separated, no header):
```
n	type	sure|unsure	a few words why (only when unsure)
```
Add a fifth field `quiet` for a book that promises to cure illness (any claimed cure) or is an explicit romance (not a doctor's book on a disease, sex education, or a book about cures).
  Explicit romance, "dark romance" included, is marked (Ana Huang, Rina Kent); a milder romance is not. Otherwise four fields.
Two more types, always with the reason in the fourth field: `controversial` = mainly about gay or lesbian life, erotica (by the writer as well as the title: E. L. James, Sylvia Day, Zane), sex technique, satanism, a manual of spells;
  `offensive` = known as blasphemy, or written to attack or mock a faith. Not: history, law, medicine, religion or philosophy on these subjects.
Read every line yourself: no keyword script, no network, no database, no other file of the project. Report only the counts per code.
