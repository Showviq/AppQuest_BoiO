# Boi-O: notes for AI assistants and new teammates

Boi-O is the home of Bangla books. Four layers (D-035): **catalog** and **review + discussion** come first;
marketplace and in-app reading come later. Start with [docs/00-product-brief.md](docs/00-product-brief.md)
and the decision log [docs/01-decisions.md](docs/01-decisions.md) (newest first).

## Commands
| Task | Command |
|---|---|
| Run the app | `npm run dev` (http://localhost:3000; OTP mock code 123456) |
| All checks (run before calling work done) | `npm run check` = typecheck + lint (0 warnings) + guard scripts; a git hook runs guard + typecheck before each commit |
| Catalog database | `docker compose -f catalog/docker-compose.yml up -d` (Postgres 17 on 127.0.0.1:5433) |
| Catalog tests | `cd catalog && .venv/Scripts/python -m unittest discover -s tests` |

## Where things live
| Path | What |
|---|---|
| `src/app/` | Pages (`(app)`, `(auth)`) and API routes (`api/`) |
| `src/components/` | UI; shared primitives in `ui.tsx`, route map in `routes.ts` |
| `src/server/` | Server-only code: auth, Applink client, catalog queries, `http.ts` (request checks) |
| `src/lib/` | Shared logic and limits; `mock/` holds sample data for Demo pages |
| `catalog/` | Python pipeline that builds the book catalog; its rules: `catalog/RULES.md` |
| `db/` | App database schema (draft) and migrations |
| `docs/` | Product, decisions, architecture, data, deploy; index: `docs/README.md` |
| `scripts/guards/` | Project rules checked by script (`npm run guard`) |

## Rules
- The repo is public. Never commit secrets, `.env*`, `.data/`, `internal/`, server or account details.
- Applink credentials and calls are server-side only (`src/server/applink/`). HTTP 200 is not success: check `statusCode`.
- API routes that change data read bodies with `jsonBody()` / `readJson()` from `src/server/http.ts`
  (same-origin check and size limit); bodiless writes call `crossSiteResponse()`. Every write checks the session
  or is listed in `PUBLIC_WRITES` (scripts/guards/run.mjs) with the reason.
- Comments say why, not status: a TODO names what it waits for (`TODO(app DB): …`). Status lives in checks,
  `routes.ts` (Demo pages) and the decision log, not in comments.
- Pages or controls that are only a UI carry the shared Demo label (`DemoBadge`, or the route list in
  `src/components/routes.ts`). Never "coming soon".
- UI: minimal text, labels and icons over sentences, accordions and sheets for secondary things, Bangla and English
  for every string (`useT`).
- Adding, checking or enriching books: read `catalog/CATALOGING.md` first (the whole process); what comes next: `catalog/WORKPLAN.md`; where it stands: `cd catalog && python -m boio_catalog.progress all`. Catalog changes follow `catalog/RULES.md` (precision over recall). One catalog build at a time: the PC is RAM-tight.
- A new or changed list of readers, reviews or shelves: `docs/15-scaling.md` "Before you add a list", then `npm run scale`.
- Log product and architecture decisions in `docs/01-decisions.md`. Prefer a check in `scripts/guards/` over a comment.

## Working
- One branch per task; small commits; `npm run check` green before asking for review.
- Done means verified: report the check output, and for screens look at the running app.
- Do not commit, push or deploy unless asked.
