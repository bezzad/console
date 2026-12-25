## ADDED Requirements

### Requirement: CON-290 The GPT models of the Codex accounts
Codex's models SHALL be "default", then the models each signed-in Codex account's own `models_cache.json` lists
(visibility `list`, in Codex's order, each once, only safe names), then the custom ones. The chat's model menu SHALL have a
group for every engine that is on (Claude, then Codex), then the local models.

#### Scenario: Two Codex accounts
- **GIVEN** this PC's Codex lists gpt-6.2-sol and hides gpt-reserve, and the account gm lists gpt-6.2-sol and gpt-6-luna
- **WHEN** the page reads the state
- **THEN** Codex's models are default, gpt-6.2-sol and gpt-6-luna

#### Scenario: The menu of a Claude chat
- **GIVEN** Codex is installed and on
- **WHEN** the owner opens the model menu in a Claude chat
- **THEN** it shows the Claude group and the Codex group with "GPT-6.2-sol"

### Requirement: CON-291 The model decides the engine
A GPT (Codex) model SHALL run on Codex with the chat's Codex account; a Claude or local model SHALL run on Claude with its
Claude account; "default" keeps the engine. The page SHALL move the chat when the picked model is of the other engine, and
the console SHALL apply the same rule to a chat it opens, a config message and a thread's setup.

#### Scenario: A GPT model in a Claude chat
- **WHEN** the owner picks GPT-6.2-sol in a Claude chat
- **THEN** the chat goes on with Codex on its Codex account, with gpt-6.2-sol

#### Scenario: A Claude model in a Codex chat
- **WHEN** a config message asks for claude-opus-5-5 in a Codex chat
- **THEN** the chat goes on with Claude on its Claude account

### Requirement: CON-292 Codex without a network says so
A Codex error that names no address ("Reconnecting... waiting for network", "error sending request") SHALL show one red
line: "Codex: cannot reach the model's server: check this PC's network, DNS, proxy or VPN".

#### Scenario: No network
- **GIVEN** Codex reports "Reconnecting... waiting for network (Connection failed: error sending request)"
- **WHEN** the turn fails
- **THEN** the chat shows only that line
