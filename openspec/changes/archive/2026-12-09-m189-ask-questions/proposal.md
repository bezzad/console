# m189: the model's questions get a real form

## Why
Owner (2026-12-09): when Claude asks a multiple-choice question (its `AskUserQuestion` tool), the console shows the
Allow/Deny card. Allow sends the tool's own input back with no `answers`, so Claude hears no answer ("I got no reply").

## Cause
`can_use_tool` for `AskUserQuestion` is how Claude Code asks the host for the answers: the host must allow it with
`updatedInput` = the questions plus `answers` (question text → chosen label; several labels joined with ", "; the
typed text for Other). The console answered every `can_use_tool` the same way (allow with the input unchanged).

## What changes
- CON-132 (new): an `AskUserQuestion` request is a question, not a permission: the page shows a question form in a
  `dialog.modal` (header chip, question, options with their description, one or many, Other with its own text, Send and
  Cancel); the tool's card shows questions and answers in words, never raw JSON; Send allows the tool with the answers; Cancel denies it with a clear message; a late page sees it again.

## Codex
`codex exec --json` (the console's Codex turn) has no tool that asks the user: it never waits for an answer, so there is
nothing to show for Codex.

## Not changing
No new setting. Other tools keep the Allow/Deny card (CON-27).
