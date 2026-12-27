## MODIFIED Requirements

### Requirement: CON-150 The parent's threads grouped by state in the threads panel
The threads panel of a main session SHALL show its threads as the approved prototype: a group per state (Running,
Waiting on you, Queued, Blocked, Stopped, Resolved, Cancelled) with its count and a fold, and one card per thread: its
state's icon, title, model, done steps in percent, time and a meter. Each card SHALL offer the controls that fit its
current task (CON-145); a tap on the card opens the thread.

Every control by which the owner cancels a thread's task or closes a thread (a card's Cancel, Close all stopped, and End
or Archive in a thread's own chat) SHALL first ask in the page's own box, never the browser's `confirm()`. The box SHALL
name the thread, or for Close all stopped say the count, say in one sentence that this is for good, and that the chat
history stays where there is one. It SHALL have a button that keeps (never labelled Cancel) and a red one with the
step's own word. Keep, Esc and a tap outside SHALL send nothing. A task that is no longer the one asked about when the
owner confirms SHALL NOT be cancelled, and the page SHALL say so. Closing only a view (the pane's Back, a sheet's Close),
Stop, and the automatic cleanup of finished threads SHALL NOT ask. The main session's `[[console:control]]` and the API
are unchanged.

#### Scenario: Controls
- **WHEN** the owner taps Stop on a running thread, or the priority step on a waiting one, or confirms its Cancel
- **THEN** the console gets that control for the thread (`POST /api/threads/control`) and the card moves to its new group

#### Scenario: A Cancel by accident
- **WHEN** the owner taps Cancel on a thread, then Keep it, Esc or outside the box
- **THEN** no control is sent and the task stays as it was

#### Scenario: Close all stopped asks once
- **WHEN** the owner taps Close all stopped and confirms the box with the count
- **THEN** those threads that are still stopped are closed

#### Scenario: End in a thread's chat
- **WHEN** the owner taps End or Archive in a thread's own chat
- **THEN** the chat ends only after the box is confirmed

#### Scenario: Groups
- **GIVEN** a main session with a done thread, a running thread, a queued one and one blocked by the running one
- **WHEN** the owner opens the threads panel
- **THEN** the groups are Running, Queued, Blocked, Resolved in that order, and the blocked card names its prerequisite
