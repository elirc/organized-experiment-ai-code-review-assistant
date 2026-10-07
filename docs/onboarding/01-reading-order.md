# 01-reading-order.md

## Reading goal
The best path is to start at edges (contracts and entry points), then core engine, then advanced surfaces.

## Stage 1: Orientation (high leverage, low branching)

- `docs/onboarding/00-codebase-map.md`
- `package.json`
- `drizzle.config.ts`

Why first:
- Confirms the app shape (Next.js + Drizzle + PostgreSQL + external APIs).
- Gives a quick picture of scripts, migrations, and runtime expectations.

After this stage, you should understand:
- how to run and inspect the project,
- where data types and schema live,
- which services are intentionally internal vs external.

## Stage 2: Data model before behavior

- `docs/onboarding/files/src/lib/db/schema.ts.md`
- `docs/onboarding/files/src/lib/db/client.ts.md`

Why before API routes:
- Most bugs and invariants are easier to reason about once you know table/enum shapes.
- The review lifecycle depends on status enums and relation shape.

After this stage, you should understand:
- which IDs are authoritative,
- how findings attach to reviews,
- where status, cost, and metadata are stored,
- what fields are nullable vs required.

## Stage 3: Input normalization and diff structure

- `docs/onboarding/files/src/lib/review/ingest.ts.md`
- `docs/onboarding/files/src/lib/diff/parse.ts.md`

Why this order:
- The AI engine depends on consistent input.
- Diff parsing is reused for both AI context and UI mapping.

After this stage, you should understand:
- how each input mode is transformed into unified diff,
- how line positions are created and reused later for anchoring,
- how large diffs are chunked.

Suggested exercise:
- Trace two example payloads (`diff` and `github_pr`) and compare the normalized outputs.

## Stage 4: API write path (create and stream)

- `docs/onboarding/files/src/app/api/reviews/route.ts.md`
- `docs/onboarding/files/src/app/api/reviews/[id]/stream/route.ts.md`

Why this order:
- Creation and streaming are the heart of the system.
- The UI depends on route contract stability (create response shape + SSE event names).

After this stage, you should understand:
- request validation and error handling paths,
- why SSE is used instead of polling,
- when DB rows are inserted vs finalized,
- how chunk-by-chunk model calls propagate to clients.

Suggested exercise:
- Trace one request from `POST /api/reviews` response through `EventSource` and the final `/api/reviews/{id}` fetch.

## Stage 5: Core AI loop

- `docs/onboarding/files/src/lib/review/anthropic-review.ts.md`

Why this stage:
- This is the most difficult file, and everything else relies on its event and persistence contract.

After this stage, you should understand:
- prompt chunking strategy,
- tool call parsing and validation,
- how findings are mapped, persisted, and summarized,
- where cost and status are finalized.

Suggested exercise:
- For one chunk, simulate a fake tool payload and follow it through `handleToolPayload` to a DB insert.

## Stage 6: UI lifecycle and state synchronization

- `docs/onboarding/files/src/components/review/review-workspace.tsx.md`

Why now:
- You now know API contracts and events; this lets you evaluate whether UI logic correctly consumes them.

After this stage, you should understand:
- how the UI prepares payloads,
- readiness and guard logic,
- how SSE events update local state,
- how findings display relies on diff mapping.

Suggested exercise:
- Add a temporary debug badge in UI state (without changing contracts) and verify it updates on `status`, `finding`, and `usage`.

## Stage 7: Extend safely

Optional after stages above:
- `src/app/api/github/...`
- `src/app/api/reviews/.../export`, `/share`, and template routes
- `src/app/review/[id]/page.tsx`
- `src/components/review/diff-viewer.tsx`

What to check first when touching these:
- API contract changes are reflected in both call site and UI.
- Validation is still applied in API routes.
- Security-sensitive paths should not leak internal IDs or sensitive errors.

## Review-oriented mini-check exercises

1. Trace one "create + stream + fetch" review flow end to end.
2. Trace one "post findings to GitHub" flow from saved findings to API payload shape.
3. Trace one "permission-like" edge case by calling shared review link for expired, private, and public cases.
4. Trace one error path where model payload is malformed and confirm what the user sees.

## Suggested checkpoints

After Stage 3:
- You should be able to explain the diff canonicalization contract in one sentence.

After Stage 5:
- You should be able to explain what happens when the model emits partial JSON.

After Stage 6:
- You should be able to make one safe UI change (ex: disable button logic or token estimate formatting) without touching API contracts.
