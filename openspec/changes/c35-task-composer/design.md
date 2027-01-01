# Design

## Context

Tasks already have an idempotent add key, revision checks, file ownership, per-task drafts, rewrite history and real runs. The chat has a composer with upload, speech and keyboard handling.

## Goals / Non-Goals

Keep the list usable with the phone keyboard open. Keep one editor and a separate draft per destination. Preserve the existing filters, Add Device, chat queue, run dispatch and thread history.

## Decisions

- Reuse the console composer structure, styling and helpers. Switch its destination between the list and the selected field. Preserve focus through list refreshes. Keep each submitted snapshot and its add key together until acknowledged.
- Keep uncommitted words local. Reconcile saved changes by revision. A late response belongs to its original task and must leave newer edits and uploads intact.
- Use the existing archive flag and a native select. Preserve legacy status on read and keep manual status separate from run state. Check real locks on the server as well as the page.
- Keep rewrite history for compatibility. Expose whether the latest description can be undone separately from the existence of older text.
- Use the console dialogs and file actions. Show the top corner pencil on descriptions including those with attachments. Keep the existing run card, queue actions and history.

## Risks / Trade-offs

A lost reply can duplicate a row or consume a later draft. Exercise delayed replies, retries, reloads and navigation in the browser. Cover upgrade data, archive, rewrite and real locks with the console tests. Compare CI screenshots in both directions and themes.
