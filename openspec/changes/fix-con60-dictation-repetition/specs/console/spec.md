## MODIFIED Requirements

### Requirement: CON-60 Dictation stops and starts again cleanly
A new dictation SHALL start only after the previous recognition has ended. Results that arrive from an ended or stopped recognition SHALL NOT change the message box. Independent final recognition results SHALL be preserved, including intentional repetitions. Cumulative interim extensions SHALL appear once when distinguishable from independent segments.

#### Scenario: Stop, edit, start again
- **WHEN** the owner stops dictation, edits the text and starts dictation again
- **THEN** new words are typed after the edited text, and late words from the first dictation are not

#### Scenario: Independent final repetitions
- **WHEN** independent final results contain repeated words
- **THEN** all final segments are preserved

#### Scenario: Cumulative interim results
- **WHEN** the browser updates an interim result or supplies a distinguishable cumulative interim extension
- **THEN** the cumulative phrase appears once
