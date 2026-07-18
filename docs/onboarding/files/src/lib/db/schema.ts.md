# src/lib/db/schema.ts.md

## What This File Is For
This file defines the persistence model for the application. It is the schema authority for projects, reviews, findings, templates, rules, and share links.

It is primarily a **schema/contract definition layer**, not procedural business logic.

## Why This File Matters
The schema file is one of the first places a junior developer should understand because it encodes what “real” objects exist and how they relate.

## Key Exports / Main Units
- `severityEnum`, `reviewStatusEnum`, `inputTypeEnum`
  - constrained enums for finding severity, review lifecycle, and allowed input modes.
- `projects`
  - project metadata, description, and timestamps.
- `projectRules`
  - per-project language/framework rules and pattern lists.
- `promptTemplates`
  - reusable review prompt definitions with active/inactive state.
- `reviews`
  - root object for each analysis request.
- `reviewFindings`
  - all findings produced during analysis.
- `shareLinks`
  - public/private share tokens and password metadata.
- `relations(...)`
  - typed relation metadata for joined queries.
- `ReviewStatus`, `ReviewSeverity`
  - inferred union types from enum definitions.

## How It Works
The file builds Drizzle `pgTable` definitions with UUID primary keys, defaults, and foreign key constraints.

Important patterns:
- `status` and `severity` are enum-backed columns, which prevent invalid runtime states if all writes respect schema constraints.
- `reviews` has `sourceMetadata` as `jsonb`, keeping source-specific fields flexible.
- `reviewFindings` stores file path, line range, severity, message, and optional diff position for UI anchoring.
- `shareLinks` stores optional expiry and password hash.
- relations map one-to-many:
  - project → reviews, rules, templates,
  - review → findings and share links,
  - findings/reviews back references.

The schema also sets an index on `reviews.projectId` (`review_project_idx`) because dashboard/list queries are project filtered.

## How It Connects To Other Files
- API routes call these tables directly via `db.query.*` and `db.insert/update`.
- `src/app/api/reviews/route.ts` writes into `reviews`, `projectRules`, and reads `promptTemplates`.
- `src/app/api/reviews/[id]/stream/route.ts` loads project settings using `projectRules` and active template via `promptTemplates`.
- `src/app/api/reviews/[id]/route.ts`, export, share, and dashboard routes join `reviewFindings`.
- `src/lib/review/anthropic-review.ts` writes to `reviews` status and `reviewFindings`.
- Types in `src/lib/db/schema.ts` are reused in `src/lib/review/types.ts`.

## Important Design Choices
- Strong core invariants via enums and foreign keys, flexible extension via `sourceMetadata: jsonb`.
- Cascade deletes on project and review relationships to avoid orphan rows.
- Explicit `chunkIndex` column enables ordering/traceability across AI chunks.
- `isActive` on templates at row-level, allowing versioning via multiple templates.

Tradeoffs:
- Enum constraints reduce invalid values but require migration updates when categories change.
- JSON metadata accelerates iteration but shifts validation to application-level checks.

## Things A Junior Dev Should Notice
- `sourceMetadata` is where project context/rules/template snapshot are carried forward.
- `projectRules.ignorePatterns` and `preferredPatterns` are stored as arrays in JSONB.
- `shareLinks.passwordHash` is nullable text, so route logic must handle both null and empty cases.
- `reviewFindings.startLine/endLine` are non-null integers, so mapping code usually assumes numeric ranges.

## Code Review Lens
- Correctness risks:
  - Are every insert/update statement honoring the enum constraints?
  - Are all `reviewId`/`projectId` writes using the same ID format and type?
- Edge cases:
  - Nullability assumptions (e.g., `findings.explanation` can be missing).
  - Empty `sourceMetadata` default is valid and can hide bad schema assumptions.
- Maintainability concerns:
  - New domain concepts may get packed into `jsonb` too quickly and become hard to query.
- Missing validation:
  - Array fields are strongly typed via Drizzle `$type<string[]>`, but value-level validation happens elsewhere.
- Testability:
  - Any schema-level migration should have migration-level review because failures can be expensive.

## Common Change Scenarios
1. Add a new finding severity.
  - Update enum + prompt schema + parser + UI chips together.
2. Add a new review lifecycle status.
  - Update enum, any status filters, and dashboard counters.
3. Add template scoping rules.
  - Update this table and all templates route consumers.
4. Add project-level owner/auth fields.
  - Requires migration + all project-scoped queries and API auth checks.

## Suggested Exercises
- Draw the entity-relationship map including cascading deletes.
- Write an expected SQL query for:
  - "all complete reviews for one project in last 30 days with finding count by severity".
- Predict how dashboard heatmap values are produced from schema fields.
- Add a temporary nullable `sourceHash` field design thought experiment and identify migration impacts.

## Observed Facts vs Inference

### Observed from code
- Enums and tables are defined with Drizzle and enforced in SQL type mappings.
- `reviews` and `reviewFindings` are strongly related with cascade rules.
- `sourceMetadata` is JSONB and non-null with default `{}`.
- Status/severity are constrained by enums.

### Inference / likely intent
- `sourceMetadata` is used as a durable snapshot of runtime input context.
- `jsonb` was chosen intentionally to allow iterative experimentation with rule/prompt structures.
- `chunkIndex` implies future UI or QA might sort/analyze findings by review chunk.
