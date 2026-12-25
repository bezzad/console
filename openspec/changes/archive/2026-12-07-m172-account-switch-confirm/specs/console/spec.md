## ADDED Requirements

### Requirement: CON-95 A switch shows only what the console confirmed
A chat's account pick SHALL show as done only when the console's state confirms it; until then the account button SHALL
show a moving skeleton with the picked account. The console SHALL answer every pick at once with the chat's state.
With no answer in `switch_wait` seconds the page SHALL send it again once, then show an error and the account in use.
Only a person's pick SHALL switch a session's account.

#### Scenario: Confirmed
- **GIVEN** an idle chat on `pc`
- **WHEN** the owner picks `work` on the chat's account button
- **THEN** the button shows a moving skeleton with `work` until the state says `work`, then "This session goes on with work"

#### Scenario: While Claude answers
- **GIVEN** a chat on `pc` while Claude answers
- **WHEN** the owner picks `work`
- **THEN** the console answers at once with the account `pc` and `next_account` `work`, and the page says it goes on with `work` after this answer

#### Scenario: Lost
- **GIVEN** a chat whose stream is dead though the page thinks it is open
- **WHEN** the owner picks `work` and nothing answers within `switch_wait` seconds
- **THEN** the page says the console did not answer, reconnects and sends the pick again
- **AND** when that is not answered either, it shows an error and the button shows `pc` again, never "switched"
