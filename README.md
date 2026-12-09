# Corbel Distressed Properties

An independent internship practice project for Corbel, a Canadian real estate platform. The long-term goal is to collect permitted public distressed property data, validate and store it, and display manually approved properties for realtors.

## Local setup

Use Node.js 24 and pnpm 12.28.0. Milestone 1 requires no environment variables or database.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open http://localhost:3000.

## Checks

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

Use `pnpm test:watch` to re-run tests as files change. Use `pnpm start` after `pnpm build` to serve the production build locally.

## Project layout

| Path | Purpose |
| --- | --- |
| `src/app/` | App Router pages and styles |
| `tests/` | Vitest smoke test and future tests |
| `src/components/` | Planned shared UI |
| `src/lib/` | Planned shared utilities |
| `src/server/` | Planned server-only modules |
| `scraper/` | Planned scripts for permitted sources |
| `supabase/migrations/` | Planned PostgreSQL migrations |
| `docs/private/` | Ignored local notes |

See [PROJECT.md](PROJECT.md) for milestones and pending decisions and [AGENTS.md](AGENTS.md) for project conventions and data-handling requirements.
