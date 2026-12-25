## Why
The owner saw "Default model" on a queued thread's card while its Task routing details named the model. The card reads the
model only from an open chat or a kept session (`Threads.ModelOf`), and a queued thread has neither. An ended thread whose
model was never kept said the same. The word "default" tells a user nothing.

## What Changes
- A thread's card, its own page and a session's card name the exact model: what the engine reported, else what the thread
  is set to, else what the router chooses for the queued task now.
- The router's choice of a waiting task is kept up to date: a setup command, a model turned off or a new rule changes it.
- The console learns the full name of an alias (`sonnet`) from Claude's own report and keeps it with its model list.
- No model yet says "Model not chosen yet"; an old ended thread with no record says "Model not recorded".
- "Default model" and its Persian text, and the texts nothing used, are gone.

## Capabilities
### Modified Capabilities
- `console` model names of threads and sessions

## Impact
`agent/Dalan.Agent/Console` (threads, scheduler, model list, page), docs and tests. Two new keys in the store: `model_names`,
and `next` on a waiting task. No new setting.
