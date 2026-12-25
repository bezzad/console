## MODIFIED Requirements

### Requirement: CON-54 A photo is shown, not a path
A PNG, JPEG, GIF or WebP photo sent from the page (📎, paste, drop) SHALL be made smaller in the browser, then kept only in memory (an hour) and sent to Claude as an image block, with no path in the text. The message box SHALL show it at once as a tile with the upload percent; the user bubble SHALL show it, live and from the transcript, and a tap SHALL open it large. Only a signed-in page SHALL get a photo. Other files, or a photo over `image_mb`, SHALL be saved and sent as a path.

#### Scenario: Paste a screenshot
- **WHEN** the owner pastes a screenshot into the message box
- **THEN** a thumbnail of that screenshot shows in the box with a remove button, and nothing new is written to the uploads folder

#### Scenario: Send it
- **WHEN** the owner sends the message with the photo
- **THEN** Claude gets the text and an image block with the photo, the text has no path, and the bubble shows the photo

#### Scenario: Open the session again
- **WHEN** the session is opened again later
- **THEN** the bubble shows the photo, read from the session's transcript (GET `/api/image`); a session outside the projects is refused

#### Scenario: Codex
- **WHEN** the session runs on Codex and the message has a photo
- **THEN** Codex gets it as a temporary file only the user can read, deleted when the turn ends

#### Scenario: A PDF or a big photo
- **WHEN** the owner attaches a PDF, or a photo bigger than `image_mb`
- **THEN** it is saved to the uploads folder and its path goes in the text, as before


#### Scenario: A big screenshot on a phone
- **WHEN** the owner pastes a 1179×2556 PNG screenshot
- **THEN** its square tile shows at once with the upload percent, and the upload is a JPEG of at most 1568 px on its longest side (Claude's own limit); a GIF, or a photo the change would not make smaller, goes as it is

#### Scenario: The upload hangs
- **WHEN** an upload has not finished after 90 s
- **THEN** it stops, the tile goes away, and an error says to try again
