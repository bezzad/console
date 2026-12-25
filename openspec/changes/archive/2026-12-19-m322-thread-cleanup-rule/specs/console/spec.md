## ADDED Requirements

### Requirement: CON-328 A thread cleans up after itself
The first message of a new thread SHALL tell it to remove the git worktrees and temporary branches it made once its task
ends (done, failed or dropped). The main session's built-in system prompt (Claude and Codex) SHALL say the same. The rule
SHALL be general and part of the console.

#### Scenario: A new thread
- **GIVEN** a console with threads on and an empty console memory
- **WHEN** the main session hands a task to a new thread
- **THEN** the thread's first message tells it to remove its worktrees and temporary branches when the task ends, and
  the main session's system prompt says the same
