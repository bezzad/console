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
An unsupported browser, too little memory, a missing or refused microphone or a failed download SHALL give one clear message in the page's language that says where to turn it off, without listening. A failed preparation SHALL show it at the microphone only, and a press SHALL try again. While files come, the button SHALL be unavailable and its name SHALL say any known percent. The files SHALL stay in browser storage and come again when gone. A refused microphone follows CON-46.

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
When enabled and supported, the page and installed PWA SHALL prepare local Persian speech after the main UI is ready, sharing pending work and verified files. They SHALL NOT ask for the microphone or listen before a deliberate press on a usable recogniser. A ring around the composer microphone SHALL show accessible, localized byte progress, indeterminate when unknown. A long press SHALL open the language menu also while preparing.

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
