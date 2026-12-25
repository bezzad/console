## Why

Owner report (console 2.128.0): the main chat of a project is on Full access, yet every Bash command shows "Claude wants
to run Bash … Allow / Deny". m249 (CON-204) fixed this only for threads.

Cause: when the console opens a chat by itself (a thread's report to the main session, the owner's thread control, a
pull request note, an auto resume), `Chat.Tell` gave no permission mode, so the chat started on `default` and asked for
every tool. The page then joined that open chat and showed its `default` mode.

## What Changes

- A chat the console opens with no mode runs on the PC's default permissions (`main_mode`, Settings › Chat), never on
  `default`. A thread keeps the thread permissions (CON-204).
- On Full access (`bypassPermissions`) the console allows every tool request at once and shows no card, for every
  session (main, general chat, thread). The deny rules and the folder policy still stop a tool. Claude's questions
  (AskUserQuestion, CON-132) still show.
- No new setting.

## Impact

- `agent/Dalan.Agent/Console/Chat.cs`, `Config.cs`
- `tests/console/test_dalan_console.py`
