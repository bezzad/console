## ADDED Requirements

### Requirement: CON-285 The owner reacts to an answer
With a mouse, an answer's toolbar SHALL start with a smiley that opens one row of quick picks (👍 ❤️ 🎉 👀 🚀 🙏). A pick
SHALL show as a chip under the answer; a click on the chip SHALL take it back. The console SHALL keep the reactions with
the session and give them back with its history; only the quick picks are kept. Copy message SHALL never copy a chip.

#### Scenario: React and take it back
- **GIVEN** an answer "They pass." on a computer
- **WHEN** the owner presses its smiley and picks 👍
- **THEN** a 👍 chip shows under the answer, and a reload of the chat shows it again
- **WHEN** the owner clicks the chip
- **THEN** it is gone, also after a reload

### Requirement: CON-286 Claude reacts to the owner's message
The console SHALL tell Claude it may put `[[console:react <emoji>]]` (a quick pick) in its answer. The console SHALL strip
every such marker from the shown text, live and in the history, and show the last valid one as a chip under the owner's
message before that answer. A marker with another emoji SHALL be stripped and ignored. It SHALL never start a turn.

#### Scenario: Claude reacts
- **GIVEN** the owner wrote "Please check the tests"
- **WHEN** Claude answers "They pass. [[console:react 🎉]]"
- **THEN** the answer shows "They pass." and a 🎉 chip shows under the owner's message
