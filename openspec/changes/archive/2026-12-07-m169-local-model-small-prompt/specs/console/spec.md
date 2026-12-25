## ADDED Requirements

### Requirement: CON-90 A local model gets a small prompt
A chat on a local model (`ollama:`) SHALL start Claude Code with `--bare`, so plugins, MCP servers, skills, hooks,
auto-memory and CLAUDE.md are not sent to the model. The console's `--settings` file (deny rules, the project's other
folders, the Ollama settings) and its appended system prompt SHALL still be passed. A chat on a Claude account SHALL
NOT get `--bare`.

#### Scenario: A local model
- **GIVEN** a chat on the account `pc`
- **WHEN** the owner picks the local model `ollama:fake-local` and sends a message
- **THEN** Claude Code starts with `--bare`, `--model fake-local`, `--settings` and `--append-system-prompt`
- **AND** the deny rules still stop a read of `/etc/passwd`

#### Scenario: A Claude account
- **WHEN** a chat on a Claude account sends a message
- **THEN** Claude Code starts without `--bare`
