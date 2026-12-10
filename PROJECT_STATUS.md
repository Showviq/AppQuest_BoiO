# Project Status

_Updated: 2026-11-30_

| Area | Status |
|---|---|
| Docs & decisions | ✅ |
| App skeleton (Next.js 15, design system, light/dark) | ✅ |
| **Applink OTP sign-up** | ✅ local mock and real Applink |
| Login / logout / session | ✅ |
| Home, Discover, Library, Community, Profile, Book, Boi Mela | 🎨 UI mockups (demo data, localStorage) |
| Subscription: notifications, status lookup | ✅ real Applink |
| SMS (opt-in offers), CaaS | ⬜ receive URLs set in portal, no code |
| ~~USSD~~ | Not available (D-022) |
| Database (PostgreSQL) | 🟨 catalog live; app schema designed ([plan](docs/08-data-architecture.md), D-024), users still in a JSON file |
| Deploy | ✅ minimal, AWS fixed IP (D-014) |

## Tests run (manual, 2026-11-26)
`npm run build` and `tsc` pass. API checks against the mock:
- Non-Banglalink number → rejected · missing consent → rejected
- Request → wrong code (E1850) → correct code → user created, session set
- Reused flow → "expired" · 4th request in 15 min → 429
- Mock rejects wrong credentials (E1313)
- Profile save, `/me`, login wrong/right password
- All pages return 200; unknown book → 404
- Browser: join flow end to end; book page and home render in dark theme

No automated test suite yet.

## Known limitations
- Users stored in `.data/users.json`; OTP flows in memory (single process only).
- Library, ratings, likes, communities are per-browser (localStorage).
- Pro and tips are visible but disabled ("Coming soon").
- Boi Mela stall numbers are illustrative demo data.

## Dependencies
- Applink, through the fixed-IP server.
- Decision on the Applink app's subscription charge (D-004 / D-009).
