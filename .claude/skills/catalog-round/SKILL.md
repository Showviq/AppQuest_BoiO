---
name: catalog-round
description: Do the next piece of the Boi-O catalog plan (import, reading and verifying books, covers), in priority order, without repeating earlier work, ending with updated state notes. Use when the user says "/catalog-round [size]", "continue the catalog", "next round", or asks to go on reading, verifying or importing books.
argument-hint: "[books to read, default 2500] [optional lane: wide|second|deep|covers|import]"
---

# One round of the catalog plan

Read `catalog/WORKPLAN.md` first, every time, and follow "A session". `catalog/CATALOGING.md` has the details of each job.

- Default: 2,500 books of wide reading in 4 parts, covers in the background, then the second look at earlier flags. A lane given by the user
  replaces that. **A deep round or an import is started only when the user names it**: each costs millions of tokens.
- Never two rounds or two builds at once: `ref.work_claim` and `internal/active-work.md` say what is in hand.
- Readers are agents with a brief and one folder each; give wide readers the cheaper model.
- Local catalog only. No push, merge, snapshot or deploy.
- End with `progress --write`, the journal, `internal/active-work.md`, a commit, and one short note: read, flagged, corrected, and what is left. No dates.
