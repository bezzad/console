## ADDED Requirements

### Requirement: CON-318 The account menu refreshes every account's usage
The account menu (the header's and a chat's) SHALL have a round Refresh icon button beside Close. One press SHALL read
every Claude and Codex account again, never from the cache, with the button busy (`aria-busy`, the moving skeleton) until
the answer. Then the menu SHALL show the new numbers and one toast the result: `ok`, `error` with a plain reason when the
network is down, or `info` with how many accounts were not read.

#### Scenario: A refresh reads every account again
- **GIVEN** the account menu open, with Claude and Codex accounts
- **WHEN** the owner presses Refresh
- **THEN** the button is busy until the console answers, the menu shows the new numbers and an `ok` toast says they are updated

#### Scenario: No network
- **GIVEN** no account can be reached
- **WHEN** the owner presses Refresh
- **THEN** an `error` toast says the network is not reachable and the button is ready again

### Requirement: CON-319 Each account shows when its numbers were read
Each account's numbers in the account menu SHALL show the time they were read ("Updated 14:32", page digits). A Claude read
that fails SHALL keep the last good numbers of the account, marked stale with their time and the reason; with none, the
reason alone shows.

#### Scenario: A failed read keeps the last numbers
- **GIVEN** a Claude account read once with numbers
- **WHEN** a later read fails
- **THEN** the console gives the same numbers with `stale`, their time `at` and the reason `why`

### Requirement: CON-320 A refresh reads all accounts at once, each with a short limit
`POST /api/usage/refresh` SHALL read every Claude and Codex account at once and answer `{claude, codex}` in the shapes of
`/api/usage` and `/api/codex-usage`. A Claude read, the PC login's own refresh included, SHALL end after `usage_timeout`
seconds (10 by default). One slow or broken account SHALL never hold back or fail the others.

#### Scenario: A slow account does not hold the others
- **GIVEN** one Claude account whose API never answers and another one that answers
- **WHEN** the page asks for a refresh
- **THEN** the answer comes within about `usage_timeout` seconds, with the second account's numbers and the first one's reason
