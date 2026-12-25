## ADDED Requirements

### Requirement: CON-104 A setup picked while answering is kept
An engine, model, effort or permission mode picked for a chat while it answers SHALL be kept, never refused or dropped. The chat's state SHALL show the kept setup at once, and the chat's next message SHALL run with it; the answer running now SHALL NOT be cut.

#### Scenario: Full access while Claude answers
- **GIVEN** a chat whose Claude is answering, in "Ask every time"
- **WHEN** the owner picks Full access in ⚙︎ Settings → Chat
- **THEN** the picker stays on Full access, no error is shown, and the next message runs Claude with `--permission-mode bypassPermissions`
