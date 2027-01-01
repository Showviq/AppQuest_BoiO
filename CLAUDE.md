# Boi-O: for AI assistants and new teammates

The home of Bangla books. First come the **catalog** and **reviews and discussion**; marketplace and reading in the app come later.

## Commands

| Task | Command |
|---|---|
| Run the app | `npm run dev` (http://localhost:3000, code 123456) |
| All checks, before calling work done | `npm run check` (`-v` for output) |
| Database | `docker compose -f catalog/docker-compose.yml up -d` (127.0.0.1:5433) |
| Catalog tests | `cd catalog && .venv/Scripts/python -m tests`, side by side; a part: `-m unittest tests.test_text` |
| Where the catalog stands | `cd catalog && .venv/Scripts/python -m boio_catalog.progress all` |

## Read exactly these

Full list: [docs/README.md](docs/README.md). Do not read all of docs/.

| Doing | Read |
|---|---|
| A screen | docs/app/screens.md, docs/app/design.md |
| Status, diary, reviews | docs/app/reading.md, then `npm run rules` |
| A list of readers, reviews, shelves | docs/app/scaling.md, then `npm run scale` |
| A table or migration | db/README.md, docs/app/database.md |
| Limits, reports, privacy | docs/app/safety.md |
| Codes, SMS, charging | docs/app/applink.md |
| Any catalog work | docs/catalog/overview.md, then the one file for the task |
| Go on with the catalog | docs/catalog/work-plan.md |
| A release | docs/operations/release-app.md or release-catalog.md |
| Why it is so | docs/decisions.md |

## Rules

- **The repo is public.** Never commit secrets, `.env*`, `.data/`, `internal/`, server or account details.
- **Applink only on the server** (`src/server/applink/`). HTTP 200 is not success: check `statusCode`.
- **API writes** read the body with `jsonBody()` or `readJson()` (`src/server/http.ts`), or call `crossSiteResponse()`; each checks the session or is in `PUBLIC_WRITES` with its reason.
- **Applied migrations are never edited.** Add a new one.
- **The catalog is corrected, never rebuilt:** `desk apply`, dry run first. Never write to `catalog.*`. When in doubt, two pages rather than a wrong join. One heavy catalog job at a time: memory is tight.
- **What only looks real carries the Demo label** (`DemoBadge`, or `demoPaths` in `src/components/routes.ts`). Never "coming soon".
- **Screens:** few words, icons with labels, Bangla and English for every string (`useT`).
- **Comments say why,** not status. A TODO names what it waits for: `TODO(app DB): …`.
- Better a check in `scripts/guards/` than a comment.

## Working

- One branch a task, small commits. Done means verified: report what the check said; for screens look at the running app.
- Do not commit, push or deploy unless asked.
- Read `internal/active-work.md` first, and delete your line when done.

## Keeping the rules true

- When a rule changes, change it **where it stands**, in the same commit. One fact, one place; no history in documents.
- A new decision goes into docs/decisions.md under "Since the last review", short: what, why, when to look again.
- About every 50 decisions (next: D-178) run the skill `rules-review`.
