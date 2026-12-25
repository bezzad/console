# m305: a Codex chat's header shows its quota left

## Why
When the console's main chat runs on GPT (Codex), the header's account button shows only a person icon and the
account's name: no rings and no numbers, while a Claude chat shows both limit windows. The account menu (CON-301)
already shows every Codex account's quota left, so the numbers exist. Two causes in `Console/web/chat.js`:
`acctChip()` draws a Codex chat's button as an icon and a label only, and `loadCodexUsage()` reads Codex quotas only
while a menu or AI accounts shows them, never for the header.

## What changes
- CON-312 (new): in a Codex chat the header's account button shows the Codex account's two rings and both numbers of
  what is left ("96% left · 99% left" as "96% · 99%"), each coloured by its percent used, after the account's name; its
  tooltip and accessible name say "left". The console reads that account's quota when the button shows it, and again on
  the usage tick while it shows it. No data shows "–", never 0. A move to Codex waits on the same button (CON-95, CON-271).

No new setting.
