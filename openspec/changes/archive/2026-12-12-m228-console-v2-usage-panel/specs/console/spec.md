## ADDED Requirements

### Requirement: CON-182 The usage panel of the approved design
The header rings' panel SHALL show, as the approved design, "Account usage" with the account and its engine under it,
the account's 5-hour and 7-day windows, each with its "% used", a bar and its reset, then Token history and AI accounts.
It SHALL list no other account; a local model SHALL show its name and no invented limits.

#### Scenario: One account's windows
- **GIVEN** the default account Work at 30% of its 5 hours and 90% of its week
- **WHEN** the owner opens the header's panel
- **THEN** it shows "Work · Claude", "5-hour window 30% used" and "7-day window 90% used" in red, and no account list

## MODIFIED Requirements

### Requirement: CON-75 One account menu for the app and for a chat
The console SHALL have one account menu for a chat, opened from its account button (CON-119); outside a chat the header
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

### Requirement: CON-157 Usage as two concentric rings
The header's usage button SHALL show the 5-hour use as the outer ring and the weekly use as the inner ring, each with its
number in its own window's colour; its popover SHALL be a non-modal dialog that does not block the page.

#### Scenario: Two windows
- **GIVEN** an account at 30% of its 5 hours and 60% of its week
- **THEN** the outer ring is 30% full and the inner ring 60%

#### Scenario: A panel that does not block
- **WHEN** the owner opens the usage panel
- **THEN** it is a dialog with `aria-modal="false"`, the chosen account under its title, Close, and Token history
  and AI accounts at its foot
- **AND** a tab under it works at once and closes the panel
