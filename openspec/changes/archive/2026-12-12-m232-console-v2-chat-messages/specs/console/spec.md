## ADDED Requirements

### Requirement: CON-186 Chat messages as the approved design
The first message of each turn SHALL have a heading: a round user mark or a "D" tile, "You" or "Dalan", and its hour. The
user's words SHALL sit in a framed box and answers SHALL be indented under the heading (not on a phone), in one centred
column; each answer SHALL have Copy under it.

#### Scenario: A turn
- **WHEN** the owner sends a message and the answer comes
- **THEN** "You" with the hour heads the framed message, "Dalan" with the hour heads the answer, and Copy sits under it

## MODIFIED Requirements

### Requirement: CON-114 Messages show when they were sent
The console SHALL give the time (`at`, Unix seconds) of each user message, answer and end of a turn, live and in the
history. The page SHALL show a muted centered day line (Today, Yesterday, the weekday within a week, else the date) above
the first message of each day, and each turn's heading SHALL show its hour (CON-186). Digits and calendar SHALL follow
the page language.

#### Scenario: Line text and tooltip
- **WHEN** a message with a time is shown
- **THEN** its day line says Today for today, the weekday within a week, else the date; the message has its full date and
  time in a tooltip, and the ✓ line of a finished turn ends with its hour

#### Scenario: History
- **GIVEN** a session whose first message was sent on Thursday at 01:30, an answer at 01:31 and a message at 09:00
- **WHEN** the English page opens it on a later week day
- **THEN** one line "Thursday" is above the first message, and the headings say 01:30, 01:31 and 09:00

#### Scenario: Persian
- **WHEN** the Persian page shows a message of today at 14:05
- **THEN** its day line says «امروز» and its heading "۱۴:۰۵"
