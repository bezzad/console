## ADDED Requirements

### Requirement: CON-200 A project's chat stays as it is when the owner comes back to it
A tap on a project (the Projects list) whose chat is the one open SHALL show that chat again as it is: its messages,
its live turn, its stream and the text in its box stay, and nothing is read again. When a project's chat gets its id
(a new chat, or one carried to a new id), the page SHALL read the projects' main sessions from the PC again, so a later
tap on the project opens this chat, never an empty new one, and never asks to make it the main session.

#### Scenario: Back from the Projects list
- **GIVEN** the owner in the main session of ArcaneBot, with "draft" typed in the box
- **WHEN** they open the Projects tab and tap ArcaneBot again
- **THEN** the same chat shows with the same messages and "draft" in the box, and its history is not read again

#### Scenario: A new chat of the project
- **GIVEN** a new chat of ArcaneBot that got its id with its first message
- **WHEN** the owner opens the Projects tab and taps ArcaneBot
- **THEN** that chat shows with its message, not an empty new chat
