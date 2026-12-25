## ADDED Requirements

### Requirement: CON-154 Projects-first navigation with a back stack
The console's navigation SHALL be Projects, Chat, Terminal and Settings: a bottom bar on a phone, a dock at the start side
on a computer. Projects SHALL list each project with its active threads and open its main session. Chat SHALL show the
chat list, or the open chat when the list shows. Back (the chat's Back, the browser's back or a swipe from the back edge)
SHALL go thread → main session → the list it was opened from, and settings page → settings list, never to the Terminal.

#### Scenario: Back from a thread
- **GIVEN** a thread opened from its project's main session on a phone
- **WHEN** the owner swipes from the back edge twice
- **THEN** the main session shows, then the projects, and the Terminal never opens

#### Scenario: Settings
- **WHEN** the owner opens a settings page from the Settings tab and swipes back
- **THEN** the settings list shows

## MODIFIED Requirements

### Requirement: CON-68 Session header and composer alignment
The console SHALL show the same app header, including its version, on every view, and Settings SHALL be a tab of the
navigation (CON-154). Inside a chat the session bar SHALL have two rows: a state dot without words (the state in its
tooltip and for screen readers) and the title; then the chat's model (CON-120) and its project, and End, Archive and New
session as icon buttons with tooltips. There SHALL be no Session details panel. The model panel SHALL appear below the bar
in the page flow.

#### Scenario: Narrow active chat
- **WHEN** a session is displayed on a narrow phone in Persian or English
- **THEN** its title and model can shorten to fit, and the composer actions align with the message field
- **AND** opening the model panel leaves the bar, chat and composer available without horizontal scrolling

#### Scenario: Session details and settings
- **WHEN** the owner points at End, Archive or New session
- **THEN** each shows its name as a tooltip and has it as its accessible label, with no visible text
- **AND** Settings stays in the navigation
