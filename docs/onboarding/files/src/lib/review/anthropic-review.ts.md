# src/lib/review/anthropic-review.ts.md

## What This File Is For
This file orchestrates the actual AI review process and streams structured results back to the rest of the system.

It is the **core business logic / AI integration service**.

## Why This File Matters
It combines model interaction, chunked processing, structured output parsing, DB writes, and review lifecycle updates. Most behavior-critical paths converge here.

## Key Exports / Main Units
- `streamReviewForDiff(reviewId, diff, options)`
  - Async generator that yields `ReviewStreamEvent` values during processing.
- `ReviewStreamEvent`
  - union of emitted event shapes (`finding`, `status`, `usage`, `summary`, `done`).
- `ReviewStreamEvent` `kind`s
  - defines protocol between backend and SSE route.
- `handleToolPayload(...)`
  - validates and converts tool payloads into findings/summary.
- `buildFindingFromPayload(...)`
  - adds diff line position.
- `normalizeRisk(...)`
- helper constants
  - `MODEL` and `client`.

## How It Works
1. Parse the diff into file maps and chunk list.
2. Set review status to `running`.
3. For each chunk:
   - emit status event,
   - retrieve context snippets,
   - build a chunk prompt via `renderChunkPrompt`,
   - call Anthropic with tool definitions `findingTool` and `summaryTool` in stream mode.
4. As stream events arrive:
   - update token usage from `message_delta` / `message_stop`,
   - accumulate partial JSON tool arguments with `PartialJsonAccumulator`,
   - parse complete payloads with `safeParseJson`,
   - validate findings through `reviewFindingSchema`,
   - map source file lines to diff positions via `findPositionForRange`,
   - persist each finding into `reviewFindings`.
5. Track `priorSummary` and per-chunk summary risk.
6. On success, mark review as `complete` and persist summary, token totals, estimated USD, `completedAt`.
7. On failure, mark review as `error` and rethrow.

Important control-flow detail:
- The function avoids duplicate tool call handling using `handledToolCalls`, because streaming payloads can arrive in multiple fragments.

## How It Connects To Other Files
- Called from `src/app/api/reviews/[id]/stream/route.ts`.
- Reads/writes `reviews` and `reviewFindings` through `src/lib/db/client.ts`.
- Uses `parseUnifiedDiffToMaps` and `splitDiffByFiles` from `src/lib/diff/parse.ts`.
- Uses `PartialJsonAccumulator` / `safeParseJson` from `src/lib/streaming/partial-json.ts`.
- Uses prompt tools and schemas from `src/lib/review/prompt.ts` and `src/lib/validation/schemas.ts`.
- Uses retrieval context from `src/lib/review/rag.ts`.

## Important Design Choices
- Event-driven chunk processing to keep long diffs manageable and give users progress updates.
- Tool-based structured output instead of free-form text parsing.
- Dual validation:
  - JSON parse + zod schema check before persistence.
- Diff position is reconstructed for UI anchoring at persistence time.

Tradeoffs:
- Relying on a custom partial JSON accumulator is lightweight but stricter assumptions on token chunk boundaries.
- Immediate DB writes per finding simplify visibility but increase write volume.

## Things A Junior Dev Should Notice
- `safeParseJson` is used repeatedly because Anthropic streaming tool input can arrive fragmented.
- `inputTokens` and `outputTokens` are overwritten from delta and final usage snapshots.
- `priorSummary` is appended across chunks and used to give continuity to later prompts.
- `finalRisk` defaults to `low`; if no summary tool appears, risk remains low.
- Cost calculation is formula-based and currently hardcoded coefficients.

## Code Review Lens
- Correctness risks:
  - A malformed tool payload can be dropped silently if parsing fails.
  - Missing tool-use cleanup could leave inconsistent partial accumulators in long streams.
- Edge cases:
  - `findPositionForRange` (from `src/lib/diff/parse.ts`) returns null when the file or lines are not in the diff map; the finding is still written, with `diffLinePosition: null`.
  - `Math.random()` in the fallback tool-call key (`getToolCallKey`, line 154) means a call with neither id nor index can never match `handledToolCalls`, so dedupe silently does not apply to it.
- Idempotency:
  - Nothing stops a second run for the same review: status is set to `running` unconditionally (line 71) and each finding is inserted with a fresh UUID (line 133). The stream route has no status guard, so re-opening the stream duplicates findings.
- State consistency:
  - Status transitions happen in DB; failure handling should always finalize state.
- Async behavior:
  - One stream failure currently aborts remaining chunks.
- Maintainability:
  - Long function with mixed orchestration + persistence responsibilities; extraction of persistence/test seams could help.
- Testability:
  - Should be unit-tested with mocked stream chunks and schema validation fixtures.

## Common Change Scenarios
1. Adjust chunk size strategy.
  - Revisit `splitDiffByFiles` thresholds and token pressure behavior.
2. Add new tool output type.
  - Add prompt tool definition, schema validation, and event mapping.
3. Tune cost accounting.
  - Update constants and check dashboard expectations.
4. Add retry logic for transient model API errors.
  - Decide whether to retry chunk, entire review, or fail fast.

## Suggested Exercises
- Map one complete review where the model emits two findings and one summary to output events and DB writes.
- Introduce a fake tool payload with partial JSON and trace accumulator completion.
- Test what happens if line mapping fails for a file and discuss UI impacts.
- Add a guard that prevents `priorSummary` from unbounded growth and measure effect.

## Observed Facts vs Inference

### Observed from code
- Generation uses Anthropic tool-use calls and streaming mode.
- Partial JSON is accumulated per tool call ID/index.
- Review status and usage counters are persisted in same transaction context as findings inserts are not transaction-wrapped.
- `cost = (inputTokens * 0.0026 + outputTokens * 0.0064) / 1000`.

### Inference / likely intent
- The team optimized for responsiveness and transparency (live findings) over strict job queue semantics.
- Immediate writing findings per chunk is likely intended to keep the UI responsive even if stream is interrupted mid-review.
