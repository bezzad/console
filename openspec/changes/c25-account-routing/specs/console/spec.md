## ADDED Requirements

### Requirement: CON-557 One place says which account may get work
The scheduler, the main session's move, the AI Gateway, the usage report, a new chat and the check before a start SHALL ask one
place whether an account may get work, or why not: deleted, suspended or signed out. By itself the console SHALL pick only such an
account. It SHALL pick the machine's own sign-in (`pc`) only when its engine has no other account, or when it is the one default
(CON-321) or the main session's account.

#### Scenario: A main session on Codex hands work to Claude
- **GIVEN** a main session on Codex, the Claude account `a1`, and `pc` signed out of Claude
- **WHEN** it hands a task that needs Claude
- **THEN** the thread runs on `a1` with a model that is on, and nothing is started on `pc`

### Requirement: CON-558 A refused sign-in takes an account out until it works again
When an engine refuses an account's sign-in, in a turn or in Claude's usage read (401), the console SHALL give it no work by
itself, also after a restart, until its sign-in changes, a turn on it works or its usage is read. A usage limit, a busy server
and a network failure SHALL NOT do this. A turn that works on `pc` SHALL count as signed in at once. The owner's own message
SHALL still go to it. The console SHALL keep only a short hash of the sign-in.

#### Scenario: A refused sign-in and a new one
- **GIVEN** the accounts `a1` and `b1`, and Claude refuses the sign-in of `a1`
- **WHEN** tasks are queued, the console restarts and more tasks are queued
- **THEN** they run on `b1`; after a new token for `a1` a task may run on `a1` again

#### Scenario: Another failure
- **WHEN** the usage read of an account answers 500, or a turn on it meets a usage limit
- **THEN** the account is not signed out

#### Scenario: This computer's own sign-in is back
- **GIVEN** Claude's program said that `pc` is signed out
- **WHEN** a turn on `pc` works
- **THEN** `pc` counts as signed in at once, not only when the program is asked again

### Requirement: CON-559 A deleted account is gone at once
Deleting an account SHALL take it out of every list, cache and choice at once. If it was the default, the default SHALL move to
another account of its engine that may get work, else to `pc` unless it is signed out, else to the other engine's. Nothing SHALL
run on `pc` in the place of a deleted account: a chat on it SHALL refuse the message with its name and what to do. Work a limit
paused on it SHALL go back to the queue only where automatic resume is on and did not give up.

#### Scenario: The default is deleted
- **GIVEN** the default `a1`, the account `b1` and an open chat on `a1`
- **WHEN** the owner deletes `a1` and sends a message in that chat
- **THEN** the default is `b1`, the message is refused and nothing is started; after a restart the default is still `b1`

#### Scenario: Paused work where automatic resume is off
- **GIVEN** a thread a limit paused on `a1`, in a project with automatic resume off
- **WHEN** the owner deletes `a1`
- **THEN** the thread stays paused and nothing is started

### Requirement: CON-560 A pinned account is never replaced
A task whose account was named by the owner or the main session SHALL NOT run on another one. When that account was deleted, is
suspended or is signed out, the task SHALL wait, and its card and one message to the main session SHALL say why and what to do.
It SHALL go on when the account may get work again or another account is named.

#### Scenario: Deleted while the task waits
- **GIVEN** a waiting task pinned to `b1`
- **WHEN** the owner deletes `b1`
- **THEN** the task does not start, and the main session is told once that `b1` is not there any more; after a setup with `a1` it runs on `a1`

### Requirement: CON-561 The account is checked again at the start of a task
Just before a task is sent, its account and model SHALL be checked again; when they may not be used the task SHALL go back to the
queue, not counted as a failed start. A task whose sign-in was refused SHALL go back too and go on in its own session, told to
check what was already done, on another account that fits; the main session SHALL be told. After `route_start_tries` refusals of
one account it SHALL fail.

#### Scenario: Refused in the middle
- **GIVEN** a thread on `a1` that already used a tool, and the account `b1`
- **WHEN** Claude refuses the sign-in of `a1`
- **THEN** the same task goes on on `b1` in the same session, once, and the main session hears which account needs a new sign-in

### Requirement: CON-562 The console says why no account takes a task
When no account may take a task, its card and one message to the main session SHALL name each account and its reason. The usage
report, the gateway's options and the page SHALL say that a signed-out account needs a new sign-in. The task SHALL start by
itself when an account may get work again.

#### Scenario: Nobody is signed in
- **GIVEN** a task that needs Claude, `a1` refused and `pc` signed out
- **THEN** the task waits, the reason names `a1`, and the usage report marks it; after a new token for `a1` the task runs
