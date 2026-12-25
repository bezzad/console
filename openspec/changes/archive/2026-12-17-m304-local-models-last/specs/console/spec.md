## ADDED Requirements

### Requirement: CON-310 The local models stay last in the account menu
Every account menu of a chat (Claude or Codex) SHALL list the local models that are on, always last, after every online
account, under "Local models (Ollama)". With more than one, each SHALL have the grip (CON-303), moving it only among the
local models; the order SHALL be saved in `account_order.local` and used by the model menu and ⚙︎ Models too.

#### Scenario: Last, and ordered by the owner
- **GIVEN** a Claude chat with the accounts work and home, the Codex account gpt and the local models qwen3 and gemma4
- **WHEN** the owner opens the chat's account menu and presses ↓ on qwen3's grip
- **THEN** the rows are work, home, gpt, gemma4, qwen3; only `account_order.local` is saved; the model menu lists gemma4, then qwen3

#### Scenario: A Codex chat
- **GIVEN** a Codex chat and a local model that is on
- **WHEN** the owner opens its account menu and taps the local model
- **THEN** the model is the last row, and the chat goes back to Claude on it

## MODIFIED Requirements

### Requirement: CON-75 One account menu for the app and for a chat
The console SHALL have one account menu for a chat, opened from the header's usage rings in the chat (CON-119); outside a
chat the header shows the app's default (CON-182). A chat's pick SHALL NOT change the app's default. Its rows SHALL be the
Claude accounts with their usage, in the owner's order (CON-303), then the Codex accounts (CON-271), and always last
the local models that are on, in their own order (CON-310); never `pc` (CON-302). The menu SHALL fit the screen.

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
- **GIVEN** the accounts pc and Work
- **WHEN** the owner opens the menu, with either one in use
- **THEN** Work is listed and pc is not

#### Scenario: A local model as the choice
- **WHEN** a local model is the choice of the app or of a chat
- **THEN** its button shows the model's name in place of the usage ring

#### Scenario: A Codex chat
- **WHEN** the owner opens the menu of a Codex chat
- **THEN** it lists the Codex accounts (CON-64)

