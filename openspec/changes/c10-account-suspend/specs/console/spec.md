## ADDED Requirements

### Requirement: CON-497 A suspended account gets no new work
The owner SHALL be able to suspend and resume a named account of either engine; it keeps its sign-in, also over a restart.
A suspended account SHALL NOT be picked for a chat, a thread or a move, be made the default, or have its usage read; a
turn that runs on it SHALL end as usual. Suspending the default SHALL move the default to another account when there is
one.

#### Scenario: The default is suspended
- **GIVEN** the default account "Work" and another account "Friend"
- **WHEN** the owner suspends "Work"
- **THEN** "Friend" is the default, the usage of "Work" is not read and no request can pick it

### Requirement: CON-498 A chat on a suspended account asks for another
A message of a chat on a suspended account SHALL NOT go to the AI: it is refused with the account's name and what to do
(another account, or Resume). When every named account is suspended the refusal SHALL say so, and the machine's own
sign-in `pc` SHALL NOT take the work unless it is the default.

#### Scenario: The next message
- **GIVEN** a chat on an account that was suspended meanwhile
- **WHEN** the owner sends a message
- **THEN** the message is refused and the text stays; after picking another account it goes

### Requirement: CON-499 The page shows a suspended account
The account card and the account sheet SHALL say "Suspended" in words, and the account SHALL NOT be pickable there until
it is resumed. The card SHALL have Suspend or Resume. A message typed for a suspended account SHALL ask in the page's own
box.

#### Scenario: Suspend and resume on the card
- **GIVEN** Settings › AI accounts
- **WHEN** the owner presses Suspend on a card
- **THEN** the card says "Suspended", its default radio is off and the button says Resume
