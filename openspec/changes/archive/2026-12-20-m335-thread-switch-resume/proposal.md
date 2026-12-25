# m335 · A thread's own account switch continues its task

## Why
When the owner switched a thread's account from the thread's own chat, its task a usage limit paused (or that stopped by
itself) did not go on. The main session goes on after such a switch, and so does a thread switched from its card (CON-327).

## What Changes
- A switch of the account (Claude) or Codex account from a thread's own chat, by the owner, queues the thread's paused
  task, or the task that stopped by itself (a limit, a closed chat, a restart), once to go on in the same session.
- The switch itself is plain: no compact, carry or "continue" message; the queued task's "Go on" turn is the only prompt.
- An owner's or main session's stop, a question and a permission wait stay as they are. The main session gets one line.

## Capabilities
### Modified Capabilities
- `console` adds CON-360.

## New settings
None.

## Impact
The embedded console's chat and thread code, the console tests and `docs/CONSOLE.md`. No UI change.
