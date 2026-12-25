## ADDED Requirements

### Requirement: CON-321 One default account for both engines
The console SHALL have one default account at a time, shared by Claude and Codex: the default account of the default
engine (`main_engine`, CON-142). Making any account the default SHALL also set the default engine to its engine, and
GET /api/state SHALL return `default_engine`. A new chat with no project SHALL start on it, with that engine's default
model. A chat's or thread's own pick SHALL NOT change it (CON-32). With no saved engine, Claude's is the default.

#### Scenario: A Codex pick replaces the Claude default
- **GIVEN** the default Claude account `work` and the Codex account `gm`
- **WHEN** the owner makes `gm` the default
- **THEN** GET /api/state has `default_engine` `codex` and `default_codex_account` `gm`, and AI accounts shows one card as the default, `gm`

#### Scenario: Back to Claude
- **GIVEN** the default Codex account `gm`
- **WHEN** the owner makes the Claude account `work` the default
- **THEN** `default_engine` is `claude`, and only `work` carries the Default pill

#### Scenario: Old settings
- **GIVEN** a console that saved both a default Claude and a default Codex account, and no default engine
- **WHEN** it starts with this version
- **THEN** the Claude account is the one default, and both accounts are still listed

#### Scenario: A chat's pick
- **GIVEN** the default `work` (Claude)
- **WHEN** a project's chat switches to the Codex account `gm`
- **THEN** the default is still `work` and `default_engine` is still `claude`

## MODIFIED Requirements

### Requirement: CON-64 The default Codex account and one chat's account
⚙︎ Settings SHALL set the default Codex account for new Codex chats only; no open chat SHALL move. Making a Codex account the default SHALL also make Codex the default engine, so it is the one default (CON-321).
A chat on Codex SHALL show its
Codex account beside its state, as a button that lists the Codex accounts; a pick SHALL switch only that chat, from its
next message, and SHALL NOT change the default Codex account. A chat SHALL reopen on the Codex account it last ran on.

#### Scenario: Default
- **GIVEN** the Codex accounts `pc` and `work`
- **WHEN** ⚙︎ Settings makes `work` the default Codex account
- **THEN** a new Codex chat runs on `work`, and an open Codex chat stays on its account

#### Scenario: One chat
- **GIVEN** a Codex chat on `work` and the default Codex account `work`
- **WHEN** the page switches the chat to `pc`
- **THEN** its next message runs on `pc`, and the default Codex account is still `work`

### Requirement: CON-239 One grid of AI account cards
Settings → AI accounts SHALL show every Claude account, and every Codex account (when Codex is installed) in one grid of cards,
in the owner's order of each provider (CON-303); the machine's own sign-in (`pc`) is never a card (CON-302). The grid SHALL be
one radio group: a tap on a card SHALL make it the one default for new conversations, of either provider (CON-321). There SHALL be no "Codex
accounts" row; the old Codex address SHALL open AI accounts.

#### Scenario: Card content
- **WHEN** the owner looks at a card
- **THEN** it shows the provider icon, name, "Provider · id", the note, Edit and Remove, a pill "Default" only on the one default, and the 5-hour and weekly bars with "Resets in …": used for Claude, left for Codex (CON-301), or why there are none

#### Scenario: Two providers
- **GIVEN** Claude accounts pc and work (the default), Codex accounts pc, side and gm
- **WHEN** the owner opens AI accounts
- **THEN** three cards share one grid (work, side, gm), only work carries the Default pill, and a tap on side makes it the one default

### Requirement: CON-240 The accounts head
The head SHALL be one grey outline tag "Default for new conversations" at the start and one Add AI account button at the end,
on one centre line. There SHALL be no refresh button and no long explanation.

#### Scenario: The head
- **WHEN** the owner opens AI accounts
- **THEN** the head has the grey tag and one button
