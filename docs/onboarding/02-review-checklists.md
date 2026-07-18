# 02-review-checklists.md

## Business logic / services

What to look for
- Clear boundaries between normalization, orchestration, and persistence.
- Deterministic invariants for status transitions and summary/cost updates.
- Fail-fast behavior for malformed inputs.

Common failure modes
- Implicit assumptions in defaults that quietly change behavior.
- Shared mutable state across concurrent calls.
- Silent swallowing of model payload problems as partial failures.

Good questions
- What is the source of truth for review state?
- What happens if one chunk succeeds and the next chunk fails?
- Are status transitions explicit and observable?

Subtle bugs for junior engineers
- treating validation failures as recoverable and continuing partial analysis,
- writing findings before validating line mapping,
- forgetting to include source metadata that later routes depend on.

## API routes / controllers

What to look for
- input validation before business rules,
- explicit HTTP status and error payload shape,
- parameter handling for route IDs and query filters,
- idempotency expectations.

Common failure modes
- mismatched query params (e.g., `from`/`to` semantics),
- stale data due to missing ordering,
- trust of optional params without schema checks.

Good questions
- Could the endpoint be called with missing/invalid IDs safely?
- Which queries can become full scans under load?
- Are errors user-readable and logs actionable?

Subtle bugs
- mixing timestamp fields (`createdAt` vs `completedAt`) accidentally in filters,
- returning incomplete nested relations while callers expect fields.

## Database schema and persistence logic

What to look for
- foreign keys and cascade behavior,
- enum constraints and nullable columns,
- indexes for common query paths,
- transaction boundaries.

Common failure modes
- writing denormalized JSON without schema evolution discipline,
- forgetting cascade rules for dependent data,
- orphan rows when status transitions are interrupted.

Good questions
- Which queries rely on `review_findings.reviewId` always existing?
- Are relation lookups consistent across API and UI?
- Do we have enough indexes on `reviews` status/project/time filters?

Subtle bugs
- missing transaction around “create review + metadata update” multi-step updates,
- assuming promptTemplate lookup always returns one active row,
- duplicate findings for the same line due to re-runs without dedupe.

## Frontend state and UI behavior

What to look for
- single source of truth for review lifecycle state,
- SSE event handling and cleanup,
- optimistic display versus server-confirmed state.

Common failure modes
- stale event listeners after component re-render,
- memory leaks from unclosed `EventSource`,
- disabling user controls incorrectly when asynchronous state changes.

Good questions
- Is the UI handling both `status` and `done`/`error` paths?
- Are findings sorted/merged before render?
- What happens when an SSE event payload is malformed?

Subtle bugs
- deduplicating findings by key is missing, causing duplicates on rapid refresh,
- preview payloads using stale project/context state due to closure.

## Async code / concurrency / race conditions

What to look for
- one-time starts (`isRunning` guard),
- overlapping requests,
- stream lifecycle during unmount/re-open.

Common failure modes
- multiple concurrent `EventSource` connections for one review,
- race between stream completion and final fetch,
- partially written results when model stream terminates unexpectedly.

Good questions
- What protects against two review starts from the same view?
- Are shared mutable maps/accumulators partitioned per stream request?
- Can retries duplicate findings?

Subtle bugs
- `findings` appended in async callback order that differs from UI order expectation,
- using `Math.random()` in keying tool calls without deterministic fallback.

## Auth / permissions / security-sensitive paths

What to look for
- route-level authentication/authorization,
- link-sharing checks,
- password hashing and comparison,
- protected export endpoints.

Common failure modes
- treating random link slug as sufficient security,
- leaking sensitive stack traces,
- timing side-channel patterns in 403/404 behavior.

Good questions
- Which routes should be private by default?
- Is password storage one-way and compared safely?
- Are any secrets being echoed in logs or error payloads?

Subtle bugs
- share token reused without expiry/rotation policy enforcement,
- 403 behavior depending on missing query params with same error body as invalid IDs.

## Realtime or event-driven code

What to look for
- SSE formatting and event names,
- proper flush/close behavior,
- resilient parsing of event payloads.

Common failure modes
- unterminated SSE frames,
- missing heartbeats causing intermediaries to timeout in long reviews,
- event-name drift between producer and consumer.

Good questions
- Which events are required for correct UI render?
- How does consumer react if a required event is missing?
- Is there backpressure or cleanup when the client disconnects?

Subtle bugs
- event stream closed without explicit final state,
- using browser-only assumptions inside server stream handler.

## Error handling and observability

What to look for
- explicit catch paths returning useful status codes,
- persisted status update on exceptions,
- structured error logs around external calls.

Common failure modes
- user sees generic failure while backend silently stalls,
- losing original error context when wrapping,
- no visibility into per-chunk failures.

Good questions
- Does the code guarantee terminal status on every failure path?
- Are upstream API errors captured with enough context?
- Can operators reconstruct what happened from stored counters and events?

Subtle bugs
- status set to `error` but stream also emits completion events,
- inconsistent `content-type` for markdown/pdf downloads.

## Types, contracts, and validation

What to look for
- one source of truth for schema and shared type definitions,
- narrow unions/enums for input and output modes,
- runtime validation at boundaries.

Common failure modes
- schema and runtime code drifting out of sync,
- unchecked `any` from JSON parsing,
- over-broad optional fields hiding missing data problems.

Good questions
- What fields are optional by contract vs accidentally optional due to parse fallback?
- Are output contracts versioned between API producer and UI consumer?
- Which values are validated in route vs trusted from DB model?

Subtle bugs
- severity values accepted in prompt output but not constrained downstream,
- JSON parse fallback returning `undefined` while UI expects arrays.

## Tests and missing test coverage

What to look for
- boundary tests for schema validations,
- diff parser unit tests for edge cases,
- SSE event parser and endpoint contract tests.

Common gaps
- no tests for malformed streamed JSON,
- no tests for chunking very large diffs,
- no negative path tests for share link expiry/password.

Good questions
- What is the smallest set of tests that would prevent the most likely regressions?
- Which layer is hardest to mock and should be integration tested instead?
- Are async failure paths covered with deterministic fixtures?

Subtle bugs often caught by tests
- line mapping off-by-one,
- status never reaching `complete` on long streams,
- duplicate findings when retries happen.
