# Reading books from abroad before they are added (CATALOGING.md 4d)

Books by known writers that a Bangla book catalog does not hold yet. Every line is read once, so read it well.

Your folder has `cards.txt`, one block a writer:
- `@ Writer`
- `HELD hN [match] name: …` books we have under a person who MAY be this writer (`id` = certain, `name` = likely, `sound` = often
  somebody else). Bangla title first, then [original or romanised title].
- a line a book (a name after `with` may be a narrator or illustrator), tab separated: number, title, first year Open Library knows (often a reprint's), readers and editions, a publisher, notes
  (`title page:` what the book itself says about who made it, `SAME TITLE HELD`, `ISBN HELD ON`, series, subtitle).
  `AUDIO ONLY` = Open Library lists recordings only: keep it when you know the printed book, else `X notbook` (a cassette or CD course).

For EVERY line, from your own knowledge:
1. **Held already?** Compare by meaning, by sound and by other titles of the same book (UK/US, before and after a reissue).
2. **One separate, real book?** Fine: novels, plays, non-fiction, children's and picture books, a novella sold alone, a complete graphic
   novel, the writer's own first collection of stories, essays or poems, a novel set in a film's or game's world. Not fine: box sets,
   omnibuses (two or more novels in one), later selections; a single short story, poem or article; study guides, workbooks, course books,
   manuals and handbooks for a trade; adaptations, abridged or retold editions; an anthology of many writers; a series name that is no
   book; magazines, journals, colouring, sticker and game guide books; explicit pornography.
3. **Who wrote it?** Everyone the cover credits as an author, also "with …". Open Library often gives the lead writer only: look hardest at
   business, self-help, health, memoirs of famous people, series by two writers. Not illustrators, translators, editors, foreword
   writers or uncredited ghostwriters. A pen name or house name as printed on the cover is right.
4. **Its usual English title** (not a foreign one, not a series name, no edition words), **the language it was first written in**.

Write `out.tsv` beside your cards (UTF-8, tab separated, no header), ONLY the exceptions, one line each; a number may have several:
```
n	S	the held title                 surely the same as that held book
n	M	the held title                 perhaps the same
n	X	kind	why                    omnibus, selection, short, guide, textbook, manual, adaptation, anthology, magazine, porn, otherauthor, series, notbook
n	D	number                         the same book as another line; keep that one
n	T	the right title
n	A	the writer's right name        wrong, not in Latin letters, not the usual spelling, or with a title stuck on (Ph.D.)
n	CO	missing co-writers             usual spelling, separated by "; "
n	L	code	original title         first written in another language (ISO 639-1; grc for ancient Greek); the title only if you are sure
n	Y	year                           the shown year is more than one year from the first publication ("-" when you only know it is wrong)
n	N	who                            the writer is a namesake of a better known writer (the playwright William Gibson)
n	U	why                            you do not know this book, or cannot tell whether it is a separate book
@	writer	hN	who that is            those HELD books are somebody else's (match name or sound, only when sure)
```
The number is the first column of the line, never its position in the file. No line for a number means: you know the book, and all of it
is right. **Say U rather than let a book pass that you do not know**: a book by a famous writer whose title means nothing to you is a U.
A year that merely looks late needs no Y when none is shown.

Read every line yourself: no keyword script, no network, no database. Write no other file. If writing there is refused, write to the same
path inside your worktree and say so. Report only the counts per code.
