## ADDED Requirements

### Requirement: CON-306 An upload that goes quiet is dropped
The console SHALL wait at most `upload_read_timeout` seconds (30) for the next bytes of an upload's body, a piece or a
whole upload, then answer HTTP 400 "upload cut short" and close the line. Nothing of that body SHALL count, so the next
try goes on from the last byte the console has (CON-304). The setting SHALL be changeable in `/api/settings` (1 to 3600).

#### Scenario: The network drops in the middle of a piece
- **GIVEN** an upload whose first piece landed and `upload_read_timeout` 2
- **WHEN** the second piece sends half its bytes and then nothing, with the line still open
- **THEN** after about 2 s the console answers 400 and closes the line
- **AND** a later piece gets 409 with the offset of the first piece, and the upload goes on from there and lands whole
