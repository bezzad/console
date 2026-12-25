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
On a phone the bottom bar's background SHALL reach the bottom edge of the viewport, never past it, in Safari and in
the iPhone home-screen app. An installed app's root SHALL be 100vh high, so iOS grows a short viewport to the screen,
and SHALL take the bar's colour. The home-bar inset SHALL be padding inside the bar, never a margin under it. With no
home bar the buttons SHALL sit in the bar's middle, with no margin around it. Toasts SHALL stay above the bar.

#### Scenario: An iPhone home bar
- **WHEN** the console opens on an iPhone 15 (393 by 852) with a 34px home-bar inset, in English or Persian
- **THEN** the bar's bottom is the screen's bottom, and its buttons end at least 34px above it

#### Scenario: The iPhone home-screen app
- **GIVEN** the console as an iPhone home-screen app on a 393 by 852 screen, whose viewport is 393 by 793 (WebKit's
  short viewport) or 393 by 852
- **WHEN** it opens, in English or Persian
- **THEN** the console and the bar end at the viewport's bottom, never past it, the bar's buttons end at least 34px
  above it, and the root is 100vh high

#### Scenario: No home bar
- **WHEN** the console opens at 390 by 844 on a screen with no home-bar inset
- **THEN** the bar's bottom is the screen's bottom

#### Scenario: Android
- **WHEN** the console opens at 412 by 915 on Android, in English or Persian
- **THEN** the bar's bottom is the screen's bottom, it has no margin, and each button's middle is the bar's middle

#### Scenario: A phone turned sideways
- **WHEN** the console opens on an iPhone 15 turned sideways (852 by 393)
- **THEN** the navigation is the dock at the start side (CON-154), the full height, with no gap under it

## ADDED Requirements

### Requirement: CON-252 Dialogs stay inside the safe area
On a phone every console dialog SHALL start under the status bar and notch (`--safe-top`: the top inset, 16px more in
the iPhone home-screen app, as CLI-128) and SHALL end above the home bar and the console's bottom bar, 12px clear of
both; a taller one SHALL scroll inside. One shared rule on `dialog.modal` SHALL do it for every dialog.

#### Scenario: Project settings on an iPhone
- **GIVEN** an iPhone 15 with a 75px top inset and a 34px home bar, in English or Persian
- **WHEN** the owner opens a project's settings, or any dialog (a question, New project, threads) with tall content
- **THEN** its top is at least 87px from the screen's top and its bottom at least 12px above the bottom bar
