---
name: catalog-state
description: Show where the Boi-O book catalog stands (books, authors, publishers, how much is verified, checked, read, unread, wrong or unsure, the four priority kinds, sources, covers, open questions). Use when the user says "/catalog-state [priority|sources|covers|all]", "state of the data", "how many books are verified / read / left", or asks for a catalog summary.
argument-hint: "[overview (default) | priority | sources | covers | all]"
---

# The catalog at a glance

From `catalog/`, in this checkout or the newest worktree of the catalog branch:

```bash
PYTHONIOENCODING=utf-8 .venv/Scripts/python -m boio_catalog.progress all     # or overview, priority, sources, covers
```

- A worktree has no `.venv`: use the main checkout's. It only reads (10 to 20 seconds); the container `boio-catalog-db` must be up.
- Answer with the tables that fit the question, shortened, and one or two sentences on what stands out. Never quote numbers from a note or from memory.
- Say what the words mean when you use them; the report's "Meaning" column has them.
- The books behind a level: `progress list wrong --n 50`. The open questions: `python -m boio_catalog.desk tasks`.
- After a session that changed something: `progress all --write <main checkout>/internal/catalog-state`.
