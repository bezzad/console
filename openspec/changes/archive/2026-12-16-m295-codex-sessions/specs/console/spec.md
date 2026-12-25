## ADDED Requirements

### Requirement: CON-296 Codex chats are sessions
A chat begun on Codex SHALL take its Codex thread id as its session id. The session list SHALL include this PC's Codex
sessions, read from Codex's own rollout files, with engine "codex" and the GPT model, but not Codex's sub-agents or a Codex
thread under a Claude session. Opening one SHALL resume the same Codex thread, also after a console restart.

#### Scenario: A Codex chat after a restart
- **GIVEN** the owner wrote "keep me in the list" in a new Codex chat in the project work
- **WHEN** the console restarts and the owner opens the session list
- **THEN** the chat is listed with engine codex, its GPT model and the project work
- **AND** opening it and sending "again" runs `codex exec … resume <its id>`

#### Scenario: A Codex session of the terminal
- **GIVEN** Codex in the terminal wrote a session and a sub-agent in the work folder
- **WHEN** the owner opens the session list
- **THEN** the session is listed with the app codex, and the sub-agent is not
