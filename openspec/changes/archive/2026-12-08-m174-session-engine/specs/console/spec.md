## ADDED Requirements

### Requirement: CON-97 A session keeps its own engine
The console SHALL reopen a session on the engine it last ran on, whatever the page sends; a never switched session SHALL
run on Claude. A chat's engine pick SHALL never change the default of new sessions. A Codex chat's account menu SHALL
list the Claude accounts under "Back to Claude" to bring the chat back.

#### Scenario: Another session after a Codex chat
- **GIVEN** a session switched to Codex, and another one never switched
- **WHEN** the page opens the other one while it still shows Codex
- **THEN** it opens on Claude with the default model and effort
- **AND** the first one reopens on Codex until it is switched back

#### Scenario: Back to Claude from the account menu
- **GIVEN** an idle Codex chat and a Claude account `work`
- **WHEN** the owner opens the chat's account menu and taps `work` under "Back to Claude"
- **THEN** the chat goes on with Claude on `work`, and new sessions still start on the app's default
