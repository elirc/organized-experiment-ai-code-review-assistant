# src/app/api/reviews/route.ts.md

## What This File Is For
This route manages review listing and review creation.

It is an **API boundary/controller file** at the start of the review pipeline.

## Why This File Matters
This is where user input first becomes a persisted review entity. Most user-facing review workflows begin here.

## Key Exports / Main Units
- `GET(request)`
  - returns recent reviews with optional filters and per-review finding counts.
- `POST(request)`
  - validates input, creates review row, normalizes source, stores template/rules snapshot, and returns a review ID.

## How It Works

### GET
- Reads optional query params: `projectId`, `from`, `to`.
- Builds Drizzle filters and queries `reviews` with latest-first ordering.
- Includes only finding IDs through a relation include for count calculation.
- Returns flattened payload with `findingCount` added per review.

### POST
- Parses JSON body and validates against `reviewSourceSchema`.
- Checks referenced project exists.
- Calls `normalizeReviewSource` to produce unified diff.
- Builds `sourceMetadata` from project context, input type, and optional prompt template/URL.
- Inserts new `reviews` row with:
  - `status: "pending"`,
  - raw `unifiedDiff`,
  - source metadata.
- Loads the optional selected template *before* the insert (lines 65-73) and the current project rules *after* it (92-94).
- If rules were submitted, updates or inserts the project's rules row (95-113).
- Updates the stored metadata with `template` and a copy of the rules row read at line 92 (121-124). Because that read happens before the write at 95-113, the snapshot holds the *previous* rules, or `undefined` if the project had none.
- Responds with `row.sourceMetadata` (line 129), the insert-time value from `.returning()` at line 85, so the response omits the `template` and `rules` that were just stored.
- Returns `{ reviewId, unifiedDiff, sourceMetadata, status }`.

## How It Connects To Other Files
- Calls `normalizeReviewSource` from `src/lib/review/ingest.ts`.
- Reads and updates schema tables via `db`.
- Uses schema fields from `src/lib/db/schema.ts`.
- Validates using `src/lib/validation/schemas.ts`.
- Review creation response is consumed by `src/components/review/review-workspace.tsx` to start SSE.

## Important Design Choices
- Input validation is done centrally in this route before persistence.
- Template/rules are written into review metadata at creation for reproducibility - but the stream route does not read them back; it re-queries the active template and current rules (`src/app/api/reviews/[id]/stream/route.ts:23-28`).
- Two queries for templates/rules keep defaults and selected template support separate.

Tradeoffs:
- This route blends orchestration and persistence in one place.
- No transaction wraps multi-step inserts/updates.

## Things A Junior Dev Should Notice
- Possible filter asymmetry: `from` uses `reviews.createdAt`, while `to` currently uses `reviews.completedAt`.
- `projectContext` and `rules` are not deeply cleaned here; they rely on schema validation and type trust.
- `insert(...).returning()` is used to get generated ID and metadata immediately.
- `status` is set to `pending`; async processing occurs in another request (`/stream`).

## Code Review Lens
- Correctness risks:
  - Are filters stable under partial indexes (especially mixed timestamp fields)?
  - Could `reviewSourceSchema` pass values that later fail in downstream adapters?
- Edge cases:
  - A non-existent template ID does not crash: `template` is silently `undefined` (lines 115-116). Whether that should be a 404 is a product decision.
- Security considerations:
  - No auth check means project IDs can be guessed unless upstream protections are added.
- State consistency:
  - Insert then update metadata is not atomic.
- Testability:
  - Good candidate for contract tests around valid input matrix and filter behavior.

## Common Change Scenarios
1. Add project-scoped filtering by user.
  - add auth context and where clauses before query/update.
2. Add explicit duplicate prevention.
  - use hash on normalized diff or idempotency key.
3. Add template selection fallback logic.
  - define precedence and update metadata snapshot format.
4. Add richer query filters (severity counts, status).
  - adjust select and response shaping carefully.

## Suggested Exercises
- Trace one `POST` request end-to-end and identify which value is trusted at each boundary.
- Run through one example where `reviewSourceSchema` validation fails and what status code should return.
- Verify how findingCount is calculated and discuss whether it should exclude warnings only, etc.
- Add an explicit validation check that `github_pr` mode can only be used when PR URL is parseable.

## Observed Facts vs Inference

### Observed from code
- Request validation is done via Zod before most processing.
- Review persistence is two-phase: create review row then update `sourceMetadata`.
- Missing project returns HTTP 404.

### Inference / likely intent
- Asynchrony was intentionally modeled as request/stream split to keep UI immediately responsive.
- Non-transactional metadata update is likely acceptable for now because `sourceMetadata` enrichments are not yet critical for initial insert.
