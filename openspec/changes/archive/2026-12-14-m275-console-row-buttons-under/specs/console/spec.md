## ADDED Requirements

### Requirement: CON-255 A row's button sits under its words
A settings row whose words (its name and note) share the line with an action button SHALL put the button under the words, at the start side of the words and as wide as its own words, so the words take the whole row. Under 600 px every row with a control (a choice, a number, a button) SHALL do the same; a switch SHALL stay beside its name. A busy button (Check for update showing its step) SHALL keep its height and SHALL NOT change the width of the words.

#### Scenario: Check for update on a phone
- **GIVEN** Settings › Console is open at 390 px, in English or Persian
- **WHEN** the owner presses Check for update and it shows the download
- **THEN** in Restart, Hard refresh and Check for update the button lies under the words and starts where they start
- **AND** the words are at least 60% of the row and keep the same width as before the press, and the button keeps its height
