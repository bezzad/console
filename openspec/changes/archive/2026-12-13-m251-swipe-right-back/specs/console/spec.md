## ADDED Requirements

### Requirement: CON-206 Swipe right on an empty place to go back on a phone
On a phone, a quick, mostly sideways swipe to the right on an empty place SHALL do what Back does (CON-154), in both
languages. It SHALL NOT start on a message, the message box, a control, a part that scrolls sideways or selected text.

#### Scenario: From a thread to the projects
- **GIVEN** a thread opened from its project's main session on a phone
- **WHEN** the owner swipes right twice on an empty place of the chat
- **THEN** the main session shows, then the projects

#### Scenario: Not on a message
- **WHEN** the owner swipes right on a message, the message box or a code block, or with text selected
- **THEN** the chat stays

#### Scenario: The left edge
- **WHEN** a swipe starts in the screen's left 24px (the browser's own back)
- **THEN** this swipe does nothing

#### Scenario: A computer
- **WHEN** the screen is a desktop workspace
- **THEN** a right swipe changes nothing
