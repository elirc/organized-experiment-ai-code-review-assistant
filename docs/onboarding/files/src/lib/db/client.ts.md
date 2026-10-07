# src/lib/db/client.ts.md

## What This File Is For
This file creates and exposes the shared Drizzle database client.

It is a **runtime infrastructure entrypoint**, used by almost every server route and service that reads/writes Postgres.

## Why This File Matters
It centralizes DB bootstrapping and prevents every route from creating new pools in development.

Any database issue in the app usually traces back to this file (connection string, env var, runtime behavior).

## Key Exports / Main Units
- `db`
  - singleton-like Drizzle instance bound to a Postgres `Pool`.
- `Pool` setup with `process.env.DATABASE_URL`.
- `globalThis.__db`
  - development cache to reuse DB instance across HMR reloads.

## How It Works
- The file validates `DATABASE_URL` is present at import time and throws if missing.
- It creates one `pg.Pool` from that DSN.
- It calls `drizzle(pool, { schema })` to create the query client.
- In non-production, it writes this client to `globalThis.__db`.
- Subsequent evaluations in the same process reuse the cached Drizzle client.

Caveat: the `new Pool(...)` call (lines 14-16) runs before the cache check on line 18, so every module evaluation (for example each dev hot reload) still creates a new pool; only the Drizzle wrapper is reused, and the new pool is never used or closed.

## How It Connects To Other Files
- Imported by almost every API route (`app/api/...`) and core service (`lib/review/...`).
- `src/lib/db/schema.ts` provides the schema metadata imported here.
- External scripts and migrations are expected to use the same schema via `drizzle.config.ts`.

## Important Design Choices
- Throwing if `DATABASE_URL` is missing provides a loud startup failure.
- Global cache reuses the Drizzle client during hot reload (but not the pool - see above).
- Keeps this module environment-agnostic and lightweight.

Tradeoffs:
- No explicit connection shutdown hook is present; lifecycle is delegated to process.
- Error messages reveal only generic configuration issues.

## Things A Junior Dev Should Notice
- This file executes at module import, so missing env vars fail early even before route handlers run.
- Node-specific database client means API routes that use this file must run in Node (not Edge).
- Reusing global instance in dev is deliberate, but in production each process should still be isolated.

## Code Review Lens
- Correctness risks:
  - Is a malformed connection string still possible despite the presence check?
  - Is the schema import aligned with migration files?
- Maintainability concerns:
  - Hidden global singleton can complicate tests that expect isolated DB state.
- Missing validation:
  - No explicit TLS/retry/timeout options configured; operational defaults apply.
- Testability:
  - For tests, this module may need explicit mocking/injection because it is singleton-like.

## Common Change Scenarios
1. Add connection pooling settings.
  - Inspect env docs, pooling defaults, and deploy platform connection limits.
2. Add observability around connect failures.
  - Add safe startup logging and maybe retry strategy.
3. Move to read replica / write pool separation.
  - Requires broader query-layer updates and is beyond one-file change.
4. Enable stricter SSL configuration.
  - Coordinate with local dev, staging, production DB certificates.

## Suggested Exercises
- Explain why `globalThis.__db` is gated on `NODE_ENV !== "production"`.
- Simulate how many pool instances exist with and without the cache in local dev.
- Add a small helper wrapper that logs query duration and assess where it belongs.
- Evaluate whether DB client should be moved behind a service abstraction for testability.

## Observed Facts vs Inference

### Observed from code
- Missing `DATABASE_URL` throws an immediate error.
- `drizzle` is initialized with `schema`.
- Client is reused via `globalThis.__db` in non-production.

### Inference / likely intent
- The pattern is intended to avoid PostgreSQL connection explosions during hot reload.
- The project assumes one database client per process for normal request routing.
