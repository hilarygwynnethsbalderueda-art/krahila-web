# Deploying to Vercel

## Connect the repository

Import this repository into Vercel and use the repository root as the project
root. `vercel.json` selects the Next.js framework and uses the existing pnpm
lockfile and `pnpm build` script.

## Configure environment variables

In the Vercel project settings, add the production values from `.env.example`.
At minimum, configure:

- `DATABASE_URL`: Supabase PostgreSQL **Session Pooler** URL on port `5432`.
  Do not use the Transaction Pooler on port `6543`.
- `PAYLOAD_SECRET`: a unique, random secret; do not use the development
  placeholder in `src/payload.config.ts`.
- `NEXT_PUBLIC_SITE_URL`: the canonical production URL, including `https://`.

Configure other variables from `.env.example` only when using the corresponding
features. Keep service-role keys, database URLs, sync secrets, and S3 credentials
server-side; never add secrets with a `NEXT_PUBLIC_` prefix. Add environment
variables for Preview and Development only if those environments have their own
database and credentials.

## Prepare the production database

Before the first deployment, ensure the production Supabase database is
available and run the committed Payload migrations once against it:

```sh
pnpm install --frozen-lockfile
pnpm migrate
```

Run this from a trusted environment with `DATABASE_URL` set to the production
Session Pooler URL. Review and back up the database before applying migrations.
Do not run migrations as part of every preview build.

## Deploy and verify

Deploy from Vercel after setting the production environment variables. Check
the deployment build logs, open the application, and verify the Payload admin
at `/admin`. Follow the RLS and organization-sync setup instructions in
`AGENTS.md` and `.env.example` if those features are enabled.
