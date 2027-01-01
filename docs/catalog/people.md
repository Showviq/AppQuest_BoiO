# Who wrote it: people

For anybody who joins or splits writers, or mends a credit. How a correction is made: [overview](overview.md). Spellings shown: [names](names.md).

## Linking people

**One person when** the names are compatible **and** something besides the name says so:

| Link | Enough? |
|---|---|
| The only author of one ISBN in two sources | yes, when the names are compatible |
| Two or more shared ISBNs, or Open Library lists both as one | yes |
| A shared book, an original title, a Wikidata item, life years | yes, when no more than about five people hold the name |
| The same name in two scripts, by sound | with a shared title; two titles for a common or short name; several Bangla candidates: a question |
| A library spelling that converts to the Bangla name (Śahīda Kādarī = শহীদ কাদরী) | with a shared title, publisher or co-author, and one candidate |
| A known author's name, a shared publisher, a colleague, the same subject | weak: only for a rare name, and after a reader named the link |
| The name alone | **never** |

- **Two Bangla names are never joined by sound alone.**
- **Never:** two people credited on one edition; initials that differ; two Wikidata items; birth or death years more than a year apart; a book before the other could write.
- **"Md." before a one-word name** tells two people apart: "Md. Zainuddin" (today) and "Zainuddin" (a medieval poet). Dr., Prof. and ড. do not.
- Honorifics (মাওলানা, শায়খ, রহ.) and word order are ignored. আল counts when it is the given name (আল মাহমুদ).
- **Our own lines** (`purok`): `person_id` joins the spelling to that person when no other source uses it for somebody else. `person_tag` keeps a namesake apart.
- **Wikidata labels** link only people credited on a book of the matched item.
- **One Wikidata item is one person.** Two pages tied to it join, unless somebody kept them apart.
- **Pen names** (নীললোহিত, বনফুল) keep a page of their own; the person's text says "also wrote as …".

**Several people on one page:** look for spellings that do not fit each other, unlike subjects, and life years that cannot be. Split by subject, co-authors, a biography or the writer's own list.
Publisher or year alone does not separate namesakes. Taraknath Ganguli on Ṭenidā books is Narayan Gangopadhyay's real name, not the 19th-century author of স্বর্ণলতা: read before joining.

### Books about a person

A memorial volume or biography that a source credits to its subject: the wrong credit goes, the editor the record names comes in, and an `about_person` decision puts the book under "About them".
Made in `curate` by somebody who read the record, never from the title.

### Who made it

A book shows its authors; without one its editor or translator with the role. Main authors come first: somebody credited on a few editions while another is on most is a contributor.
Nobody named: organisation, then publisher. "Unknown author" only when a source says so; a folk work is "Traditional". A name is never guessed to fill the line.

## Who is no person

Decided when a record is cleaned (`text.credit_kind`, `is_house_credit`, `office_credits`, `is_group_credit`); by hand as below:

| Credit | Goes |
|---|---|
| Placeholder: NA, None, Self, Various, "Not Translated", a degree alone, initials alone, a bare role word | away |
| A publishing house (প্রকাশনী, পাবলিশার্স, লাইব্রেরী, Press …) | to publisher, when none is named. Bare প্রকাশ is a given name |
| An office (মহাপরিচালক, Registrar, a ministry's heading in a library record) | the organisation becomes publisher when none is named; a person beside it stays |
| An editorial group (Expert Panel, সম্পাদনা পর্ষদ) | away. "Team X" stays: টিম is also Tim |

### Corporate authors

An organisation (বাংলা একাডেমি, a ministry, a university, a conference) credited as author stays the author when the book has no person as author. Editors and translators do not count as one.
Beside a person author it goes. A publishing house, magazine or editorial team is never the author. Kept as people: সরকার, a Bangla organisation word as the first word (প্রকল্প ভট্টাচার্য), Kendra as a given name, and a description in brackets ("মামুন রশীদ (ব্যাংকার)").
A house named after a person (সব্যসাচী) does not make the person a house. An author who is also the book's publisher is not thereby a house: many people publish
their own books. Without a publishing word in the name it takes two readers.

**By hand:** `not_person` takes the name off **all** its books, also where it is the only author, and fills no publisher. Only for placeholders and editorial groups, or a house
after its books have their publisher; two readers. For an organisation use `drop_credit`, and only on books that also have a person as author.

## Wikidata

`wd-authors` looks up every author spelling in `clean.record`, also of books held back.

- **A match needs a title:** one of the candidate's works, or their Bangla or English Wikipedia article, names a title credited to the spelling (4 letters or more, not general). A label alone is never enough.
- Several candidates, or a common name with many books and one title as proof: a question.
- The right Bangla label, a writer, from Bangladesh or India, but no title: a question, never a match.
- A spelling shared by more than 10 Wikidata people is not followed.
- A matched item backs the person's books ([taking in](taking-in.md) "Backed").
- Do not match by sound to a person who has a Latin name.

## Near-misspelt names

`name-score` finds pairs whose names sound alike or differ by a letter. It only reads; the steps and limits: [authors](authors.md) "One writer under two spellings".
What was kept apart, two Wikidata items, life years that disagree, and two entries in one script in one record always win over the score.
