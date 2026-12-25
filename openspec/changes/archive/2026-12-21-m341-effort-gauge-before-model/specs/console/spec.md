## ADDED Requirements

### Requirement: CON-374 The reasoning gauge sits before the model
The message box SHALL show the reasoning gauge just before the model chip, after Summarize and clear, mirrored in
Persian. It SHALL never touch Send, Stop or another control, and the tools row SHALL fit 320 px, 390 px and 740×360
with no sideways scroll. The gauge's behaviour SHALL stay as CON-352 to CON-354 say.

#### Scenario: An iPhone
- **WHEN** the owner opens a Claude chat on a 390 px phone, in English or Persian, idle or busy
- **THEN** the order is Summarize and clear, the gauge, the model, then Send, on one centre line, with no overlap
