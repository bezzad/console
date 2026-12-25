# m304: The local models stay in the account menu, last, in the owner's order

## Why
The owner reported that after m298 (the account order, CON-303) the local models (Ollama) went out of the account and
model lists. The rule is: the local models are always shown, at the end after every online account, and the owner can
order them with the grip. In the code they were never last (the Codex accounts came after them, CON-271), a Codex chat
had none, and they had no grip and no saved order.

## What changes
- CON-310 (new): every account menu of a chat (Claude or Codex) lists the local models that are on, always last, under
  their own heading; each has the six-dot grip when more than one shows, moving it only among the local models; the
  order is saved in `account_order.local` and used by the model menu and ⚙︎ Models too. In a Codex chat a tap brings the
  chat back to Claude on that local model.
- CON-75: its rows end with the local models (after the Codex accounts).

New setting: `account_order.local` (a list of `ollama:` model ids, empty at first).
