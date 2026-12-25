## ADDED Requirements

### Requirement: CON-188 Floating bottom navigation on a phone
On a phone the bottom navigation SHALL be a floating pill like the approved design: centred, at most 380px wide, rounded
corners, a soft line and shadow, a see-through background with a blur, a gap under it, and the picked tab on
`--brand-soft`. It SHALL stay in the page flow so it never covers the message box. On a computer the dock SHALL stay as it is.

#### Scenario: A phone
- **WHEN** the console opens at 390 by 844
- **THEN** the navigation is a rounded pill in the middle with a gap under it, and the picked tab has a tinted background

#### Scenario: A computer
- **WHEN** the console opens at 1280 by 800
- **THEN** the navigation is the square dock at the start side
