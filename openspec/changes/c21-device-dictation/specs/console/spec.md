## ADDED Requirements

### Requirement: CON-545 A switch for speech to text on this device
⚙︎ Settings → Language SHALL have one switch, "Speech to text on this device (test)", kept in this browser only and off at first, with one short note: the size of the one download and that the audio stays on the device. While it is off, dictation SHALL be as without it. While it is on, the microphone SHALL use it for Persian (CON-43), and SHALL ask the owner to pick Persian for any other language. It SHALL NOT start the browser's speech service while on. Turning it on SHALL get the files ready at once and say so.

#### Scenario: Off
- **GIVEN** a browser where the switch was never touched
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
The recogniser and its Persian model SHALL come to the page only from the console, behind its lock (CON-26). The console SHALL download them only on a press, from addresses fixed to one commit, and SHALL use a file only when its size and SHA-256 are the ones written in the program. No request SHALL be able to choose an address, a path or a hash. The files SHALL be neither in the repository nor in the program; the docs SHALL name their source and license.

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

### Requirement: CON-547 Words appear while speaking and are corrected at the end
With CON-545 on, the heard words SHALL appear in the message box while the owner speaks, after the text already there. A corrected or final version SHALL replace the live words, never repeat them. Text that the owner types meanwhile SHALL stay. Pressing the button again SHALL stop the microphone at once and then write the final words. Sending SHALL stop it, and no later word SHALL reach the box. Leaving the chat and hiding the page SHALL do the same.

#### Scenario: Live, then final
- **GIVEN** the box holds "hello"
- **WHEN** the owner speaks and the recogniser gives open words, then final ones
- **THEN** the box shows "hello" with the open words, then "hello" with the final words once

#### Scenario: Typing meanwhile
- **WHEN** the owner types after or before the heard words while speaking
- **THEN** the typed text stays, and the next words come at the place of the heard ones

#### Scenario: Send
- **WHEN** the owner sends the message while speaking
- **THEN** the microphone is free and later words do not come into the box

#### Scenario: Hidden page
- **WHEN** the owner leaves the chat or hides the page
- **THEN** every track of the microphone is stopped

### Requirement: CON-548 Speech on this device never hangs
A browser that cannot do it, too little memory, no microphone, a refused microphone or a failed download SHALL give one clear message in the page's language that also says where to turn it off, and the button SHALL be off. A refused microphone SHALL be explained as in CON-46. While files come, the button SHALL look busy and its name SHALL say the percent. The files SHALL stay in the browser's storage and come again by themselves when they are gone from it.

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

### Requirement: CON-549 Only the speech worker may run WebAssembly
The Content-Security-Policy of the page and of every other answer SHALL stay without `unsafe-eval` and `wasm-unsafe-eval`. Only the answer of the speech worker's script SHALL have `wasm-unsafe-eval`, and its policy SHALL allow a connection to the console alone. No policy SHALL name another host.

#### Scenario: The worker
- **WHEN** a browser with these policies starts the worker
- **THEN** it compiles the recogniser, and the page itself cannot compile WebAssembly

## MODIFIED Requirements

### Requirement: CON-42 Voice dictation in the message box
The message box SHALL have a microphone button when the browser has speech recognition (`SpeechRecognition` or `webkitSpeechRecognition`) or CON-545 is on, and SHALL NOT show it otherwise. Pressing it SHALL start listening; the words SHALL appear in the box while the owner speaks (interim results), after any text already there, and pressing it again SHALL stop. The same box serves the new-session start and the chat.

#### Scenario: Speaking
- **GIVEN** the browser has speech recognition and the box holds "hello"
- **WHEN** the owner presses the microphone and speaks, and the browser reports an interim result
- **THEN** the box shows "hello" followed by the heard words, and the button is active until it is pressed again

#### Scenario: No speech recognition
- **WHEN** the browser has no speech recognition and CON-545 is off
- **THEN** there is no microphone button

### Requirement: CON-44 Listening state and privacy
While listening the button SHALL look active (colour and a label for screen readers, never colour alone). Sending the message, an error, or the browser ending the recognition SHALL stop listening; a refused microphone SHALL show an error toast. The voice is heard by the browser's own speech service, or on the device itself (CON-545); the console SHALL NOT upload it.

#### Scenario: Refused microphone
- **WHEN** the browser reports that the microphone is not allowed
- **THEN** an error toast shows and the button is not active
