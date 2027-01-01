# Boi-O

The home of Bangla books: find any book, rate and review it, and talk about it with other readers.
Next.js and PostgreSQL; a Python pipeline keeps the book catalog. Sign-up by phone code and subscription run on Applink.

## Run it

Node 20 or later, and Docker.

```bash
npm install
cp .env.example .env.local                               # then set SESSION_SECRET and PHONE_HASH_KEY (the command is in the file)
docker compose -f catalog/docker-compose.yml up -d       # PostgreSQL on 127.0.0.1:5433
npm run db:migrate                                       # the app's tables
npm run dev                                              # http://localhost:3000
```

Codes come from a mock: any number starting with 014 or 019, code **123456**. The catalog starts empty: [catalog/README.md](catalog/README.md).

`npm run check` runs every check. `npm run db:seed-demo` adds demo readers.

## Where things are

| | |
|---|---|
| `src/app/` | pages and API routes |
| `src/components/` | the interface |
| `src/server/` | server only: accounts, Applink, catalog and reader queries |
| `src/lib/` | shared rules and limits |
| `db/` | the app's migrations |
| `catalog/` | the book catalog |
| `docs/` | **[start here](docs/README.md)**: what to read for which task |

## Disclosure

Built during AppQuest 2.0 with help from AI tools (Claude Code). Open source: Next.js, React, Tailwind CSS, lucide-react and others in `package.json`.
Book data comes from public sources ([docs/catalog/sources.md](docs/catalog/sources.md)); covers are small copies shown to find a book, and a rights holder can have one removed.
