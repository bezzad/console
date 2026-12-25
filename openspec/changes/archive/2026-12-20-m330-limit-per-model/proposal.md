# m330: A usage limit holds only the model that hit it

## Why
When a chat hits a usage limit with a known reset, the console holds every new message (CON-277) until the reset, even
after the owner picks another model, for example a free one. The limit belongs to the whole chat, not to the model. A
Codex thread stopped by its quota also never goes on by itself: the resume scheduler reads only Claude accounts.

## What changes
- CON-348 (new): a limit belongs to the model (and so its engine) and account that hit it. Only that model holds messages;
  back on it, they wait again until the reset. Another account clears it, as before.
- CON-349 (new): when the owner picks a model that is not limited, the held messages go at once, in order.
- CON-350 (new): a paused Codex thread or Codex main session goes on by itself after its reset: the scheduler reads the
  Codex account's quota, as it reads a Claude account's usage.
- CON-351 (new): free models never wait for a limit. Setting `free_models` (a list of model names; `*` matches any text),
  default `["*instant*"]` (the GPT Instant family; no such model is known to the console yet).

## New settings
- `free_models`: default `["*instant*"]`.

## Impact
Console only: `Chat.cs`, `Resume.cs`, `Accounts.cs`, `Api.cs`, `Config.cs`, `docs/CONSOLE.md`, black-box tests. No UI change.
