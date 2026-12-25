# m317: Refresh every account's usage from the account menu

## Why
When the office VPN is down, only Codex accounts keep their numbers; Claude's reads fail. After the network comes back the
owner has no way to read them again by hand: the AI accounts page lost its refresh button in m264 (CON-240, the approved
prototype). A Claude read that fails also drops its last numbers and shows no time, so old data and no data look alike.

## What changes
- CON-318 (new): the account menu (header and chat) has a round Refresh button beside Close. One press reads every Claude
  and Codex account again now, never from the cache. The button is busy (moving skeleton, `aria-busy`) until the answer;
  then one toast: ok, some accounts not read, or the network is not reachable.
- CON-319 (new): every account in the menu shows when its numbers were read ("Updated 14:32"). A Claude read that fails keeps
  the last good numbers marked stale, with their time and reason, as Codex does (CON-300).
- CON-320 (new): `POST /api/usage/refresh` reads every account at once; each Claude read (with the PC login's refresh) ends
  after `usage_timeout` seconds, so one slow or broken account never holds the others.
- CON-240 stays: no refresh button returns to AI accounts; the menu's button replaces it.

New setting: `usage_timeout` (10 s, one Claude usage read at most).
