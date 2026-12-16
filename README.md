# Packrat

Packrat is a visual home for the links, images, and ideas you want to remember.

This repository contains the application foundation: a SvelteKit app with password
authentication, PostgreSQL migrations, a PGlite-backed test setup, RustFS-compatible
storage helpers, and a PostgreSQL-backed job queue. Feature work starts on top of it.

## Stack

- **App:** SvelteKit 3, Svelte 5, TypeScript
- **Toolchain:** Vite+ for the dev server, build, static checks, tests, and Node/pnpm management
- **Package manager:** pnpm
- **Checks:** `vp check` for formatting, linting, and TypeScript, plus `svelte-check` for Svelte files
- **Unit/component tests:** Vitest and Svelte Testing Library
- **Browser tests:** Playwright
- **Database:** PostgreSQL with Drizzle; PGlite for fast tests
- **Auth:** Better Auth email/password
- **Storage:** RustFS through the official AWS S3 SDK and presigned URLs
- **Jobs:** pg-boss using the same PostgreSQL database
- **CI:** GitHub Actions with `setup-vp`

## Local setup

Install the global Vite+ CLI, then let it provision Node.js and pnpm from `.node-version`
and `package.json`:

```sh
curl -fsSL https://vite.plus | bash
vp install
cp .env.example .env
```

Start PostgreSQL and RustFS, update `.env`, apply the committed migrations, and run the app:

```sh
vp run db:migrate
vp dev
```

The first account can be created at `/signup`. The scaffold routes are:

- `/` — landing page
- `/signup` — email/password registration
- `/signin` — email/password sign-in
- `/app` — authenticated empty library

## Commands

| Command               | Purpose                                                                   |
| --------------------- | ------------------------------------------------------------------------- |
| `vp dev`              | Start the SvelteKit development server                                    |
| `vp check`            | Format, lint, and type-check JavaScript and TypeScript                    |
| `vp run check:svelte` | Run `svelte-check` for `.svelte` templates, types, CSS, and accessibility |
| `vp test`             | Run Vitest projects for client and server tests                           |
| `vp test watch`       | Run Vitest in watch mode                                                  |
| `vp run test:e2e`     | Build and run Playwright tests against the Node server                    |
| `vp build`            | Build the Node server with the SvelteKit adapter                          |
| `vp run start`        | Run the built Node server on `PORT`, loading `.env` when present          |
| `vp run db:generate`  | Generate Drizzle migrations after a schema change                         |
| `vp run db:migrate`   | Apply Drizzle migrations to PostgreSQL                                    |
| `vp run auth:schema`  | Regenerate the Better Auth Drizzle schema                                 |
| `vp run worker`       | Start the pg-boss worker using `.env`                                     |

`vp check` covers script blocks in `.svelte` files, but Oxlint does not yet lint Svelte
templates. Keep `check:svelte` in the `check` script and CI. Oxfmt formats `.svelte` files
because the Svelte option is enabled in `vite.config.ts`.

The Svelte checker uses `tsconfig.svelte-check.json`, which scopes it to `src`. Without that
scope, the current `svelte-check` release hits a TypeScript assertion while loading Vite+ config
types. `vp check` continues to cover the config files.

## Public origin and reverse proxy

Set `ORIGIN` to the exact public URL users visit, including `https://` when a reverse proxy
terminates TLS and forwards HTTP to the Node server. The adapter-node server uses this origin
for URL construction and SvelteKit's same-origin POST check, so changing it to `localhost`
behind a proxy causes valid form submissions to fail with 403.

`vp run start` passes the environment through to the adapter-node server and loads `.env` when it
exists. Production deployments can set `ORIGIN` in the process environment instead. If you
prefer deriving the origin from sanitized proxy headers rather than a fixed origin, adapter-node
also supports `PROTOCOL_HEADER=x-forwarded-proto` and `HOST_HEADER=x-forwarded-host`; only trust
those headers when the proxy overwrites client-supplied values.

Playwright runs the built Node server with the test origin and includes a case for a form POST
forwarded to the app as a public HTTPS origin, plus a negative cross-site POST case. Set
`PUBLIC_ORIGIN` to exercise that case with a specific HTTPS origin, such as a portal URL.

## Server foundation

### Database and auth

`src/lib/server/db/index.ts` creates the production Drizzle client from `DATABASE_URL`.
Auth tables live in `src/lib/server/db/auth.schema.ts` and are re-exported by
`src/lib/server/db/schema.ts`. Committed migrations are in `drizzle/`.

Better Auth is configured in `src/lib/server/auth.ts` with email/password enabled.
`src/hooks.server.ts` mounts the Better Auth handler and populates `event.locals`.
Sign-up, sign-in, sign-out, and the protected `/app` route exercise the foundation.

`src/lib/server/db/pglite.ts` creates an in-memory PGlite database and applies the same
committed migrations. Unit and integration tests use it for fast schema and query checks.
PGlite is single-connection, so keep a real PostgreSQL job for migrations and concurrent
queue behavior. The Playwright job in CI does this.

### Storage

`src/lib/server/storage.ts` configures an S3 client for RustFS with path-style addressing
and presigned PUT/GET URLs. It does not use ACLs or browser POST-form uploads. The unit tests
check URL generation without contacting a live RustFS instance; wire an actual upload flow
and a RustFS integration check when capture work begins.

### Queue

`src/lib/server/queue.ts` owns the pg-boss setup and queue names. The scaffold registers a
`system.check` smoke job. `src/worker.ts` starts the worker and handles graceful shutdown:

```sh
vp run worker
```

Tests run pg-boss against PGlite with the `pglite` backend. PGlite serializes work through
one connection, so these tests prove enqueueing, handler registration, and completion, but
not parallel worker contention, lock waits, or lease recovery. Those belong in a native
PostgreSQL integration suite as queue volume grows.

## CI

`.github/workflows/ci.yml` has two jobs:

- **checks:** installs the locked toolchain with `setup-vp`, runs Vite+ checks, Svelte checks,
  Vitest, and the production build.
- **e2e:** starts the runner's preinstalled PostgreSQL 18, creates the test role and database,
  applies migrations, installs Chromium, builds, and runs Playwright routing, auth, public-origin
  forwarding, and cross-site POST rejection tests.

## Environment

All runtime variables are documented in `.env.example`. Vite+ reads `.node-version` and the
`packageManager` field; mise is not part of this project.
