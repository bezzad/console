## ADDED Requirements

### Requirement: CON-175 Chat list cards like the approved prototype
A chat card in the Sessions list SHALL show the chat's title, then one line with its last prompt (none when unknown), then chips for its state, its provider and model and its project (icon, then name), then a last line with its own account and the time of its last use. Pin, Threads and Archive (or Delete) SHALL be small quiet icon buttons at the bottom end of the card, 36 px on a phone, and SHALL not cover the last line. What each button does SHALL not change.

#### Scenario: A card with a last prompt
- **WHEN** a chat has a last prompt, the account "work" and a project
- **THEN** the card shows its title, the prompt on one line, the model and project chips, and "work · time" last

#### Scenario: Both languages
- **WHEN** the page is Persian
- **THEN** the card mirrors, the project icon comes before its name, and the page does not scroll sideways on a phone
