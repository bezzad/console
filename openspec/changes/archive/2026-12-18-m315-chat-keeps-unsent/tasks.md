## 1. CON-317
- [x] 1.1 Tests: a message sent mid-turn stays in the history (before and after Claude writes it, with a photo); a message with no ack survives a visit to a thread
- [x] 1.2 The history reads queued_command rows and adds the console's taken messages the transcript does not have yet
- [x] 1.3 The page parks a message waiting for its ack and sends it again on the way back
