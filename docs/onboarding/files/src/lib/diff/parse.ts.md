# src/lib/diff/parse.ts.md

## What This File Is For
This file parses unified diff text into structured, navigable data and provides helpers for mapping between file line numbers and diff line positions.

It is a **foundational parser/adapter** used by both API services and UI rendering.

## Why This File Matters
Almost every other major flow depends on it:
- AI chunking and prompt boundaries,
- finding anchoring for inline review comments,
- diff display in the workspace and detail pages.

## Key Exports / Main Units
- `parseUnifiedDiffToMaps(diff)`
  - parses unified diff into files and line maps.
- `splitDiffByFiles(diff, maxChars)`
  - chunks large diffs by size.
- `findPositionForRange(maps, filePath, startLine, endLine)`
  - resolves a line range to a GitHub-style diff position.
- `toCodeDiffFromFiles(files)`
  - converts file list to synthetic unified diff.
- `toPatchFromCodeSnippet(filePath, code)`
  - single-file synthetic diff generator.
- `mapLineToDiffPosition`, `getDiffLineByPosition`
  - additional conversion helpers.
- Types: `DiffLine`, `ParsedDiffFile`, `DiffPositionMap`, etc.

## How It Works
- Parses line-by-line and tracks current file and hunk context.
- On each hunk, it tracks old/new line counters and a per-diff incrementing `diffPosition`.
- `+` lines map to new-line numbers, `-` lines to old-line numbers, and context lines map both.
- Builds three maps per file:
  - `lineToPositionNew`
  - `lineToPositionOld`
  - `positionToLine`
- `splitDiffByFiles` first parses the full diff, then batches by total character size.
  - Large files can be split at line boundaries inside a single file.

## How It Connects To Other Files
- `src/lib/review/ingest.ts` emits synthetic diffs that this parser consumes.
- `src/lib/review/anthropic-review.ts` uses file maps for finding positioning.
- `src/components/review/diff-viewer.tsx` uses parsed maps for rendering and annotations.
- `src/app/api/reviews/[id]/stream/route.ts` indirectly relies on these maps through the AI service.

## Important Design Choices
- Manual parser implementation keeps external dependencies minimal.
- Keeping both old and new line mappings makes anchoring more robust when files had deletions.
- Synthetic patch generation uses straightforward headers and `@@ -0,0 +1,N`.

Tradeoffs:
- Manual parsing is easy to understand but can miss uncommon diff variants.
- Splitting by characters rather than semantic chunk size can split large hunks mid-context.

## Things A Junior Dev Should Notice
- `normalizePath` strips `a/` and `b/` prefixes; file matching depends on this normalization.
- `mapLineToDiffPosition` and `findPositionForRange` search by normalized path.
- `splitDiffByFiles` mutates `current.files` and can emit partial hunks for oversized files.
- Parser ignores lines that don’t match expected patterns; this is permissive but can hide malformed input.

## Code Review Lens
- Correctness risks:
  - If parser misses a header pattern, line mapping may silently degrade.
  - `@@` parsing with only basic regex can mis-handle unusual hunk metadata.
- Edge cases:
  - Binary patch entries (`file.patch` absent) are filtered before ingestion in GitHub adapter; parser should not assume binary content.
  - Empty files and generated patch edge cases.
- Maintainability concerns:
  - Add unit tests for rename/mode changes and malformed hunks.
- Missing validation:
  - `rawLine` includes all lines; no explicit max size guard in parser.

## Common Change Scenarios
1. Support rename-only diffs with metadata but no content changes.
  - Update file path normalization and hunk extraction.
2. Improve line mapping quality for moved code blocks.
  - Consider AST-aware diff interpretation or external parser.
3. Tune chunking for model context windows.
  - Replace char-based split with token-aware splitting.
4. Add multi-line fallback matching when range mapping fails.
  - Could reduce unanchored findings.

## Suggested Exercises
- Manually parse a tiny diff and compute `position` for a changed line.
- Trace one finding range to `findPositionForRange` and then to UI highlight behavior.
- Create a synthetic `@@ -12,3 +12,4 @@` example and inspect parser output.
- Test with a large single file diff and check chunk boundaries.

## Observed Facts vs Inference

### Observed from code
- The parser is character-stream style and builds explicit position maps.
- Hunk parsing depends on `@@` markers and `+ - space` prefix lines.
- Large diffs are chunked by character count.

### Inference / likely intent
- Simplicity and deterministic mapping were prioritized over full diffspec coverage.
- This parser is expected to be stable for common GitHub-style patches and code-review diffs.
