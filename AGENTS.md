# Project instructions

## Purpose

Corbel Distressed Properties is an independent internship practice project for Corbel, a Canadian real estate platform. The planned pipeline collects permitted public distressed property data, validates it through an ingestion API, stores it in PostgreSQL, and displays manually approved properties on a realtor dashboard.

## Stack and conventions

- Use Node.js 24, pnpm, Next.js App Router, React, strict TypeScript, and Tailwind CSS. Use ESLint for linting, Vitest for tests, and tsx for standalone TypeScript scripts. Zod is available for validation at application boundaries.
- Place routes in `src/app/`, reusable UI in `src/components/`, shared utilities in `src/lib/`, and server-only logic in `src/server/`. Use `@/*` for imports rooted at `src/`.
- Use Server Components by default. Add Client Components when browser APIs or interactivity require them.
- Put future collection scripts in `scraper/`, migrations in `supabase/migrations/`, and tests in `tests/`. Keep private notes in the ignored `docs/private/` directory. Add modules when a milestone needs them.

## Security and data handling

- Never access Corbel production systems.
- Only scrape permitted public sources. Never fabricate property information or collect personal information.
- Keep `distressed_score` null during the first phase.
- Require human approval before displaying properties.
- Perform all database writes server-side and keep privileged credentials server-side. Never expose them through browser bundles or public environment variables.
- Keep secrets, credentials, internal assignment documents, personal information, real scraped property records, and generated reports out of Git. Use `.env.example` to document configuration without real values.

## Testing and Git workflow

- Run `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build` before committing milestone changes.
- Add focused tests for new behavior and regressions. Use minimal synthetic fixtures that contain no personal information or real property records.
- Use `main` as the default branch. Keep commits focused and write descriptive English commit messages. Commit `pnpm-lock.yaml` with dependency changes.
- Review Git status and the staged diff before committing. Verify the GitHub repository is private before pushing. Never force-push.

## Communication

Communicate with the project owner in Chinese. Write code, documentation, code comments, and commit messages in English.
