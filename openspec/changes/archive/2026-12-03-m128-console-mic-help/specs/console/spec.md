## ADDED Requirements

### Requirement: CON-46 A refused microphone is explained step by step
When speech recognition reports `not-allowed` or `service-not-allowed`, the page SHALL show its own box (not a short toast) with the steps for this device and the phone keyboard's own microphone as another way.

#### Scenario: iPhone Home Screen app
- **GIVEN** the console is open as an iPhone Home Screen app
- **WHEN** speech recognition reports `service-not-allowed`
- **THEN** a box says iOS does not allow it there, to use Safari or Chrome or the keyboard's microphone

#### Scenario: iPhone in a browser
- **WHEN** speech recognition reports `not-allowed` in Safari or Chrome on an iPhone
- **THEN** the box lists the Settings steps (microphone, Enable Dictation, open the page again)

#### Scenario: Another browser
- **WHEN** speech recognition reports `not-allowed` in a desktop browser
- **THEN** the box shows the lock icon steps and the button is not active

## MODIFIED Requirements

### Requirement: CON-43 Dictation language
Dictation SHALL use Persian (`fa-IR`) when the page is in Persian and English (`en-US`) when it is in English. A long press on the microphone (or a right click, or the menu key) SHALL open a small menu with Persian and English that switches the dictation language alone; the choice is kept on this device. There SHALL be no separate language button, and a tiny badge on the microphone SHALL show the language without making the box wider.

#### Scenario: English on a Persian page
- **GIVEN** the page is in Persian
- **WHEN** the owner long-presses the microphone and picks English, then taps the microphone
- **THEN** recognition starts with `en-US`

#### Scenario: Tap
- **WHEN** the owner taps the microphone
- **THEN** dictation starts or stops and no menu opens
