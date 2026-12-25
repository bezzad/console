## ADDED Requirements

### Requirement: CON-91 Why there is no usage
An account whose usage cannot be read SHALL show the reason as visible text under "No usage data", never only in a tooltip. A PC with no Claude login SHALL say so and point to the token accounts in the same list. A failed read SHALL name its cause: no answer, or Claude's HTTP code with its message.

#### Scenario: No Claude login on the PC
- **GIVEN** the PC has no Claude login and the app's default is This PC
- **WHEN** the owner opens the header usage menu on a phone
- **THEN** the This PC row shows "No usage data" and a line saying the PC is not signed in and to pick the token account
