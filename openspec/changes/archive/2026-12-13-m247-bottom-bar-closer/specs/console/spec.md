## ADDED Requirements

### Requirement: CON-201 The phone's bottom bar sits close to the bottom edge
On a phone the floating bottom bar (CON-188) SHALL leave only `--space-s` (8px) under it when there is no home bar.
With a home bar it SHALL go into the inset and keep only `--console-space-sm` (12px) of it, never less than 8px.
Toasts SHALL stay above the bar. This replaces the site's "larger of 12px and the home bar" for this bar only.

#### Scenario: No home bar
- **WHEN** the console opens at 390 by 844 on a screen with no home-bar inset
- **THEN** the gap between the bar and the bottom edge is 8px

#### Scenario: An iPhone home bar
- **WHEN** the home-bar inset is 34px
- **THEN** the gap under the bar is 22px, not 34px or more

#### Scenario: A phone turned sideways
- **WHEN** the console opens at 740 by 360
- **THEN** the navigation is the dock at the start side (CON-154), the full height, with no gap under it
