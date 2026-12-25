## ADDED Requirements

### Requirement: CON-68 Session header and composer alignment
Outside an active chat the console SHALL show its Settings button in the app header. Inside an active chat the console SHALL group the title, project, status and session account. An accessible details button SHALL open the agent and engine information, settings, end and archive actions. The account and details panels SHALL appear below the session header in the page flow.

#### Scenario: Narrow active chat
- **WHEN** a session is displayed on a narrow phone in Persian or English
- **THEN** its title and account can shorten to fit, its status stays visible, and the composer actions align with the message field
- **AND** opening a panel leaves the header, chat and composer available without horizontal scrolling

#### Scenario: Session details and settings
- **WHEN** the owner opens Session details
- **THEN** the panel has the available secondary actions and Escape restores focus to its button
- **AND** the app Settings button is visible again when the owner leaves the active chat view
