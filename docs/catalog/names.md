# Titles and names on the page

For anybody who changes a shown title or the spelling of a name. What joins two spellings: [people](people.md). Reasons: [decisions](../decisions.md) N1 and on.

## Shown titles

The title is chosen last, by `boio_catalog.titles` (a step of `close_session.sh`), and kept apart in `catalog.title_shown` and `catalog.person_script`.
`catalog.work.title` is the title books are **matched** by: never change it for display. Pipeline steps read `built_title`, pages `title`. A book has one title in both languages.

| First written in | Title | Second line |
|---|---|---|
| Bangla | the Bangla title | its spelling in English letters (Amar Bondhu Rashed), else the translated title, labelled |
| English | the usual English title | the Bangla edition's title |
| Arabic, Urdu, Persian, Sanskrit | the Bangla title | as held |
| another language | the usual English title, else the Bangla one | the Bangla edition's title |
| unknown | as worked out | as worked out |

- **The usual English title,** the first that holds: one read and written down (`titles said`), Wikidata's label, the original title of an English book, an English edition's title, the Latin title when it spells the Bangla one. No subtitle, no old title page, no word-for-word translation.
- A title that would lose a part number is not changed. ": A Novel" and "(উপন্যাস)" at the end are not shown; a title a person set stays as written.
- **A writer's name** is in English letters when all their books with a known original were first written in a language other than Bangla and the four above, and Wikidata does not make them Bangladeshi. Bengali family names, and writers whose English books come out in Bangladesh, count as ours. Unknown: Bangla letters.
- **A person's most used spelling** shows, without a trailing bracket; every other spelling stays findable.
- **A library's spelling of a name is not shown**, with its marks (Yāyābara) or without (Saokata Hosena): the usual one is (Shaukat Hossain). Word by word, from names that three or more people here have; the rest is spelled by hand.
  A person known only by a library spelling gets the Bangla name it stands for (Raphikula Isalāma = রফিকুল ইসলাম) when every word is in three or more names.
- Editions keep the title printed on them; a Bangla edition with only a library's transliteration shows the book's title. Sacred texts follow the chosen language ([types](types.md) "Scripture").
- In the app: `NAME()` on the server, `useNames()` and `By` on screen. A guard checks.

`titles plan OUT.tsv` lists what would show, `titles apply` writes it, `titles said FILE --tag T` stores titles read by hand.

## A missing spelling

Four passes fill what the sources lack. Each is a writer's answer that counts only with a second signal; a wrong spelling is worse than a missing one.

| Missing | Command | Stored in |
|---|---|---|
| Bangla title | `bn-titles` | `clean.patch` on `title` |
| English-letter title | `en-titles` | `clean.work_title_en` |
| Bangla name | `bn-names` | `clean.person_name_bn` |
| English name | `en-names` | `clean.person_name_en` |

`export --out DIR` → a writer answers → `load FILE --tag ai:<pass>-N`, first without `--apply` to look. `--second FILE` adds a blind second writer. `revoke --tag` takes a run back.

**Accepted when** one of these holds; else the field stays as it is:

- a source says the same (a record with that ISBN, Wikidata's name, a shop's spelling);
- two writers, blind to each other, wrote the same and the second is sure;
- the first is sure and every word of it is common in the sources' own titles or names. Words from these passes never vouch for each other. Not enough for an English name: there two readings are needed.

A writer's own "sure" is not trusted alone. A name or title with letters of the wrong script is never accepted. Names are kept by spelling, not by person, so they survive joins and splits. What a source or a person states always wins.

### Library titles shown in Bangla

A library romanisation ("Tistāra pāṛe") is converted (`alalc.to_bangla`: তিস্তার পাড়ে) and shown in Bangla when every word of it stands in three or more Bangla titles. Else the Latin title stays: the cataloguer's slip would show (ষাতের for ষাটের). Search finds both.

### Bangla titles for Latin-only Bangla books

Spelled as a Bangla publisher prints it, slips mended. Never translated or invented. English, Sanskrit, Manipuri and Assamese titles and placeholders are marked as not Bangla.

### English titles for Bangla books

The usual spelling of the Bangla title (Pather Panchali, Shesher Kobita), no diacritics, never its meaning. English words as English words (অপারেশন = Operation). For a book from English, its English title.

### Bangla names for Latin-only people

As Bangla books print the name: মোঃ, মোহাম্মদ, চৌধুরী; foreign names as Bangla editions have them (আর. এল. স্টাইন). Organisations and unreadable names get none. When Wikidata names them otherwise, it is a question.

### English spellings for Bangla-only people

The spelling the person is known by (শামসুদ্দীন নওয়াব = Shamsuddin Nawab), else the usual spelling of each word (মোঃ = Md., চৌধুরী = Chowdhury). A pen name stays the pen name.

### Spellings left for review

What the passes cannot settle is kept with every reading (`clean.spelling_unsure`) and becomes an item in the staff queue, the most popular first. Before that, `spelling-review third-export` and `third-load` ask a third blind reader: two of three equal readings are enough. A librarian's pick wins for good.
