## ADDED Requirements

### Requirement: CON-460 The Codex read keeps the free resets
`GET /api/codex-usage` SHALL give `resets` for an account Codex says has free resets: the `count` Codex gives, the earliest known expiry `expires_at`, and `redeem` when the installed Codex can use one. A count that is 0, missing or no number, stale numbers, or a passed expiry SHALL give no `resets`. A missing or failed part SHALL leave the quota as it is. Codex's own id of a reset SHALL never leave the console.

#### Scenario: Two resets
- **GIVEN** an account with 2 free resets that expire at two times
- **WHEN** the page asks for the Codex quotas
- **THEN** its `resets` has count 2 and the earlier time

#### Scenario: Only the count
- **GIVEN** Codex gives a count and no details, or the details cannot be read
- **THEN** `resets` has the count and no expiry, and the quota shows as before

#### Scenario: None or unknown
- **GIVEN** a count of 0, or an answer without the field or with a value that is no number
- **THEN** there is no `resets`, no second question to Codex, and the quota shows as before

### Requirement: CON-461 The Codex card shows its free resets
The card of a Codex account with free resets SHALL have one line with the count and the expiry, in the page's language, digits and calendar and the device's time, with the date when it is not today. With several resets it SHALL say that one of them lasts until then. Without a known expiry only the count SHALL show, and with none or unknown no line.

#### Scenario: Today
- **GIVEN** one free reset that expires today at 11:29
- **THEN** the Persian card says "۱ بازنشانی رایگان · تا ۱۱:۲۹" and the English one "1 free reset · until 11:29"

#### Scenario: Another day
- **GIVEN** two free resets, the first until 2 January 2027, and today is 25 December 2026
- **THEN** the card says "2 free resets · one until 2 January 2027 11:29"

#### Scenario: Unknown
- **GIVEN** an account whose answer has no free resets
- **THEN** its card is the same as before

### Requirement: CON-462 A notice before a free reset expires
From `codex_reset_notice` hours before the expiry (default 24, 0 to 720, a field in AI accounts; 0 is off) the open console SHALL show a notice with the account, the count and the expiry. It SHALL stay until the owner closes it, and SHALL then not come back for that reset, on any device or after a restart. The console SHALL read the quota for it at most every `codex_reset_check` seconds.

#### Scenario: Before the time
- **GIVEN** a reset that expires in 30 hours
- **THEN** there is no notice, and there is one once fewer than 24 hours are left

#### Scenario: Closed
- **WHEN** the owner closes the notice on the phone and opens the console on another device
- **THEN** it does not show there, and a later reset gets its own notice

#### Scenario: Off
- **GIVEN** `codex_reset_notice` is 0
- **THEN** there is no notice, and nothing is read for it

### Requirement: CON-463 The owner uses a free reset
When `resets.redeem` is true the card SHALL have a button that uses one free reset, after a question that names the account, the percent used now and that it cannot be undone. Only the signed-in page's confirmed request SHALL use one; no timer, thread, main session or marker. One press SHALL be one `idempotencyKey`, kept while the end is not known. The page SHALL say how it ended, never a success Codex did not confirm, and SHALL read the usage again.

#### Scenario: Used
- **WHEN** the owner presses the button and confirms
- **THEN** Codex gets one consume with one key, a toast says the limits were reset, and the card shows the new numbers

#### Scenario: Cancelled
- **WHEN** the owner presses the button and then Cancel
- **THEN** nothing is sent

#### Scenario: No answer
- **GIVEN** Codex did not answer the consume in time
- **THEN** the page says that the end is not known, and the next press sends the same key

#### Scenario: Nothing used
- **WHEN** Codex answers `nothingToReset` or `noCredit`
- **THEN** the page says so in plain words, and a later press gets a new key

#### Scenario: An older Codex
- **GIVEN** an installed Codex whose schema has no such method
- **THEN** the card shows the count with no button, and a request is refused without calling Codex

#### Scenario: A thread tries
- **WHEN** a main session or a thread writes a marker for it, or a request has no `confirm`, no csrf token or, behind Dalan, not the agent's proof (CON-85)
- **THEN** no reset is used

#### Scenario: Twice at once
- **WHEN** a second request for the account comes while the first one runs
- **THEN** it is refused, and the button is off until the first one ends and the usage was read

#### Scenario: A restart
- **GIVEN** an attempt with an unknown end
- **WHEN** the console restarts and the owner presses again
- **THEN** the same key is sent

### Requirement: CON-464 A button opens Claude's own usage page
The card of a Claude account with a subscription plan SHALL have a button, in one row with the plan page's (CON-450), that opens the setting `usage_page_claude` (default `https://claude.ai/settings/usage`) in a new tab. The address SHALL change only on the PC, with `dalan console usage-page claude`, under the rules of CON-451. The console SHALL never read, show or use a reset offer of Claude.

#### Scenario: Open it
- **WHEN** the owner presses the button of the Claude account `work`
- **THEN** Claude's usage settings open in a new tab, and the console stays where it was

#### Scenario: On a phone
- **WHEN** the two buttons do not fit one line
- **THEN** the second one goes under the first, whole and inside the card

#### Scenario: No address
- **WHEN** the owner runs `dalan console usage-page claude none`
- **THEN** no card has the button

#### Scenario: Other accounts
- **GIVEN** a Codex account, and a Claude account signed in with an API key
- **THEN** neither has the button
