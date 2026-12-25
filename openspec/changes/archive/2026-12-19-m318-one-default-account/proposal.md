# m318: One default account for both engines

## Why
Settings → AI accounts shows two defaults at once: a "Claude default" and a "Codex default". The owner says this is wrong:
like a radio button, only one account is the default at any time, shared by Claude and Codex. A new chat with no project
starts on it, so its engine (and that engine's default model) comes from the default account.

## What changes
- CON-321 (new): one default account for both engines. Picking any card (Claude or Codex) makes it the only default and
  clears the one before; it also sets the default engine (`main_engine`, CON-142) to the card's engine. The card shows one
  "Default" pill; every other card can be picked. Projects' sessions and threads keep picking their own account and never
  change the default (CON-32, CON-64, CON-95). The header outside a chat shows the default account's usage, Claude or Codex.
- Migration: no data moves. The one default is the account of the saved default engine; with nothing saved that is Claude
  (the owner's choice), and when Claude is off, Codex. No account is lost and no error shows.
- CON-239, CON-240, CON-64 change: one "Default" pill instead of "Claude default" and "Codex default"; the head tag says
  "Default for new conversations"; a Codex default also moves the default engine to Codex.
- CLI: `dalan console codex-accounts default NAME` also makes Codex the default engine.
