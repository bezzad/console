## ADDED Requirements

### Requirement: CON-30 Copy a code block
Every code block of the console chat (a fenced block in an answer, the input and the output of a tool, a permission box) SHALL have a copy button at its top right, in both languages, on a phone, in the light and the dark theme. The button SHALL copy only the text of its block, and say so with a short message.

#### Scenario: Copy
- **WHEN** the owner presses the button of a code block
- **THEN** the clipboard holds the text of that block, nothing else

### Requirement: CON-31 The project on the title
The chat bar SHALL show the project of the session as a badge after its title, for a new session ("New session" and the project name) and for an open one, so the owner sees which project is picked.

#### Scenario: New session
- **WHEN** the owner starts a new session in the project `ArcaneBot`
- **THEN** the chat bar shows the title and a badge `ArcaneBot`
