# src/lib/review/ingest.ts.md

## What This File Is For
This file normalizes all user inputs into unified diff text so the rest of the system can process a single format.

It is a **domain adapter** between UI input shapes and downstream review engine expectations.

## Why This File Matters
Without this adapter, the AI engine and diff parser would need to handle too many formats and edge cases.

By centralizing normalization, the team can add input types with limited blast radius.

## Key Exports / Main Units
- `normalizeReviewSource(payload: { inputType, ... })`
  - Converts `diff`, `code`, `files`, or `github_pr` payloads to unified diff text.

## How It Works
- For `inputType: "diff"`:
  - returns trimmed existing diff text.
- For `inputType: "code"`:
  - requires both `filePath` and `code`,
  - converts to a synthetic patch via `toPatchFromCodeSnippet`.
- For `inputType: "files"`:
  - requires non-empty file list,
  - maps each file to a synthetic patch via `toCodeDiffFromFiles`.
- For `inputType: "github_pr"`:
  - requires URL,
  - parses URL and fetches diff from GitHub API.
- Otherwise, throws an explicit unsupported input error.

The function is synchronous in branching logic and async where it calls I/O (`fetchPullRequestDiff`).

## How It Connects To Other Files
- Called by `src/app/api/reviews/route.ts` to create review diffs.
- Uses `toCodeDiffFromFiles` and `toPatchFromCodeSnippet` from `src/lib/diff/parse.ts`.
- Uses `parseGitHubPrUrl` and `fetchPullRequestDiff` from `src/lib/github/github-client.ts`.

## Important Design Choices
- Normalize early at API boundary rather than late in the AI loop.
- Keep validation lightweight here and schema validation in the route.
- Use deterministic transformation functions for synthetic diffs to reduce parser divergence.

Tradeoffs:
- `toCodeDiffFromFiles` includes every file as `a/<path> -> b/<path>` with synthetic headers.
- This simplifies model input but loses context about file deletions/renames for these generated modes.

## Things A Junior Dev Should Notice
- The function throws plain `Error` objects with user-facing messages; route handlers should map these to HTTP codes.
- GitHub mode uses external fetch and may fail due to network, token, or repo permissions.
- `files` and `code` modes produce synthetic diffs that may appear as “new files” only in parser semantics.

## Code Review Lens
- Correctness risks:
  - Missing path/content checks before parser call can create malformed diffs.
  - URL parsing failures should be surfaced as user-friendly validation errors.
- Edge cases:
  - Empty files with valid metadata, large files, non-text files.
- Maintainability concerns:
- Repeated normalization code may tempt copy/paste between API routes.
- Missing validation:
  - Input-length guards are not in this function itself.
- Testability:
  - Good candidate for unit tests by input type matrix.

## Common Change Scenarios
1. Add input type `directory`.
  - Add discriminator in API schema and map here to multiple file traversal.
2. Add size/line limits before normalization.
  - Decide whether to reject pre-normalized or post-normalized payloads.
3. Add checksum/audit of raw input.
  - Add traceability for who reviewed what content.
4. Add richer GitHub modes (e.g., commit range).
  - Extend parser contract but keep returned output as unified diff.

## Suggested Exercises
- Trace a `github_pr` payload from API route through `normalizeReviewSource`.
- Add a synthetic test where `files` has one file and verify line mapping behavior downstream.
- Try passing malformed `code` payloads and identify which error bubbles to user.
- Compare chunking impact between large text snippet and real unified diff inputs.

## Observed Facts vs Inference

### Observed from code
- All supported `inputType` branches are explicit and throw on unsupported values.
- GitHub mode relies on URL parsing and external diff fetch.
- File/code modes use diff conversion helpers from `parse.ts`.

### Inference / likely intent
- This module is intentionally narrow to reduce duplication in route handlers.
- It is designed to favor fast onboarding of new input shapes over strict mode-specific validation.
