## ADDED Requirements

### Requirement: CON-217 An empty thread and a new main chat
A thread with no message yet SHALL show the day line, the chat icon, its title and one line saying its work and result
return to the main chat. A project's new main chat with no message yet SHALL show the day line, the chat
icon, "A persistent home for <project>" and one line. The first message SHALL take the empty state's place. No empty
state SHALL show while the history loads.

#### Scenario: An empty thread
- **WHEN** the owner opens a thread that has no message yet
- **THEN** its title and the line about the main chat show under "Today"

#### Scenario: A new main chat
- **WHEN** the owner opens a project with no main session yet
- **THEN** "A persistent home for ArcaneBot" shows until the first message

## MODIFIED Requirements

### Requirement: CON-149 A thread's header
Inside a thread the chat bar SHALL show a back button to the main session at the start, the thread's title and one
state badge (its icon and word, the same states as its card) and ⋯ on one centre line, with no project gear and no
line under the title (CON-217). The threads chip
(CON-124) SHALL NOT show inside a thread.

#### Scenario: Open a thread
- **WHEN** the owner taps a thread's card
- **THEN** the bar shows the back button, the thread's title and its state, and no threads chip
