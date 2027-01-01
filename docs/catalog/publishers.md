# Publishers

For anybody who joins publishers, mends a publisher's name, or touches who published an edition. Code: `catalog/boio_catalog/publishers.py`, cases in `catalog/tests/test_publishers.py`.
How a correction is made: [overview](overview.md).

## Publishers

**One house when the names are alike and a second thing says so:**

| Second thing | Holds when |
|---|---|
| The same registrant block | every ISBN of the smaller one that lies in an owned block lies in the other's |
| A shared book by the same author | names in two scripts, or both only Latin; one candidate |
| Two shared authors | only across scripts |
| A shared person or book | for a house with one or two editions, when exactly one bigger house fits |
| Two shared ISBNs | yes; one shared ISBN only when the names are alike |

- **Names alike:** the same words in either script (Bidyaprakash = Bidya Prakash), or the same sound and nearly the same letters after the business words are taken off, with as many words. One letter apart is not alike (অনঘ, Agamee).
- **Business words must be of one family:** প্রকাশনী and Publications agree; Book House, Library, Press, Books and সংস্থা are each their own (Bantam Press is not Bantam Books).
- **Never joined:** two countries (অক্ষর প্রকাশনী and অক্ষর প্রকাশনী (ভারত)). Two Bangla names without a shared block: সময় প্রকাশন and সময় প্রকাশনী can be two firms, so that is a question.
- A shop's attribution is weak: one wrong ISBN once swallowed whole imprints.
- "s.n.", "unknown" and Amazon seller names are no publishers.

**Printers** (মুদ্রণ, প্রিন্টার্স, Printers, with no publishing word) get the kind `printer`, are never listed and never joined by name. A government press is not one. Bookshops are publishers.

### Registrant blocks

A block is the longest ISBN prefix with three or more registry ISBNs, four in five of one house (`RegistrantBlocks`). It is never shorter than the agency's ranges for 978-984 allow (00–39: 2 digits, 400–799: 3, 8000–8999: 4, 90000–99999: 5).

**Nothing can be read from 978-984-34 to 978-984-37**: the agency gives those one by one, to anybody who applies. A house taken out of an author credit does not count for a block either.
Without these two rules one submitter became the publisher of hundreds of books.

### Names into fields

The source's text is kept. The shown name drops:

- **a distributor** ("… : paribeśaka De Buka Sṭora", পরিবেশক), only at the start or after a separator: "CBS Publishers and Distributors" is a name. A distributor alone names no publisher;
- **a country** ((ভারত), (UK)) and **a city** ((চট্টগ্রাম)). Any other bracket stays: "(ফকিরাপুল)" and "(মুগদা)" tell two houses apart.

Shown: the most used Bangla spelling; in English the registry's, then a shop's, then a plain Open Library one, library spelling last. A house that publishes in English shows its English name.

### Country, city, kind

- **Country:** the tag on most records; else in the registry = Bangladesh; else the shop's country and the library's place agree; else the ISBN prefix; else unknown. Rokomari's "Abroad" says nothing.
- **Kind,** in this order: `printer`; `self_published` (half its editions); `institution` (ministry, university, foundation …; an academy only when it is a public body); `academic` (half study books); `foreign`; `trade`; `unknown`.
- Why a country or kind was chosen is kept in `evidence`, for us, never shown.

### Self-published

A publisher field that holds a credited person's name gets a status; nothing is rewritten in silence:

| Status | When | Shown |
|---|---|---|
| `confirmed_self` | the registry says so, or the ISBN is in the author's own block | "Self-published" |
| `likely_self` | two sources agree, or a 978-984 ISBN outside any house's block | "Self-published" |
| `unknown_self` | one source, nothing to check it by | the name, no label |
| `suspect_source_error` | the registry, the block or another source names a house | that house |
| `inferred_from_isbn_block` | nobody names a publisher, the block does | the block's house |
| `distributor_only` | only a distributor was named | nothing |

- An organisation that publishes its own report is not self-published, and a printer is never a person.
- A registry record without a publisher says nothing: nearly all of them have a house.
- A person's `publisher_id` or `publisher_status` wins.

### Where a publisher shows

- `listed`: five or more listed books, or claimed. In the directory and Discover.
- `unlisted`: its page and search.
- `hidden`: no page. An imprint from abroad with no listed book, or one with no edition left. Its name stands unlinked on book pages.

`publishers-export` writes the list of Bangladeshi houses to approach, by how many popular books they have.
