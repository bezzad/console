## ADDED Requirements

### Requirement: CON-74 Choose the models
⚙︎ Settings SHALL have a Models card with one part per engine (Claude, Local Ollama, Codex), a switch per engine and per model, Turn all off and on, custom models and a filter. It SHALL be kept on the PC. The pickers SHALL offer only engines and models that are on, and `default` always; at least one of Claude and Codex SHALL stay on. An open session SHALL keep its model.

#### Scenario: A model turned off
- **GIVEN** the owner turns off `haiku` for Claude
- **WHEN** the page reads the state
- **THEN** the Claude models no longer have `haiku`, the full list still has it, and it is listed as off

#### Scenario: Local models off
- **WHEN** the owner turns off the engine `ollama`
- **THEN** no `ollama:` model is in the Claude models

#### Scenario: Custom model
- **WHEN** the owner adds `claude-custom-1` to Claude
- **THEN** it is in the Claude models; a name that starts with `-` or has a space gets 400

#### Scenario: The last engine
- **GIVEN** Codex is off or not installed
- **WHEN** the owner turns off Claude
- **THEN** it gets 400 and Claude stays on

#### Scenario: Default stays
- **WHEN** the page turns off `default`
- **THEN** `default` is still in the models

#### Scenario: From Settings
- **WHEN** the owner opens ⚙︎ Settings → Models, filters, turns a model off and adds a custom one, in both languages and both themes
- **THEN** the Chat card's model picker shows only the models that are on, with the custom one, and nothing scrolls sideways
