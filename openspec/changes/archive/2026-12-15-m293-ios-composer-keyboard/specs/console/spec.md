## ADDED Requirements

### Requirement: CON-293 A long message stays above the phone keyboard
While a phone keyboard is open, the chat's message box SHALL take at most the room left above the keyboard after the
header, the photo tiles, the reply bar and the box's tools (and at most 25% of the visible height, CON-49), never less
than one line. Past that the text SHALL scroll inside the box, and the line with the caret SHALL always be inside it. The
box SHALL fit again when a photo is added or removed and when the visible part of the screen moves or changes size.

#### Scenario: A photo and thirty lines on a small iPhone
- **GIVEN** a chat on a phone with a photo attached and thirty lines in the box
- **WHEN** the keyboard leaves 290 px and iOS pans the view down by 120 px
- **THEN** the photo, the box and the send button are inside the visible part, the box is at least one line high, it scrolls inside, and the last line shows

#### Scenario: The caret in the middle
- **GIVEN** the same box, scrolled to its end
- **WHEN** the caret moves to line 12 and the box fits again
- **THEN** line 12 is inside the box
