# m297: Codex accounts show their quota left

## Why
On a phone the owner wants to see, before picking a GPT account, how much of its 5-hour and weekly quota is left and when
each resets. Today a Codex row in the account menu says "Codex · no usage data here", the active Codex account of a Codex
chat has nothing under it, and a Codex card in AI accounts has a fixed line. Codex itself tells the quota of its signed-in
account: `codex app-server` answers `account/rateLimits/read` with the percent used of each window and its reset time.

## What changes
- CON-299, CON-300, CON-301 (new): the console reads each ready Codex account's quota from `codex app-server` (stdio JSON lines: initialize,
  initialized, account/rateLimits/read) on the account's own sign-in, never a model call, thread, login or reset, and never
  Codex's local session files (they are shared between accounts). `GET /api/codex-usage` gives `{name, five_hour, seven_day}`
  with `{used, resets_at}` like Claude's, or a short error code. A Codex meter shows what is left (100 − used, worked out
  once in the page), with "left" in words; the colour still follows the percent used. Kept a minute, one read per account at
  a time, two at once; a failed read keeps the last good numbers of the same sign-in, marked with their time; a removed or
  newly signed-in account drops a late read.
- CON-271: a Claude chat's Codex rows show their two bars instead of the grey line.
- CON-239: a Codex card shows its bars instead of "its quota comes from the signed-in CLI".
- CON-242: the foot note says Claude shows what is used and Codex what is left.

New settings: `codex_usage_timeout` (15 s, one read at most), `codex_usage_ttl` (60 s, a read is kept this long).
