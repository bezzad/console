# m168: the app's default is for new sessions only; a session never changes it

## Why
Owner (2026-12-07): picking a local model in a new session's account chip also changed the app's default in the header.
And a change of the app's default (header menu, ⚙︎ Settings) still moved the open sessions. The owner wants:
1. A session's pick (new or old) never changes the header or the app's default.
2. The app's default has no effect now: only sessions made from now on use it.

## What changes
- CON-32, CON-64: the default account no longer moves any open chat.
- CON-75: a chat's pick of a local model (or a Claude account) changes only that chat; the header and the stored
  default stay. The header shows the app's default, never the open chat's setup.

## Not changing
- A session still reopens on the account and model it last ran on.
