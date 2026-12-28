## MODIFIED Requirements

### Requirement: CON-42 Voice dictation in the message box
The message box SHALL have a microphone button when the browser has speech recognition (`SpeechRecognition` or `webkitSpeechRecognition`) or CON-545 is on, and SHALL NOT show it otherwise. Pressing it when ready SHALL start listening; the words SHALL appear in the box while the owner speaks (interim results), after any text already there, and pressing it again SHALL stop. The same box serves the new-session start and the chat.

#### Scenario: Speaking
- **GIVEN** the browser has speech recognition and the box holds "hello"
- **WHEN** the owner presses the microphone and speaks, and the browser reports an interim result
- **THEN** the box shows "hello" followed by the heard words, and the button is active until it is pressed again

#### Scenario: No speech recognition
- **WHEN** the browser has no speech recognition and CON-545 is off
- **THEN** there is no microphone button

### Requirement: CON-545 A switch for speech to text on this device
Settings → Language SHALL have one switch, "Speech to text on this device (test)", on by default for supported Persian dictation, with explicit choices kept in this browser across language changes and reloads. Its note SHALL give the download size and say the audio stays on the device. Off, dictation SHALL work as before. Turning it on SHALL prepare the files and announce readiness. While on, the microphone SHALL recognise Persian locally, ask for Persian if another language is selected (CON-43) and never use the browser's speech service.

#### Scenario: Off
- **GIVEN** a browser where the owner switched local recognition off
- **WHEN** the owner dictates
- **THEN** the browser's own recognition is used, and no speech file, worker or microphone stream of the page is opened

#### Scenario: On
- **WHEN** the owner turns it on and presses the microphone on a Persian page
- **THEN** the browser's own recognition is not started, and the page's own recogniser hears the microphone

#### Scenario: English
- **GIVEN** the switch is on and the dictation language is English
- **WHEN** the owner presses the microphone
- **THEN** the page asks for Persian and starts neither a microphone nor the browser's own recognition

### Requirement: CON-546 The console brings the speech files
The recogniser and its Persian model SHALL come to the page only from the console, behind its lock (CON-26). The console SHALL download them only on an authenticated preparation request, from addresses fixed to one commit, and SHALL use a file only when its size and SHA-256 are the ones written in the program. No request SHALL be able to choose an address, a path or a hash. The files SHALL be neither in the repository nor in the program; the docs SHALL name their source and license.

#### Scenario: Without the lock
- **WHEN** a request for the state, the download or a file has no login, or a POST has no CSRF token
- **THEN** it gets 401 or 403, and nothing is downloaded

#### Scenario: A wrong file
- **WHEN** the downloaded bytes are not the ones of the fixed SHA-256, or are more than its size
- **THEN** the state is failed, no file stays, and the page gets none

#### Scenario: Changed on the disk
- **GIVEN** a file in the data folder with other bytes
- **WHEN** the page asks for it
- **THEN** it gets 404

#### Scenario: Another name
- **WHEN** a request asks for a file by a path or an unknown word
- **THEN** it gets 404

### Requirement: CON-548 Speech on this device never hangs
A browser that cannot do it, too little memory, no microphone, a refused microphone or a failed download SHALL give one clear message in the page's language that also says where to turn it off, and the button SHALL be off. A refused microphone SHALL be explained as in CON-46. While files come, the button SHALL be unavailable and its name SHALL say the percent when known. The files SHALL stay in the browser's storage and come again by themselves when they are gone from it.

#### Scenario: Failed download
- **WHEN** the console cannot get the files
- **THEN** a message says so, and the next press tries again

#### Scenario: A worker that does not answer
- **WHEN** the worker stops answering while loading
- **THEN** the page releases the microphone, ends the worker and says the download failed

#### Scenario: Damaged browser copy
- **WHEN** a kept file has the right size but the wrong SHA-256
- **THEN** the worker gets a new copy from the console before using it

#### Scenario: Refused microphone
- **WHEN** the browser refuses the microphone
- **THEN** the steps of CON-46 show and the button is not active

#### Scenario: Kept in the browser
- **GIVEN** the files were loaded once
- **WHEN** the page loads again and the owner speaks
- **THEN** no file comes from the console; after the browser deleted them, they come again

## ADDED Requirements

### Requirement: CON-550 Prepare Persian speech after startup
After the main UI is ready, the page and installed PWA SHALL prepare local Persian speech asynchronously when enabled and supported. They SHALL share pending preparation, reuse verified files and never request microphone access or listen until a deliberate press when ready. The composer SHALL show a circular ring around its microphone with accessible, localized byte progress for the current transfer and an indeterminate state when unknown. Only a usable recogniser SHALL enable local listening.

#### Scenario: First visit
- **WHEN** a supported Persian page opens without a saved choice
- **THEN** chat remains usable during preparation and the microphone becomes available automatically after verification and worker startup

#### Scenario: Connection lost
- **WHEN** a download fails or the device goes offline
- **THEN** the page allows a retry and can resume preparation on reconnection without opening a microphone

#### Scenario: Cancel
- **WHEN** the owner turns the switch off or leaves Persian during preparation
- **THEN** the ring clears and a late worker result cannot start listening or replace the new state

#### Scenario: Unsupported browser
- **WHEN** local recognition cannot run and no choice was saved
- **THEN** the page skips automatic download and leaves the existing browser controls available where supported
