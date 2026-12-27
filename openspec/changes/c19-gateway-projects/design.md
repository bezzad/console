# Project chats

## Context

The scheduler reserves an account before opening a chat. Gateway records are sealed and already distinguish queued,
running and final states. The text-only engine check is specific to the empty folder.

## Goals / Non-Goals

Keep one queue, one chat runner and one token. Leave the larger profile plan paused. No new tool filter or sandbox.

## Decisions

- Resolve the project and files at admission and again before launch. Bind the queued record to the selected project
  and folder so a later settings change cannot redirect work. Reject traversal and unsafe links.
- Reserve a separate number of project runs under the same queue lock. Keep account eligibility and project routing.
- Separate a pending API request from text-only execution. Reuse normal chat prompts, permission events and tool
  handling, retaining request cancellation and final-message capture. Keep system text out of process arguments.
- Codex exec cannot ask for approvals. Use existing protected workspace support for compatible edits and refuse modes
  the engine cannot honor. Never fall back to unrestricted execution.
- Add an authenticated options read under the existing checks. Return only safe display names and account availability.

## Risks / Trade-offs

- Another program of the same OS user can read the token. Keep project access off by default and warn before enabling it.
- A file or plugin can give the AI hostile instructions. File hints are no access boundary. The owner must trust the
  project and caller and review actions, especially with automatic permissions.
- Validation cannot freeze a working tree. Recheck before launch and retain normal tool policy throughout.

## Migration Plan

Missing settings disable the feature. Old request records stay text only. Turn project access off before rollback.
