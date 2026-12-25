## ADDED Requirements

### Requirement: CON-47 App settings live in Settings → General
The console's top bar SHALL NOT have a language or theme button. ⚙︎ Settings SHALL start with a General card that holds every setting of the page itself: the language (Persian or English), the theme (light or dark), the names under the bottom tab icons and the sessions outside the allowed folders. Each is kept on this device. No other card repeats them.

#### Scenario: Change the language
- **GIVEN** the console in Persian
- **WHEN** the owner picks English in Settings → General
- **THEN** the page is drawn again in English, left to right, and stays English after a reload

#### Scenario: Change the theme
- **WHEN** the owner picks Dark in Settings → General
- **THEN** the page turns dark and stays dark after a reload

#### Scenario: A quiet top bar
- **WHEN** any view of the console is open
- **THEN** the top bar has the name, the usage and the settings button, and no language or theme button
