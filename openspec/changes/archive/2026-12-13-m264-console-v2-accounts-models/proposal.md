# m264: Console v2 AI accounts and Models as the approved prototype (m235 sections J and K)

## Why
The m235 checklist, J1 to J4 and K1: Codex accounts hide behind a "Codex accounts ›" row, the accounts head is a brand pill, a
refresh button and a long paragraph, Add account is four columns on top of the page, there is no note on quotas, and a model
row shows a raw id ("sonnet", "Default default").

## What changes
- CON-239: Claude, Codex and This PC accounts are cards of one grid (provider icon, "Claude · id", the note, the limit bars with
  "Resets in …", a "Claude default" or "Codex default" pill, Edit, Remove). The separate Codex page is gone; its address opens
  AI accounts.
- CON-240: the head is a grey outline tag "Defaults for new conversations" and one Add AI account button; no refresh button, no
  long paragraph.
- CON-241: Add AI account (and Edit) is a card under the grid, in two columns, with a Provider choice (Claude token, or
  Codex ChatGPT sign-in or API key). The ChatGPT sign-in box stays as it was.
- CON-242: a footer note on the 5-hour and weekly quotas.
- CON-243: a model row has its engine's icon, the readable name ("Opus 5.5"), one grey line and a round check.

Not built: Codex has no quota numbers in the console, so a Codex card says the CLI reports its quota when it can.
