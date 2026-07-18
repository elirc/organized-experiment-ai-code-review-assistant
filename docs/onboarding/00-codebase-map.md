# 00-codebase-map.md

## What kind of application this is
This repository is a **Next.js 14 App Router application** for AI-assisted code review on diffs, files, code snippets, or GitHub PRs.

It combines:
- A React workspace for creating and monitoring reviews.
- API routes that orchestrate review creation, background-style streaming analysis, and persistence.
- A streaming AI pipeline that emits structured findings and writes them back into Postgres.
- Optional integrations for export, sharing, and posting findings back to GitHub.

You can treat it as a small event-driven code analysis pipeline with a UI facade and persistence layer.

## Major architectural layers

### UI layer
- `app/page.tsx` renders the entry workspace.
- `components/review/review-workspace.tsx` handles form state, input normalization, SSE subscription, and live token/finding updates.
- `components/review/diff-viewer.tsx` renders unified diffs and overlays findings.
- `app/review/[id]/page.tsx` is a detail page that reads saved review state and triggers export/share.
- `app/share/[token]/page.tsx` resolves read-only shared review links.

### API/application layer
- `app/api/reviews/route.ts` is the review creation/read endpoint.
- `app/api/reviews/[id]/stream/route.ts` streams AI progress/results over SSE.
- `app/api/reviews/[id]/route.ts` loads a review with ordered findings.
- `app/api/reviews/[id]/export/route.ts` and `/share` routes handle output and link access.
- `app/api/github/...` routes fetch PR diffs and post findings to GitHub.
- `app/api/projects/...` and `app/api/dashboard/route.ts` provide config and aggregate stats.

### Domain and core logic
- `lib/review/ingest.ts` normalizes many input shapes into one diff format.
- `lib/review/anthropic-review.ts` drives the model interaction and writes findings.
- `lib/review/prompt.ts` defines tool contracts and prompt formatting.
- `lib/review/rag.ts` adds cheap context scoring from uploaded snippets.
- `lib/diff/parse.ts` converts diff text into structured line maps and chunking.
- `lib/streaming/partial-json.ts` handles streamed tool JSON payloads.
- `lib/validation/schemas.ts` validates all external inputs.

### Persistence layer
- `lib/db/schema.ts` is the source of truth for tables, enums, and relations.
- `lib/db/client.ts` creates and caches the Drizzle/pg connection.
- `drizzle.config.ts` points codegen/migrations at the schema file.

### External integration layer
- `lib/github/github-client.ts` adapts Octokit for PR diff retrieval and PR comments.
- Anthropic SDK call site in `lib/review/anthropic-review.ts`.

## Major runtime boundaries

### Browser (client components)
- `ReviewWorkspace` and `DiffViewer` run in browser JavaScript.
- Responsibilities: collect user input, start review job, consume SSE events.

### Node runtime (API routes / server actions)
- All `app/api/...` route handlers and DB/GitHub/Anthropic calls execute server-side.
- SSE stream endpoint explicitly sets `runtime = "nodejs"` because it is doing streaming + non-browser SDK calls.

### Database
- Postgres schema is modeled through Drizzle.
- DB is the canonical source for status, findings, projects, templates, and share links.

### Third-party network boundaries
- Anthropic (streaming model calls).
- GitHub REST API via Octokit.

## The most important directories and ownership

- `src/app/`
  - UI pages and API route handlers.
  - Owns HTTP contracts and route-level behavior.
- `src/components/review/`
  - UI rendering and interaction patterns.
- `src/lib/db/`
  - Data model + DB connection wiring.
- `src/lib/review/`
  - Core review behavior: prompt design, streaming orchestration, ingestion.
- `src/lib/diff/`
- `src/lib/streaming/`, `src/lib/validation/`
  - Utilities for robust transport parsing and typed validation.
- `src/lib/export/`, `src/lib/github/`
  - Boundary adapters for output formats and external integrations.

## How data flows through the app

1. User opens the workspace and submits review input from one mode (`diff`, `code`, `files`, `github_pr`).
2. `POST /api/reviews` validates input and normalizes it to a unified diff.
3. The route inserts a `reviews` row and returns `{ reviewId, unifiedDiff }`.
4. Browser opens `EventSource` on `/api/reviews/{id}/stream`.
5. Stream handler loads review/template/rules, then calls `streamReviewForDiff`.
6. `streamReviewForDiff`:
   - chunks diff
   - prompts model per chunk
   - parses tool calls into structured findings
   - inserts findings into `review_findings`
   - updates review status, tokens, cost, and summary.
7. UI receives SSE events and updates findings/token counters incrementally.
8. On completion, UI fetches `/api/reviews/{id}` and renders final state.
9. Additional flows:
   - Export route builds Markdown/PDF from findings.
   - Share route returns tokenized access links with optional password/expiry.
   - GitHub routes can post findings back to a PR or resolve source diff via API.

## Key concepts and invariants

- A **review** is the aggregate root of one analysis request.
- `reviews.status` and token counters must evolve coherently (`pending` → `running` → `complete`/`error`).
- A finding is anchored by a file and line range, with optional diff position mapping.
- Inputs are accepted in multiple shapes but converted into one canonical unified-diff representation before model analysis.
- UI confidence is event-driven: live findings are appended as stream events arrive.
- Cost observability is first-class: model usage and estimated USD are stored.

## Where a junior dev should be careful
- There is no explicit auth layer in the route handlers shown, so trust boundaries are mostly data-shape and environment-level access.
- Context passed from client to server is partially trust-based (e.g., rules JSON), then revalidated in route schemas.
- SSE is long-lived; lifecycle cleanup and listener leaks are easy to introduce.
- Diff-to-line anchoring is sensitive: mismatched line mapping causes findings to render in wrong place.
- Background-style async work is not isolated in a job queue; request lifecycle and model runtime are coupled.

## Big picture risks / complexity hotspots
- **State consistency**: review status, chunk-level findings, and final summary/cost must stay coherent under partial stream failures.
- **Parser/format assumptions**: any change in prompt/tool schema or diff format affects multiple boundaries.
- **Observability gaps**: logs are mostly implicit unless additional tracing is added around model errors and GitHub API failures.
- **Security posture**: share links and export routes are functional, but hardening around sharing/permissions is a known complexity area.
- **Input size & performance**: large diffs can trigger chunking edge-cases and event volume.
- **Dependency risk**: model API format changes can silently break stream parsing.
