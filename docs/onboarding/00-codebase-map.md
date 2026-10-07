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
- `src/app/page.tsx` renders the entry workspace.
- `src/components/review/review-workspace.tsx` handles form state, input normalization, SSE subscription, and live token/finding updates.
- `src/components/review/diff-viewer.tsx` renders unified diffs and overlays findings.
- `src/app/review/[id]/page.tsx` is a detail page that reads saved review state and triggers export/share.
- `src/app/share/[token]/page.tsx` resolves read-only shared review links.

### API/application layer
- `src/app/api/reviews/route.ts` is the review creation/read endpoint.
- `src/app/api/reviews/[id]/stream/route.ts` streams AI progress/results over SSE.
- `src/app/api/reviews/[id]/route.ts` loads a review with ordered findings.
- `src/app/api/reviews/[id]/export/route.ts` and `/share` routes handle output and link access.
- `src/app/api/github/...` routes fetch PR diffs and post findings to GitHub.
- `src/app/api/projects/...` and `src/app/api/dashboard/route.ts` provide config and aggregate stats.

### Domain and core logic
- `src/lib/review/ingest.ts` normalizes many input shapes into one diff format.
- `src/lib/review/anthropic-review.ts` drives the model interaction and writes findings.
- `src/lib/review/prompt.ts` defines tool contracts and prompt formatting.
- `src/lib/review/rag.ts` adds cheap context scoring from uploaded snippets.
- `src/lib/diff/parse.ts` converts diff text into structured line maps and chunking.
- `src/lib/streaming/partial-json.ts` handles streamed tool JSON payloads.
- `src/lib/validation/schemas.ts` holds the Zod schemas. Review creation, project creation, template and share-link creation use them; the stream, share-read, export and GitHub routes do not validate their inputs with Zod.

### Persistence layer
- `src/lib/db/schema.ts` is the source of truth for tables, enums, and relations.
- `src/lib/db/client.ts` creates the `pg` pool and Drizzle client; only the Drizzle wrapper is cached on `globalThis` in dev (lines 18-22), the pool itself is created on every module evaluation (14-16).
- `drizzle.config.ts` points codegen/migrations at the schema file.

### External integration layer
- `src/lib/github/github-client.ts` adapts Octokit for PR diff retrieval and PR comments.
- Anthropic SDK call site in `src/lib/review/anthropic-review.ts`.

## Major runtime boundaries

### Browser (client components)
- `ReviewWorkspace` and `DiffViewer` run in browser JavaScript.
- Responsibilities: collect user input, start review job, consume SSE events.

### Node runtime (API routes / server actions)
- All `src/app/api/...` route handlers and DB/GitHub/Anthropic calls execute server-side.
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
3. The route inserts a `pending` `reviews` row, writes any submitted rules to `project_rules`, stores a template/rules snapshot in `sourceMetadata` (lines 121-124), and returns `{ reviewId, unifiedDiff, sourceMetadata, status }` (`src/app/api/reviews/route.ts:75-131`). Two snapshot defects in this copy of the code: the stored `rules` is the `project_rules` row read at line 92 - *before* the submitted rules are written at 95-113 - so it is stale (or `undefined` for a project that had no rules row), and the response returns `row.sourceMetadata` from the insert at line 85, which has neither `template` nor `rules`.
4. Browser opens `EventSource` on `/api/reviews/{id}/stream`.
5. Stream handler loads the review, then the project's **active** template and **current** rules (`src/app/api/reviews/[id]/stream/route.ts:23-28`) - not the template/rules snapshot that step 3 stored in `sourceMetadata` - and calls `streamReviewForDiff`.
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
- There is no authentication anywhere in `src/`; every route is public. `GET /api/reviews/[id]` even returns share-link password hashes (`src/app/api/reviews/[id]/route.ts:25`).
- Context passed from client to server is partially trust-based (e.g., rules JSON), then revalidated in route schemas.
- SSE is long-lived; lifecycle cleanup and listener leaks are easy to introduce.
- Diff-to-line anchoring is sensitive: mismatched line mapping causes findings to render in wrong place.
- Background-style async work is not isolated in a job queue; request lifecycle and model runtime are coupled. Each GET of the stream route re-runs the whole review, so a browser `EventSource` reconnect duplicates findings and cost.
- Tests: none. There is no `tests/` directory and no `test` script in `package.json`. The canonical copy of this project (`elirc/d2`) adds a six-case `node --test` suite for `POST /api/reviews` and a guided curriculum in its `astraupskill/` folder; neither exists in this repository.

## Big picture risks / complexity hotspots
- **State consistency**: review status, chunk-level findings, and final summary/cost must stay coherent under partial stream failures.
- **Parser/format assumptions**: any change in prompt/tool schema or diff format affects multiple boundaries.
- **Observability gaps**: logs are mostly implicit unless additional tracing is added around model errors and GitHub API failures.
- **Security posture**: share links and export routes are functional, but hardening around sharing/permissions is a known complexity area.
- **Input size & performance**: large diffs can trigger chunking edge-cases and event volume.
- **Dependency risk**: model API format changes can silently break stream parsing.
