## ADDED Requirements

### Requirement: CON-494 A refresh names the accounts it could not read
The toast of a refresh that could not read some accounts SHALL name each of them. It SHALL name and count only accounts the
page shows: the machine's own sign-in (`pc`, CON-302) only while a chat or the default runs on it. When no account could be
reached over the network, the toast SHALL say so instead. A card with old numbers SHALL say that they could not be read now,
and why in short words when a safe reason is known (the sign-in expired or was refused, too many requests, no answer, a
half answer), never a token or a provider's own text.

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
