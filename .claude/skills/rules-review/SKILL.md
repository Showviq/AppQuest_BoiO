---
name: rules-review
description: Check all decisions, documents, briefs and skills of Boi-O against the code, merge or retire what no longer holds, and clean the work notes. Use when the user says "/rules-review", "review the decisions", "clean up the rules", or when about 50 decisions were added since the last review (the next number is in CLAUDE.md).
argument-hint: "[optional: one area, e.g. catalog | app | operations]"
---

# Review of the rules

When: about every 50 decisions, or when two documents contradict each other. Not during a catalog round or a release. One branch, one writer for the documents.
The aim: fewer rules, each true, each in one place. Rules are for their time: one whose reason is gone is changed or retired.

## Steps

1. **Look at the state.** `npm run guard`, `docs/decisions.md` ("Since the last review" and every "Review when"), `internal/active-work.md`.
2. **Read code, not memory.** For each decision and each rule in `docs/`, `CLAUDE.md`, `catalog/briefs/` and the skills: find the place that does it, and note `file:line`. Three outcomes: holds; the code does something else; nothing does it.
3. **When they differ,** find out which one is meant: the newer decision, the code's comment, git. Clear: correct the document, or write down the bug. Not clear: a question for the owner.
4. **Merge and retire.** New decisions go into the entry they belong to; a new entry only for a new subject. An entry says what, why, and when to look again. What is done for good, or has no reason any more, goes.
5. **Update the index** of old numbers in `docs/decisions.md`, so that every number in code and migrations still leads somewhere. Empty "Since the last review". Set the next number in `CLAUDE.md`.
6. **Look for contradictions:** the same fact in two places (keep one, link), numbers that live in code, names of commands and tables, texts about things that were removed.
7. **Clean the notes:** in `internal/active-work.md` only what is unfinished, the rest to `internal/archive/`; correct or remove memory notes that are no longer true.
8. **Run** `npm run check`. Then let somebody who did not write it read ten changed rules against the code.
9. **Report,** short: what changed in meaning, what was retired, questions, bugs found.

## Not without asking the owner

- Delete or soften a rule about **law, privacy or money**: consent, charges, SMS, covers and texts of others, living people, sacred texts, who sees what.
- Change how the app behaves, or what the catalog lists, because a document says so.
- Edit an applied migration. Write to a database. Release.
- Publish something that stands in `internal/`.
