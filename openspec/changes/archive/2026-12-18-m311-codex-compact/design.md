# Design

## Context
Claude's compact boundary comes from its own transcript. The console already merges Codex rollouts into history.

## Goals
Use that history for a manual Codex summary. Keep the existing confirmation, queue and thread block.
Leave automatic compaction and local models alone.

## Decisions
Apply the pending model pick first. Run a read-only, ephemeral Codex request on the selected account.
Send the previous summary, conversation text and thread brief, excluding tool output and console prompts.
Only a successful, complete answer can replace context. Save it in the sealed console store and start the
next Codex turn with it in fresh context under the same Dalan id. Keep the original files intact.

## Risks
The input uses the existing `carry_max_chars` budget for recent text, so a very long chat can lose older detail.
No new setting. A failed or interrupted summary must leave the old thread available.
