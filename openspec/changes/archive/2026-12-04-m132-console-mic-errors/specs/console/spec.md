## ADDED Requirements

### Requirement: CON-51 Each speech error says its own cause
Only `not-allowed` SHALL be explained as a refused permission (CON-46). `service-not-allowed` and `language-not-supported` SHALL say the device's speech service is not available for that language and how to switch it. Every error box SHALL show the error code and the language.

#### Scenario: Language not supported
- **WHEN** speech recognition reports `language-not-supported` for Persian
- **THEN** the box says the speech service is not available for Persian, not that permission was refused

### Requirement: CON-52 A silent end is not silence
A recognition that ends within five seconds with no words and no error SHALL show a message that nothing was heard. Starting dictation SHALL NOT focus the message box.

#### Scenario: Nothing heard
- **WHEN** the recognition ends a second after it started with no result and no error
- **THEN** a message says nothing was heard
