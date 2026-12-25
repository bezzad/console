## MODIFIED Requirements

### Requirement: CON-188 Floating bottom navigation on a phone
On a phone the bottom navigation SHALL be a bar docked to the bottom edge of the screen, edge to edge, with a soft line
on top, a see-through background with a blur, no rounded corners and no gap under it, in Safari and in the iPhone
home-screen app. Its buttons SHALL sit in a centred row at most 380px wide, and the picked tab SHALL be on
`--brand-soft`. It SHALL stay in the page flow so it never covers the message box. On a computer the dock SHALL stay as
it is.

#### Scenario: A phone
- **WHEN** the console opens at 390 by 844
- **THEN** the navigation is a bar on the bottom edge, as wide as the screen, and the picked tab has a tinted background

#### Scenario: A computer
- **WHEN** the console opens at 1280 by 800
- **THEN** the navigation is the square dock at the start side

### Requirement: CON-201 The phone's bottom bar sits close to the bottom edge
On a phone the bottom bar's background SHALL reach the very bottom edge of the screen, under an iPhone's home bar, in
Safari and in the home-screen app. In the iPhone home-screen app, where WebKit gives the page a viewport shorter than
the screen by the status bar's height, the console SHALL take the whole screen, so no empty band is left under the bar.
The home-bar inset (`env(safe-area-inset-bottom)`) SHALL be padding inside the bar, never a margin under it, so its
buttons stay above the home indicator. With no home bar (Android) the bar's buttons SHALL sit in its middle, with equal
room above and below and no margin around the bar. Toasts SHALL stay above the bar.

#### Scenario: An iPhone home bar
- **WHEN** the console opens on an iPhone 15 (393 by 852) with a 34px home-bar inset, in English or Persian
- **THEN** the bar's bottom is the screen's bottom, and its buttons end at least 34px above it

#### Scenario: The iPhone home-screen app
- **GIVEN** the console as an iPhone home-screen app on a 393 by 852 screen, whose viewport WebKit makes 393 by 793
- **WHEN** it opens, in English or Persian
- **THEN** the console fills the screen from its top to its bottom, the bar's bottom is the screen's bottom, and its
  buttons end at least 34px above it

#### Scenario: No home bar
- **WHEN** the console opens at 390 by 844 on a screen with no home-bar inset
- **THEN** the bar's bottom is the screen's bottom

#### Scenario: Android
- **WHEN** the console opens at 412 by 915 on Android, in English or Persian
- **THEN** the bar's bottom is the screen's bottom, it has no margin, and each button's middle is the bar's middle

#### Scenario: A phone turned sideways
- **WHEN** the console opens on an iPhone 15 turned sideways (852 by 393)
- **THEN** the navigation is the dock at the start side (CON-154), the full height, with no gap under it
