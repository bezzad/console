## ADDED Requirements

### Requirement: CON-60 Dictation stops and starts again cleanly
A new dictation SHALL start only after the previous recognition has ended. Results that arrive from an ended or stopped recognition SHALL NOT change the message box. When the browser repeats the whole phrase in each new result, the phrase SHALL appear once.

#### Scenario: Stop, edit, start again
- **WHEN** the owner stops dictation, edits the text and starts dictation again
- **THEN** new words are typed after the edited text, and late words from the first dictation are not

### Requirement: CON-61 A send waits for a dropped stream
When the session's event stream is down but the session is not ended, a sent message SHALL be kept, the stream SHALL reconnect at once, and the message SHALL be sent when it is back.

#### Scenario: Send while reconnecting
- **WHEN** the stream dropped and the owner sends a message
- **THEN** the page says it is reconnecting, and the message reaches the session after the stream is back
