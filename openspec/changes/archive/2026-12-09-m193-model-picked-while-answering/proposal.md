# m193: a model picked while answering stays with the session

## Why
Owner (2026-12-09): "every time I set the session's model to Sonnet, it goes back to the default".

## Causes
1. The PC still ran 2.58.0: CON-133 (a session reopens on its own model, m190) was released but not installed, as
   the automatic update waits for an idle console (CON-67) and the console was never idle.
2. On main one gap stayed: a model picked while the session answers (CON-104) lived only in the open chat until the
   next message. A close (idle, restart, update) before that message lost it, and a message sent mid-answer recorded
   the old model as the session's own, so it reopened on the old one.

## What changes
- CON-141 (new): a pick made while it answers is the session's model at once.

## Not changing
No new setting, no page change.
