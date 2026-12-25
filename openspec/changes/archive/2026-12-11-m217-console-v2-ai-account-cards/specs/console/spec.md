## ADDED Requirements

### Requirement: CON-171 AI accounts as cards like the approved prototype
The Settings page `#settings/accounts` SHALL show each AI account as a card in a grid of two columns (one on a phone), with no card around the page. A card SHALL have the account's icon, name and detail, the radio that makes it the default of new sessions, both limit bars with their reset times, and a footer with a Default badge, Edit and Remove. The toolbar above the grid SHALL have the "Defaults for new conversations" tag, Refresh and Add account.

#### Scenario: One card per account
- **WHEN** the console has the PC account and two more
- **THEN** the grid shows three cards, the default one marked and filled, and each card shows its 5-hour and weekly bars

#### Scenario: Limit reached
- **WHEN** an account's 5-hour or weekly use is 100%
- **THEN** its card shows a red line saying the limit is reached

#### Scenario: The PC account
- **WHEN** the card is the PC account
- **THEN** it has no Edit or Remove and its footer says System account

#### Scenario: Both languages
- **WHEN** the page is Persian
- **THEN** the cards mirror and the numbers are in page digits
