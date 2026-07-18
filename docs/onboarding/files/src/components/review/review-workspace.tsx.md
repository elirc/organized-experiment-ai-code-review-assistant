# src/components/review/review-workspace.tsx.md

## What This File Is For
This file renders and controls the main review UI workspace.

It is a **client component** that collects user input, submits review jobs, and consumes SSE updates.

## Why This File Matters
This is the highest-ROI onboarding file for frontend behavior because it shows:
- how users initiate reviews,
- how input shape is selected by mode,
- how live progress flows back to UI state,
- how the app transitions from running to complete state.

## Key Exports / Main Units
- `ReviewWorkspace` (default component)
  - core page behavior and state machine.
- Internal helpers:
  - `safeParse(value)` for optional JSON fields,
  - `safeParseJson<T>(value)`,
  - `parseProjectContext(value)`.
- Local types:
  - `InputType`,
  - `ReviewPayload`,
  - `FileDraft`.

## How It Works

### Input orchestration
- Maintains state for:
  - `inputType`, `projectId`, `title`, input payload fields, rules/context JSON.
- Builds a memoized `preview` payload from UI state.
- Checks readiness (`isReady`) based on current `inputType` and required fields.
- Parses and estimates rough token size for rough warning display.

### Submission flow
1. User submits form and `startReview` posts `preview` to `/api/reviews`.
2. Server response supplies `reviewId` and normalized `unifiedDiff`.
3. Client opens `new EventSource('/api/reviews/{reviewId}/stream')`.
4. Event listeners update:
  - findings list (`finding`),
  - token usage (`usage`),
  - status (`status`),
  - final record (`done`).
5. On done/error, the client fetches final review data from `/api/reviews/{reviewId}` and updates UI.

### Rendering
- Shows token usage and warning banner when estimated tokens are high.
- Streams findings into `DiffViewer` with active diff text.
- Displays summary and completion messaging.

## How It Connects To Other Files
- Calls `/api/reviews` to create a review.
- Calls `/api/reviews/{id}/stream` via `EventSource`.
- Calls `/api/reviews/{id}` to refresh final review state.
- Renders `DiffViewer` for inline annotations.
- Uses `ReviewFindingView`, `ReviewRecord` types from `src/lib/review/types.ts`.

## Important Design Choices
- No external state manager; all state is local for simplicity.
- SSE is preferred over polling to get near-real-time updates.
- Parsing JSON helpers are permissive (`undefined` on parse failure), letting users continue editing.

Tradeoffs:
- Simplicity favors fewer dependencies but adds manual event and error handling complexity.
- Alert-based share-link copy may be replaced later with better UX.

## Things A Junior Dev Should Notice
- `EventSource` object is created and never explicitly closed on cleanup path when component unmounts; long-lived tabs could accumulate listeners in unusual re-render patterns.
- `safeParse` and `parseProjectContext` silently accept partially correct JSON, which improves UX but can mask invalid inputs until backend validation.
- `files` upload strips path directories (`file.name`) and ignores relative paths.
- Findings are appended to state over time; order is determined by arrival order from stream events.

## Code Review Lens
- Correctness risks:
  - Ensure `reviewId` from create request matches subsequent stream URL.
  - Ensure JSON parsing for findings doesn’t drop critical payload fields.
- Edge cases:
  - Switching `inputType` while files are loaded.
  - Unclear behavior when stream is interrupted and `done` never arrives.
- State consistency:
  - Temporary `review` status may temporarily differ from persisted status.
- Async/cleanup concerns:
  - Missing explicit teardown may keep listeners if component lifecycle changes.
- Accessibility:
  - Error/loading states are mostly visible but should be considered for screen readers.

## Common Change Scenarios
1. Add a new `inputType`.
  - Add UI fields, validation readiness check, and preview serialization support.
2. Improve streaming UX.
  - Add progress percentage and reconnect logic.
3. Add local persistence for form state.
  - Use session storage and keep project context across reloads.
4. Add validation hints before submit.
  - Surface schema errors in-place instead of only after post response.

## Suggested Exercises
- Change one input mode to be disabled if required fields are empty and confirm with submit payload.
- Add a derived warning when `diffText` contains no `@@`.
- Introduce a synthetic finding via API response and verify merge behavior in the list.
- Create a test scenario where `safeParseJson` fails for `finding` event and observe UI behavior.

## Observed Facts vs Inference

### Observed from code
- Form submission starts by posting the preview to `/api/reviews`.
- SSE events are mapped by event name directly.
- Findings and usage counters are updated in-place as events arrive.

### Inference / likely intent
- The component is intentionally single-page and local-state focused to keep onboarding and iteration fast.
- Cleanup and reconnection behavior were likely deferred for MVP simplicity.
