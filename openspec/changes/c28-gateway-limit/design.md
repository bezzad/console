# Design

## Context

Both queues take a fresh snapshot of cached usage at dispatch. A read may still be pending or stale. The preferred account used to outrank known room. This explains a possible choice only.

## Goals / Non-Goals

Keep one request and the existing deadlines. No client retry, setting or second scheduler.

## Decisions

- Record refusal times by engine and account in the sealed request. Requeue under the existing lock before waking the scheduler. Use the same quota pool for both paths.
- Accept only a final refusal after a stream of known harmless events. The final reply buffer alone loses evidence on tools and notices.
- Use the notice timestamp and reported reset. For older Claude transcripts recover a clock reset relative to that message in its time zone.

## Risks / Trade-offs

- A changed event format could hide work. Fail closed on unfamiliar output.
- A missing reset could cause a loop. Exclude that account for the rest of the request.
