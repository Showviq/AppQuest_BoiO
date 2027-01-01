# One book or two? (docs/catalog/work-plan.md, doubles)

Each card shows two pages, A and B, of a catalog of Bangla books. Do they stand for **one book** (one work, in any edition, printing, spelling or script)?
What you call ONE **is joined in the catalog**, with its readers' reviews: a wrong joining is worse than a double left standing. Some cards are planted, to
see whether you look.

`cards.txt`: `# number`, then for A and B: title: subtitle [original title] | people (no role = author); below, every edition: title · subtitle · publisher ·
year · edition · pages · ISBN · where the record is from.

Answer **every** card in `out.tsv` beside it (UTF-8, tab separated, no header): `number`, `ONE` / `TWO` / `?`, then the reason in a few words.

- **ONE**: the same text by the same writer. Another publisher, year, cover, a revised edition, "অখণ্ড", the title in Latin letters, a spelling, a series tag: still one.
  Two Bangla translations of one foreign book are ONE (a translation is an edition here).
- **TWO**: different volumes or parts (১ম / ২য় খণ্ড; a volume beside the whole set); different numbers in a series; a novel and its play, comic or children's
  retelling; a school version; a selection beside the complete works; guide books for different classes or years of an exam.
- **Selections** (শ্রেষ্ঠ গল্প, নির্বাচিত কবিতা, গল্পসমগ্র, রচনাবলী): the same words from two publishers are usually two different choices: TWO, unless the
  publisher, the editor, the ISBN or the page count shows it is the same one. The same publisher and about the same size: ONE.
- **Proof in a prayer book, a scripture or a classic** (কোরআন, গীতা, মহাভারত): different translators or commentators are ONE only when the page is for the text itself.
- Page counts far apart (60 and 400) without a reason: TWO or `?`.
- `?` when you cannot tell. Do not guess.

Read every card yourself: no keyword script, no network, no database, no other file of the project. Report only the counts.
