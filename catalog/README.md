# The book catalog

Python tools that keep Boi-O's own catalog of Bangla books. How it works, and what may be changed how: **[docs/catalog/overview.md](../docs/catalog/overview.md)**. What to read for which task: [docs/README.md](../docs/README.md).

```bash
docker compose -f catalog/docker-compose.yml up -d     # PostgreSQL 17 on 127.0.0.1:5433
cd catalog
python -m venv .venv && .venv/Scripts/pip install -r requirements.txt
.venv/Scripts/python -m boio_catalog migrate           # local database only, never the live one
.venv/Scripts/python -m unittest discover -s tests     # BOIO_LIVE=1 also asks Open Library
.venv/Scripts/python -m boio_catalog.progress all      # where it stands
```

| Here | What |
|---|---|
| `boio_catalog/` | the tools; `python -m boio_catalog --help` |
| `briefs/` | instructions for agents that read books |
| `sql/`, `sql/core/` | the tables |
| `close_session.sh` | the end of every session that changed something |

Downloads live in `.data/catalog/`, outside git. Never commit source data. In a worktree use the main checkout's `.venv` and `.data`.
A catalog from nothing starts with the sources ([docs/catalog/sources.md](../docs/catalog/sources.md)); normally you get a dump of the database from a teammate.
