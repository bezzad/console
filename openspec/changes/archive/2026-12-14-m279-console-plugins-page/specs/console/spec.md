## ADDED Requirements

### Requirement: CON-266 The top of the Plugins page is aligned
Settings › Plugins SHALL show the project, the count of plugins on and Add custom plugin in one toolbar on one centre line, the project at the start and the rest at the end, on the plugin cards' start and end edges. Under 600 px the project SHALL take a full row, the count at the start edge and Add custom plugin at the end edge of the next row. The line under the toolbar SHALL start on the cards' edge. Persian SHALL mirror English exactly.

#### Scenario: A phone in Persian
- **GIVEN** Settings › Plugins is open at 390 px in Persian with two projects
- **WHEN** the page is drawn
- **THEN** the project picker spans the toolbar, the count touches its right edge and Add custom plugin its left edge, within 1 px
- **AND** the toolbar, the line under it and the cards share both edges within 1 px

### Requirement: CON-267 Turning a plugin off asks first
Turning a plugin's switch off on the Plugins page SHALL first ask in Dalan's own box and SHALL say what happens to its data, as the agent's off steps do it (for example OpenSpec deletes its skills and commands and keeps the `openspec` folder; a Claude plugin deletes nothing). The confirming button SHALL be red only when files are deleted. Cancel or Escape SHALL leave the plugin on and send nothing.

#### Scenario: OpenSpec off, then cancelled
- **GIVEN** OpenSpec is on for a project
- **WHEN** the owner turns its switch off
- **THEN** a box says its skills and commands are deleted and the openspec folder stays, with a red Turn off
- **AND** Cancel closes the box, the switch is on again and no request is sent
