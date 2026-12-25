## ADDED Requirements

### Requirement: CON-309 The chat summary stays inside the screen
The summary block of a cleared chat (CON-274), its "older done threads" fold and every thread line SHALL fit the chat's
width from 320px up, in Persian and English, with no sideways scroll. A long title SHALL stay on one line and end with
"…"; the state icon at the start and the PR and state at the end SHALL always show, mirrored in Persian.

#### Scenario: Long titles on a phone
- **GIVEN** a cleared chat with 40 threads whose titles are longer than the screen, some Persian with English inside
- **WHEN** it is shown at 320px or 390px and the fold is opened
- **THEN** the block and every line end inside the screen, each title is cut with "…" and the page does not scroll sideways
