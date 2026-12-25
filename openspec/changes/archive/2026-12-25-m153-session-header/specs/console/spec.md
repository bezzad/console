## MODIFIED Requirements

### Requirement: CON-68 Session header and composer alignment
The console SHALL show the same app header, including its version and Settings button, on every view. Inside a chat the
session bar SHALL have two rows. The first row SHALL be a state dot without words (green when ready, the state in its
tooltip and for screen readers), then the session's full title; the row SHALL follow the title's own direction. The
second row SHALL have End, Archive and New session as icon buttons with tooltips on the right side, and the session's
account with its usage ring and percents, then its project, on the left side, in both languages. There SHALL be no
Session details panel. The account panel SHALL appear below the bar in the page flow.

#### Scenario: Narrow active chat
- **WHEN** a session is displayed on a narrow phone in Persian or English
- **THEN** the title has its own row, starts with the state dot and shortens only when it does not fit the width
- **AND** the second row has the actions on the right and the account and project on the left
- **AND** the composer actions align with the message field
- **AND** opening the account panel leaves the bar, chat and composer available without horizontal scrolling

#### Scenario: Title direction
- **WHEN** the title is English on the Persian page, or Persian on the English page
- **THEN** the state dot sits at the start of the title in the title's own direction

#### Scenario: Session details and settings
- **WHEN** the owner points at End, Archive or New session
- **THEN** each shows its name as a tooltip and has it as its accessible label, with no visible text
- **AND** the app Settings button stays in the app header

### Requirement: CON-69 Independent account usage windows
The Claude account picker SHALL be small enough for a phone: each account SHALL be one compact row with a radio circle,
its name and its 5-hour and weekly limits side by side, each a thin bar with its percentage used and reset time. Missing
usage or reset data SHALL be labeled unavailable, independently for each window. The active account SHALL have a filled
radio circle, a highlighted border and an "Active" tag, and a tap anywhere on a row SHALL pick that account.

#### Scenario: The weekly quota is exhausted
- **GIVEN** one account has used zero percent of its 5-hour quota and one hundred percent of its weekly quota
- **WHEN** the owner opens the account picker
- **THEN** both percentages and reset times are visible with their respective window labels
- **AND** the app header shows both percentages, 5-hour first, as `0% · 100%`, never only one as an overall quota

#### Scenario: Which account is active
- **WHEN** the owner opens the account picker on a 320 px phone
- **THEN** only the active account is marked Active with a filled circle, and each account row is its name line and one usage line
- **AND** a tap on another row's usage bars picks that account
