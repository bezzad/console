## MODIFIED Requirements

### Requirement: CON-545 A switch for speech to text on this device
Settings → Language SHALL offer "Speech to text on this device (test)", on by default for supported Persian dictation. This browser SHALL remember choices across reloads and language changes. The note SHALL state local audio privacy. Settings SHALL show nothing about downloading: no button, size, progress or status. Switching on SHALL prepare the files. On, use only local Persian recognition and request Persian for other languages (CON-43). Off, use browser dictation.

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

#### Scenario: Settings
- **WHEN** the files are coming or ready
- **THEN** Settings shows only the language and the switch with its note, and no message about it

### Requirement: CON-548 Speech on this device never hangs
A browser that cannot do it, too little memory, no microphone, a refused microphone or a failed download SHALL give one clear message in the page's language that also says where to turn it off, and the button SHALL not listen. A failed preparation SHALL show its message at the microphone only, and a press SHALL try again. A refused microphone SHALL be explained as in CON-46. While files come, the button SHALL be unavailable and its name SHALL say the percent when known. The files SHALL stay in the browser's storage and come again by themselves when they are gone from it.

#### Scenario: Failed download
- **WHEN** the console cannot get the files
- **THEN** a note at the microphone says so, and the next press tries again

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

### Requirement: CON-550 Prepare Persian speech after startup
After the main UI is ready, the page and installed PWA SHALL prepare local Persian speech asynchronously when enabled and supported. They SHALL share pending preparation, reuse verified files and never request microphone access or listen until a deliberate press when ready. The composer SHALL show a circular ring around its microphone with accessible, localized byte progress for the current transfer and an indeterminate state when unknown. Only a usable recogniser SHALL enable local listening. A long press SHALL open the language menu also while preparing.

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

#### Scenario: Language while preparing
- **WHEN** the owner holds the microphone during preparation
- **THEN** the language menu opens and nothing listens

## ADDED Requirements

### Requirement: CON-556 The service worker brings the speech files
After startup the service worker SHALL fetch the speech files in the background, check their size and SHA-256, and keep them where
the recogniser reads them. A file kept and right SHALL not be fetched again, and pages SHALL share one transfer. Its progress SHALL
reach the microphone. Where no service worker answers, the speech worker SHALL bring the files itself. Switching off or leaving
Persian SHALL stop the transfer when no page wants it.

#### Scenario: Startup
- **WHEN** a supported Persian page opens with no kept files
- **THEN** the service worker fetches them once and the speech worker fetches none

#### Scenario: Progress and off
- **WHEN** the files are coming and the owner switches local recognition off
- **THEN** the transfer stops

#### Scenario: No service worker
- **WHEN** the browser runs no service worker
- **THEN** the speech worker fetches the files and dictation works
