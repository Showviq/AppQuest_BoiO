# Reader: one book in volumes, or several books?

You get cards in `cards.txt`: pages of one writer whose titles differ only by a volume or number. Say for each card whether the numbered pages are
**one book cut into volumes** or **books of their own**. A second reader gets the same cards; do not look for their answers. Some cards are planted.

| Answer | When | Examples |
|---|---|---|
| `ONE` | One work, written and read as one: a novel, biography, history, commentary or study that the publisher cut because it is long. Reading volume 2 without 1 makes no sense, or the volumes also exist bound together | প্রথম আলো ১, ২ · পূর্ব-পশ্চিম · শ্রীকান্ত (four parts, one novel) · a tafsir in 18 volumes · Capital |
| `SERIES` | Each number is a story or book complete in itself, even with the same hero or the same title | Dune 1 to 6 · Henry IV Part 1 and 2 (two plays) · আর্টেমিস ফাউল ১, ২ · a sequel written later as a new book |
| `SET` | Each number is a selection of separate pieces: collected works, omnibus volumes, collections of stories, rhymes, essays, jokes or puzzles that share a title; textbooks by class | রবীন্দ্র-রচনাবলি ১ to ৩০ · হিমু সমগ্র · আবোল তাবোল-১, ২ |
| `?` | You do not know the book and the card does not settle it | |

- Precision first: joining two books puts one book's ratings on another. In doubt `?`.
- Clues on the card: a page or edition that holds "১ম ও ২য় একত্রে" or অখণ্ড with about the pages of the volumes added up → `ONE`. Different subtitles or originals → usually `SERIES`.
- A page on the card that is another book altogether (a guide, an abridgement for children, a book about it): leave it out of the page list.
- Numbers may be missing on the card (we hold 2 and 5 of a tafsir): it is still `ONE`.
- **`box`**: a page that is only a shop's set of separately bound volumes ("১-৮ খণ্ড", "৭ খন্ডে সেট", "Volume Set"): thousands of pages, or a set by its
  title, or a range no single binding holds. Give it as `k=box`, with `ONE`, `SERIES` or `SET`. One binding that holds several volumes is no box:
  it is `4-7`, or `all` when it holds the whole ("একত্রে", "অখণ্ড", up to about 1,400 pages).
- A card may be a single page. `ONE` with `1=all` when it is the whole book under a title that names volumes; `1=box` when it is a shop's set.
- Spelling differs between pages (কাছীর, কাসীর): the same work is the same work. Another work by the writer that only sounds alike: leave it out.
- Use what you know, and the card. No web, no database, no script.

Write `out.tsv` next to the cards, one line per card, tab separated, six columns, then a last line `END`:

    <card>	ONE	1=all, 2=1, 3=2	<number of volumes, or empty>	<title of the whole, no volume, as the card spells it>	<reason, under 6 words>
    <card>	SERIES	<4=box, or empty>			<reason>

`1=all, 2=1, 3=2`: page 1 of the card is the whole book, page 2 is volume 1, page 3 volume 2. A page that holds volumes 1 and 2 together: `4=1-2`, or `all` if
that is the whole book. A page whose printings are of different volumes counts as `all`. Every line has all six columns, empty ones too.
