## ADDED Requirements

### Requirement: CON-204 A thread always runs on the thread permissions
A thread's session SHALL run with the thread permissions (`thread_mode`, Settings › Chat › Threads) each time it starts:
when it is made, and each time it opens again (a new task, a continue, after a usage limit or a restart, or from the
page). The page's or the main session's permissions SHALL NOT apply to a thread.

#### Scenario: Reopened by a new task
- **GIVEN** thread permissions are Full access and a thread whose chat was closed
- **WHEN** the main session gives that thread a new task
- **THEN** its session resumes with `--permission-mode bypassPermissions`
