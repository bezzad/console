## ADDED Requirements

### Requirement: CON-155 Swipe a message to reply
Pulling a chat message sideways past a clear point (or a double click with a mouse) SHALL put a quote of it above the
message box, with its author and a way to remove it; the sent message SHALL start with the quote and its bubble SHALL show
it, also after a reload. A short pull SHALL return the message with no reply, and a pull that starts at the screen's back
edge SHALL stay Back (CON-154).

#### Scenario: Reply to an answer
- **WHEN** the owner pulls an AI message past the point and sends a message
- **THEN** the sent message starts with the answer's quote and its bubble shows the quote

#### Scenario: A short pull
- **WHEN** the owner lets go of a message before the point
- **THEN** it goes back and nothing waits above the box
