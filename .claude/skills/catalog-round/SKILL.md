---
name: catalog-round
description: Do the next piece of the Boi-O catalog plan (questions, known faults, new books, covers, author checking), in priority order, without repeating earlier work, ending with updated state notes. Use when the user says "/catalog-round [size]", "continue the catalog", "next round", or asks to go on reading, verifying or importing books.
argument-hint: "[books, default 500] [optional lane: questions|faults|read|import|covers|unsure|authors]"
---

# One round of the catalog plan

Read `docs/catalog/work-plan.md` first, every time, and follow "A session". Then `docs/catalog/overview.md` and the one file of your job (`docs/README.md`).

- Default: the first lanes that have something in them, 500 books together, covers in the background. A lane given by the user replaces that.
  **Checking whole authors and an import are started only when the user names them**: each costs millions of tokens.
- Never two rounds at once: `ref.work_claim` and `internal/active-work.md` say what is in hand.
- Readers are agents with a brief and one folder each; give wide readers the cheaper model.
- Corrections go through `desk apply`, dry run first.
- Local catalog only. No push, merge, snapshot or deploy.
- End with `progress all --write`, the journal, `internal/active-work.md`, a commit, and one short note: read, corrected, left. No dates.
