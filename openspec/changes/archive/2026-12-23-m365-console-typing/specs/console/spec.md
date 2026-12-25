## ADDED Requirements

### Requirement: CON-445 Typing keeps the chat steady
Editing a draft in English or Persian on a phone or computer SHALL preserve the chat position, both when idle and while an answer streams. New answer text follows CON-441.

#### Scenario: Type at the end
- **WHEN** the owner types or deletes a character without changing the box height
- **THEN** the key moves the messages by at most one pixel and the end remains visible

#### Scenario: Change the number of lines
- **WHEN** the box grows or shrinks at the end of the chat
- **THEN** the messages move once by the change in height to keep the end visible

#### Scenario: Edit while reading earlier messages
- **WHEN** the owner has scrolled up and types, adds a line or deletes a line
- **THEN** the message being read stays at the same screen position
