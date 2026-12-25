# m303: a Codex main session hands tasks to threads

## Why
The owner ran a project's main session on Codex (GPT-6.3-astra). It never opened a thread and did all the work itself.
The console gave the orchestrator rule (CON-122, CON-143..CON-147, CON-305) only to Claude (`--append-system-prompt`),
and read the `[[console:thread]]` and `[[console:control]]` lines only from Claude's answers. A Codex main session never
heard the rule, and its lines would have been shown as text.

## What changes
- CON-311 (new): a main session on Codex gets the same orchestrator rule, with the console memory, and its thread and
  control lines are taken as Claude's are: the tasks are queued, the cards shown, the lines hidden.
