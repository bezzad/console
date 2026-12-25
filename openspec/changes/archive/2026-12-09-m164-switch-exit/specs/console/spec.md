## ADDED Requirements

### Requirement: CON-87 A switch shows no false error
The console SHALL NOT send an "exit" event for a Claude process it stops on purpose (a switch of engine, model, effort,
mode or account, or a memory change); only a process that ends by itself does, with its own error lines.
A switch refused because Claude is answering SHALL send the chat's state again, so the picker shows the real setup.

#### Scenario: Local model to Claude
- **GIVEN** a chat whose Claude process runs after a turn
- **WHEN** the owner switches the model or engine
- **THEN** the page gets the new state and no "exit" event
