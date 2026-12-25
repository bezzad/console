## ADDED Requirements

### Requirement: CON-239 One grid of AI account cards
Settings → AI accounts SHALL show every Claude account, every Codex account (when Codex is on this PC) and This PC in one
grid of cards. A tap on a card SHALL make it the default of its provider for new conversations. There SHALL be no "Codex
accounts" row; the old Codex address SHALL open AI accounts.

#### Scenario: Card content
- **WHEN** the owner looks at a card
- **THEN** it shows the provider icon, name, "Provider · id", the note, Edit and Remove (never on This PC), a pill "Claude default" or "Codex default" on its provider's default, and for Claude the 5-hour and weekly bars with "Resets in …" (a Codex card says its quota comes from the signed-in CLI)

#### Scenario: Two providers
- **GIVEN** Claude accounts pc and work, Codex accounts pc and side
- **WHEN** the owner opens AI accounts
- **THEN** four cards share one grid, work and pc carry their provider's default pill, and a tap on side makes it Codex's default

### Requirement: CON-240 The accounts head
The head SHALL be one grey outline tag "Defaults for new conversations" at the start and one Add AI account button at the end,
on one centre line. There SHALL be no refresh button and no long explanation.

#### Scenario: The head
- **WHEN** the owner opens AI accounts
- **THEN** the head has the grey tag and one button

### Requirement: CON-241 Add AI account is a card under the grid
Add AI account SHALL open a card under the grid with two columns: Name (id) and Display name, Note across, Provider; for Claude
the token, for Codex the connection method (ChatGPT sign-in or API key) and the key. Edit SHALL open the same kind of card.
Only one of the two SHALL be open.

#### Scenario: Provider
- **WHEN** the owner opens Add AI account and picks Codex
- **THEN** the token field is hidden and the connection method shows

### Requirement: CON-242 A note on the quotas
AI accounts SHALL end with a note that quotas use the 5-hour and weekly windows, are separate from the context ring and the
token history, and that open conversations keep their own account.

#### Scenario: The note
- **WHEN** the owner opens AI accounts
- **THEN** the note stands under the grid and the forms

### Requirement: CON-243 Model rows
A row of the default model list SHALL show its engine's icon in a tile, the model's readable name ("Sonnet", "Opus 5.5",
"Default model"), one grey line (for the Claude families what they are for, for the default "The engine's own default model",
for a local model "Runs on this PC", else the id) and a round check at the end. It SHALL never show a raw id as its name.

#### Scenario: Three Claude models
- **GIVEN** the models default, sonnet and claude-opus-5-5
- **WHEN** the owner opens Settings → Models
- **THEN** the rows are named Default model, Sonnet and Opus 5.5, each with an icon, one line and a check
