## ADDED Requirements

### Requirement: CON-313 A Claude chat shows its Codex turns in its history
A Claude session that went on in Codex (CON-97) SHALL show, when it is opened again or reloaded, the owner's messages
and Codex's answers from its Codex thread's rollout together with the Claude part, turn by turn in time order. The
console's own text before the owner's words (memory, the other engine's context) SHALL never show.

#### Scenario: The owner reopens a main chat that moved to Codex
- **GIVEN** a Claude chat about three emails, then moved to Codex, where the owner asked "keep me after the emails"
- **WHEN** the owner opens the chat again
- **THEN** it shows the email talk, then "keep me after the emails" and Codex's answer
- **AND** not the Claude context the console put before the owner's words
