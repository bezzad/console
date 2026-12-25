## ADDED Requirements

### Requirement: CON-271 A Claude chat lists the Codex accounts
While Codex is on, a Claude chat's account menu SHALL list the Codex accounts last, under "Codex (GPT)", each with the
code icon, its name and one grey line instead of usage bars. A pick SHALL move the chat to Codex on that account and
SHALL show as done only when the console's state says so (CON-95). While Claude answers, a pick SHALL change nothing.

#### Scenario: Move a chat to Codex
- **GIVEN** an idle Claude chat and a Codex account `gpt`
- **WHEN** the owner opens the chat's account menu and taps `gpt` under "Codex (GPT)"
- **THEN** the rings wait with a skeleton, the console gets the Codex account and the engine, and the chat goes on with Codex on `gpt`
- **AND** new sessions still start on the app's default

#### Scenario: While Claude answers
- **GIVEN** a Claude chat while Claude answers
- **WHEN** the owner taps a Codex account
- **THEN** an error says to stop the answer first and the chat stays on Claude
