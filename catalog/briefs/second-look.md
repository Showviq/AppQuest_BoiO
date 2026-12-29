# The second look: does the flag hold? (WORKPLAN.md)

Another reader went through a catalog of Bangla books and flagged these entries. You decide. What you confirm **is changed in the catalog**, so
be sure: a wrong correction is worse than a fault left standing. Some flags are made up, to see whether you look: a flag proves nothing.

`cards.txt`, a line a book, tab separated: number · title [original title] · people (no role = author) · publishers and years · where the record comes
from · the flag(s): W not this writer's, R role, T title, X not a book for us, D double, F foreign original missing, O original title or language, Y first year, U doubt. After → stands what an earlier reader proposed: only a proposal.

Answer **every line** that has a flag, in `out.tsv` beside the cards (UTF-8, tab separated, no header). One or more lines a number:
```
n	NO		the entry is right, or the flag proves nothing
n	T	the whole title as it should stand
n	D	number	one book with that line (say it once, on either line). Not: volumes, a selection beside the whole, a play beside the novel
n	DROP	name as shown	this person did not make this book in any role
n	ROLE	name as shown	from	to	author, translator or editor (three fields: the name, the old role, the right role)
n	ADD	name	role	who is missing, in Bangla letters as Bangla books print the name; only when you are certain
n	N	label	the book is by ANOTHER person of the same name: one short English word for that person (poet, physicist, islamic). The same label for all their books. The people of the page are the ones most books
			belong to: give the label to the OTHERS, never to them
n	O	original title	language code	the original of a translation, when you are certain (Life of Pi	en)
n	X	guide	exam guide, solved papers, job test book; or `textbook` for a school or college textbook. Language courses, manuals and children's primers stay.
			`form` for what nobody reads as a book: blank registers, notebooks, calendars, forms, single issues of a magazine or a monthly bulletin, annual reports, and colouring books (a primer to read and colour in, handwriting and drawing books stay)
n	Y	1974	the year this book first came out in its first language, when you are certain; `n	Y	-` when the year shown is a reprint's or a translation's and you do not know the first
n	P	why	something is wrong, but you cannot say what is right
```
- Bangla spelling: correct only a plain typing slip (বুষ্টির → বৃষ্টির). Old spellings, dialect, a poet's coinage and a publisher's own transliteration of a
  foreign name stay. Take off: the title repeated in Latin letters in brackets, the author's name after a dash, sales words. A series name with a number stays: the place in the series is read from it.
- W: a name on two kinds of books is not yet two people. `N` only when period, subject or place cannot be one life; else `P`.
- A wrong name whose right owner you know: `DROP` the one and `ADD` the other.
- When you only suspect: `P`. When the first reader merely did not know the book: `NO`.

Read every line yourself: no keyword script, no network, no database, no other file of the project. Report only the counts per code.
