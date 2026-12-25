## ADDED Requirements

### Requirement: CON-299 The Codex quota is read from Codex
The console SHALL read each signed-in Codex account's 5-hour and weekly quota from `codex app-server` (stdio JSON lines:
initialize, initialized, account/rateLimits/read) on the account's own sign-in (CON-62). It SHALL never ask a model, sign
in, reset or read Codex's session files for it. `GET /api/codex-usage` SHALL give each account's `five_hour` and
`seven_day` as `{used, resets_at}`, or a short error code; never Codex's message, a token or a path.

#### Scenario: One read, in order, on the account's own sign-in
- **GIVEN** this PC's Codex and the account `qa`
- **WHEN** the page asks for the Codex quotas
- **THEN** each runs `codex app-server` once, `qa` with its own `CODEX_HOME` and file sign-in, and sends initialize, initialized, then account/rateLimits/read
- **AND** no model is asked and every app-server it started has ended

#### Scenario: The windows of the general Codex limit
- **GIVEN** an answer with another limit first and the codex limit's windows the other way round
- **WHEN** the console reads it
- **THEN** the 300-minute window is `five_hour`, the 10080-minute one `seven_day`, both from the codex limit, and `resetsAt` seconds become the reset time

### Requirement: CON-300 Codex quota reads are kept and stay apart
A read SHALL be kept `codex_usage_ttl` seconds, one at a time per account and two accounts at once, and SHALL end with its
process after `codex_usage_timeout` seconds. A failed read SHALL keep the last good numbers of the same sign-in, marked
stale with their time. A read that ends after its account was removed or signed in again SHALL be dropped. A window past
its reset SHALL be read again.

#### Scenario: A failure stays apart
- **GIVEN** an account whose Codex does not answer and another one that answers
- **WHEN** the page asks for the Codex quotas
- **THEN** the answering account shows its numbers at once, and the other one, after the timeout, its last numbers marked stale

#### Scenario: Signed in again during a read
- **GIVEN** a read of `qh` under way
- **WHEN** the owner removes `qh` and adds it again
- **THEN** the late read is dropped and `qh` shows the numbers of its new sign-in

### Requirement: CON-301 A Codex quota shows what is left
A Codex window SHALL show the percent left, 100 − used, worked out once in the page, with "left" in words; the number, the
bar, its tooltip, `aria-valuenow` and `aria-valuetext` SHALL say the same, and the colour SHALL follow the percent used. A
Claude window SHALL keep showing the percent used. A window with no data SHALL never show 0. A row SHALL use the numbers
of its own engine and name: `pc` may be a Claude and a Codex account at once.

#### Scenario: The example of the request
- **GIVEN** the Codex account `gpt` with 4% used of its 5 hours and 1% of its week
- **WHEN** the owner opens the account menu of a Claude chat
- **THEN** the `gpt` row under "Codex (GPT)" shows "96% left" and "99% left" with their reset times

#### Scenario: Left, not used
- **GIVEN** Codex windows with 0, 20, 80 and 100 percent used
- **WHEN** the owner opens the menu
- **THEN** they show 100% left (a full bar), 80% left, 20% left in the warning colour and 0% left (an empty bar) in red
- **AND** a Claude window with 100% used shows 100%, a full red bar

## MODIFIED Requirements

### Requirement: CON-271 A Claude chat lists the Codex accounts
While Codex is on, a Claude chat's account menu SHALL list the Codex accounts last, under "Codex (GPT)", each with the
code icon, its name and its 5-hour and weekly windows of quota left (CON-301), or "not signed in". A pick SHALL move the
chat to Codex on that account and SHALL show as done only when the console's state says so (CON-95). While Claude
answers, a pick SHALL change nothing.

#### Scenario: Move a chat to Codex
- **GIVEN** an idle Claude chat and a Codex account `gpt`
- **WHEN** the owner opens the chat's account menu and taps `gpt` under "Codex (GPT)"
- **THEN** the rings wait with a skeleton, the console gets the Codex account and the engine, and the chat goes on with Codex on `gpt`
- **AND** new sessions still start on the app's default

#### Scenario: While Claude answers
- **GIVEN** a Claude chat while Claude answers
- **WHEN** the owner taps a Codex account
- **THEN** an error says to stop the answer first and the chat stays on Claude

### Requirement: CON-239 One grid of AI account cards
Settings → AI accounts SHALL show every Claude account, every Codex account (when Codex is on this PC) and This PC in one
grid of cards. A tap on a card SHALL make it the default of its provider for new conversations. There SHALL be no "Codex
accounts" row; the old Codex address SHALL open AI accounts.

#### Scenario: Card content
- **WHEN** the owner looks at a card
- **THEN** it shows the provider icon, name, "Provider · id", the note, Edit and Remove (never on This PC), a pill "Claude default" or "Codex default" on its provider's default, and the 5-hour and weekly bars with "Resets in …": used for Claude, left for Codex (CON-301), or why there are none

#### Scenario: Two providers
- **GIVEN** Claude accounts pc and work, Codex accounts pc and side
- **WHEN** the owner opens AI accounts
- **THEN** four cards share one grid, work and pc carry their provider's default pill, and a tap on side makes it Codex's default

### Requirement: CON-242 A note on the quotas
AI accounts SHALL end with a note that quotas use the 5-hour and weekly windows, that Claude shows what is used and Codex
what is left, that they are separate from the context ring and the token history, and that open conversations keep their
own account.

#### Scenario: The note
- **WHEN** the owner opens AI accounts
- **THEN** the note stands under the grid and the forms
