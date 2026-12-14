# Krahila Management System — Project Rules

React 19 + Next.js 16 (App Router) + Payload CMS 4 + Supabase PostgreSQL (`@payloadcms/db-postgres`) + Tailwind CSS 4.

## Architecture & Database
- **Database:** Supabase PostgreSQL via `@payloadcms/db-postgres` configured in `src/payload.config.ts` using Payload's `buildConfig()`.
- **Connection string:** Use Supabase **Session pooler** (port `5432`, `*.pooler.supabase.com`) or direct IPv6 connection (`5432`). Do **not** use Transaction pooler (`6543`) because Payload uses DB transactions and prepared statements.
- **Migrations:** Auto-push only in development (`push: process.env.NODE_ENV !== 'production'`). Production uses `pnpm migrate` (`payload migrate`) with committed migrations in `src/backend/migrations/`.
- **RLS Lockdown:** All Payload-managed tables in `public` have Row Level Security enabled with no permissive `anon`/`authenticated` PostgREST policies so public anon keys cannot read or write tables.

## Payload Data Integrity & Auth
- All user-facing Local API calls must set `overrideAccess: false` and pass the authenticated `user`.
- Preserve document ID types generated in `src/payload-types.ts` (never assume numeric IDs).
- Validate and allowlist every submitted field on the server and return structured `{ ok, data | error, fieldErrors? }` responses.
- Protect server-owned fields (`totals`, `tier`, `totalOrders`, `totalSpent`, `orderNumber`, `salesCount`, `joinedAt`, etc.) with field-level `access` rules and enforce invariants at the collection boundary.
- Keep `admins` (CMS admin panel `/admin`) strictly separate from `users` (Krahila owner app login via `app-session` cookie).
- Never call `revalidatePath` inside a Server Action invoked from `useTransition`; return a serializable result and call `router.refresh()` on the client.
- Never log passwords, session tokens, or secret environment variables. Never prefix secrets with `NEXT_PUBLIC_`.

## Project Structure
- `src/frontend/` — Client UI (`App.tsx`, `components/`, `styles/krahila.css`, browser helpers in `lib/`).
- `src/backend/` — Server-only code: Payload `collections/`, Server Actions (`actions/`), query & aggregation layer (`data/`), multi-org sync engine (`sync/`), auth/access/hooks helpers (`lib/`), `migrations/`, and CLI `scripts/` (`seed.ts`, `sync-cli.ts`).
- `src/shared/` — Shared TypeScript types (`types/`) and pure domain/formatting helpers (`krahila-domain.ts`, `format.ts`) used by both frontend and backend.
- `src/app/(frontend)/` — Next.js App Router pages, auth route (`auth/`), sync API routes (`api/sync/`), and report export route (`report-export/`).
- `src/app/(payload)/` — Payload CMS admin panel and API routes (do not manually edit).

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
