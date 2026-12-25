## MODIFIED Requirements

### Requirement: CON-68 Session header and composer alignment
The console SHALL show the same app header, including its version and Settings button, on every view. Inside an active chat the console SHALL group the title, project, status and session account. An accessible details button in the session controls SHALL open the agent and engine information and end and archive actions. The account and details panels SHALL appear below the session header in the page flow.

#### Scenario: Narrow active chat
- **WHEN** a session is displayed on a narrow phone in Persian or English
- **THEN** its title and account can shorten to fit, its status stays visible, and the composer actions align with the message field
- **AND** opening a panel leaves the header, chat and composer available without horizontal scrolling

#### Scenario: Session details and settings
- **WHEN** the owner opens Session details
- **THEN** the panel has the available secondary actions and Escape restores focus to its button
- **AND** the app Settings button stays in the app header

## ADDED Requirements

### Requirement: CON-69 Independent account usage windows
The Claude account picker SHALL display each available 5-hour and weekly limit separately with its percentage used and reset time. Missing usage or reset data SHALL be labeled unavailable, independently for each window.

#### Scenario: The weekly quota is exhausted
- **GIVEN** one account has used zero percent of its 5-hour quota and one hundred percent of its weekly quota
- **WHEN** the owner opens the account picker
- **THEN** both percentages and reset times are visible with their respective window labels
- **AND** the app header does not present either percentage as an overall quota
