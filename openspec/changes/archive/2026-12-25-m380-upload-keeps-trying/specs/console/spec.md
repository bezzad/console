## ADDED Requirements

### Requirement: CON-465 A message waits for its files
A message sent while one of its files is not up yet SHALL wait in the box, read-only, with a line that says it goes by itself
and Cancel, and SHALL go once, with all its files, when the last one is up. It SHALL never go without a file the owner
attached and did not remove. A file the console says is gone SHALL go up again from the page, and the message after it.

#### Scenario: Send during the upload
- **GIVEN** a photo that is still going up
- **WHEN** the owner writes "look" and sends
- **THEN** nothing goes yet, the send button waits, and when the photo is up one message goes with "look" and the photo

#### Scenario: Cancel
- **WHEN** the owner presses Cancel on the line
- **THEN** the text can be edited, the photo goes on uploading, and nothing is sent until the next Send

#### Scenario: Refused while it waits
- **WHEN** the console refuses one of the files
- **THEN** the wait ends, nothing is sent, and the text and every file stay in the box

#### Scenario: Another chat
- **WHEN** the owner opens another chat before the files are up
- **THEN** nothing is sent there, and back in the first chat the message goes once if the box is unchanged

#### Scenario: The console restarted after the upload
- **GIVEN** a photo that was up, and a console that no longer has it
- **WHEN** the owner sends
- **THEN** the page sends the photo up again and then the message with it

### Requirement: CON-466 An expired sign-in keeps the files in the box
While files are in the message box, the page SHALL NOT reload by itself, not for an expired sign-in and not for a new build. It
SHALL say that the owner must sign in, with a button that opens the sign-in in a new tab, and go on by itself after it, with
the new csrf token.

#### Scenario: Signed out during an upload
- **GIVEN** a photo that is going up
- **WHEN** the console answers 401
- **THEN** the page is not reloaded, the tile stays, and the line says "Sign in again to go on" with a button
- **AND** after the owner signed in and came back, the photo goes up

#### Scenario: A new csrf token
- **WHEN** an upload is answered 403 because the token has changed
- **THEN** the page reads the new token and sends the piece again

## MODIFIED Requirements

### Requirement: CON-54 A photo is shown, not a path
A PNG, JPEG, GIF or WebP photo sent from the page (📎, paste, drop) SHALL be made smaller in the browser, then stored under CON-381. Within `image_mb` the console SHALL also send Claude an image block from memory. The message box SHALL show a tile with the upload percent; the bubble SHALL show the photo once, and a tap opens it large. Only a signed-in page gets a photo; the working path (CON-384) goes to the agent only.

#### Scenario: Paste a screenshot
- **WHEN** the owner pastes a screenshot into the message box
- **THEN** a thumbnail of that screenshot shows in the box with a remove button, and nothing new is written to the uploads folder

#### Scenario: Send it
- **WHEN** the owner sends the message with the photo
- **THEN** Claude gets the text and an image block with the photo, the bubble shows the photo once and hides the working path

#### Scenario: Open the session again
- **WHEN** the session is opened again later
- **THEN** the bubble shows the photo, once, using the stored file when available and the transcript for older photos; a session outside the projects is refused

#### Scenario: Codex
- **WHEN** the session runs on Codex and the message has a photo
- **THEN** Codex gets it as a temporary file only the user can read, deleted when the turn ends

#### Scenario: A PDF or a big photo
- **WHEN** the owner attaches a PDF, or a photo bigger than `image_mb`
- **THEN** the console stores it and sends the working path to the agent

#### Scenario: A big screenshot on a phone
- **WHEN** the owner pastes a 1179×2556 PNG screenshot
- **THEN** its square tile shows at once with the upload percent, and the upload is a JPEG of at most 1568 px on its longest side (Claude's own limit); a GIF, or a photo the change would not make smaller, goes as it is

#### Scenario: The upload hangs
- **WHEN** no byte of a piece has moved for `upload_wait` seconds (90)
- **THEN** that piece is tried again as a failed one (CON-304), and the photo stays in its tile

### Requirement: CON-304 An upload goes on after a failure
A file from the message box SHALL go up in pieces of `upload_chunk_kb` (256); the console SHALL keep an unfinished upload in
memory for `upload_keep` seconds (600). The file SHALL stay in the box until it is sent or the owner presses ✕. After a
connection problem the page SHALL go on from the console's offset, without an end, after `upload_backoff` seconds (1), doubled
up to `upload_backoff_max` (30). Only a refusal of the file (HTTP 413, or 400 without `retry`) SHALL be final.

#### Scenario: A piece at another offset
- **WHEN** a piece's offset is not the size the console has
- **THEN** the console answers HTTP 409 with its own offset, adds nothing, and the page goes on from that offset

#### Scenario: The last piece
- **WHEN** the last piece lands
- **THEN** the answer is the same as a whole upload's (CON-54), and a whole upload in one request still works

#### Scenario: The line drops in the middle
- **GIVEN** a 600 KB file whose first piece landed
- **WHEN** the connection drops during the second piece and comes back
- **THEN** the page goes on from the first piece's end with a smaller piece, and the percent never goes back

#### Scenario: The piece landed but its answer was lost
- **WHEN** the page sends a piece again that the console already has
- **THEN** the console answers 409 with its offset and the page goes on from that offset

#### Scenario: Many failures
- **GIVEN** a pasted photo and a connection that fails eight times in a row (no answer, no byte moved for `upload_wait`
  seconds (90), 5xx or a page of the relay)
- **THEN** the tile stays with its photo and percent, a calm line beside it says "Waiting for the connection" with Try again, and there is no red line and no toast
- **AND** when the connection is back the photo goes up by itself

#### Scenario: Back online
- **GIVEN** an upload that waits 30 seconds for its next try
- **WHEN** the browser comes online, the page is shown again, the chat's stream is open again, or the owner presses Try again
- **THEN** it goes on at once

#### Scenario: The console lost the pieces
- **WHEN** the console was restarted or `upload_keep` has passed
- **THEN** it answers 409 with offset 0 and the page sends the file again from 0 by itself

#### Scenario: A very slow line
- **GIVEN** a piece that needs longer than `upload_wait` while its bytes still move
- **THEN** it is not cut

#### Scenario: Refused
- **WHEN** the console refuses a file (too big, type not accepted)
- **THEN** it is not tried again, its tile stays with the reason under it and ✕, and Send says to remove it first and sends nothing

#### Scenario: Out of tries
- **WHEN** a file pasted in the Terminal tab, which has no tile, fails `upload_tries` times (5) in a row
- **THEN** one toast says it did not upload

### Requirement: CON-306 An upload that goes quiet is dropped
The console SHALL wait at most `upload_read_timeout` seconds (30) for the next bytes of an upload's body, a piece or a
whole upload, then answer HTTP 400 "upload cut short" with `retry: true` and close the line. Nothing of that body SHALL count, so the next
try goes on from the last byte the console has (CON-304). The setting SHALL be changeable in `/api/settings` (1 to 3600).

#### Scenario: The network drops in the middle of a piece
- **GIVEN** an upload whose first piece landed and `upload_read_timeout` 2
- **WHEN** the second piece sends half its bytes and then nothing, with the line still open
- **THEN** after about 2 s the console answers 400 and closes the line
- **AND** a later piece gets 409 with the offset of the first piece, and the upload goes on from there and lands whole
