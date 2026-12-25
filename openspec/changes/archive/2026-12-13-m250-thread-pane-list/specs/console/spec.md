## ADDED Requirements

### Requirement: CON-205 A thread's card opens its thread and the list comes back beside it
A thread's card under a message SHALL open the thread it shows, found by its id (by its title only while it has no id).
When a thread opens beside its main session (CON-153), the list column MAY fold to make room, but its "Show the list"
button SHALL show and SHALL bring the list back beside both chats; closing the thread SHALL leave the list as the owner
last set it.

#### Scenario: The list comes back
- **GIVEN** a 1440px screen with a main session and its sessions list open
- **WHEN** the owner opens a thread from its card or from the threads column
- **THEN** the thread shows beside the main session, the list folds, and "Show the list" shows it again

#### Scenario: A renamed thread
- **GIVEN** a card whose thread's title changed since
- **WHEN** the owner presses the card
- **THEN** that thread opens
