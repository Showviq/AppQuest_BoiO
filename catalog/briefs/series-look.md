# Trilogies, series, and what a collection holds

A catalog of Bangla books. `cards.txt` in your folder lists writers with their books: `@ Writer`, then a line a book, tab separated:
number · title [original title] · first year held (often a later printing) · `C` = a collection whose contents we do not know yet · {the series it is in already}.

From your own knowledge, for each writer, two questions:
1. **Which books belong together as one story or one named series?** Novels with the same people read in order (প্রথম প্রতিশ্রুতি, সুবর্ণলতা, বকুলকথা), a named trilogy or
   quartet (Ibis Trilogy, Cairo Trilogy), detective or fantasy series. Not: books on one theme, a publisher's series, collected works by volume.
2. **Which whole books does a collection hold?** A book marked `C`, or any title that is several novels in one cover (The Cairo Trilogy, ত্রয়ী উপন্যাস, an omnibus). Only when you know
   ALL it holds and at least one of them is a line here. Not: selected or collected stories and poems, সমগ্র by volume, anthologies.

Write `out.tsv` beside the cards (UTF-8, tab separated, no header):
```
S	name of the series	number=place, number=place, …
H	number of the collection	number | number | title of a book that is not on the list | …
```
- `S`: the name as readers know it: Bangla for a Bangla writer (সত্যবতী ট্রিলজি), English for a foreign writer (Ibis Trilogy), without the writer's name. No made-up names: when the series has no
  usual name, use the name of its main character or first book. `place` is the reading order as published (1, 2, 3; 2.5 for a story between); leave `=place` out for
  the one-volume edition of the series, or when books have no order. At least two books of this list. A missing volume is fine: keep the right numbers.
- A book already in {the same series} needs no line. If {…} holds some of its books, use exactly that name and give only the missing ones, two or more.
- `H`: in the order of the book.
- Only what you are certain of. No line at all is the right answer for most writers.
The last line is `END`.

Read every line yourself: no script, no network, no database, no other file of the project. Report only the counts.
