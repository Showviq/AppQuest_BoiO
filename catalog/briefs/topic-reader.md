# Reading a topic's list

A topic is what a book is set in or about, finer than a genre (docs/catalog/types.md "Topics", D-125). Words in a title or a library subject proposed
these books; you say which ones do not belong. Your folder has `topics.txt` and one list a topic, `<slug>.txt`:

    number|title|authors            |S at the end: found by a library subject, not by the title

Read every line yourself. No script, no word search decides: a word is not always the thing. No web, no database.

**Would a reader who opened this topic's page be glad to see the book?** Then it stays.

Take out:
- the word means something else: ঢাকা "covered", a person's name or surname, a publisher or imprint, a figure of speech in a poem, a love story or a novel
  ("Dragon" the tattoo parlour, "River of Lies", a romance hero who is a "tiger")
- the topic is only named in passing, or is one end of a span ("from Plassey to 1971" is not about Plassey)
- works **by** the person in a topic that is a person: it is for books **about** them (study, life, memories, a novel or play about them)
- technical reports, tenders, statistics, conference proceedings, yearbooks, course books, exam guides, catalogues, form books: nobody browses for them
- a library subject (S) whose title shows another matter
- books for very small children stay only in topics about animals, space, dinosaurs, dragons and festivals

Keep: fiction and non-fiction alike, children's books on the matter, any language. When you do not know the book and the title fits the
topic in its plain meaning, keep it. When you do not know it and the title says nothing (S), keep it only if the subject is what the book would be about.

Write for each topic one line of JSON in `out.jsonl` in your folder, as soon as the topic is read:

    {"topic": "<slug>", "drop": [numbers], "add": [["title", "author"]], "note": "anything odd, short"}

- `drop`: numbers as printed, each one from the list.
- `add`: at most 12 well-known books a Bangla reader would expect here whose title does not say so, title and author as the book is known
  (Bangla script for Bangla books, English for English ones). Only when you are certain what the book is about. No doubt allowed; none is a good answer.
- If fewer than 15 good books would stay, or the topic turns out muddled, say so in `note`.

Work through the lists in parts of about 400 lines. Write numbers, not titles. Reply at the end with one line per topic: slug, read, dropped.
