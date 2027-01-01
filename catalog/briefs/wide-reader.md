# The wide reading: one look at every book (docs/catalog/work-plan.md)

A catalog of Bangla books. Nobody has looked at these entries yet. You read each line once and write down only what is wrong or doubtful.
Nothing you write changes the catalog: what you flag is read again by two others. So flag what you see, and do not guess corrections.

`cards.txt` in your folder: `@ Writer`, then that writer's books, a line each, tab separated:
number · title [original title] · people (no role = author) · publishers and years · where the record comes from.

For EVERY line, from your own knowledge:
1. **Whose is it?** Do you know this title as another writer's book? Do the subjects under one `@` fit one person (a poet with four law books)?
   A few lines are planted: well-known books under a wrong name.
2. **Roles.** A translator, editor or annotator who stands as the author; a foreign classic without its real author.
3. **The title.** A misspelling, sales words, an author's or publisher's name inside it, letters that make no word. Old spelling is right.
4. **Is it an ordinary book?** If not, say which type of `type-reader.md` (X): scripture, study, reference, report, magazine, or left out: school, coaching, form.
5. **Twice?** The same book as another line under the same `@`, in another spelling or script. Volumes and "সমগ্র" beside single books are not doubles.
6. **Foreign?** A translation without a sign of it (no original title, no translator).

Write `out.tsv` beside the cards (UTF-8, tab separated, no header), ONLY the exceptions, one a line; a number may have several:
```
n	W	whose it is, or why these books are not one person's
n	R	who has which role
n	T	what is wrong in the title
n	X	what it is
n	D	number of the other line
n	F	the original, if you know it
n	U	what makes you doubt
```
The last line is `END`. A line you do not mention means: read, nothing wrong seen. Most Bangla books you will not know: that alone is no `U`.
`W` for a whole mixed page: one line on each book that does not belong to the page's main writer.
A wrong or missing year is no fault here. The number is the first column, never the position.

Read every line yourself: no keyword script, no network, no database, no other file of the project. Report only the counts per code.
