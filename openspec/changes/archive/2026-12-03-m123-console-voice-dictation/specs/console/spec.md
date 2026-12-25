## ADDED Requirements

### Requirement: CON-42 Voice dictation in the message box
The message box SHALL have a microphone button when the browser has speech recognition (`SpeechRecognition` or `webkitSpeechRecognition`), and SHALL NOT show it otherwise. Pressing it SHALL start listening; the words SHALL appear in the box while the owner speaks (interim results), after any text already there, and pressing it again SHALL stop. The same box serves the new-session start and the chat.

#### Scenario: Speaking
- **GIVEN** the browser has speech recognition and the box holds "hello"
- **WHEN** the owner presses the microphone and speaks, and the browser reports an interim result
- **THEN** the box shows "hello" followed by the heard words, and the button is active until it is pressed again

#### Scenario: No speech recognition
- **WHEN** the browser has no speech recognition
- **THEN** there is no microphone button

### Requirement: CON-44 Listening state and privacy
While listening the button SHALL look active (colour and a label for screen readers, never colour alone). Sending the message, an error, or the browser ending the recognition SHALL stop listening; a refused microphone SHALL show an error toast. The voice is heard by the browser's own speech service; the console SHALL NOT upload it.

#### Scenario: Refused microphone
- **WHEN** the browser reports that the microphone is not allowed
- **THEN** an error toast shows and the button is not active

### Requirement: CON-43 Dictation language
Dictation SHALL use Persian (`fa-IR`) when the page is in Persian and English (`en-US`) when it is in English. A small button beside the microphone SHALL switch the dictation language alone (the choice is kept on this device) so Persian and English can be spoken on either page language.

#### Scenario: English on a Persian page
- **GIVEN** the page is in Persian
- **WHEN** the owner presses the language button and then the microphone
- **THEN** recognition starts with `en-US`
