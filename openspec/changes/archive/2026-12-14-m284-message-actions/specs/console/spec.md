## ADDED Requirements

### Requirement: CON-276 A message's actions with a mouse
With a mouse, a chat message SHALL show a toolbar (Reply, Copy message, More) at its top end corner while hovered. A right
click, or More, SHALL open a menu: Reply (as CON-155), Copy message (words as read), Copy as Markdown (text as written), a
line, then Delete message in red. A touch screen SHALL show neither.

#### Scenario: Copy as Markdown
- **GIVEN** an answer "The **tests** pass." on a computer
- **WHEN** the owner right-clicks it and picks Copy as Markdown
- **THEN** the clipboard holds `The **tests** pass.`, and Copy message would give `The tests pass.`

#### Scenario: A phone
- **GIVEN** a chat on a phone
- **WHEN** the owner touches or long-presses a message
- **THEN** no toolbar or message menu shows and the pull to reply still works

### Requirement: CON-277 Delete a message, and a message held at the limit
A message sent while the account is at its limit SHALL be held, marked "Queued", and sent when the limit resets. Delete
SHALL ask first; on a held message it SHALL remove it from the queue (`unqueue`) so Claude never gets it; on a message
that ran it SHALL only hide it in this browser and say the session's history keeps it.

#### Scenario: Delete a held message
- **GIVEN** a chat whose account hit its limit until 14:30, and two messages sent after it
- **WHEN** the owner deletes the first one and confirms
- **THEN** it leaves the chat; at 14:30 the second one is sent and the first one never is

#### Scenario: Delete a message that ran
- **GIVEN** an answer Claude gave
- **WHEN** the owner deletes it and confirms
- **THEN** it leaves this chat in this browser, also after a reload, and the session's history keeps it
