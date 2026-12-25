## ADDED Requirements

### Requirement: CON-336 A limited pill shows its reset hour
When a usage pill is limited (CON-330) and the reset time is known, the pill SHALL show the reset hour beside its clock,
in page digits, with the weekday when the reset is more than 20 hours away. With no known reset the pill SHALL show the
clock alone. The tooltip and accessible name SHALL stay as in CON-330.

#### Scenario: Reset at 14:30
- **GIVEN** a chat whose account hit its limit, resetting at 14:30
- **WHEN** the owner looks at its usage pill
- **THEN** the pill shows the red clock and "14:30" beside it

#### Scenario: Reset not known
- **GIVEN** a chat whose account hit its limit with no reset time
- **WHEN** the owner looks at its usage pill
- **THEN** the pill shows the red clock alone
