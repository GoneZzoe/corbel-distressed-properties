# Project instructions

## Purpose

Corbel Distressed Properties is an independent internship practice project for Corbel, a Canadian real estate platform. The planned pipeline collects permitted public distressed property data, validates it through an ingestion API, stores it in PostgreSQL, and displays manually approved properties on a realtor dashboard.

## Stack and conventions

- Use Node.js 24, pnpm, Next.js App Router, React, strict TypeScript, and Tailwind CSS. Use ESLint for linting, Vitest for tests, and tsx for standalone TypeScript scripts. Use Zod for validation at application boundaries and Cheerio to parse the offline synthetic HTML fixtures.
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

## Engineering decisions

- Resolve ordinary ambiguities with reasonable, reversible decisions. Record significant context, alternatives, tradeoffs, consequences, and review status in `docs/decisions.md`.
- Explain milestone decisions in the completion report. Treat assumptions as provisional until reviewed.
- Escalate genuine blockers, external authorization requirements, and high-impact irreversible decisions.
- Keep tax-sale development offline using synthetic fixtures until automated access and reuse are authorized. Verify the approved source manually before relying on live extraction.

## Communication

Communicate with the project owner in Chinese. Write code, documentation, code comments, and commit messages in English.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
