## ADDED Requirements

### Requirement: CON-92 The console watches a session's pull requests
The console SHALL watch every GitHub pull request link (`https://github.com/OWNER/REPO/pull/N`) in a session's AI text
or tool result, at most `pr_watch_max` per session, with `gh pr view` every `pr_watch_interval` seconds, also with no
page open, for `pr_watch_hours` at most. The list SHALL be kept in the store. A state SHALL be `pending`, `success`,
`failure`, `open` (no checks), `merged` or `closed`. `pr_watch` off SHALL stop it.

#### Scenario: A new pull request
- **GIVEN** a chat whose Claude prints `https://github.com/o/r/pull/7`
- **WHEN** `gh` says its checks still run
- **THEN** the chat gets a `prs` event with pull request 7 in state `pending`
- **AND** `/api/sessions` lists it under that session

#### Scenario: An old link
- **WHEN** Claude prints the link of a pull request that is already merged or closed
- **THEN** it is dropped at the first check and the session gets no message about it

#### Scenario: A failed check
- **WHEN** a check ends failed, cancelled or timed out
- **THEN** the state is `failure` and the check's name is in its failed list

### Requirement: CON-93 A badge per pull request
The chat bar (after the title) and the session's card SHALL show one badge per watched pull request: `PR` and its
number, then a dot: amber and pulsing for `pending`, green for `success`, red for `failure`, violet for `merged`, grey
otherwise. Its tooltip SHALL give the title, the state and the failed checks. A merged or closed one SHALL leave after
`pr_watch_keep` seconds.

#### Scenario: CI passes
- **GIVEN** a watched pull request 7 in state `pending`
- **WHEN** all its checks pass
- **THEN** its badge `PR7` gets a green dot

#### Scenario: Open it
- **WHEN** the owner taps the badge in the chat bar
- **THEN** the pull request opens in a new tab (an `a.button`, CON-48)

#### Scenario: The Sessions page
- **GIVEN** a session with a watched pull request that is not merged or closed
- **THEN** it is listed under "Active"

### Requirement: CON-94 The session is told when its pull request changes
The console SHALL send a session one `[Console PR watch]` message when its pull request becomes `success`, `failure`,
`merged` or `closed`: the number, repository, title, failed checks and what to do. A state SHALL be told once. A busy
session SHALL get it after its turn; a session with no open chat SHALL be opened again on its account and told. Every
Claude's system prompt SHALL say it need not wait for CI.

#### Scenario: CI fails while nobody looks
- **GIVEN** a watched pull request of a session with no open chat
- **WHEN** its check `build` fails
- **THEN** the console starts Claude with `--resume` of that session
- **AND** sends it `[Console PR watch] PR #7 (o/r) … CI failed: build …`

#### Scenario: Seen at the first check
- **WHEN** the first check already finds `success` or `failure`
- **THEN** that state is not told (the AI just saw it)

#### Scenario: CI runs again
- **GIVEN** a watched pull request whose `success` was seen or told
- **WHEN** its CI runs again (a push or a rerun) and passes
- **THEN** the session is told again that CI passed

#### Scenario: Merged
- **WHEN** the watched pull request is merged
- **THEN** the session is told once that it was merged
- **AND** its badge turns violet

#### Scenario: Busy elsewhere
- **GIVEN** the session is busy in a Claude on the PC, outside the console
- **THEN** it is told at a later check
