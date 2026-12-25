## ADDED Requirements

### Requirement: CON-105 The memory in folders
⚙︎ Settings → Memory SHALL show a folder for all projects first, then one folder per project that has rules, each with
its number of rules. A folder SHALL open and close; a rule SHALL show only its title (its first line) until opened, and
open to its full text with edit and remove. A save SHALL keep open what was open.

#### Scenario: A long rule does not fill the page
- **GIVEN** a rule of many lines for ArcaneBot
- **WHEN** the owner opens ⚙︎ Settings → Memory
- **THEN** the folders "All projects" and "ArcaneBot" are shown closed, and inside ArcaneBot the rule shows one line until opened

### Requirement: CON-106 Export the memory
⚙︎ Settings → Memory SHALL have **Export all**, which downloads every rule as one Markdown file (a heading per folder, a
list item per rule), and each folder with rules SHALL have a download button that downloads only that folder's rules.

#### Scenario: Export one project
- **WHEN** the owner taps the download button of the ArcaneBot folder
- **THEN** a file `memory-ArcaneBot-<date>.md` downloads with the ArcaneBot rules and no rule of another folder
