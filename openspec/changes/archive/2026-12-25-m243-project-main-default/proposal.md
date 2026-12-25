# m243: A project session is its main session, with no question

## Why
The owner (2026-12-12): opening a project session showed "This is not the main session of …" with a button, and after
pressing it another agent went on with the work, not this session. Entering a project's session should always mean
working with its main (parent) session. General chats have no project and no files, so nothing is unclear there.

## What changes
- CON-152: a project chat the owner opens new, or writes in, becomes the project's main session by itself. The note and
  its "Make it the main session" button are gone. `POST /api/projects/main` stays for tools and tests.
- CON-122: the orchestrator rule says the main session hands edits, builds, tests and long research to threads and
  watches them, but does a step-by-step task with the owner in the chat itself (for example: open Kafka and check that
  the message arrives).
