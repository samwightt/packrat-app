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

- `/` — authenticated library, redirecting to `/signin` when signed out
- `/signup` — email/password registration
- `/signin` — email/password sign-in
