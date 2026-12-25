## ADDED Requirements

### Requirement: CON-140 A thread's card shows its real state
A thread SHALL be working while any chat of its session runs a turn, also one opened later for a new task, a tap or a
reopen. Each new run SHALL send its card as working; a thread's chat that closes SHALL send its card at once (stopped
mid-turn, else its last state). The card, the threads list and the header count SHALL show this state live.

#### Scenario: A new task after the thread ended
- **GIVEN** a thread that is done and whose chat was closed
- **WHEN** the main session hands it a new task with the same title
- **THEN** its card and the threads list say working while it runs, never stopped, then done

#### Scenario: Stopped mid-turn
- **GIVEN** a working thread
- **WHEN** its chat is closed
- **THEN** its card says stopped at once
