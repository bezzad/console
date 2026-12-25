## ADDED Requirements

### Requirement: CON-166 The language page as the approved prototype
⚙︎ Settings → Language SHALL show "Interface language" as two choices, English (left to right) and فارسی (right to
left), the picked one checked; "Dictation" with the recognition language picked apart from the page's (Follow interface
language, English US or UK, Persian, Arabic, German, French, Spanish), kept on this device; and a preview of a Persian
message with English code that stays left to right.

#### Scenario: The dictation language
- **GIVEN** the page in Persian
- **WHEN** the owner picks English (UK) as the recognition language
- **THEN** the microphone shows EN and dictates with `en-GB`, also after the page turns English and back

### Requirement: CON-167 Device flows inside the console
⚙︎ Settings → Devices SHALL ask the kind of the new device. A phone or tablet SHALL get the QR of Dalan's one-time link
(`POST /.dalan/passkey/device`) with the time left, Copy link, New code and Cancel; when the time is up the QR goes. A
computer SHALL get the setup command with Copy and a field for its six-digit code (`POST /.dalan/passkey/approve`). A
wrong or old code, too many tries, or a console not opened through Dalan SHALL each say so. No sample QR, code or device.

#### Scenario: A phone
- **WHEN** the owner picks Phone or tablet and Continue
- **THEN** the QR of a new one-time link shows with "Works for 5:00", Copy link copies that link, and New code makes another

#### Scenario: A computer
- **WHEN** the owner picks Computer, Continue, and types a code that Dalan does not know
- **THEN** the page says the code was not found or is too old, and the code stays to fix
- **WHEN** the owner types the right code
- **THEN** the page says the computer is approved

## MODIFIED Requirements

### Requirement: CON-96 Add a device from the console's Settings
The console's Settings → Devices SHALL have "Add a device", which runs the device flows of CON-167 inside the console
with Dalan's own calls (SITE-61, SITE-62), and "Other ways" with `dalan passkey link`.

#### Scenario: The desktop
- **WHEN** the owner adds a phone in Settings → Devices on the computer
- **THEN** the QR shows in the console, and the phone that scans it makes its passkey

### Requirement: CON-43 Dictation language
Dictation SHALL use the language picked in Settings → Language (CON-166), else the page's: `fa-IR` in Persian,
`en-US` in English. A long press on the microphone (or a right click, or the menu key) SHALL open a small menu with
Persian and English; the pick is kept on this device, also when the page's language changes. There SHALL be no separate
language button; a tiny badge on the microphone SHALL show the language without making the box wider.

#### Scenario: English on a Persian page
- **GIVEN** the page is in Persian
- **WHEN** the owner long-presses the microphone and picks English, then taps the microphone
- **THEN** recognition starts with `en-US`

#### Scenario: Tap
- **WHEN** the owner taps the microphone
- **THEN** dictation starts or stops and no menu opens

### Requirement: CON-47 App settings live in Settings → App
The console's top bar SHALL NOT have a language or theme button. ⚙︎ Settings (CON-78) SHALL hold the page's own settings: the language in Language (CON-166), the tab names and the sessions outside the allowed folders in General, the theme in Appearance (CON-79). Each is kept on this device, and no other place repeats them.

#### Scenario: Change the language
- **GIVEN** the console in Persian
- **WHEN** the owner picks English in Settings → Language
- **THEN** the page is drawn again in English, left to right, and stays English after a reload

#### Scenario: Change the theme
- **WHEN** the owner picks Dark in Settings → Appearance
- **THEN** the page turns dark and stays dark after a reload

#### Scenario: A quiet top bar
- **WHEN** any view of the console is open
- **THEN** the top bar has the name, the usage and the settings button, and no language or theme button
