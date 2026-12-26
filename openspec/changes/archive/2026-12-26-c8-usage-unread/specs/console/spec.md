## ADDED Requirements

### Requirement: CON-494 A refresh names the accounts it could not read
The toast of a refresh that could not read some accounts SHALL name each of them, only accounts the page shows: `pc`
(CON-302) only while a chat or the default runs on it. With no network for any of them the toast SHALL say that instead. A
card with old numbers SHALL say that they could not be read now, with a short safe reason when one is known (CON-91), never a
token or a provider's own text.

#### Scenario: One of two accounts fails, the hidden sign-in too
- **GIVEN** the accounts "Friend" and "Work", "Work" the default, and the hidden `pc`
- **WHEN** a refresh cannot read "Friend" and `pc`
- **THEN** the toast names "Friend" only, and its card says it could not be read now and that the sign-in expired or was refused

### Requirement: CON-495 The read time moves only after a whole read
The time of an account's numbers (CON-319) SHALL change only when the console itself read that account and got every window
that the last read had and that has not reset since. A half answer, a read that did not end in time and a failed read SHALL
keep the old numbers and their time, marked stale. A limit event of a chat MAY change the number of its window, and SHALL
NOT change the time or remove the stale mark.

#### Scenario: A half answer
- **GIVEN** an account read with both windows
- **WHEN** a later read gives only the 5-hour window
- **THEN** the console gives the old numbers and their time with `stale`

#### Scenario: A chat's limit event
- **GIVEN** an account read with both windows
- **WHEN** a chat on it reports its 7-day window
- **THEN** that number changes and the time stays

## MODIFIED Requirements

### Requirement: CON-318 The account menu refreshes every account's usage
The account menu (the header's and a chat's) SHALL have a round Refresh icon button beside Close. One press SHALL read
every Claude and Codex account again, never from the cache, with the button busy (`aria-busy`, the moving skeleton) until
the answer. Then the menu SHALL show the new numbers and one toast the result: `ok`, `error` with a plain reason when the
network is down, or `info` with the names of the accounts that were not read (CON-494).

#### Scenario: A refresh reads every account again
- **GIVEN** the account menu open, with Claude and Codex accounts
- **WHEN** the owner presses Refresh
- **THEN** the button is busy until the console answers, the menu shows the new numbers and an `ok` toast says they are updated

#### Scenario: No network
- **GIVEN** no account can be reached
- **WHEN** the owner presses Refresh
- **THEN** an `error` toast says the network is not reachable and the button is ready again
