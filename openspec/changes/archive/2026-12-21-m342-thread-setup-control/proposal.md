# m342 · Console: the main session sets each thread's account, model and effort

## Why
The owner opens each project and picks its model in the chat. The main session should decide the setup of each thread
(account, model, effort), change it later, see the accounts' usage, and hear when a thread's account is almost full, so
the threads stay fully under its control. The default model and effort settings are then in the way.

## Design (short)
- Hand: `[[console:thread]] {"title", "task", "account"?, "model"?, "effort"?}`. Not given: the thread takes the main
  chat's model and effort (on the same engine), the main chat's account as today (CON-224, CON-325).
- Control: `[[console:control]] {"title", "action": "setup", "account"?, "model"?, "effort"?}`. A new account continues a
  paused, stopped or failed task where it stopped (CON-327, CON-360); a model or effort applies from the thread's next turn.
- Usage: a line `[[console:usage]]` in the main session's answer; the console answers in its next message with each
  Claude and Codex account (5-hour and 7-day use and reset, or why unknown), the default accounts, the models that are on
  and the efforts of each engine (and of each Codex model). Never a token. Same line format as the other console lines.
- Event: a working thread whose account passes `thread_limit_warn` % of a window is reported once per window reset; a
  limit itself stays the one CON-327 report.
- Only accounts the owner added and models that are on are accepted; everything else is refused with its reason.

## What Changes
- CON-375: the hand's `account`, `model` and `effort`, and inheritance from the main chat.
- CON-376: the `setup` control (and `account` for the main session too).
- CON-377: the `[[console:usage]]` report.
- CON-378: the near-limit report (`thread_limit_warn`).
- CON-379: the orchestrator's rule lists them, with an example.
- Modified: CON-121, CON-142, CON-168, CON-173, CON-183, CON-354: no default model or effort for sessions, threads or
  projects; Settings › Models keeps the permissions, the threads switch and the threads' engine and permissions. Old saved
  values are ignored and dropped.

## Capabilities
### New Capabilities
None.
### Modified Capabilities
- `console` adds CON-375 to CON-379 and changes CON-121, CON-142, CON-168, CON-173, CON-183, CON-354.

## New settings
- `thread_limit_warn` (percent, default 90; 0 turns it off; 50 to 100).

## Removed settings
`thread_model`, `thread_effort`, `main_model_codex`, `main_effort_claude`, `main_effort_codex`, a project's `main_model`
and `thread_model`; `main_model_claude` keeps only a local model chosen as the default in the account menu.

## Impact
`Threads.cs`, `Chat.cs`, `Config.cs`, `Api.cs`, `Store.cs`, `Resume.cs`, `Usage.cs`, `web/settings.js`, `web/project.js`,
`web/chat.js`, `web/net.js`, `web/i18n.js`, tests, `docs/CONSOLE.md`, `docs/CONSOLE-UI.md`.
