## ADDED Requirements

### Requirement: CON-380 The message bar's buttons never touch
In the message bar, the visible controls (Compact, effort, model chip, dictation, Send, Stop) SHALL be at least
`--space-s` (8px) apart at every screen width, and Send or Stop SHALL be at least `--space-m` (16px) from the model chip.
When room is short the model name SHALL be cut with "…" before any gap shrinks. Send and Stop SHALL be 40px or more.

#### Scenario: A narrow phone
- **GIVEN** a chat at 320px wide, in Persian or English
- **WHEN** the message bar shows Compact, effort, the model chip and Send
- **THEN** no two are closer than 8px, the model chip is 16px or more from Send, and nothing leaves the screen
