## ADDED Requirements

### Requirement: CON-98 A limited account shows on its chat
When Claude says a chat's account hit its usage limit, the chat SHALL show it: its state dot in red on the chat and on
the Sessions page, and the title "Usage limit reached" with the reset time when known. It SHALL clear at the reset
time, on a new message or on a switch of the account. The console SHALL NOT switch the account by itself.

#### Scenario: Limit hit
- **GIVEN** a chat on `pc`
- **WHEN** Claude answers with a rejected rate limit that resets at 14:30
- **THEN** the chat's dot is red and the title says "Usage limit reached · resets 14:30"
- **AND** the session's card on the Sessions page says the same in red

#### Scenario: Reset passed
- **GIVEN** a limited chat whose reset time has passed
- **WHEN** the page or the Sessions list reads its state
- **THEN** it shows the normal dot and no limit note
