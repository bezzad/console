## ADDED Requirements

### Requirement: CON-54 A photo is shown, not a path
A PNG, JPEG, GIF or WebP photo sent from the page (📎, paste, drop) up to `image_mb` SHALL be kept only in memory, at most an hour, and SHALL go to Claude as an image block, with no path in the text. The message box SHALL show its thumbnail before sending; the user bubble SHALL show it, live and from the transcript, and a tap SHALL open it large. Only a signed-in page SHALL get a photo. Other files SHALL be saved and sent as a path.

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
