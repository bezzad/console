## Context

There is one pending send, one parked send and one last lost send. The composer also holds a summary's queue.
The history returns a sequence number. The page skips earlier events, so each accepted message already covered
by that number needs a row or a waiting event on join.

## Goals / Non-Goals

Free the composer immediately. Preserve order and one delivery per id. Keep the upload wait until all files
are ready, the existing controls, the thread return cache and the Tasks form.

## Decisions

- Save an ordered list under `unsent`, reading the previous single entry too. Bind entries to the chat's
  random name or session id. Move the binding on init or carry. Keep independent sends independent, even
  with identical text. Acknowledge by id. Only the head of each chat needs a delivery timer.
- Render from the list on open. Reconcile with accepted ids, user events and waiting events. Do not clear
  any composer state from an acknowledgement. Preserve refusal details until an explicit retry.
- Recover a silent stream on wake or after the configured acknowledgement wait. Back off after failure.
  Keep the existing server deduplication and distinguish a definitive refusal from a lost reply.
- Check history before the engine writes, on release from a queue and after a restart. Fill missing rows
  from accepted messages, including their attachments. A queued message needs its text and id on join.
  Keep old event fields for older pages.

## Risks / Trade-offs

A transcript can arrive between history and join. Reconcile once, including deliberate repeats. Avoid unbounded
retry traffic and avoid copying old history into the browser's persistent storage. A file still uploading keeps
the existing Cancel path. Test simultaneous panes, sign-out and late events separately.
