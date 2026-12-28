## Context

The console checks its fixed pack. The worker checks IndexedDB and each new file before loading TinyASR.

## Goals / Non-Goals

Keep typing independent of preparation. Keep the existing API, worker policy, audio path and browser preference key.

## Decisions

- Distinguish an absent preference from false. Reevaluate the default on dictation language changes. Explicit local mode keeps its Persian-only privacy guard.
- Schedule preparation after rendering. Reuse the pending promise and invalidate old work on cancellation. Require a fresh press for audio.
- Show the current transfer's measured progress. Keep the ring indeterminate during checks. Remove it on readiness, cancellation or failure.

## Risks / Trade-offs

A first visit uses data and worker memory. Keep the size visible, release memory when hidden and recheck stored bytes on return. Retry without recording.
