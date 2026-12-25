# m156: mixed Persian and English answers read right; every text of a turn is shown

## Why
Owner (2026-12-07, iPhone, v2.20.0): a Persian answer with English words, `code` or a numbered list shows broken. The
numbers "3." and "4." jump to the wrong side, a list item that starts with bold English goes to the line end, and
English words or code in a Persian sentence mix up its word order. Also, a text Claude writes between tool calls may
not show in the chat.

## What changes
- CON-76: each block of an answer (paragraph, list, heading, table cell) gets its own direction. It is right to left
  when at least a third of its words (code left out) are Persian, else left to right. A list takes one direction for
  all its items, so the numbers stay on one side, and a list split by an empty line keeps its numbers (3., 4.). In a
  right-to-left block every English run is isolated (`<bdi>`), and inline code is isolated, so they never flip the
  Persian around them.
- CON-77: every text of a turn is shown, live, after a reconnect and when the session is opened in the middle of a
  turn. The console keeps the turn's texts and tools in its backlog before the streaming pieces (it drops the pieces
  of a finished text first); a page that missed events reloads the transcript; a finished text replaces its streaming
  box in place; a page that opens a running session catches up from the event the transcript ends at.
- `docs/CONSOLE-UI.md`, `docs/CONSOLE.md`. Tests: client unit test for the markdown, e2e at iPhone size with a mixed
  Persian and English answer, console black-box test for a long turn.

## Not changing
- No new setting.
