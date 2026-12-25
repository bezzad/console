# m347: The summary question says its cost

## Why
The owner (2026-12-22): the Summarize and clear button is small and easy to hit by hand. Its question only said that the
text is replaced by a summary: not what it costs, nor that it cannot be undone.

## What changes
- CON-417: the question before a manual summary (the button; `/compact` typed in a Claude or Codex chat) says what happens, that
  earlier messages cannot come back into the model's memory, that it spends the account's limit, and the context size in
  tokens (or that it is unknown). No price: the console has no honest estimate. Cancel is first and focused; the summary
  button is red.
- Unchanged: automatic compaction (CON-100, CON-101).
