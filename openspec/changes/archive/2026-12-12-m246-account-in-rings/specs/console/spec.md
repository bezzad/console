## MODIFIED Requirements

### Requirement: CON-32 One session, one account
Each chat SHALL run on its own Claude account, shown on the app header's usage rings while the chat is open (CON-119), which open a menu
that lists the accounts. Picking another SHALL switch only that session: it resumes on the new account (CON-27), after
the current answer; the default account SHALL NOT change. The default account (the header outside a chat, and
Settings) SHALL be used only by sessions made after it changes. A session SHALL reopen on the account it last ran on.

#### Scenario: Only this session
- **GIVEN** two open chats on the account `pc`
- **WHEN** the page switches the first one to `work`
- **THEN** the first resumes its session with `work`'s token and the second still runs on `pc`
- **AND** the default account is still `pc`

#### Scenario: Default account
- **GIVEN** an open chat on `pc`
- **WHEN** the owner makes `work` the default account
- **THEN** the open chat stays on `pc`, and a new session starts on `work`

#### Scenario: Reopen
- **GIVEN** a session switched to `work` and closed
- **WHEN** the page reopens it
- **THEN** it runs on `work`

### Requirement: CON-75 One account menu for the app and for a chat
The console SHALL have one account menu for a chat, opened from the header's usage rings while the chat is open (CON-119); outside a chat the header
shows the app's default, whose panel shows only its usage (CON-182) and whose default is picked in Settings. A chat's pick
SHALL NOT change the app's default. Its rows SHALL be the
Claude accounts with their usage, then the local models that are on. "This PC" SHALL be listed only while it is in
use. The menu SHALL fit the screen.

#### Scenario: A chat goes on with a local model
- **GIVEN** a Claude session and a local model that is on
- **WHEN** the owner opens the account menu in the chat and taps the local model
- **THEN** the chat goes on with that model, and the header button shows the model's name
- **AND** a later tap on a Claude account brings the chat back to Claude on that account
- **AND** on the sessions list the header shows the app's default, and new sessions still start on it

#### Scenario: The app's default from the header
- **GIVEN** no chat is open
- **WHEN** the owner opens the header's panel
- **THEN** it shows the default account's usage with Token history and AI accounts under it, and no account to pick
- **AND** new sessions start on the default picked in Settings, and an open session keeps its own

#### Scenario: This PC is not listed
- **GIVEN** the accounts This PC and Work, and Work is in use
- **WHEN** the owner opens the menu
- **THEN** Work is listed and This PC is not

#### Scenario: A local model as the choice
- **WHEN** a local model is the choice of the app or of a chat
- **THEN** its button shows the model's name in place of the usage ring

#### Scenario: A Codex chat
- **WHEN** the owner opens the menu of a Codex chat
- **THEN** it lists the Codex accounts (CON-64)

### Requirement: CON-95 A switch shows only what the console confirmed
A chat's account pick SHALL show as done only when the console's state confirms it; until then the header's rings SHALL
show a moving skeleton with the picked account. The console SHALL answer every pick at once with the chat's state.
With no answer in `switch_wait` seconds the page SHALL send it again once, then show an error and the account in use.
Only a person's pick SHALL switch a session's account.

#### Scenario: Confirmed
- **GIVEN** an idle chat on `pc`
- **WHEN** the owner picks `work` from the header's rings in the chat
- **THEN** the rings show a moving skeleton with `work` until the state says `work`, then "This session goes on with work"

#### Scenario: While Claude answers
- **GIVEN** a chat on `pc` while Claude answers
- **WHEN** the owner picks `work`
- **THEN** the console answers at once with the account `pc` and `next_account` `work`, and the page says it goes on with `work` after this answer

#### Scenario: Lost
- **GIVEN** a chat whose stream is dead though the page thinks it is open
- **WHEN** the owner picks `work` and nothing answers within `switch_wait` seconds
- **THEN** the page says the console did not answer, reconnects and sends the pick again
- **AND** when that is not answered either, it shows an error and the rings show `pc` again, never "switched"

### Requirement: CON-119 The header account follows the page
The app header's usage rings SHALL show the account of the page: inside a chat or a thread, that chat's own account (or
its Codex account or local model), its name and usage in the tooltip; elsewhere the app's default (new sessions only).
Inside a chat a tap on the rings SHALL open that chat's account menu (CON-75), the current one marked Active; a pick
SHALL switch only that chat. Elsewhere it SHALL open the default's usage panel (CON-182). The chat header SHALL have no
account button.

#### Scenario: In a chat
- **GIVEN** the default account is `work` and an open chat runs on `pc`
- **WHEN** the owner taps the header's rings in the chat
- **THEN** the rings show `pc`'s usage and its menu marks `pc` Active, and a pick of `work` there switches only that chat
- **AND** on the sessions list the rings show `work` and open its usage panel

#### Scenario: On a phone
- **GIVEN** a chat on a 320 px wide phone
- **WHEN** the owner looks at the chat header
- **THEN** there is no account button on its grey line, and the header's rings are inside the screen

### Requirement: CON-182 The usage panel of the approved design
Outside a chat (CON-119) the header rings' panel SHALL show, as the approved design, "Account usage" with the account and its engine under it,
the account's 5-hour and 7-day windows, each with its "% used", a bar and its reset, then Token history and AI accounts.
It SHALL list no other account; a local model SHALL show its name and no invented limits.

#### Scenario: One account's windows
- **GIVEN** the default account Work at 30% of its 5 hours and 90% of its week
- **WHEN** the owner opens the header's panel
- **THEN** it shows "Work · Claude", "5-hour window 30% used" and "7-day window 90% used" in red, and no account list
