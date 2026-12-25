## ADDED Requirements

### Requirement: CON-222 A pull request belongs to the thread that made it
A pull request link SHALL be recorded on the session whose AI text or tool result showed it. A project's main chat that
has any thread SHALL NOT record one (it only mentions or merges them), and pull requests it already holds SHALL be
dropped and not shown. A thread's pull requests SHALL show on its thread card, its row in the threads sheet and its own
header. A chat with no threads SHALL keep its own pull requests as in CON-93.

#### Scenario: The main chat merges a thread's pull request
- **GIVEN** a main chat with threads, and a thread that made pull request 7
- **WHEN** the main chat prints the link of pull request 7
- **THEN** the main chat has no badge, and the thread card shows `PR7`

#### Scenario: A chat with no thread
- **WHEN** a chat with no threads prints a pull request link
- **THEN** its header and its session card show the badge

### Requirement: CON-223 The header badges never overlap
The badges of a chat header (CON-93) SHALL sit in their own row inside the title area and wrap, never under the buttons
at the end, never off the screen, at 320 px, 390 px and on a desktop, left to right and right to left.

#### Scenario: Many badges on a phone
- **GIVEN** a chat with five pull requests
- **WHEN** it opens at 320 px
- **THEN** no badge meets the title, the state dot or a button, and none leaves the screen
