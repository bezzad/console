## ADDED Requirements

### Requirement: CON-184 Plugins page as the approved catalog
Settings › Plugins SHALL show one project (a picker when there are several) with the number of its enabled plugins, then
"Built-in plugins": a card per project tool in the design's order, each with its icon, name, tag, one line, the project's
switch (the CON-103 toggle), "Enabled for this project" or not, GitHub, and Install when the tool installs on this PC
(CON-102). Caveman SHALL be a project tool too.

#### Scenario: Turn a plugin on for a project
- **WHEN** the owner turns Playwright on in Settings › Plugins with ArcaneBot picked
- **THEN** the console turns Playwright on in ArcaneBot's first folder, as the project's own row does
