## Context

The settings preview, activity page and export all read `GET /api/audit`. The current sealed newline format and CLI are in CON-07. Console and CLI processes can both write to the log.

## Goals / Non-Goals

Keep the existing audit format, export, storage version and access gate. Make just the Activity log page browse, follow and clear audit entries.

## Decisions

- Add `GET /api/audit/page` with `before` and `after` cursors for older pages and live catch-up. Read only the ranges needed for a bounded result. Include the current generation in cursors so clear invalidates in-flight history. Keep `GET /api/audit` for current callers and export.
- The existing event streams belong to a session or terminal. Use bounded, visibility-scoped reads for audit events, which may be written by a CLI process. Reuse the settings lifecycle and the shared request, Button and danger confirmation helpers.
- Use the existing atomic 0600 write helper for `POST /api/audit/clear`. Serialize append and replacement across processes and build the sealed marker before replacement. Derive the actor from the verified request.
- Keep a bounded set of rendered log entries and allow scrolling further using server cursors. Use the existing log and settings styles and a synthetic gallery sample.

## Risks / Trade-offs

An append or a clear may occur while the page is reading. Keep older and newer cursors separate, discard stale replies, and refresh after a generation change.
