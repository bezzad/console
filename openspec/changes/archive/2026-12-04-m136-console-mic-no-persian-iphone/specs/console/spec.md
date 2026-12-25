## MODIFIED Requirements

### Requirement: CON-46 A refused microphone is explained step by step
When speech recognition reports `not-allowed`, the page SHALL show its own box (not a short toast) with the steps for this device. It SHALL NOT say that the keyboard's microphone types a given language.

#### Scenario: iPhone Home Screen app
- **GIVEN** the console is open as an iPhone Home Screen app
- **WHEN** speech recognition reports `not-allowed`
- **THEN** the box lists the same Settings steps as in a browser, and never says iOS does not allow it there

#### Scenario: iPhone in a browser
- **WHEN** speech recognition reports `not-allowed` in Safari or Chrome on an iPhone
- **THEN** the box lists the Settings steps (microphone, Enable Dictation, open the page again)

#### Scenario: Another browser
- **WHEN** speech recognition reports `not-allowed` in a desktop browser
- **THEN** the box shows the lock icon steps and the button is not active

### Requirement: CON-51 Each speech error says its own cause
Only `not-allowed` SHALL be explained as a refused permission (CON-46). `service-not-allowed` and `language-not-supported` SHALL say, on every device, that its speech recognition has no such language, and offer a button that starts dictation in the other language. Every error box SHALL show the error code and the language.

#### Scenario: Language not supported
- **WHEN** speech recognition reports `language-not-supported` for Persian
- **THEN** the box says the speech recognition has no Persian, not that permission was refused

#### Scenario: Persian on an iPhone
- **GIVEN** the console as an iPhone Home Screen app, speaking Persian
- **WHEN** speech recognition reports `service-not-allowed`
- **THEN** the box says this device has no Persian speech recognition, not that permission was refused
- **AND** its English button starts dictation in English
