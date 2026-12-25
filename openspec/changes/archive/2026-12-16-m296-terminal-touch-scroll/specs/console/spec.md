## ADDED Requirements

### Requirement: CON-298 The terminal scrolls with the finger
On a touch screen a finger drag on the console's Terminal SHALL move it as far as the finger moves: one row for each
row's height, the rest kept for the next move, from the first pixel of the drag (the browser SHALL never take the drag
for the page). After the finger leaves, a flick SHALL keep scrolling at the speed of the drag's last 100 ms and slow down
by itself; a new touch SHALL stop it. A tap SHALL not scroll. A full-screen app (alternate screen) SHALL get one wheel
line per row moved.

#### Scenario: A slow drag
- **GIVEN** a terminal with 400 lines, at its end, on a phone
- **WHEN** a finger moves down 400 px slowly and stops before it leaves
- **THEN** the history moves back 400 px worth of rows, and a tap after it moves nothing

#### Scenario: A flick
- **GIVEN** the same terminal
- **WHEN** a finger flicks 240 px down in about 130 ms and leaves
- **THEN** the terminal keeps scrolling after the release, further than 240 px worth of rows, and then stops by itself

#### Scenario: A full-screen app
- **GIVEN** a full-screen app in the terminal
- **WHEN** a finger moves up 300 px
- **THEN** the app gets one scroll line for each row's height moved
