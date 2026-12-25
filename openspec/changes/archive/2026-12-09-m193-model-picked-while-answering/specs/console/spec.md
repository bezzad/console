## ADDED Requirements

### Requirement: CON-141 A model picked while answering is the session's at once
A model the owner picks while the session answers (CON-104) SHALL be recorded as the session's own model (CON-133) at
once, not only at its next message. A close, a console restart or an update before that message, or a message sent
while it answers, SHALL NOT bring the session back to its old model or to the page's default.

#### Scenario: Closed before the next message
- **GIVEN** a session that answers on the default model
- **WHEN** the owner picks `claude-sonnet-5-5`, sends a message mid-answer, and the chat closes before the next message
- **THEN** it reopens with `--model claude-sonnet-5-5`, while the page shows the app's default
