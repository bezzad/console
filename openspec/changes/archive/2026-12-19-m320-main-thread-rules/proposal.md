# m320: The main session's thread rules are part of the console

## Why
The owner kept some rules about how the main session leads its threads in the console memory (`[[console:remember]]`):
only a thread still at work takes a new task, a done or cancelled thread never does, `continue` is only for a stopped or
failed task, stopped threads that never start are closed. A new user has no such memory, so every console must carry
these rules itself. CON-305 even told the main session the opposite: give a new task to the thread of the same topic
"still open or done". Opening an ended thread again reads its whole old history (it burns tokens) and repeats its old
decisions.

## What changes
- CON-323 (new): the main session's built-in rule (Claude and Codex) adds: only a thread still at work (running, waiting
  for an answer or a permission, or queued) takes a new task on its topic; an ended one (done, stopped, failed, cancelled,
  closed) never does, the task gets a new thread with a new title; `continue` only for a stopped or failed task; a failed
  task leaves the queue only by `cancel`; a stopped task that will not go on is cancelled and its thread closed; a thread
  with a question waits for the owner's answer in its own chat; `[[console:remember]]` is only for the owner's own rules,
  never for the console's rules.
- CON-324 (new): the guard in the console: a task whose title names an ended thread of the main session goes to a new
  thread with the next free title (`Title (2)`), and the main session is told the new title. `continue` on a thread that
  works says so and does nothing.
- CON-305 changes: the thread of the same topic is reused only while it is at work.
- CON-145 changes: a closed thread takes no new task (it was "a later task reopens it").
- CON-204 changes: its scenario reopens a stopped thread with `continue` (a new task no longer reopens an ended thread).

## Not changing
- No new setting, no page change. The owner's memory stays as it is.
