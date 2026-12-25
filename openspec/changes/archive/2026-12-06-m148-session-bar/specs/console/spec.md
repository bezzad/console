## MODIFIED Requirements

### Requirement: CON-68 Session header and composer alignment
The console SHALL show the same app header, including its version and Settings button, on every view. Inside a chat the
session bar SHALL be one row: a state dot without words (the state in its tooltip and for screen readers), the session's
account with its usage ring and percents, the title with its project, then End, Archive and New session as icon buttons
with tooltips. There SHALL be no Session details panel. The account panel SHALL appear below the bar in the page flow.

#### Scenario: Narrow active chat
- **WHEN** a session is displayed on a narrow phone in Persian or English
- **THEN** the bar is one row, its title and account can shorten to fit, and the composer actions align with the message field
- **AND** opening the account panel leaves the bar, chat and composer available without horizontal scrolling

#### Scenario: Session details and settings
- **WHEN** the owner points at End, Archive or New session
- **THEN** each shows its name as a tooltip and has it as its accessible label, with no visible text
- **AND** the app Settings button stays in the app header
