## ADDED Requirements

### Requirement: CON-308 A phone's settings row lights up round
Under 50em a Settings row's highlight (hover, press, focus, the picked row) SHALL be a rounded `--radius-m` block in the
computer's colours, a little inside the row so its 1 px line stays whole, with no browser tap rectangle; the rows SHALL
keep their height, lines and edges (CON-237) in both directions.

#### Scenario: The owner taps Language on an iPhone
- **GIVEN** Settings on a 390 px screen, in English and in Persian
- **WHEN** a row is picked or the pointer is over it
- **THEN** its highlight has round corners and the computer's colour, the line under the row is still seen
- **AND** the row's own background stays clear and `-webkit-tap-highlight-color` is transparent
