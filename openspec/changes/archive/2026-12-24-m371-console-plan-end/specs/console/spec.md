## ADDED Requirements

### Requirement: CON-447 The owner keeps the plan end date of each AI account
The edit form of every named Claude and Codex account SHALL have a plan end date and a repeat (none, monthly, yearly), typed by the owner; no date is read from a provider. One button SHALL clear the date, and an account with no date SHALL have no repeat. A wrong value SHALL be refused with nothing changed, a field that is not sent SHALL stay, and a new sign-in SHALL keep both. In Persian the form SHALL show the Solar Hijri date under the field.

#### Scenario: Save, change and clear
- **GIVEN** the account `work`
- **WHEN** the owner saves the date 2027-01-31 with a monthly repeat, and later clears the date
- **THEN** both are kept with the account after the save, and both are empty after the clear

#### Scenario: A wrong value
- **WHEN** a request sends a new display name with a date that does not exist (2027-02-30), is not `YYYY-MM-DD` or has a year outside 2000 to 2099, or with an unknown repeat
- **THEN** it is refused, and the date, the repeat and the display name stay

#### Scenario: A new sign-in
- **GIVEN** `work` has a plan end date and a repeat
- **WHEN** the owner adds `work` again with a new token
- **THEN** the date and the repeat are still there

#### Scenario: The usage refresh while typing
- **GIVEN** the owner is in the date field
- **WHEN** the usage refresh runs
- **THEN** the field keeps the focus and what was typed

### Requirement: CON-448 The account card shows when the plan ends
Each account card SHALL show the plan end date, the whole calendar days left on the device that shows the page, and that the owner entered it, in the page's language, digits and calendar. A date of another year SHALL name its year. A repeat SHALL be counted from the entered date, and a month without that day SHALL use its last day. A date that comes from the repeat SHALL be called the next end by the repeat, never a renewal.

#### Scenario: Days left
- **GIVEN** today is 14 December 2026 and `work` ends on 2027-01-05
- **WHEN** the owner opens AI accounts
- **THEN** the card says 22 days left, and in Persian "پایان پلن: ۱۵ دی · ۲۲ روز مانده · واردشده توسط شما"

#### Scenario: Around midnight
- **GIVEN** a plan that ends tomorrow
- **WHEN** the clock passes midnight
- **THEN** the card goes from one day left to today

#### Scenario: The end of a month
- **GIVEN** the date 31 January with a monthly repeat
- **THEN** the next dates are 28 February (29 in a leap year) and 31 March

#### Scenario: No repeat
- **GIVEN** a date that has passed, with no repeat
- **THEN** the card says the plan ended

#### Scenario: No date
- **GIVEN** an account with no plan end date
- **THEN** the card says quietly that no end date is set

### Requirement: CON-449 A warning before the plan ends
From `plan_warn_days` before the end (default 7) the line SHALL use the warning colour with a warning icon and the words "Ends soon"; an ended plan SHALL use it with "Plan ended". 0 SHALL turn the warning look off and leave the date and the words of an ended plan. AI accounts SHALL have a field for it, a whole number from 0 to 60, kept on the PC.

#### Scenario: The first day of the warning
- **GIVEN** `plan_warn_days` is 7
- **WHEN** eight days are left, and then seven
- **THEN** the card is quiet, and then warns

#### Scenario: Off
- **GIVEN** `plan_warn_days` is 0
- **WHEN** one day is left
- **THEN** the card shows the date and the day left with no warning
