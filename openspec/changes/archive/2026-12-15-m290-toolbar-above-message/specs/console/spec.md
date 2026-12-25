## ADDED Requirements

### Requirement: CON-288 The message toolbar never covers the words
The hover toolbar of a message (CON-276) SHALL sit above the message's top edge at its inline end, mirrored in Persian,
for the owner's message and the answer. When the list's top would cut it, it SHALL sit under the message's bottom edge;
only when neither edge is in view, at the visible top inside the message. It SHALL stay open while the mouse moves from
the message onto it.

#### Scenario: A message in the middle
- **GIVEN** a chat with several messages on a computer
- **WHEN** the owner hovers an answer with room above it
- **THEN** the toolbar's bottom edge is at the answer's top edge and none of its words is covered

#### Scenario: The first message
- **GIVEN** the first message at the very top of the list
- **WHEN** the owner hovers it
- **THEN** the toolbar sits under the message, inside the list

## MODIFIED Requirements

### Requirement: CON-276 A message's actions with a mouse
With a mouse, a chat message SHALL show a toolbar (Reply, Copy message, More) at its end while hovered, never on its
words (CON-288). A right click, or More, SHALL open a menu: Reply (as CON-155), Copy message (words as read), Copy as
Markdown (text as written), a line, then Delete message in red. A touch screen SHALL show neither.

#### Scenario: Copy as Markdown
- **GIVEN** an answer "The **tests** pass." on a computer
- **WHEN** the owner right-clicks it and picks Copy as Markdown
- **THEN** the clipboard holds `The **tests** pass.`, and Copy message would give `The tests pass.`

#### Scenario: A phone
- **GIVEN** a chat on a phone
- **WHEN** the owner touches or long-presses a message
- **THEN** no toolbar or message menu shows and the pull to reply still works
